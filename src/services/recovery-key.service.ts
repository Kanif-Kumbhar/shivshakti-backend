import crypto from 'crypto';
import supabase from '../config/supabase.config';
import { logger } from '../utils/logger.util';

export class RecoveryKeyService {
  static encryptRecoveryKey(
    recoveryKey: string,
    userId: string
  ): {
    encrypted: string;
    salt: string;
  } {
    // Generate unique salt for this user
    const salt = crypto.randomBytes(16).toString('hex');

    // Derive encryption key from server secret + user salt
    const key = crypto.pbkdf2Sync(
      process.env.RECOVERY_KEY_SECRET as string,
      salt + userId,
      100000,
      32,
      'sha256'
    );

    // Encrypt recovery key
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);

    let encrypted = cipher.update(recoveryKey, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    // Store IV + encrypted data
    const result = iv.toString('hex') + ':' + encrypted;

    return { encrypted: result, salt };
  }

  // Decrypt recovery key
  static decryptRecoveryKey(encryptedData: string, salt: string, userId: string): string {
    const [ivHex, encrypted] = encryptedData.split(':');

    // Derive same key
    const key = crypto.pbkdf2Sync(
      process.env.RECOVERY_KEY_SECRET as string,
      salt + userId,
      100000,
      32,
      'sha256'
    );

    const iv = Buffer.from(ivHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);

    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  }

  // Save encrypted recovery key to database
  static async saveRecoveryKey(userId: string, recoveryKey: string): Promise<void> {
    try {
      const { encrypted, salt } = this.encryptRecoveryKey(recoveryKey, userId);

      const { error } = await supabase
        .from('users')
        .update({
          encrypted_recovery_key: encrypted,
          recovery_key_salt: salt,
        })
        .eq('id', userId);

      if (error) throw error;

      logger.info('Recovery key saved', { userId });
    } catch (error) {
      logger.error('Failed to save recovery key', error);
      throw error;
    }
  }

  // Retrieve and decrypt recovery key (after OTP verification)
  static async getRecoveryKey(userId: string): Promise<string | null> {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('encrypted_recovery_key, recovery_key_salt')
        .eq('id', userId)
        .single();

      if (error || !data?.encrypted_recovery_key) return null;

      return this.decryptRecoveryKey(data.encrypted_recovery_key, data.recovery_key_salt, userId);
    } catch (error) {
      logger.error('Failed to get recovery key', error);
      return null;
    }
  }
}