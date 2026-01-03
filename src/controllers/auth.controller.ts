import { Request, Response } from 'express';
import admin from '../config/firebase.config';
import { supabase } from '../config/supabase.config';
import { JWTUtil } from '../utils/jwt.util';
import { RegistrationType } from '../types/user.types';

export class AuthController {
  // Helper: Handle errors
  private static handleError(error: any, res: Response) {
    console.error('Error:', error);

    const statusCode = error.statusCode || 500;
    const message = error.message || 'Internal server error';

    res.status(statusCode).json({
      success: false,
      message,
      error: process.env.NODE_ENV === 'development' ? error : undefined,
    });
  }

  // Send OTP (Firebase handles this on client side)
  static async sendOTP(req: Request, res: Response) {
    try {
      const { phone } = req.body;

      console.log('📨 OTP request for:', phone);

      res.json({
        success: true,
        message: 'OTP will be sent via Firebase',
      });
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }

  // 🆕 Verify Firebase Token Only (DON'T save to DB)
  static async verifyFirebaseTokenOnly(req: Request, res: Response) {
    try {
      const { phone, id_token } = req.body;

      console.log('🔐 Verifying Firebase token for:', phone);

      // Verify Firebase ID token
      const decodedToken = await admin.auth().verifyIdToken(id_token);
      const firebaseUid = decodedToken.uid;

      console.log('✅ Token verified. Firebase UID:', firebaseUid);

      res.json({
        success: true,
        message: 'Token verified successfully',
        data: {
          firebase_uid: firebaseUid,
        },
      });
    } catch (error) {
      console.error('❌ Token verification error:', error);
      AuthController.handleError(error, res);
    }
  }

  // 🆕 Check if Leader phone already exists
  static async checkLeaderPhone(req: Request, res: Response) {
    try {
      const { phone } = req.body;

      console.log('📞 Checking Leader phone:', phone);

      // Check if phone exists in users table with registration_type = 'leader'
      const { data: existingUser, error } = await supabase
        .from('users')
        .select('id, phone, registration_type')
        .eq('phone', phone)
        .eq('registration_type', 'leader')
        .is('deleted_at', null)
        .single();

      if (error && error.code !== 'PGRST116') {
        throw error;
      }

      const exists = !!existingUser;

      console.log(exists ? '❌ Leader phone exists' : '✅ Leader phone available');

      res.json({
        success: true,
        data: {
          exists,
          message: exists
            ? 'Phone number already registered as Leader'
            : 'Phone number is available',
        },
      });
    } catch (error) {
      console.error('❌ Check Leader phone error:', error);
      AuthController.handleError(error, res);
    }
  }

  // 🆕 Check if Sabhasadh exists in other app
  static async checkSabhasadhPhone(req: Request, res: Response) {
    try {
      const { phone } = req.body;

      console.log('📞 Checking Sabhasadh phone:', phone);

      // Check if already registered in THIS app
      const { data: existingUser, error: checkError } = await supabase
        .from('users')
        .select('id, phone, registration_type')
        .eq('phone', phone)
        .eq('registration_type', 'sabhasadh')
        .is('deleted_at', null)
        .single();

      if (checkError && checkError.code !== 'PGRST116') {
        throw checkError;
      }

      if (existingUser) {
        console.log('❌ Sabhasadh already registered in this app');
        return res.json({
          success: true,
          data: {
            exists: false,
            already_registered: true,
            message: 'This phone is already registered as Sabhasadh',
          },
        });
      }

      // TODO: Replace with actual API call to other app
      // For now, returning mock data
      const existsInOtherApp = false;

      res.json({
        success: true,
        data: {
          exists: existsInOtherApp,
          already_registered: false,
          user_data: existsInOtherApp
            ? {
                full_name: 'John Doe',
                address: '123 Street',
              }
            : null,
        },
      });
    } catch (error) {
      console.error('❌ Check Sabhasadh phone error:', error);
      AuthController.handleError(error, res);
    }
  }

  // 🆕 Complete Registration (Save everything to DB) - WITH JWT TOKENS
  static async completeRegistration(req: Request, res: Response) {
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
      console.log('Registration Type:', user_data?.registration_type);

      // Extract data from user_data object
      const {
        registration_type,
        full_name,
        address,
        district,
        village,
        aadhaar_url,
        pan_url,
        photo_url,
      } = user_data;

      // Validate required fields
      if (!registration_type || !full_name || !phone) {
        throw new Error('Missing required fields: registration_type, full_name, or phone');
      }

      // Check if user already exists
      const { data: existingUser } = await supabase
        .from('users')
        .select('id')
        .eq('phone', phone)
        .eq('registration_type', registration_type)
        .is('deleted_at', null)
        .single();

      if (existingUser) {
        console.log('❌ User already exists');
        return res.status(409).json({
          success: false,
          error: 'User already registered with this phone number',
        });
      }

      console.log('➕ Creating new user...');

      // Insert into database
      const { data: newUser, error: insertError } = await supabase
        .from('users')
        .insert({
          firebase_uid,
          phone,
          registration_type,
          full_name,
          address: address || null,
          district: district || null,
          village: village || null,
          aadhaar_url: aadhaar_url || null,
          pan_url: pan_url || null,
          photo_url: photo_url || null,
          pin_hash,
          encrypted_recovery_key,
          recovery_key_salt,
          agreement_accepted: agreement_accepted || true,
          agreement_accepted_at: new Date().toISOString(),
          is_verified: false,
          verification_status: 'pending',
          is_active: true,
        })
        .select()
        .single();

      if (insertError) {
        console.error('❌ Insert error:', insertError);
        throw new Error(`Registration failed: ${insertError.message}`);
      }

      console.log('✅ User created successfully:', newUser.id);

      // 🔑 Generate JWT tokens
      const accessToken = JWTUtil.generateAccessToken(newUser.id, newUser.phone);
      const refreshToken = JWTUtil.generateRefreshToken(newUser.id);

      console.log('🔑 JWT tokens generated');

      // Save refresh token to database
      await supabase.from('users').update({ refresh_token: refreshToken }).eq('id', newUser.id);

      // ✅ Return user data WITH tokens
      res.status(201).json({
        success: true,
        message: 'Registration completed successfully',
        userId: newUser.id,
        phone: newUser.phone,
        data: {
          user_id: newUser.id,
          firebase_uid: newUser.firebase_uid,
          phone: newUser.phone,
          full_name: newUser.full_name,
          registration_type: newUser.registration_type,
          // ⚠️ CRITICAL: Include tokens
          access_token: accessToken,
          refresh_token: refreshToken,
        },
      });
    } catch (error: any) {
      console.error('❌ Registration error:', error);
      AuthController.handleError(error, res);
    }
  }

