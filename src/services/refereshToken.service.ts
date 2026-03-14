import { supabase, supabaseAdmin } from '../config/supabase.config';
import crypto from 'crypto';
import { logger } from '../utils/logger.util';

export class RefreshTokenService {
  static async createRefreshToken(
    userId: string,
    deviceId: string,
    expiresAt: Date,
    metadata?: { ipAddress?: string; userAgent?: string; deviceName?: string }
  ): Promise<string> {
    try {
      // Generate secure random token
      const token = crypto.randomBytes(64).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

      const { error } = await supabaseAdmin.from('refresh_tokens').insert([
        {
          user_id: userId,
          token_hash: tokenHash,
          device_id: deviceId,
          device_name: metadata?.deviceName,
          ip_address: metadata?.ipAddress,
          user_agent: metadata?.userAgent,
          expires_at: expiresAt.toISOString(),
        },
      ]);

      if (error) throw error;

      logger.info('Refresh token created', { userId, deviceId });
      return token;
    } catch (error) {
      logger.error('Failed to create refresh token', error);
      throw error;
    }
  }

  static async verifyRefreshToken(token: string): Promise<string | null> {
    try {
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

      const { data, error } = await supabase
        .from('refresh_tokens')
        .select('user_id')
        .eq('token_hash', tokenHash)
        .eq('revoked', false)
        .gte('expires_at', new Date().toISOString())
        .single();

      if (error || !data) return null;

      return data.user_id;
    } catch (error) {
      logger.error('Failed to verify refresh token', error);
      return null;
    }
  }

  static async revokeRefreshToken(token: string): Promise<void> {
    try {
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

      const { error } = await supabase
        .from('refresh_tokens')
        .update({ revoked: true, revoked_at: new Date().toISOString() })
        .eq('token_hash', tokenHash);

      if (error) throw error;
      logger.info('Refresh token revoked');
    } catch (error) {
      logger.error('Failed to revoke refresh token', error);
      throw error;
    }
  }

  static async revokeAllUserTokens(userId: string, exceptToken?: string): Promise<void> {
    try {
      let query = supabase
        .from('refresh_tokens')
        .update({ revoked: true, revoked_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('revoked', false);

      if (exceptToken) {
        const tokenHash = crypto.createHash('sha256').update(exceptToken).digest('hex');
        query = query.neq('token_hash', tokenHash);
      }

      const { error } = await query;
      if (error) throw error;
      logger.info('All user tokens revoked', { userId });
    } catch (error) {
      logger.error('Failed to revoke user tokens', error);
      throw error;
    }
  }
}