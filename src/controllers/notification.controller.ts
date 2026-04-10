import { Request, Response } from 'express';
import admin from '../config/firebase.config';
import { logger } from '../utils/logger.util';
import { supabase, supabaseAdmin } from '../config/supabase.config';

export class NotificationController {
  private static normalizeRole(role?: string): string {
    return (role || '').replace(/_/g, '').toLowerCase();
  }

  private static getBroadcastType(messageType?: string): string {
    switch ((messageType || '').toLowerCase()) {
      case 'task_assignment':
        return 'task_assigned';
      case 'warning':
        return 'broadcast_warning';
      case 'important':
        return 'broadcast_important';
      default:
        return 'broadcast_message';
    }
  }

  private static async sendPushToUsers(
    userIds: string[],
    payload: {
      title: string;
      body: string;
      data: Record<string, string>;
    },
  ) {
    if (userIds.length === 0 || !admin.apps.length) {
      return { pushSuccessCount: 0, pushFailureCount: 0 };
    }

    const { data: tokenRows, error: tokenError } = await supabaseAdmin
      .from('user_fcm_tokens')
      .select('fcm_token')
      .in('user_id', userIds)
      .eq('is_active', true);

    if (tokenError) throw tokenError;

    const tokens = (tokenRows || [])
      .map((row) => row.fcm_token as string)
      .filter((token) => !!token);

    if (tokens.length === 0) {
      return { pushSuccessCount: 0, pushFailureCount: 0 };
    }

    const response = await admin.messaging().sendEachForMulticast({
      notification: {
        title: payload.title,
        body: payload.body,
      },
      data: payload.data,
      tokens,
    });

    const invalidTokens: string[] = [];
    if (response.failureCount > 0) {
      response.responses.forEach((resp, idx) => {
        if (!resp.success && tokens[idx]) {
          invalidTokens.push(tokens[idx]);
        }
      });
    }

    if (invalidTokens.length > 0) {
      await supabaseAdmin
        .from('user_fcm_tokens')
        .delete()
        .in('fcm_token', invalidTokens);
    }

    return {
      pushSuccessCount: response.successCount,
      pushFailureCount: response.failureCount,
    };
  }

  private static async getRecipientUsersForSender(sender: any) {
    const senderRole = NotificationController.normalizeRole(sender.registration_type);

    if (senderRole === 'leader') {
      if (!sender.superior_id) {
        return [];
      }

      const { data, error } = await supabaseAdmin
        .from('users')
        .select('id, full_name, registration_type')
        .eq('id', sender.superior_id)
        .eq('is_active', true)
        .is('deleted_at', null);

      if (error) throw error;
      return data || [];
    }

    if (senderRole === 'miniclusterhead') {
      let query = supabaseAdmin
        .from('users')
        .select('id, full_name, registration_type')
        .eq('registration_type', 'leader')
        .eq('is_active', true)
        .is('deleted_at', null);

      if (sender.vibhag_id && sender.vibhag_id !== 'null') {
        query = query.or(`vibhag_id.eq.${sender.vibhag_id},superior_id.eq.${sender.id}`);
      } else if (sender.district && sender.mini_cluster) {
        query = query.or(`superior_id.eq.${sender.id},district.eq.${sender.district}`);
      } else if (sender.district) {
        query = query.or(`superior_id.eq.${sender.id},district.eq.${sender.district}`);
      } else {
        query = query.eq('superior_id', sender.id);
      }

      const { data, error } = await query;
      if (error) throw error;

      const seen = new Set<string>();
      return (data || []).filter((user) => {
        if (!user?.id || seen.has(user.id)) return false;
        seen.add(user.id);
        return true;
      });
    }

    const { data: directReports, error: directReportsError } = await supabaseAdmin
      .from('users')
      .select('id, full_name, registration_type')
      .eq('superior_id', sender.id)
      .eq('is_active', true)
      .is('deleted_at', null);

    if (directReportsError) throw directReportsError;

    if ((directReports || []).length > 0) {
      const seen = new Set<string>();
      return (directReports || []).filter((user) => {
        if (!user?.id || seen.has(user.id)) return false;
        seen.add(user.id);
        return true;
      });
    }

    if (sender.superior_id) {
      const { data, error } = await supabaseAdmin
        .from('users')
        .select('id, full_name, registration_type')
        .eq('id', sender.superior_id)
        .eq('is_active', true)
        .is('deleted_at', null);
      if (error) throw error;
      return data || [];
    }

    return [];
  }