  // 🆕 NEW: Login with PIN
  static async loginWithPin(req: Request, res: Response) {
    try {
      const { phone, pin_hash } = req.body;

      console.log('🔐 Login attempt for:', phone);

      // Find user by phone
      const { data: user, error } = await supabase
        .from('users')
        .select('*')
        .eq('phone', phone)
        .is('deleted_at', null)
        .single();

      if (error || !user) {
        console.log('❌ User not found:', phone);
        return res.status(404).json({
          success: false,
          error: 'User not found. Please register first.',
        });
      }

      // Verify PIN hash
      if (user.pin_hash !== pin_hash) {
        console.log('❌ Invalid PIN for:', phone);
        return res.status(401).json({
          success: false,
          error: 'Invalid PIN',
        });
      }

      console.log('✅ PIN verified for:', phone);

      // Generate JWT tokens
      const accessToken = JWTUtil.generateAccessToken(user.id, user.phone);
      const refreshToken = JWTUtil.generateRefreshToken(user.id);

      console.log('🔑 Login tokens generated');

      // Update last login and save refresh token
      await supabase
        .from('users')
        .update({
          last_login_at: new Date().toISOString(),
          refresh_token: refreshToken,
        })
        .eq('id', user.id);

      // Return user data with tokens
      res.status(200).json({
        success: true,
        message: 'Login successful',
        data: {
          user_id: user.id,
          phone: user.phone,
          full_name: user.full_name,
          registration_type: user.registration_type,
          firebase_uid: user.firebase_uid,
          photo_url: user.photo_url,
          // ⚠️ CRITICAL: Include tokens
          access_token: accessToken,
          refresh_token: refreshToken,
        },
      });
    } catch (error: any) {
      console.error('❌ Login error:', error);
      AuthController.handleError(error, res);
    }
  }

  // Legacy: Verify OTP (kept for backward compatibility)
  static async verifyOTP(req: Request, res: Response) {
    try {
      const { phone, idToken } = req.body;

      console.log('🔐 Verifying OTP for:', phone);

      const decodedToken = await admin.auth().verifyIdToken(idToken);
      const firebaseUid = decodedToken.uid;

      console.log('✅ Firebase UID:', firebaseUid);

      // Check if user exists
      const { data: existingUser } = await supabase
        .from('users')
        .select('*')
        .eq('firebase_uid', firebaseUid)
        .is('deleted_at', null)
        .single();

      if (existingUser) {
        console.log('✅ Existing user found');

        // Generate tokens for existing user
        const accessToken = JWTUtil.generateAccessToken(existingUser.id, existingUser.phone);
        const refreshToken = JWTUtil.generateRefreshToken(existingUser.id);

        // Update last login
        await supabase
          .from('users')
          .update({
            last_login_at: new Date().toISOString(),
            refresh_token: refreshToken,
          })
          .eq('id', existingUser.id);

        return res.json({
          success: true,
          message: 'Login successful',
          data: {
            user: existingUser,
            isNewUser: false,
            access_token: accessToken,
            refresh_token: refreshToken,
          },
        });
      }

      console.log('➕ New user - registration needed');

      res.json({
        success: true,
        message: 'OTP verified - proceed with registration',
        data: {
          firebase_uid: firebaseUid,
          isNewUser: true,
        },
      });
    } catch (error) {
      console.error('❌ OTP verification error:', error);
      AuthController.handleError(error, res);
    }
  }

