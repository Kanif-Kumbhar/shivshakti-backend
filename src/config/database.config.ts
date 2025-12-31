import { supabase } from './supabase.config';
import { logger } from '../utils/logger.util';

export class DatabaseConfig {
  // Initialize database with schema
  static async initialize(): Promise<void> {
    try {
      // Test connection
      const { data, error } = await supabase.from('users').select('count').limit(1);

      if (error) throw error;

      logger.info('Database connection successful');
    } catch (error) {
      logger.error('Database connection failed', error);
      throw error;
    }
  }

  // Health check
  static async healthCheck(): Promise<boolean> {
    try {
      const { error } = await supabase.from('users').select('count').limit(1);
      return !error;
    } catch {
      return false;
    }
  }

  // Clean expired tokens (call this periodically)
  static async cleanExpiredTokens(): Promise<void> {
    try {
      const { error } = await supabase.rpc('clean_expired_refresh_tokens');
      if (error) throw error;
      logger.info('Expired tokens cleaned');
    } catch (error) {
      logger.error('Failed to clean expired tokens', error);
    }
  }

  // Clean expired sessions
  static async cleanExpiredSessions(): Promise<void> {
    try {
      const { error } = await supabase.rpc('clean_expired_sessions');
      if (error) throw error;
      logger.info('Expired sessions cleaned');
    } catch (error) {
      logger.error('Failed to clean expired sessions', error);
    }
  }

  // Get database statistics
  static async getStatistics(): Promise<unknown> {
    try {
      const { data, error } = await supabase.from('user_statistics').select('*');
      if (error) throw error;
      return data;
    } catch (error) {
      logger.error('Failed to get statistics', error);
      return null;
    }
  }
}