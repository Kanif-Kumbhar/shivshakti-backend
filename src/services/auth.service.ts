import { IVerifyOTPRequest, IAuthResponse } from '../types/auth.types';
import { FirebaseService } from './firebase.service';
import { UserService } from './user.service';
import { JWTUtil } from '../utils/jwt.util';
import { logger } from '../utils/logger.util';

export class AuthService {
  static async verifyOTPAndAuthenticate(request: IVerifyOTPRequest): Promise<IAuthResponse> {
    try {
      // Verify Firebase token
      const firebaseUid = await FirebaseService.verifyIdToken(request.idToken, request.phone);

      // Check if user exists
      let user = await UserService.findByPhone(request.phone);

      if (!user) {
        // New user - require registration data
        if (!request.userData) {
          throw new Error('Registration data required for new user');
        }

        // Create new user
        user = await UserService.create({
          firebaseUid,
          phone: request.phone,
          registrationType: request.userData.registrationType,
          district: request.userData.district,
          village: request.userData.village,
          fullName: request.userData.fullName,
          address: request.userData.address,
          email: request.userData.email,
          aadhaarUrl: request.userData.aadhaarUrl,
          panUrl: request.userData.panUrl,
          photoUrl: request.userData.photoUrl,
          agreementAccepted: request.userData.agreementAccepted,
        });
      }

      // Update last login
      await UserService.updateLastLogin(user.id);

      // Generate tokens
      const accessToken = JWTUtil.generateAccessToken(user.id, user.phone);
      const refreshToken = JWTUtil.generateRefreshToken(user.id);

      logger.info('User authenticated successfully', { userId: user.id });

      return {
        success: true,
        user: UserService.toUserResponse(user),
        accessToken,
        refreshToken,
      };
    } catch (error) {
      logger.error('Authentication failed', error);
      throw error;
    }
  }

  static async saveAgreement(userId: string): Promise<void> {
    await UserService.updateAgreement(userId);
  }
}