  // Save agreement
  static async saveAgreement(req: Request, res: Response) {
    try {
      const userId = (req as any).user.userId;

      console.log('📝 Saving agreement for user:', userId);

      const { error } = await supabase
        .from('users')
        .update({
          agreement_accepted: true,
          agreement_accepted_at: new Date().toISOString(),
        })
        .eq('id', userId);

      if (error) throw error;

      res.json({
        success: true,
        message: 'Agreement saved successfully',
      });
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }

  // Save recovery key
  static async saveRecoveryKey(req: Request, res: Response) {
    try {
      const userId = (req as any).user.userId;
      const { recoveryKey } = req.body;

      console.log('🔐 Saving recovery key for user:', userId);

      const { error } = await supabase
        .from('users')
        .update({
          encrypted_recovery_key: recoveryKey,
        })
        .eq('id', userId);

      if (error) throw error;

      res.json({
        success: true,
        message: 'Recovery key saved successfully',
      });
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }

  static async verifySession(req: Request, res: Response) {
    try {
      const { user_id, refresh_token } = req.body;

      console.log('🔍 Verifying session for user:', user_id);

      // Get user and check refresh token
      const { data: user, error } = await supabase
        .from('users')
        .select('refresh_token, refresh_token_expires_at, is_active, deleted_at')
        .eq('id', user_id)
        .is('deleted_at', null)
        .single();

      if (error || !user) {
        console.log('❌ User not found');
        return res.json({
          success: false,
          message: 'Session invalid',
        });
      }

      // Check if user is active
      if (!user.is_active) {
        console.log('❌ User inactive');
        return res.json({
          success: false,
          message: 'Account inactive',
        });
      }

      // Check if refresh token matches
      if (user.refresh_token !== refresh_token) {
        console.log('❌ Token mismatch');
        return res.json({
          success: false,
          message: 'Invalid token',
        });
      }

      // Check if token expired
      const expiresAt = new Date(user.refresh_token_expires_at);
      if (new Date() > expiresAt) {
        console.log('❌ Token expired');
        return res.json({
          success: false,
          message: 'Session expired',
        });
      }

      console.log('✅ Session valid');

      res.json({
        success: true,
        message: 'Session valid',
      });
    } catch (error: any) {
      console.error('❌ Session verification error:', error);
      AuthController.handleError(error, res);
    }
  }

  static async checkUserPhone(req: Request, res: Response): Promise<void> {
    try {
      const { phone } = req.body;

      console.log(`🔍 Checking phone: ${phone}`);

      // Check if user exists using Supabase
      const { data: user, error } = await supabase
        .from('users')
        .select('id, is_verified, is_active, created_at, registration_type')
        .eq('phone', phone)
        .is('deleted_at', null)
        .single();

      // Handle not found case (PGRST116 is Supabase's "no rows" error)
      if (error && error.code === 'PGRST116') {
        console.log(`❌ Phone not found: ${phone}`);
        res.json({
          success: true,
          exists: false,
          isVerified: false,
          message: 'Phone number not registered',
        });
        return;
      }

      // Handle other errors
      if (error) {
        console.error(`❌ Database error:`, error);
        res.status(500).json({
          success: false,
          message: 'Database error',
          error: process.env.NODE_ENV === 'development' ? error : undefined,
        });
        return;
      }

      // User exists but not verified
      if (!user.is_verified) {
        console.log(`⚠️ Phone not verified: ${phone}`);
        res.json({
          success: true,
          exists: true,
          isVerified: false,
          message: 'Phone number not verified. Please complete registration first.',
        });
        return;
      }

      // User exists but inactive
      if (!user.is_active) {
        console.log(`⚠️ User inactive: ${phone}`);
        res.json({
          success: true,
          exists: true,
          isVerified: true,
          isActive: false,
          message: 'Account is inactive. Please contact support.',
        });
        return;
      }

      // All checks passed
      console.log(`✅ Phone verified and active: ${phone}`);
      res.json({
        success: true,
        exists: true,
        isVerified: true,
        isActive: true,
        message: 'Phone number is valid',
      });
    } catch (error: any) {
      console.error('❌ Error checking phone:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      });
    }
  }

  // Recover passkey
  static async recoverPasskey(req: Request, res: Response) {
    try {
      const { phone, idToken } = req.body;

      console.log('🔓 Recovering passkey for:', phone);

      // Verify Firebase token
      const decodedToken = await admin.auth().verifyIdToken(idToken);
      const firebaseUid = decodedToken.uid;

      // Get user's recovery key
      const { data: user, error } = await supabase
        .from('users')
        .select('encrypted_recovery_key')
        .eq('firebase_uid', firebaseUid)
        .eq('phone', phone)
        .is('deleted_at', null)
        .single();

      if (error || !user) {
        throw new Error('User not found');
      }

      res.json({
        success: true,
        data: {
          recoveryKey: user.encrypted_recovery_key,
        },
      });
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }
}