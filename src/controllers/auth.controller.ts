import { Request, Response } from 'express';
import { ApiResponse } from '../utils/apiResponse.util';
import { AuthService } from '../services/auth.service';
import { RecoveryKeyService } from '../services/recovery-key.service';
import { FirebaseService } from '../services/firebase.service';
import { UserService } from '../services/user.service';
import { ISendOTPRequest, IVerifyOTPRequest } from '../types/auth.types';
import { CONFIG } from '../config/constants';

// Extend Request interface inline
interface AuthRequest extends Request {
  user?: {
    userId: string;
    phone: string;
  };
}

export class AuthController {
  static async sendOTP(req: Request, res: Response): Promise<void> {
    try {
      const { phone }: ISendOTPRequest = req.body;

      // For test phone
      if (phone === CONFIG.TEST_PHONE) {
        ApiResponse.success(res, {
          sessionInfo: 'test_session_token',
          message: 'Test OTP: ' + CONFIG.TEST_OTP,
        });
        return;
      }

      // In production, Firebase handles OTP on client side
      ApiResponse.success(res, {
        message: 'OTP will be sent via Firebase on client',
      });
    } catch (error) {
      ApiResponse.error(res, 'Failed to send OTP', 500);
    }
  }

  static async verifyOTP(req: Request, res: Response): Promise<void> {
    try {
      const request: IVerifyOTPRequest = req.body;
      const result = await AuthService.verifyOTPAndAuthenticate(request);
      ApiResponse.success(res, result, 'Authentication successful');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Authentication failed';
      ApiResponse.error(res, message, 401);
    }
  }

  static async saveAgreement(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      await AuthService.saveAgreement(authReq.user.userId);
      ApiResponse.success(res, null, 'Agreement accepted successfully');
    } catch (error) {
      ApiResponse.error(res, 'Failed to save agreement', 500);
    }
  }

  static async saveRecoveryKey(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { recoveryKey } = req.body;

      if (!recoveryKey || recoveryKey.length < 12) {
        ApiResponse.error(res, 'Invalid recovery key', 400);
        return;
      }

      await RecoveryKeyService.saveRecoveryKey(authReq.user.userId, recoveryKey);
      ApiResponse.success(res, null, 'Recovery key saved successfully');
    } catch (error) {
      ApiResponse.error(res, 'Failed to save recovery key', 500);
    }
  }

  static async recoverPasskey(req: Request, res: Response): Promise<void> {
    try {
      const { phone, idToken } = req.body;

      // Verify Firebase OTP
      await FirebaseService.verifyIdToken(idToken, phone);

      // Get user
      const user = await UserService.findByPhone(phone);
      if (!user) {
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      // Retrieve encrypted recovery key
      const recoveryKey = await RecoveryKeyService.getRecoveryKey(user.id);

      if (!recoveryKey) {
        ApiResponse.error(res, 'No recovery key found', 404);
        return;
      }

      ApiResponse.success(res, { recoveryKey }, 'Recovery key retrieved');
    } catch (error) {
      ApiResponse.error(res, 'Failed to recover passkey', 500);
    }
  }
}
