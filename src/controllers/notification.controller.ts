import { Request, Response } from 'express';
import admin from '../config/firebase.config';
import { logger } from '../utils/logger.util';
import supabase from '../config/supabase.config';

export class NotificationController {
  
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
}
