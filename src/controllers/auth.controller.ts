import { Request, Response } from 'express';
import { ApiResponse } from '../utils/apiResponse.util';
import { AuthService } from '../services/auth.service';
import { RecoveryKeyService } from '../services/recovery-key.service';
import { FirebaseService } from '../services/firebase.service';
import { UserService } from '../services/user.service';
import { ISendOTPRequest, IVerifyOTPRequest } from '../types/auth.types';
import { CONFIG } from '../config/constants';
import { supabase } from '../config/supabase.config';
import admin from '../config/firebase.config';
import jwt from 'jsonwebtoken';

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

  // 🆕 NEW: Check if Leader phone already exists (must be unique)
  static async checkLeaderPhone(req: Request, res: Response): Promise<void> {
    try {
      const { phone } = req.body;

      console.log('📞 Checking if Leader phone already exists:', phone);

      // Check if phone exists in main users table
      const { data: existingUser, error } = await supabase
        .from('users')
        .select('id, phone, registration_type')
        .eq('phone', phone)
        .single();

      if (error && error.code !== 'PGRST116') {
        throw error;
      }

      if (existingUser) {
        console.log('❌ Phone already registered');
        ApiResponse.success(res, {
          exists: true,
          message: 'Phone number already registered',
        });
        return;
      }

      console.log('✅ Phone available for registration');
      ApiResponse.success(res, {
        exists: false,
        message: 'Phone number available',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to check phone';
      ApiResponse.error(res, message, 500);
    }
  }

  // 🆕 NEW: Check if Sabhasadh exists in other app database
  static async checkSabhasadhPhone(req: Request, res: Response): Promise<void> {
    try {
      const { phone } = req.body;

      console.log('📞 Checking if Sabhasadh exists in other app:', phone);

      // Check in your other app's database table
      // Replace 'sabhasadh_users' with your actual table name
      const { data: existingUser, error } = await supabase
        .from('sabhasadh_users') // 👈 CHANGE THIS to your other app's table
        .select('*')
        .eq('phone', phone)
        .single();

      if (error && error.code !== 'PGRST116') {
        throw error;
      }

      if (existingUser) {
        console.log('✅ Sabhasadh found in other app');

        // Check if already registered in main app
        const { data: mainAppUser } = await supabase
          .from('users')
          .select('id')
          .eq('phone', phone)
          .single();

        if (mainAppUser) {
          ApiResponse.success(res, {
            exists: true,
            alreadyRegistered: true,
            message: 'Already registered in this app',
          });
          return;
        }

        ApiResponse.success(res, {
          exists: true,
          alreadyRegistered: false,
          userData: {
            full_name: existingUser.full_name,
            fullName: existingUser.full_name,
            address: existingUser.address,
            phone: existingUser.phone,
          },
        });
        return;
      }

      console.log('❌ Sabhasadh not found in other app');
      ApiResponse.success(res, {
        exists: false,
        message: 'Phone not found in organization database',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to check Sabhasadh';
      ApiResponse.error(res, message, 500);
    }
  }

  // 🆕 NEW: Verify Firebase Token Only (DON'T save to DB)
  static async verifyFirebaseTokenOnly(req: Request, res: Response): Promise<void> {
    try {
      const { phone, id_token } = req.body;

      console.log('🔐 Verifying Firebase ID token only...');
      console.log('Phone:', phone);

      // Verify Firebase ID token
      const decodedToken = await admin.auth().verifyIdToken(id_token);
      const firebaseUid = decodedToken.uid;

      console.log('✅ Firebase token verified');
      console.log('Firebase UID:', firebaseUid);

      // Return success WITHOUT saving to database
      ApiResponse.success(res, {
        firebase_uid: firebaseUid,
        firebaseUid: firebaseUid,
        message: 'OTP verified successfully',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid or expired OTP';
      console.error('❌ Firebase token verification error:', message);
      ApiResponse.error(res, message, 400);
    }
  }

  // 🆕 NEW: Complete Registration (Save ALL data to DB on agreement)
  static async completeRegistration(req: Request, res: Response): Promise<void> {
    try {
      const {
        phone,
        firebase_uid,
        user_data,
        pin_hash,
        encrypted_recovery_key,
        recovery_key_salt,
        agreement_accepted,
      } = req.body;

      console.log('💾 ========================================');
      console.log('💾 SAVING COMPLETE REGISTRATION TO DATABASE');
      console.log('💾 ========================================');
      console.log('Phone:', phone);
      console.log('Firebase UID:', firebase_uid);
      console.log('User Data:', user_data);

      // Validate required fields
      if (!phone || !firebase_uid || !user_data) {
        ApiResponse.error(res, 'Missing required fields', 400);
        return;
      }

      const registrationType = user_data.registration_type || user_data.registrationType;
      console.log('Registration Type:', registrationType);

      // 🔥 Check if phone already exists (for Leader - must be unique)
      if (registrationType === 'leader') {
        const { data: existingLeader } = await supabase
          .from('users')
          .select('id, phone')
          .eq('phone', phone)
          .single();

        if (existingLeader) {
          console.log('❌ Leader phone already exists');
          ApiResponse.error(res, 'Phone number already registered', 400);
          return;
        }
      }

      // Check if user exists
      const { data: existingUser, error: checkError } = await supabase
        .from('users')
        .select('id, phone, registration_type')
        .eq('phone', phone)
        .single();

      let userId: string;

      if (existingUser) {
        // Update existing user (for Sabhasadh or updating incomplete registration)
        console.log('📝 User exists, updating...');
        userId = existingUser.id;

        const { data: updatedUser, error: updateError } = await supabase
          .from('users')
          .update({
            firebase_uid,
            full_name: user_data.full_name || user_data.fullName,
            address: user_data.address,
            district: user_data.district,
            village: user_data.village,
            registration_type: registrationType,
            aadhaar_url: user_data.aadhaar_url || user_data.aadhaarUrl,
            pan_url: user_data.pan_url || user_data.panUrl,
            photo_url: user_data.photo_url || user_data.photoUrl,
            pin_hash,
            encrypted_recovery_key,
            recovery_key_salt,
            agreement_accepted,
            is_verified: true,
            updated_at: new Date().toISOString(),
          })
          .eq('id', userId)
          .select()
          .single();

        if (updateError) {
          console.error('Update error:', updateError);
          throw updateError;
        }

        console.log('✅ User updated successfully');
      } else {
        // Insert new user
        console.log('➕ Creating new user...');

        const { data: newUser, error: insertError } = await supabase
          .from('users')
          .insert({
            phone,
            firebase_uid,
            full_name: user_data.full_name || user_data.fullName,
            address: user_data.address,
            district: user_data.district,
            village: user_data.village,
            registration_type: registrationType,
            aadhaar_url: user_data.aadhaar_url || user_data.aadhaarUrl,
            pan_url: user_data.pan_url || user_data.panUrl,
            photo_url: user_data.photo_url || user_data.photoUrl,
            pin_hash,
            encrypted_recovery_key,
            recovery_key_salt,
            agreement_accepted,
            is_verified: true,
            created_at: new Date().toISOString(),
          })
          .select()
          .single();

        if (insertError) {
          console.error('Insert error:', insertError);
          throw insertError;
        }

        userId = newUser.id;
        console.log('✅ New user created successfully');
      }

      // Generate JWT tokens
      const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';
      const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'your-refresh-secret-key';

      const accessToken = jwt.sign({ userId, phone, firebaseUid: firebase_uid }, JWT_SECRET, {
        expiresIn: '7d',
      });

      const refreshToken = jwt.sign({ userId, phone }, JWT_REFRESH_SECRET, { expiresIn: '30d' });

      console.log('✅ ========================================');
      console.log('✅ REGISTRATION COMPLETE!');
      console.log('✅ ALL DATA SAVED TO DATABASE');
      console.log('✅ User ID:', userId);
      console.log('✅ ========================================');

      // Return success with tokens
      ApiResponse.success(
        res,
        {
          access_token: accessToken,
          accessToken: accessToken,
          refresh_token: refreshToken,
          refreshToken: refreshToken,
          user: {
            id: userId,
            user_id: userId,
            phone,
            full_name: user_data.full_name || user_data.fullName,
            registration_type: registrationType,
          },
        },
        'Registration completed successfully',
        201
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Registration failed';
      console.error('❌ Registration error:', message);
      ApiResponse.error(res, message, 500);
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