  static async sendBroadcast(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as any;
      const senderId = authReq.user?.userId;
      const {
        title,
        body,
        messageType,
        receiver_id,
        receiverId,
        receiver_ids,
        receiverIds,
      } = req.body;
      const requestedReceiverId = receiver_id || receiverId;
      const requestedReceiverIdsRaw = Array.isArray(receiver_ids)
        ? receiver_ids
        : Array.isArray(receiverIds)
            ? receiverIds
            : [];
      const requestedReceiverIds = Array.from(
        new Set(
          requestedReceiverIdsRaw
            .map((id: unknown) => id?.toString().trim())
            .filter((id: string | undefined): id is string => !!id),
        ),
      );

      if (!senderId) {
        res.status(401).json({ success: false, message: 'Unauthorized' });
        return;
      }

      if (!title || !body) {
        res.status(400).json({ success: false, message: 'Title and body are required' });
        return;
      }

      const { data: sender, error: senderError } = await supabaseAdmin
        .from('users')
        .select('id, full_name, registration_type, district, mini_cluster, vibhag_id, superior_id')
        .eq('id', senderId)
        .single();

      if (senderError || !sender) {
        res.status(404).json({ success: false, message: 'Sender not found' });
        return;
      }

      const recipients = await NotificationController.getRecipientUsersForSender(sender);
      const allowedRecipientIds = recipients
        .map((user) => user.id as string)
        .filter((id) => !!id && id !== sender.id);
      let recipientIds = [...allowedRecipientIds];

      // Leader reply safety: allow sending to direct superior or to a user who has already
      // sent at least one message to this leader (reply path).
      if (
        NotificationController.normalizeRole(sender.registration_type) === 'leader' &&
        requestedReceiverId
      ) {
        const requested = requestedReceiverId.toString();
        const canSendToSuperior =
          !!sender.superior_id && sender.superior_id.toString() === requested;

        let canReplyToExistingSender = false;
        if (!canSendToSuperior) {
          const { data: priorMessage, error: priorMessageError } = await supabaseAdmin
            .from('hierarchy_messages')
            .select('id')
            .eq('sender_id', requested)
            .eq('receiver_id', sender.id)
            .limit(1)
            .maybeSingle();

          if (priorMessageError) {
            throw priorMessageError;
          }
          canReplyToExistingSender = !!priorMessage;
        }

        if (canSendToSuperior || canReplyToExistingSender) {
          recipientIds = [requested];
        }
      }

      const requestedRecipientIds = Array.from(
        new Set([
          ...requestedReceiverIds,
          ...(requestedReceiverId != null &&
                  requestedReceiverId.toString().trim().length > 0
              ? [requestedReceiverId.toString().trim()]
              : []),
        ]),
      );

      if (requestedRecipientIds.length > 0) {
        recipientIds = recipientIds.filter((id) => requestedRecipientIds.includes(id));
      }

      if (recipientIds.length === 0) {
        res.status(400).json({
          success: false,
          message: requestedRecipientIds.length > 0
            ? 'Selected recipient is not allowed for this sender'
            : 'No recipients found for this message',
        });
        return;
      }

      const normalizedMessageType =
        sender.registration_type?.toLowerCase() === 'leader'
          ? 'message'
          : (messageType || 'message');
      const notificationType = NotificationController.getBroadcastType(normalizedMessageType);
      const now = new Date().toISOString();
      const hierarchyRows = recipientIds.map((userId) => ({
        sender_id: sender.id,
        receiver_id: userId,
        subject: title,
        body,
        message_type: normalizedMessageType,
        created_at: now,
        updated_at: now,
      }));
      const notificationRows = recipientIds.map((userId) => ({
        user_id: userId,
        title,
        body,
        type: notificationType,
        data: {
          sender_id: sender.id,
          sender_name: sender.full_name,
          sender_role: sender.registration_type,
          message_type: normalizedMessageType,
          receiver_id: userId,
        },
        created_at: now,
      }));

      const { error: hierarchyError } = await supabaseAdmin
        .from('hierarchy_messages')
        .insert(hierarchyRows);

      if (hierarchyError) throw hierarchyError;

      const { error: insertError } = await supabaseAdmin
        .from('user_notifications')
        .insert(notificationRows);

      if (insertError) throw insertError;

      const { pushSuccessCount, pushFailureCount } =
        await NotificationController.sendPushToUsers(recipientIds, {
          title,
          body,
          data: {
            type: notificationType,
            message_type: normalizedMessageType.toLowerCase(),
            sender_id: sender.id,
            sender_name: sender.full_name || '',
            sender_role: sender.registration_type || '',
            receiver_id: recipientIds[0] || '',
          },
        });

      res.status(200).json({
        success: true,
        message: 'Message sent successfully',
        data: {
          recipientCount: recipientIds.length,
          receiverId: recipientIds[0],
          pushSuccessCount,
          pushFailureCount,
        },
      });
    } catch (error: any) {
      logger.error('❌ Send broadcast notification error:', error);
      res.status(500).json({ success: false, message: error.message });
    }
  }
  
  static async sendFCM(req: Request, res: Response): Promise<void> {
    logger.info('🔔 Received request to send FCM notification');
    logger.info('Payload body:', JSON.stringify(req.body, null, 2));

    try {
      const { title, body, tokens, data } = req.body;

      if (!tokens || tokens.length === 0) {
        logger.warn('⚠️ No tokens provided in FCM request');
        res.status(400).json({ success: false, message: 'No tokens provided' });
        return;
      }

      if (!admin.apps.length) {
        logger.error('❌ Firebase Admin is not initialized!');
        res.status(500).json({ success: false, message: 'Firebase not configured' });
        return;
      }

      const message = {
        notification: {
          title: title || 'Notification',
          body: body || '',
        },
        data: data || {},
        tokens: tokens,
      };

      const response = await admin.messaging().sendEachForMulticast(message);
      
      logger.info(`FCM Send Result: ${response.successCount} successes, ${response.failureCount} failures.`);

      const invalidTokens: string[] = [];
      if (response.failureCount > 0) {
        response.responses.forEach((resp, idx) => {
          if (!resp.success) {
            logger.error(`❌ Error sending to token ${tokens[idx]}:`, resp.error);
            invalidTokens.push(tokens[idx]);
          }
        });

        // Clean up invalid/unregistered tokens from the database
        if (invalidTokens.length > 0) {
          logger.info(`Cleaning up ${invalidTokens.length} invalid tokens...`);
          const { error } = await supabase
            .from('user_fcm_tokens')
            .delete()
            .in('fcm_token', invalidTokens);
            
          if (error) {
            logger.error('Failed to delete invalid FCM tokens:', error);
          } else {
            logger.info('✅ Successfully cleaned up invalid FCM tokens.');
          }
        }
      }

      res.status(200).json({
        success: response.successCount,
        failure: response.failureCount,
        invalidTokens,
        message: 'Notifications processed',
      });
    } catch (error: any) {
      logger.error('Error sending notification:', error);
      res.status(500).json({ success: false, message: error.message });
    }
  }

  // Get notifications for a specific user
  static async getUserNotifications(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as any;
      const userId = authReq.user.userId;

      const { data, error } = await supabaseAdmin
        .from('hierarchy_messages')
        .select(`
          id,
          sender_id,
          receiver_id,
          subject,
          body,
          message_type,
          is_read,
          created_at,
          updated_at,
          parent_message_id,
          sender:sender_id (
            id,
            full_name,
            registration_type
          )
        `)
        .or(`receiver_id.eq.${userId},sender_id.eq.${userId}`)
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) throw error;

      const formatted = (data || []).map((item: any) => ({
        ...(item.subject?.toString().startsWith('Task: ')
            ? { type: 'task_assigned' }
            : { type: NotificationController.getBroadcastType(item.message_type) }),
        id: item.id,
        title: item.subject || 'Message',
        body: item.body,
        is_read: item.is_read,
        created_at: item.created_at,
        updated_at: item.updated_at,
        sender_id: item.sender_id,
        receiver_id: item.receiver_id,
        parent_message_id: item.parent_message_id,
        message_type: item.message_type,
        data: {
          sender_id: item.sender?.id || item.sender_id,
          sender_name: item.sender?.full_name || 'Organization',
          sender_role: item.sender?.registration_type || '',
          message_type: item.message_type,
        },
      }));

      res.status(200).json({
        success: true,
        data: formatted
      });
    } catch (error: any) {
      logger.error('❌ Get user notifications error:', error);
      res.status(500).json({ success: false, message: error.message });
    }
  }

  // Mark notification as read
  static async markAsRead(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const authReq = req as any;
      const userId = authReq.user.userId;

      const { error } = await supabaseAdmin
        .from('hierarchy_messages')
        .update({ is_read: true })
        .eq('id', id)
        .eq('receiver_id', userId);

      if (error) throw error;

      res.status(200).json({
        success: true,
        message: 'Notification marked as read'
      });
    } catch (error: any) {
      logger.error('❌ Mark notification as read error:', error);
      res.status(500).json({ success: false, message: error.message });
    }
  }
}
