import { auth } from '../config/firebase.config';
import { CONFIG } from '../config/constants';
import { logger } from '../utils/logger.util';

export class FirebaseService {
  static async verifyIdToken(idToken: string, phone: string): Promise<string> {
    try {
      // Handle test credentials
      if (phone === CONFIG.TEST_PHONE && idToken === 'test_id_token') {
        logger.info('Using test credentials', { phone });
        return `test_firebase_uid_${Date.now()}`;
      }

      // Verify Firebase ID token
      const decodedToken = await auth.verifyIdToken(idToken);
      logger.info('Firebase token verified', { uid: decodedToken.uid });
      return decodedToken.uid;
    } catch (error) {
      logger.error('Firebase token verification failed', error);
      throw new Error('Invalid Firebase token');
    }
  }

  static async getUserByUid(uid: string): Promise<unknown> {
    try {
      return await auth.getUser(uid);
    } catch (error) {
      logger.error('Failed to get Firebase user', { uid, error });
      throw error;
    }
  }
}
