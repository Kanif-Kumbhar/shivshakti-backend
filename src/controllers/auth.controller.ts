import { Request, Response } from 'express';
import admin from '../config/firebase.config';
import { supabase } from '../config/supabase.config';
import { JWTUtil } from '../utils/jwt.util';
import * as crypto from 'crypto';
import { Validators } from '../utils/validators.util';
import { AuthService } from '../services/auth.service';

type AuthType = 'email' | 'phone' | 'unknown';

export class AuthController {
  private static handleError(error: any, res: Response) {
    const statusCode = error.statusCode || 500;
    const message = error.message || 'Internal server error';

    res.status(statusCode).json({
      success: false,
      message,
      error: process.env.NODE_ENV === 'development' ? error : undefined,
    });
  }

  private static detectAuthType(firebase_uid: string): AuthType {
    const isSupabaseUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(firebase_uid);
    const isFirebaseUid = /^[a-zA-Z0-9]{28}$/.test(firebase_uid);

    if (isSupabaseUuid) return 'email';
    if (isFirebaseUid) return 'phone';
    return 'unknown';
  }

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

  static async verifyFirebaseTokenOnly(req: Request, res: Response) {
    try {
      const { phone, id_token } = req.body;
      const decodedToken = await admin.auth().verifyIdToken(id_token);
      const firebaseUid = decodedToken.uid;

      res.json({
        success: true,
        message: 'Token verified successfully',
        data: { firebase_uid: firebaseUid },
      });
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }

  static async checkLeaderPhone(req: Request, res: Response) {
    try {
      const { phone } = req.body;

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
      AuthController.handleError(error, res);
    }
  }

  static async checkSabhasadhPhone(req: Request, res: Response) {
    try {
      const { phone } = req.body;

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
        return res.json({
          success: true,
          data: {
            exists: false,
            already_registered: true,
            message: 'This phone is already registered as Sabhasadh',
          },
        });
      }

      res.json({
        success: true,
        data: {
          exists: false,
          already_registered: false,
          user_data: null,
        },
      });
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }

  static async registerChairman(req: Request, res: Response): Promise<void> {
    try {
      const {
        full_name,
        phone,
        email,
        district,
        village,
        address,
        dob,
        gender,
        pin_hash,
        encrypted_recovery_key,
        recovery_key_salt,
      } = req.body;

      console.log('═══════════════════════════════════');
      console.log('CHAIRMAN REGISTRATION REQUEST');
      console.log('═══════════════════════════════════');
      console.log('Full Name:', full_name);
      console.log('Phone:', phone);
      console.log('Email:', email);
      console.log('District:', district);
      console.log('Village:', village);
      console.log('═══════════════════════════════════');

      if (!full_name || !pin_hash) {
        res.status(400).json({
          success: false,
          error: 'Full name and PIN are required',
        });
        return;
      }

      if (!phone && !email) {
        res.status(400).json({
          success: false,
          error: 'Either phone or email is required',
        });
        return;
      }

      // Check if phone already exists
      if (phone) {
        const { data: existingPhone } = await supabase
          .from('users')
          .select('id')
          .eq('phone', phone)
          .is('deleted_at', null)
          .single();

        if (existingPhone) {
          res.status(400).json({
            success: false,
            error: 'Phone number already registered',
          });
          return;
        }
      }

      // Check if email already exists
      if (email) {
        const { data: existingEmail } = await supabase
          .from('users')
          .select('id')
          .eq('email', email)
          .is('deleted_at', null)
          .single();

        if (existingEmail) {
          res.status(400).json({
            success: false,
            error: 'Email already registered',
          });
          return;
        }
      }

      // Generate unique Firebase UID for chairman
      const firebase_uid = `CHAIRMAN_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      // ✅ STEP 1: Insert chairman as pending (without verification)
      const { data: newChairman, error: insertError } = await supabase
        .from('users')
        .insert({
          firebase_uid,
          full_name,
          phone: phone || null,
          email: email || null,
          registration_type: 'founderChairman',
          hierarchy_level: 7, // Chairman is level 7
          // ✅ Location fields for chairman
          state: 'Maharashtra', // ✅ Set state to Maharashtra
          district: district || 'Maharashtra',
          village: village || 'Headquarters',
          division: null, // Chairman has no division
          zone: null, // Chairman has no zone
          cluster: null, // Chairman has no cluster
          mini_cluster: null, // Chairman has no mini_cluster
          address: address || null,
          dob: dob || null,
          gender: gender || null,
          // ✅ Organizational fields
          vibhag_id: null, // ✅ Chairman has NO vibhag
          leader_id: null, // Chairman has no leader
          superior_id: null, // Chairman has no superior
          organizational_unit_id: null, // Chairman has no org unit
          // Security fields
          pin_hash,
          encrypted_recovery_key: encrypted_recovery_key || null,
          recovery_key_salt: recovery_key_salt || null,
          // Agreement
          agreement_accepted: true,
          agreement_accepted_at: new Date().toISOString(),
          // Status
          is_active: true,
          is_verified: false, // Start as pending
          verification_status: 'pending',
          verified_by: null,
          verified_at: null,
        })
        .select()
        .single();

      if (insertError) {
        console.error('❌ Chairman creation error:', insertError);
        throw new Error(`Failed to create chairman: ${insertError.message}`);
      }

      console.log('✅ Chairman created (pending):', newChairman.id);

      // ✅ STEP 2: Immediately self-verify (chairman verifies themselves)
      const { data: verifiedChairman, error: updateError } = await supabase
        .from('users')
        .update({
          is_verified: true,
          verification_status: 'approved',
          verified_by: newChairman.id, // ✅ Self-verification
          verified_at: new Date().toISOString(),
        })
        .eq('id', newChairman.id)
        .select()
        .single();

      if (updateError) {
        console.error('❌ Chairman verification error:', updateError);
        throw new Error(`Failed to verify chairman: ${updateError.message}`);
      }

      console.log('✅ Chairman auto-verified by themselves');

      // ✅ STEP 3: Generate tokens
      const accessToken = JWTUtil.generateAccessToken(
        verifiedChairman.id,
        phone || undefined,
        email || undefined,
        phone ? 'phone' : 'email'
      );
      const refreshToken = JWTUtil.generateRefreshToken(verifiedChairman.id);

      // ✅ STEP 4: Update tokens
      await supabase
        .from('users')
        .update({
          refresh_token: refreshToken,
          refresh_token_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          last_login_at: new Date().toISOString(),
        })
        .eq('id', verifiedChairman.id);

      console.log('═══════════════════════════════════');
      console.log('✅ CHAIRMAN ACCOUNT CREATED & VERIFIED');
      console.log('═══════════════════════════════════');
      console.log('ID:', verifiedChairman.id);
      console.log('Name:', verifiedChairman.full_name);
      console.log('Phone:', verifiedChairman.phone);
      console.log('Email:', verifiedChairman.email);
      console.log('Registration Type:', verifiedChairman.registration_type);
      console.log('Hierarchy Level:', verifiedChairman.hierarchy_level);
      console.log('State:', verifiedChairman.state); // ✅ Should be 'Maharashtra'
      console.log('District:', verifiedChairman.district);
      console.log('Village:', verifiedChairman.village);
      console.log('Vibhag ID:', verifiedChairman.vibhag_id); // ✅ Should be null
      console.log('Leader ID:', verifiedChairman.leader_id); // ✅ Should be null
      console.log('Superior ID:', verifiedChairman.superior_id); // ✅ Should be null
      console.log('Is Verified:', verifiedChairman.is_verified);
      console.log('Verification Status:', verifiedChairman.verification_status);
      console.log('Verified By:', verifiedChairman.verified_by, '(SELF)');
      console.log('Verified At:', verifiedChairman.verified_at);
      console.log('Created At:', verifiedChairman.created_at);
      console.log('═══════════════════════════════════');

      res.status(201).json({
        success: true,
        message: 'Chairman account created and verified successfully',
        data: {
          user_id: verifiedChairman.id,
          firebase_uid: verifiedChairman.firebase_uid,
          phone: verifiedChairman.phone,
          email: verifiedChairman.email,
          full_name: verifiedChairman.full_name,
          registration_type: verifiedChairman.registration_type,
          hierarchy_level: verifiedChairman.hierarchy_level,
          state: verifiedChairman.state,
          district: verifiedChairman.district,
          village: verifiedChairman.village,
          vibhag_id: verifiedChairman.vibhag_id, // null
          leader_id: verifiedChairman.leader_id, // null
          superior_id: verifiedChairman.superior_id, // null
          is_verified: verifiedChairman.is_verified,
          verification_status: verifiedChairman.verification_status,
          verified_by: verifiedChairman.verified_by,
          verified_at: verifiedChairman.verified_at,
          access_token: accessToken,
          refresh_token: refreshToken,
        },
      });
    } catch (error: any) {
      console.error('❌ Chairman registration error:', error);
      AuthController.handleError(error, res);
    }
  }

  static async registerLeader(req: Request, res: Response): Promise<void> {
    try {
      const {
        firebase_uid,
        full_name,
        phone,
        email,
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
      } = req.body;

      console.log('Leader Registration Data:', { firebase_uid, phone, email, full_name });

      if (!firebase_uid) {
        res.status(400).json({ success: false, error: 'firebase_uid is required' });
        return;
      }

      const authType = AuthController.detectAuthType(firebase_uid);
      console.log('Auth Type:', authType);

      if (authType === 'unknown') {
        res.status(400).json({
          success: false,
          error: 'Invalid firebase_uid format',
          details: 'Must be Firebase UID (28 chars) or Supabase UUID (UUID v4)',
        });
        return;
      }

      if (!phone && !email) {
        res.status(400).json({ success: false, error: 'Either phone or email is required' });
        return;
      }

      const { data: existingByUid } = await supabase
        .from('users')
        .select('id, phone, email')
        .eq('firebase_uid', firebase_uid)
        .is('deleted_at', null)
        .single();

      if (existingByUid) {
        res.status(400).json({
          success: false,
          error: 'Account already registered',
          details: { phone: existingByUid.phone, email: existingByUid.email },
        });
        return;
      }

      if (phone) {
        const { data: existingPhone } = await supabase
          .from('users')
          .select('id')
          .eq('phone', phone)
          .is('deleted_at', null)
          .single();

        if (existingPhone) {
          res.status(400).json({ success: false, error: 'Phone number already registered' });
          return;
        }
      }

      if (email) {
        const { data: existingEmail } = await supabase
          .from('users')
          .select('id')
          .eq('email', email)
          .is('deleted_at', null)
          .single();

        if (existingEmail) {
          res.status(400).json({ success: false, error: 'Email already registered' });
          return;
        }
      }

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

      const insertData: any = {
        firebase_uid,
        full_name,
        phone: phone || null,
        email: email || null,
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
      };

      const { data: newUser, error: userError } = await supabase
        .from('users')
        .insert(insertData)
        .select()
        .single();

      if (userError || !newUser) {
        console.error('User creation error:', userError);
        res.status(500).json({ success: false, error: 'Failed to create user account' });
        return;
      }

      console.log('User created:', newUser.id);

      const { data: newVibhag, error: vibhagError } = await supabase
        .from('vibhags')
        .insert({
          vibhag_name: village,
          district,
          leader_id: newUser.id,
          is_active: true,
          verification_status: 'pending',
          total_members: 1,
        })
        .select()
        .single();

      if (vibhagError || !newVibhag) {
        await supabase.from('users').delete().eq('id', newUser.id);
        console.error('Vibhag creation error:', vibhagError);
        res.status(500).json({ success: false, error: 'Failed to create Vibhag' });
        return;
      }

      console.log('Vibhag created:', newVibhag.id);

      await supabase.from('users').update({ vibhag_id: newVibhag.id }).eq('id', newUser.id);

      const accessToken = JWTUtil.generateAccessToken(newUser.id, phone || email);
      const refreshToken = JWTUtil.generateRefreshToken(newUser.id);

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
          email: newUser.email,
          full_name: newUser.full_name,
          registration_type: newUser.registration_type,
          dob: newUser.dob,
          gender: newUser.gender,
          access_token: accessToken,
          refresh_token: refreshToken,
        },
      });
    } catch (error: any) {
      console.error('Leader registration error:', error);
      AuthController.handleError(error, res);
    }
  }

  static async registerMember(req: Request, res: Response): Promise<void> {
    try {
      const {
        firebase_uid,
        full_name,
        phone,
        email,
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

      console.log('Member Registration Data:', JSON.stringify(req.body, null, 2));

      if (!firebase_uid || typeof firebase_uid !== 'string') {
        console.error('Missing firebase_uid');
        res.status(400).json({ success: false, error: 'firebase_uid is required' });
        return;
      }

      const authType = AuthController.detectAuthType(firebase_uid);
      console.log('Auth Type Detected:', authType);
      console.log('UID:', firebase_uid);
      console.log('UID Length:', firebase_uid.length);

      if (authType === 'unknown') {
        console.error('Invalid firebase_uid format');
        res.status(400).json({
          success: false,
          error: 'Invalid firebase_uid format',
          received: firebase_uid,
          length: firebase_uid.length,
          expected: {
            firebase: '28 alphanumeric characters',
            supabase: 'UUID v4 format',
          },
        });
        return;
      }

      if (!phone && !email) {
        console.error('Missing both phone and email');
        res.status(400).json({ success: false, error: 'Either phone or email is required' });
        return;
      }

      if (!full_name || !registration_type) {
        res.status(400).json({ success: false, error: 'Missing required fields' });
        return;
      }

      const { data: existingByUid } = await supabase
        .from('users')
        .select('id, phone, email')
        .eq('firebase_uid', firebase_uid)
        .is('deleted_at', null)
        .single();

      if (existingByUid) {
        console.log('User already exists with this UID:', existingByUid.id);
        res.status(409).json({
          success: false,
          error: 'User already registered with this account',
          firebase_uid,
          existing_user: {
            id: existingByUid.id,
            phone: existingByUid.phone,
            email: existingByUid.email,
          },
        });
        return;
      }

      if (phone) {
        const { data: existingPhone } = await supabase
          .from('users')
          .select('id, firebase_uid')
          .eq('phone', phone)
          .is('deleted_at', null)
          .single();

        if (existingPhone) {
          console.log('Phone already registered:', phone);
          res.status(409).json({ success: false, error: 'Phone number already registered' });
          return;
        }
      }

      if (email) {
        const { data: existingEmail } = await supabase
          .from('users')
          .select('id, firebase_uid')
          .eq('email', email)
          .is('deleted_at', null)
          .single();

        if (existingEmail) {
          console.log('Email already registered:', email);
          res.status(409).json({ success: false, error: 'Email already registered' });
          return;
        }
      }

      const { data: vibhag, error: vibhagError } = await supabase
        .from('vibhags')
        .select('id, leader_id')
        .eq('id', vibhag_id)
        .is('deleted_at', null)
        .single();

      if (vibhagError || !vibhag) {
        console.error('Vibhag not found:', vibhag_id);
        res.status(404).json({ success: false, error: 'Vibhag not found' });
        return;
      }

      const insertData: any = {
        firebase_uid,
        full_name,
        phone: phone || null,
        email: email || null,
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
      };

      console.log('Inserting user data:', insertData);

      const { data: newUser, error: userError } = await supabase
        .from('users')
        .insert(insertData)
        .select()
        .single();

      if (userError) {
        console.error('Database error:', userError);

        if (userError.code === '23505') {
          res.status(409).json({ success: false, error: 'User already exists' });
          return;
        }
        if (userError.code === '23503') {
          res
            .status(400)
            .json({ success: false, error: 'Invalid reference (leader_id not found)' });
          return;
        }

        throw userError;
      }

      if (!newUser) {
        console.error('User creation failed - no data returned');
        res.status(500).json({ success: false, error: 'Failed to create member account' });
        return;
      }

      console.log('User registered successfully');
      console.log('User ID:', newUser.id);
      console.log('Auth Type:', authType);
      console.log('Firebase UID:', firebase_uid);

      const accessToken = JWTUtil.generateAccessToken(newUser.id, phone || email);
      const refreshToken = JWTUtil.generateRefreshToken(newUser.id);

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
          email: newUser.email,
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
      console.error('Member registration error:', error.message);
      console.error('Stack:', error.stack);
      AuthController.handleError(error, res);
    }
  }

  static async getAvailableLeaders(req: Request, res: Response): Promise<void> {
    try {
      const { district, village } = req.body;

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

      if (!vibhag.is_active) {
        res.status(200).json({
          success: true,
          data: [],
          message: 'Vibhag exists but is inactive',
        });
        return;
      }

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
            vibhag_verification_status: vibhag.verification_status,
            vibhag_is_active: vibhag.is_active,
          },
        ],
      });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  static async completeRegistration(req: Request, res: Response) {
    try {
      const {
        phone,
        email,
        firebase_uid,
        user_data,
        pin_hash,
        encrypted_recovery_key,
        recovery_key_salt,
        agreement_accepted,
      } = req.body;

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

      if (!firebase_uid) {
        res.status(400).json({ success: false, error: 'firebase_uid is required' });
        return;
      }

      const authType = AuthController.detectAuthType(firebase_uid);

      if (authType === 'unknown') {
        res.status(400).json({ success: false, error: 'Invalid firebase_uid format' });
        return;
      }

      if (!phone && !email) {
        res.status(400).json({ success: false, error: 'Either phone or email is required' });
        return;
      }

      if (!registration_type || !full_name) {
        throw new Error('Missing required fields: registration_type or full_name');
      }

      if (['sabhasadh', 'secretary', 'treasurer'].includes(registration_type)) {
        if (!leader_id) {
          res.status(400).json({
            success: false,
            error: 'Leader ID is required for Sabhasadh, Secretary, and Treasurer registration',
          });
          return;
        }

        const { data: leader, error: leaderError } = await supabase
          .from('users')
          .select('id, registration_type, is_active')
          .eq('id', leader_id)
          .eq('registration_type', 'leader')
          .eq('is_active', true)
          .is('deleted_at', null)
          .single();

        if (leaderError || !leader) {
          res.status(400).json({
            success: false,
            error: 'Invalid Leader ID. Leader not found or inactive.',
          });
          return;
        }
      }

      if (gender && gender !== 'male' && gender !== 'female') {
        res.status(400).json({
          success: false,
          error: 'Gender must be either "male" or "female"',
        });
        return;
      }

      const { data: existingByUid } = await supabase
        .from('users')
        .select('id')
        .eq('firebase_uid', firebase_uid)
        .is('deleted_at', null)
        .single();

      if (existingByUid) {
        res.status(409).json({
          success: false,
          error: 'User already registered with this account',
        });
        return;
      }

      if (phone) {
        const { data: existingUser } = await supabase
          .from('users')
          .select('id')
          .eq('phone', phone)
          .eq('registration_type', registration_type)
          .is('deleted_at', null)
          .single();

        if (existingUser) {
          res.status(409).json({
            success: false,
            error: 'User already registered with this phone number',
          });
          return;
        }
      }

      if (email) {
        const { data: existingEmail } = await supabase
          .from('users')
          .select('id')
          .eq('email', email)
          .is('deleted_at', null)
          .single();

        if (existingEmail) {
          res.status(409).json({
            success: false,
            error: 'Email already registered',
          });
          return;
        }
      }

      const insertData: any = {
        firebase_uid,
        phone: phone || null,
        email: email || null,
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
      };

      const { data: newUser, error: insertError } = await supabase
        .from('users')
        .insert(insertData)
        .select()
        .single();

      if (insertError) {
        throw new Error(`Registration failed: ${insertError.message}`);
      }

      const accessToken = JWTUtil.generateAccessToken(newUser.id, phone || email);
      const refreshToken = JWTUtil.generateRefreshToken(newUser.id);

      await supabase.from('users').update({ refresh_token: refreshToken }).eq('id', newUser.id);

      res.status(201).json({
        success: true,
        message: 'Registration completed successfully',
        data: {
          user_id: newUser.id,
          firebase_uid: newUser.firebase_uid,
          phone: newUser.phone,
          email: newUser.email,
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
      AuthController.handleError(error, res);
    }
  }

  static async loginWithPin(req: Request, res: Response) {
    try {
      const { phone, email, pin_hash } = req.body;

      if (!phone && !email) {
        res.status(400).json({ success: false, error: 'Either phone or email is required' });
        return;
      }

      let query = supabase.from('users').select('*').is('deleted_at', null);

      if (phone) {
        query = query.eq('phone', phone);
      } else if (email) {
        query = query.eq('email', email);
      }

      const { data: user, error } = await query.single();

      if (error || !user) {
        res.status(404).json({
          success: false,
          error: 'User not found. Please register first.',
        });
        return;
      }

      if (user.pin_hash !== pin_hash) {
        res.status(401).json({
          success: false,
          error: 'Invalid PIN',
        });
        return;
      }

      const accessToken = JWTUtil.generateAccessToken(user.id, phone || email);
      const refreshToken = JWTUtil.generateRefreshToken(user.id);

      await supabase
        .from('users')
        .update({
          last_login_at: new Date().toISOString(),
          refresh_token: refreshToken,
        })
        .eq('id', user.id);

      res.status(200).json({
        success: true,
        message: 'Login successful',
        data: {
          user_id: user.id,
          phone: user.phone,
          email: user.email,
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
      AuthController.handleError(error, res);
    }
  }

  static async verifyOTP(req: Request, res: Response) {
    try {
      const { phone, idToken } = req.body;

      console.log('═══════════════════════════════════');
      console.log('VERIFY OTP REQUEST');
      console.log('Phone:', phone);
      console.log('═══════════════════════════════════');

      if (!phone) {
        res.status(400).json({
          success: false,
          error: 'Phone number is required',
        });
        return;
      }

      // ✅ Verify Firebase ID token (for OTP-based phone auth)
      const decodedToken = await admin.auth().verifyIdToken(idToken);
      const firebaseUid = decodedToken.uid;

      console.log('✅ Firebase OTP token verified');
      console.log('Firebase UID:', firebaseUid);
      console.log('Phone from token:', decodedToken.phone_number);

      // ✅ STEP 1: Try to find user by phone (supports all registration types)
      const { data: existingUser, error: userError } = await supabase
        .from('users')
        .select('*')
        .eq('phone', phone)
        .is('deleted_at', null)
        .single();

      if (userError && userError.code !== 'PGRST116') {
        console.error('❌ Database error:', userError);
        throw userError;
      }

      if (existingUser) {
        console.log('✅ Existing user found by phone');
        console.log('User ID:', existingUser.id);
        console.log('Registration Type:', existingUser.registration_type);
        console.log('Hierarchy Level:', existingUser.hierarchy_level);
        console.log('Current Firebase UID:', existingUser.firebase_uid);
        console.log('New Firebase UID:', firebaseUid);

        // ✅ STEP 2: Update firebase_uid if different (for chairman or reinstalled users)
        if (existingUser.firebase_uid !== firebaseUid) {
          console.log('🔄 Updating Firebase UID...');

          const { error: updateError } = await supabase
            .from('users')
            .update({ firebase_uid: firebaseUid })
            .eq('id', existingUser.id);

          if (updateError) {
            console.error('❌ Failed to update Firebase UID:', updateError);
          } else {
            console.log('✅ Firebase UID updated successfully');
            existingUser.firebase_uid = firebaseUid; // Update local object
          }
        }

        // ✅ STEP 3: Generate tokens
        const accessToken = JWTUtil.generateAccessToken(
          existingUser.id,
          existingUser.phone || undefined,
          existingUser.email || undefined,
          'phone' // OTP login is always phone-based
        );
        const refreshToken = JWTUtil.generateRefreshToken(existingUser.id);

        // ✅ STEP 4: Update last login and refresh token
        await supabase
          .from('users')
          .update({
            last_login_at: new Date().toISOString(),
            refresh_token: refreshToken,
            refresh_token_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          })
          .eq('id', existingUser.id);

        console.log('✅ Login successful for existing user');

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

      // ✅ STEP 5: New user - proceed with registration
      console.log('📝 New user detected - phone not found in database');
      console.log('User should proceed with registration');

      res.json({
        success: true,
        message: 'OTP verified - proceed with registration',
        data: {
          firebase_uid: firebaseUid,
          phone: phone,
          isNewUser: true,
        },
      });
    } catch (error: any) {
      console.error('❌ verifyOTP error:', error);
      AuthController.handleError(error, res);
    }
  }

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

      const { data: user, error } = await supabase
        .from('users')
        .select('refresh_token, refresh_token_expires_at, is_active, deleted_at')
        .eq('id', user_id)
        .is('deleted_at', null)
        .single();

      if (error || !user) {
        return res.json({ success: false, message: 'Session invalid' });
      }

      if (!user.is_active) {
        return res.json({ success: false, message: 'Account inactive' });
      }

      if (user.refresh_token !== refresh_token) {
        return res.json({ success: false, message: 'Invalid token' });
      }

      const expiresAt = new Date(user.refresh_token_expires_at);
      if (new Date() > expiresAt) {
        return res.json({ success: false, message: 'Session expired' });
      }

      res.json({
        success: true,
        message: 'Session valid',
      });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  static async checkUserPhone(req: Request, res: Response): Promise<void> {
    try {
      let { phone } = req.body;

      if (!phone || phone.trim().length === 0) {
        res.status(400).json({
          success: false,
          error: 'Phone number is required',
        });
        return;
      }

      phone = Validators.normalizePhone(phone);

      const { data: existingUser, error } = await supabase
        .from('users')
        .select('id, phone, registration_type, is_active, is_verified')
        .eq('phone', phone)
        .is('deleted_at', null)
        .single();

      if (error && error.code !== 'PGRST116') {
        throw error;
      }

      const exists = !!existingUser;

      res.status(200).json({
        success: true,
        exists,
        user: exists
          ? {
              id: existingUser.id,
              phone: existingUser.phone,
              registration_type: existingUser.registration_type,
              is_active: existingUser.is_active,
              is_verified: existingUser.is_verified,
            }
          : null,
      });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  static async recoverPasskey(req: Request, res: Response) {
    try {
      const { phone, email, idToken } = req.body;

      const decodedToken = await admin.auth().verifyIdToken(idToken);
      const firebaseUid = decodedToken.uid;

      let query = supabase
        .from('users')
        .select('encrypted_recovery_key')
        .eq('firebase_uid', firebaseUid)
        .is('deleted_at', null);

      if (phone) {
        query = query.eq('phone', phone);
      } else if (email) {
        query = query.eq('email', email);
      }

      const { data: user, error } = await query.single();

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

  static async verifyRecoveryPasskey(req: Request, res: Response) {
    try {
      const { phone, email, recovery_passkey } = req.body;

      if (!phone && !email) {
        res.status(400).json({ success: false, error: 'Either phone or email is required' });
        return;
      }

      let query = supabase
        .from('users')
        .select(
          'id, phone, email, encrypted_recovery_key, recovery_key_salt, pin_hash, firebase_uid, full_name, registration_type, photo_url, is_active, deleted_at, dob, gender, leader_id'
        )
        .is('deleted_at', null);

      if (phone) {
        query = query.eq('phone', phone);
      } else if (email) {
        query = query.eq('email', email);
      }

      const { data: user, error } = await query.single();

      if (error || !user) {
        res.status(404).json({
          success: false,
          error: 'User not found',
        });
        return;
      }

      if (!user.is_active) {
        res.status(403).json({
          success: false,
          error: 'Account is inactive. Please contact support.',
        });
        return;
      }

      if (!user.encrypted_recovery_key || !user.recovery_key_salt) {
        res.status(404).json({
          success: false,
          error: 'No recovery key found for this account',
        });
        return;
      }

      const saltString = user.recovery_key_salt;
      const hmac = crypto.createHmac('sha256', saltString);
      hmac.update(recovery_passkey, 'utf8');
      const encryptedInput = hmac.digest('base64');

      const isValid = user.encrypted_recovery_key === encryptedInput;

      if (!isValid) {
        res.status(401).json({
          success: false,
          error: 'Invalid recovery passkey',
        });
        return;
      }

      const accessToken = JWTUtil.generateAccessToken(user.id, phone || email);
      const refreshToken = JWTUtil.generateRefreshToken(user.id);

      await supabase
        .from('users')
        .update({
          last_login_at: new Date().toISOString(),
          refresh_token: refreshToken,
        })
        .eq('id', user.id);

      res.json({
        success: true,
        message: 'Recovery passkey verified successfully',
        data: {
          user_id: user.id,
          phone: user.phone,
          email: user.email,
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
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  static async sendEmailLoginLink(req: Request, res: Response) {
    try {
      const { email } = req.body;

      const { data, error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: `${process.env.FRONTEND_URL}/auth/callback`,
        },
      });

      if (error) throw error;

      res.json({
        success: true,
        message: 'Magic link sent to your email',
        data: { email },
      });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  static async loginWithEmailPassword(req: Request, res: Response) {
    try {
      const { email, password } = req.body;
      const result = await AuthService.authenticateWithEmailPassword(email, password);
      res.json(result);
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  static async registerWithEmailPassword(req: Request, res: Response) {
    try {
      const { email, password, full_name, phone, registration_type, district, village } = req.body;

      const result = await AuthService.registerWithEmailPassword(
        email,
        password,
        full_name,
        phone,
        registration_type,
        district,
        village
      );

      res.status(201).json(result);
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }
}