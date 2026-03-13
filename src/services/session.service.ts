import { supabase, supabaseAdmin } from '../config/supabase.config';
import { logger } from '../utils/logger.util';

export interface ISession {
  userId: string;
  deviceId: string;
  deviceName?: string;
  ipAddress?: string;
  userAgent?: string;
  expiresAt: Date;
}

export class SessionService {
  static async createSession(session: ISession): Promise<void> {
    try {
      const { error } = await supabaseAdmin.from('user_sessions').upsert([
        {
          user_id: session.userId,
          device_id: session.deviceId,
          device_name: session.deviceName,
          ip_address: session.ipAddress,
          user_agent: session.userAgent,
          expires_at: session.expiresAt.toISOString(),
          last_activity_at: new Date().toISOString(),
        },
      ]);

      if (error) throw error;
      logger.info('Session created', { userId: session.userId });
    } catch (error) {
      logger.error('Failed to create session', error);
      throw error;
    }
  }

  static async updateLastActivity(userId: string, deviceId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('user_sessions')
        .update({ last_activity_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('device_id', deviceId);

      if (error) throw error;
    } catch (error) {
      logger.error('Failed to update session activity', error);
    }
  }

  static async getUserSessions(userId: string): Promise<unknown[]> {
    try {
      const { data, error } = await supabase
        .from('user_sessions')
        .select('*')
        .eq('user_id', userId)
        .gte('expires_at', new Date().toISOString())
        .order('last_activity_at', { ascending: false });

      if (error) throw error;
      return data || [];
    } catch (error) {
      logger.error('Failed to get user sessions', error);
      return [];
    }
  }

  static async revokeSession(userId: string, deviceId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('user_sessions')
        .delete()
        .eq('user_id', userId)
        .eq('device_id', deviceId);

      if (error) throw error;
      logger.info('Session revoked', { userId, deviceId });
    } catch (error) {
      logger.error('Failed to revoke session', error);
      throw error;
    }
  }

  static async revokeAllSessions(userId: string, exceptDeviceId?: string): Promise<void> {
    try {
      let query = supabaseAdmin.from('user_sessions').delete().eq('user_id', userId);

      if (exceptDeviceId) {
        query = query.neq('device_id', exceptDeviceId);
      }

      const { error } = await query;
      if (error) throw error;
      logger.info('All sessions revoked', { userId });
    } catch (error) {
      logger.error('Failed to revoke all sessions', error);
      throw error;
    }
  }
}