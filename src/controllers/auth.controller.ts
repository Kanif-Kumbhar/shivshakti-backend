import { Request, Response } from 'express';
import admin from '../config/firebase.config';
import { supabase } from '../config/supabase.config';
import { JWTUtil } from '../utils/jwt.util';
import * as crypto from 'crypto';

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

      res.json({
        success: true,
        message: 'OTP will be sent via Firebase',
      });
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }

  // Verify Firebase Token Only (DON'T save to DB)
  static async verifyFirebaseTokenOnly(req: Request, res: Response) {
    try {
      const { phone, id_token } = req.body;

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

  // Check if Leader phone already exists
  static async checkLeaderPhone(req: Request, res: Response) {
    try {
      const { phone } = req.body;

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

  // Check if Sabhasadh exists in other app
  static async checkSabhasadhPhone(req: Request, res: Response) {
    try {
      const { phone } = req.body;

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

  // 🆕 Register Leader with Vibhag Creation
  static async registerLeader(req: Request, res: Response): Promise<void> {
    try {
      console.log('📥 Register Leader request:', req.body);

      const {
        firebase_uid,
        full_name,
        phone,
        district,
        village, // This becomes vibhag_name
        dob,
        gender,
        address,
        aadhaar_url,
        pan_url,
        photo_url,
        pin_hash,
        encrypted_recovery_key,
        recovery_key_salt,
        agreement_accepted,
      } = req.body;

      // Check if phone already exists
      const { data: existingUser } = await supabase
        .from('users')
        .select('id')
        .eq('phone', phone)
        .is('deleted_at', null)
        .single();

      if (existingUser) {
        res.status(400).json({
          success: false,
          error: 'Phone number already registered',
        });
        return;
      }

      // Check if Vibhag already exists
      const { data: existingVibhag } = await supabase
        .from('vibhags')
        .select('id, vibhag_name')
        .eq('district', district)
        .eq('vibhag_name', village)
        .is('deleted_at', null)
        .single();

      if (existingVibhag) {
        res.status(400).json({
          success: false,
          error: `Vibhag "${village}" already exists in ${district}. Please choose a different name.`,
        });
        return;
      }

      // Start transaction: Create user + Create vibhag

      // 1. Create User
      const { data: newUser, error: userError } = await supabase
        .from('users')
        .insert({
          firebase_uid,
          full_name,
          phone,
          registration_type: 'leader',
          district,
          village,
          dob,
          gender,
          address,
          aadhaar_url,
          pan_url,
          photo_url,
          pin_hash,
          encrypted_recovery_key,
          recovery_key_salt,
          agreement_accepted,
          agreement_accepted_at: agreement_accepted ? new Date().toISOString() : null,
          is_active: true,
          is_verified: false,
          verification_status: 'pending',
        })
        .select()
        .single();

      if (userError || !newUser) {
        console.error('❌ User creation error:', userError);
        res.status(500).json({
          success: false,
          error: 'Failed to create user account',
        });
        return;
      }

      console.log('✅ User created:', newUser.id);

      // 2. Create Vibhag
      const { data: newVibhag, error: vibhagError } = await supabase
        .from('vibhags')
        .insert({
          vibhag_name: village,
          district,
          leader_id: newUser.id,
          is_active: true,
          verification_status: 'pending',
          total_members: 1, // Leader counts as first member
        })
        .select()
        .single();

      if (vibhagError || !newVibhag) {
        console.error('❌ Vibhag creation error:', vibhagError);

        // Rollback: Delete user
        await supabase.from('users').delete().eq('id', newUser.id);

        res.status(500).json({
          success: false,
          error: 'Failed to create Vibhag',
        });
        return;
      }

      console.log('✅ Vibhag created:', newVibhag.id);

      // 3. Update user with vibhag_id
      const { error: updateError } = await supabase
        .from('users')
        .update({ vibhag_id: newVibhag.id })
        .eq('id', newUser.id);

      if (updateError) {
        console.error('❌ User update error:', updateError);
      }

      // Generate tokens
      const accessToken = JWTUtil.generateAccessToken(newUser.id, phone);
      const refreshToken = JWTUtil.generateRefreshToken(newUser.id);

      // Save refresh token
      await supabase
        .from('users')
        .update({
          refresh_token: refreshToken,
          refresh_token_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          last_login_at: new Date().toISOString(),
        })
        .eq('id', newUser.id);

      res.status(201).json({
        success: true,
        message: 'Leader registered successfully',
        data: {
          user_id: newUser.id,
          vibhag_id: newVibhag.id,
          phone: newUser.phone,
          full_name: newUser.full_name,
          registration_type: newUser.registration_type,
          dob: newUser.dob,
          gender: newUser.gender,
          access_token: accessToken,
          refresh_token: refreshToken,
        },
      });
    } catch (error: any) {
      console.error('❌ Register Leader error:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Internal server error',
      });
    }
  }

  // 🆕 Register Member to existing Vibhag
  static async registerMember(req: Request, res: Response): Promise<void> {
    try {
      console.log('📥 Register Member request:', req.body);

      const {
        firebase_uid,
        full_name,
        phone,
        district,
        village,
        dob,
        gender,
        registration_type,
        vibhag_id,
        leader_id,
        address,
        aadhaar_url,
        pan_url,
        photo_url,
        pin_hash,
        encrypted_recovery_key,
        recovery_key_salt,
        agreement_accepted,
      } = req.body;

      // Check if phone already exists
      const { data: existingUser } = await supabase
        .from('users')
        .select('id')
        .eq('phone', phone)
        .is('deleted_at', null)
        .single();

      if (existingUser) {
        res.status(400).json({
          success: false,
          error: 'Phone number already registered',
        });
        return;
      }

      // Verify Vibhag exists
      const { data: vibhag, error: vibhagError } = await supabase
        .from('vibhags')
        .select('id, leader_id')
        .eq('id', vibhag_id)
        .is('deleted_at', null)
        .single();

      if (vibhagError || !vibhag) {
        res.status(404).json({
          success: false,
          error: 'Vibhag not found',
        });
        return;
      }

      // Create Member
      const { data: newUser, error: userError } = await supabase
        .from('users')
        .insert({
          firebase_uid,
          full_name,
          phone,
          registration_type,
          district,
          village,
          dob,
          gender,
          address,
          aadhaar_url,
          pan_url,
          photo_url,
          vibhag_id,
          leader_id,
          pin_hash,
          encrypted_recovery_key,
          recovery_key_salt,
          agreement_accepted,
          agreement_accepted_at: agreement_accepted ? new Date().toISOString() : null,
          is_active: true,
          is_verified: false,
          verification_status: 'pending',
        })
        .select()
        .single();

      if (userError || !newUser) {
        console.error('❌ Member creation error:', userError);
        res.status(500).json({
          success: false,
          error: 'Failed to create member account',
        });
        return;
      }

      console.log('✅ Member created:', newUser.id);

      // Generate tokens
      const accessToken = JWTUtil.generateAccessToken(newUser.id, phone);
      const refreshToken = JWTUtil.generateRefreshToken(newUser.id);

      // Save refresh token
      await supabase
        .from('users')
        .update({
          refresh_token: refreshToken,
          refresh_token_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          last_login_at: new Date().toISOString(),
        })
        .eq('id', newUser.id);

      res.status(201).json({
        success: true,
        message: 'Member registered successfully',
        data: {
          user_id: newUser.id,
          vibhag_id: newUser.vibhag_id,
          phone: newUser.phone,
          full_name: newUser.full_name,
          registration_type: newUser.registration_type,
          dob: newUser.dob,
          gender: newUser.gender,
          leader_id: newUser.leader_id,
          access_token: accessToken,
          refresh_token: refreshToken,
        },
      });
    } catch (error: any) {
      console.error('❌ Register Member error:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Internal server error',
      });
    }
  }

  // 🆕 Get available leaders in a location
  static async getAvailableLeaders(req: Request, res: Response): Promise<void> {
    try {
      const { district, village } = req.body;

      console.log(`🔍 Fetching leaders for: ${village}, ${district}`);

      // Find vibhag with verification status
      const { data: vibhag } = await supabase
        .from('vibhags')
        .select('id, leader_id, verification_status, is_active')
        .eq('district', district)
        .eq('vibhag_name', village)
        .is('deleted_at', null)
        .single();

      if (!vibhag || !vibhag.leader_id) {
        res.status(200).json({
          success: true,
          data: [],
          message: 'No leaders found for this location',
        });
        return;
      }

      // Check if vibhag is active
      if (!vibhag.is_active) {
        res.status(200).json({
          success: true,
          data: [],
          message: 'Vibhag exists but is inactive',
        });
        return;
      }

      // Get leader details
      const { data: leader, error } = await supabase
        .from('users')
        .select('id, full_name, phone, is_verified')
        .eq('id', vibhag.leader_id)
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (error || !leader) {
        res.status(200).json({
          success: true,
          data: [],
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: [
          {
            id: leader.id,
            name: leader.full_name,
            phone: leader.phone,
            is_verified: leader.is_verified,
            vibhag_id: vibhag.id,
            vibhag_verification_status: vibhag.verification_status, // ✅ NEW: Added vibhag verification
            vibhag_is_active: vibhag.is_active,
          },
        ],
      });
    } catch (error: any) {
      console.error('❌ Get leaders error:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Internal server error',
      });
    }
  }

  // Complete Registration (Save everything to DB) - WITH JWT TOKENS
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
        dob,
        gender,
        leader_id,
      } = user_data;

      // Validate required fields
      if (!registration_type || !full_name || !phone) {
        throw new Error('Missing required fields: registration_type, full_name, or phone');
      }

      // Validate leader_id for members
      if (
        registration_type === 'sabhasadh' ||
        registration_type === 'secretary' ||
        registration_type === 'treasurer'
      ) {
        if (!leader_id) {
          return res.status(400).json({
            success: false,
            error: 'Leader ID is required for Sabhasadh, Secretary, and Treasurer registration',
          });
        }

        // Verify leader exists and is active
        const { data: leader, error: leaderError } = await supabase
          .from('users')
          .select('id, registration_type, is_active')
          .eq('id', leader_id)
          .eq('registration_type', 'leader')
          .eq('is_active', true)
          .is('deleted_at', null)
          .single();

        if (leaderError || !leader) {
          return res.status(400).json({
            success: false,
            error: 'Invalid Leader ID. Leader not found or inactive.',
          });
        }

        console.log('✅ Valid leader found:', leader_id);
      }

      // Validate gender if provided
      if (gender && gender !== 'male' && gender !== 'female') {
        return res.status(400).json({
          success: false,
          error: 'Gender must be either "male" or "female"',
        });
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
          dob: dob || null,
          gender: gender || null,
          leader_id: leader_id || null,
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

      // Generate JWT tokens
      const accessToken = JWTUtil.generateAccessToken(newUser.id, newUser.phone);
      const refreshToken = JWTUtil.generateRefreshToken(newUser.id);

      // Save refresh token to database
      await supabase.from('users').update({ refresh_token: refreshToken }).eq('id', newUser.id);

      // Return user data WITH tokens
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
          dob: newUser.dob,
          gender: newUser.gender,
          leader_id: newUser.leader_id,
          access_token: accessToken,
          refresh_token: refreshToken,
        },
      });
    } catch (error: any) {
      console.error('❌ Registration error:', error);
      AuthController.handleError(error, res);
    }
  }

  // Login with PIN
  static async loginWithPin(req: Request, res: Response) {
    try {
      const { phone, pin_hash } = req.body;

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

      // Generate JWT tokens
      const accessToken = JWTUtil.generateAccessToken(user.id, user.phone);
      const refreshToken = JWTUtil.generateRefreshToken(user.id);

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
          dob: user.dob,
          gender: user.gender,
          leader_id: user.leader_id,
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

      const decodedToken = await admin.auth().verifyIdToken(idToken);
      const firebaseUid = decodedToken.uid;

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

  // Verify recovery passkey with phone number
  static async verifyRecoveryPasskey(req: Request, res: Response) {
    try {
      const { phone, recovery_passkey } = req.body;

      // Get user by phone
      const { data: user, error } = await supabase
        .from('users')
        .select(
          'id, phone, encrypted_recovery_key, recovery_key_salt, pin_hash, firebase_uid, full_name, registration_type, photo_url, is_active, deleted_at, dob, gender, leader_id'
        )
        .eq('phone', phone)
        .is('deleted_at', null)
        .single();

      if (error || !user) {
        console.log('❌ User not found for phone:', phone);
        return res.status(404).json({
          success: false,
          error: 'User not found with this phone number',
        });
      }

      // Check if user is active
      if (!user.is_active) {
        console.log('❌ User account is inactive');
        return res.status(403).json({
          success: false,
          error: 'Account is inactive. Please contact support.',
        });
      }

      // Check if recovery key exists
      if (!user.encrypted_recovery_key || !user.recovery_key_salt) {
        console.log('❌ No recovery key set for this user');
        return res.status(404).json({
          success: false,
          error: 'No recovery key found for this account',
        });
      }

      try {
        // Treat salt as UTF8 STRING (not raw bytes)
        const saltString = user.recovery_key_salt;

        // Create HMAC with UTF8 encoded salt string as key
        const hmac = crypto.createHmac('sha256', saltString);
        hmac.update(recovery_passkey, 'utf8');
        const encryptedInput = hmac.digest('base64');

        // Compare the encrypted values
        const isValid = user.encrypted_recovery_key === encryptedInput;

        if (!isValid) {
          console.log('❌ Invalid recovery passkey');
          return res.status(401).json({
            success: false,
            error: 'Invalid recovery passkey',
          });
        }

        // Generate JWT tokens
        const accessToken = JWTUtil.generateAccessToken(user.id, phone);
        const refreshToken = JWTUtil.generateRefreshToken(user.id);

        // Update last login and save refresh token
        await supabase
          .from('users')
          .update({
            last_login_at: new Date().toISOString(),
            refresh_token: refreshToken,
          })
          .eq('id', user.id);

        // Return success with tokens
        res.json({
          success: true,
          message: 'Recovery passkey verified successfully',
          data: {
            user_id: user.id,
            phone: user.phone,
            full_name: user.full_name,
            registration_type: user.registration_type,
            firebase_uid: user.firebase_uid,
            photo_url: user.photo_url,
            pin_hash: user.pin_hash,
            dob: user.dob,
            gender: user.gender,
            leader_id: user.leader_id,
            access_token: accessToken,
            refresh_token: refreshToken,
          },
        });
      } catch (encryptError) {
        console.error('❌ Encryption error:', encryptError);
        return res.status(500).json({
          success: false,
          error: 'Failed to verify passkey',
        });
      }
    } catch (error: any) {
      console.error('❌ Recovery passkey verification error:', error);
      AuthController.handleError(error, res);
    }
  }
}