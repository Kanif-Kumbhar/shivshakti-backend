import { Request, Response } from 'express';
import admin from '../config/firebase.config';
import { supabaseAdmin } from '../config/supabase.config';
import { ApiResponse } from '../utils/apiResponse.util';
import { logger } from '../utils/logger.util';

type SenderRecord = {
  id: string;
  full_name: string;
  registration_type: string;
  district?: string | null;
  mini_cluster?: string | null;
  vibhag_id?: string | null;
  superior_id?: string | null;
};

type RecipientRecord = {
  id: string;
  full_name: string;
  registration_type: string;
};

export class TaskController {
  private static normalizeRole(role?: string): string {
    return (role || '').replace(/_/g, '').toLowerCase();
  }

  private static async getAssignableUsers(sender: SenderRecord): Promise<RecipientRecord[]> {
    const senderRole = TaskController.normalizeRole(sender.registration_type);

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
      }) as RecipientRecord[];
    }

    const { data, error } = await supabaseAdmin
      .from('users')
      .select('id, full_name, registration_type')
      .eq('superior_id', sender.id)
      .eq('is_active', true)
      .is('deleted_at', null);

    if (error) throw error;
    return (data || []) as RecipientRecord[];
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

  static async createTask(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as any;
      const senderId = authReq.user?.userId as string | undefined;
      const {
        title,
        description,
        assignmentMode,
        priority,
        dueDate,
        receiver_id,
        receiverId,
        receiver_ids,
        receiverIds,
      } = req.body;

      if (!senderId) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      if (!title || !description) {
        ApiResponse.error(res, 'Title and description are required', 400);
        return;
      }

      const normalizedMode = ['single', 'multiple', 'broadcast'].includes(assignmentMode)
        ? assignmentMode
        : 'single';
      const normalizedPriority = ['low', 'medium', 'high', 'urgent'].includes(priority)
        ? priority
        : 'medium';

      const requestedReceiverIds = Array.from(
        new Set(
          [
            ...(Array.isArray(receiver_ids) ? receiver_ids : []),
            ...(Array.isArray(receiverIds) ? receiverIds : []),
            receiver_id,
            receiverId,
          ]
            .map((value) => value?.toString().trim())
            .filter((value): value is string => !!value),
        ),
      );

      const { data: sender, error: senderError } = await supabaseAdmin
        .from('users')
        .select('id, full_name, registration_type, district, mini_cluster, vibhag_id, superior_id')
        .eq('id', senderId)
        .single();

      if (senderError || !sender) {
        ApiResponse.error(res, 'Sender not found', 404);
        return;
      }

      const assignableUsers = await TaskController.getAssignableUsers(sender as SenderRecord);
      const assignableIds = new Set(assignableUsers.map((user) => user.id));

      let selectedRecipients =
        normalizedMode === 'broadcast'
          ? assignableUsers
          : assignableUsers.filter((user) => requestedReceiverIds.includes(user.id));

      if (normalizedMode === 'single' && selectedRecipients.length > 1) {
        ApiResponse.error(res, 'Single assignment can only target one recipient', 400);
        return;
      }

      if (requestedReceiverIds.some((id) => !assignableIds.has(id))) {
        ApiResponse.error(res, 'One or more selected recipients are not allowed for this sender', 403);
        return;
      }

      if (selectedRecipients.length === 0) {
        ApiResponse.error(res, 'No valid recipients found for this task', 400);
        return;
      }

      const { data: createdTask, error: taskError } = await supabaseAdmin
        .from('task_assignments')
        .insert({
          title: title.toString().trim(),
          description: description.toString().trim(),
          created_by: sender.id,
          sender_role: sender.registration_type,
          assignment_mode: normalizedMode,
          priority: normalizedPriority,
          due_date: dueDate || null,
          status: 'active',
          recipient_count: selectedRecipients.length,
        })
        .select('*')
        .single();

      if (taskError || !createdTask) {
        throw taskError || new Error('Failed to create task');
      }

      const recipientRows = selectedRecipients.map((recipient) => ({
        task_id: createdTask.id,
        recipient_user_id: recipient.id,
        recipient_role: recipient.registration_type,
        recipient_status: 'pending',
      }));

      const { error: recipientError } = await supabaseAdmin
        .from('task_assignment_recipients')
        .insert(recipientRows);

      if (recipientError) {
        throw recipientError;
      }

      const hierarchyRows = selectedRecipients.map((recipient) => ({
        sender_id: sender.id,
        receiver_id: recipient.id,
        subject: `Task: ${title.toString().trim()}`,
        body: description.toString().trim(),
        // hierarchy_messages has a DB check constraint for allowed message_type values
        // so task notifications ride on the standard message channel and are identified
        // by their subject prefix when read back for the app bell/message center.
        message_type: 'message',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }));

      const { error: hierarchyError } = await supabaseAdmin
        .from('hierarchy_messages')
        .insert(hierarchyRows);

      if (hierarchyError) {
        throw hierarchyError;
      }

      const notificationRows = selectedRecipients.map((recipient) => ({
        user_id: recipient.id,
        title: `Task: ${title.toString().trim()}`,
        body: description.toString().trim(),
        type: 'task_assigned',
        data: {
          task_id: createdTask.id,
          sender_id: sender.id,
          sender_name: sender.full_name,
          sender_role: sender.registration_type,
          assignment_mode: normalizedMode,
          priority: normalizedPriority,
        },
      }));

      const { error: notificationError } = await supabaseAdmin
        .from('user_notifications')
        .insert(notificationRows);

      if (notificationError) {
        logger.warn('Task created but notification insert failed', notificationError);
      }

      const { pushSuccessCount, pushFailureCount } = await TaskController.sendPushToUsers(
        selectedRecipients.map((recipient) => recipient.id),
        {
          title: `Task: ${title.toString().trim()}`,
          body: description.toString().trim(),
          data: {
            type: 'task_assigned',
            task_id: createdTask.id,
            sender_id: sender.id,
            sender_name: sender.full_name || '',
            sender_role: sender.registration_type || '',
          },
        },
      );

      ApiResponse.success(
        res,
        {
          task: createdTask,
          recipientCount: selectedRecipients.length,
          recipients: selectedRecipients,
          pushSuccessCount,
          pushFailureCount,
        },
        'Task created successfully',
        201,
      );
    } catch (error: any) {
      logger.error('❌ Create task error:', error);
      ApiResponse.error(res, error.message || 'Failed to create task', 500);
    }
  }

  static async getMyTasks(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as any;
      const userId = authReq.user?.userId as string | undefined;

      if (!userId) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { data, error } = await supabaseAdmin
        .from('task_assignment_recipients')
        .select(`
          id,
          recipient_status,
          read_at,
          accepted_at,
          completed_at,
          remarks,
          created_at,
          updated_at,
          task:task_assignments (
            id,
            title,
            description,
            created_by,
            sender_role,
            assignment_mode,
            priority,
            due_date,
            status,
            recipient_count,
            created_at,
            updated_at
          )
        `)
        .eq('recipient_user_id', userId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      ApiResponse.success(res, data || [], 'Tasks fetched successfully');
    } catch (error: any) {
      logger.error('❌ Get my tasks error:', error);
      ApiResponse.error(res, error.message || 'Failed to fetch tasks', 500);
    }
  }

  static async getCreatedTasks(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as any;
      const userId = authReq.user?.userId as string | undefined;

      if (!userId) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { data, error } = await supabaseAdmin
        .from('task_assignments')
        .select(`
          id,
          title,
          description,
          sender_role,
          assignment_mode,
          priority,
          due_date,
          status,
          recipient_count,
          created_at,
          updated_at,
          recipients:task_assignment_recipients (
            id,
            recipient_user_id,
            recipient_role,
            recipient_status,
            read_at,
            accepted_at,
            completed_at,
            remarks
          )
        `)
        .eq('created_by', userId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      if (error) throw error;

      ApiResponse.success(res, data || [], 'Created tasks fetched successfully');
    } catch (error: any) {
      logger.error('❌ Get created tasks error:', error);
      ApiResponse.error(res, error.message || 'Failed to fetch created tasks', 500);
    }
  }

  static async updateMyTaskStatus(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as any;
      const userId = authReq.user?.userId as string | undefined;
      const { recipientId } = req.params;
      const { status, remarks } = req.body;

      if (!userId) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      if (!['pending', 'accepted', 'in_progress', 'completed', 'rejected', 'cancelled'].includes(status)) {
        ApiResponse.error(res, 'Invalid task status', 400);
        return;
      }

      const payload: Record<string, unknown> = {
        recipient_status: status,
        remarks: remarks ?? null,
      };

      if (status === 'accepted') {
        payload.accepted_at = new Date().toISOString();
      }

      if (status === 'completed') {
        payload.completed_at = new Date().toISOString();
      }

      const { data, error } = await supabaseAdmin
        .from('task_assignment_recipients')
        .update(payload)
        .eq('id', recipientId)
        .eq('recipient_user_id', userId)
        .select('*')
        .single();

      if (error || !data) {
        ApiResponse.error(res, 'Task recipient record not found', 404);
        return;
      }

      ApiResponse.success(res, data, 'Task status updated successfully');
    } catch (error: any) {
      logger.error('❌ Update task status error:', error);
      ApiResponse.error(res, error.message || 'Failed to update task status', 500);
    }
  }
}
