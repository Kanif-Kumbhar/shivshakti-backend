import { IVerifyOTPRequest, IAuthResponse } from '../types/auth.types';
import { FirebaseService } from './firebase.service';
import { UserService } from './user.service';
import { JWTUtil } from '../utils/jwt.util';
import { logger } from '../utils/logger.util';
import { supabase, supabaseAdmin } from '../config/supabase.config';

export class AuthService {
  static async verifyOTPAndAuthenticate(request: IVerifyOTPRequest): Promise<IAuthResponse> {
    try {
      const authUid = await FirebaseService.verifyIdToken(request.idToken, request.phone);

      let user = await UserService.findByPhone(request.phone);

      if (!user) {
        if (!request.userData) {
          throw new Error('Registration data required for new user');
        }

        user = await UserService.create({
          authUid,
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

      await UserService.updateLastLogin(user.id);

      const accessToken = JWTUtil.generateAccessToken(user.id, user.phone, undefined, 'phone');
      const refreshToken = JWTUtil.generateRefreshToken(user.id);

      logger.info('User authenticated successfully', { userId: user.id });

      return {
        success: true,
        user: UserService.toUserResponse(user),
        accessToken,
        refreshToken,
        authProvider: 'phone',
      };
    } catch (error) {
      logger.error('Authentication failed', error);
      throw error;
    }
  }

  static async authenticateWithEmailPassword(
    email: string,
    password: string
  ): Promise<IAuthResponse> {
    try {
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (authError || !authData.user || !authData.session) {
        throw new Error('Invalid email or password');
      }

      const user = await UserService.findByEmail(email);
      if (!user) {
        throw new Error('User account not found');
      }

      await UserService.updateLastLogin(user.id);

      const accessToken = JWTUtil.generateAccessToken(user.id, undefined, user.email, 'email');
      const refreshToken = JWTUtil.generateRefreshToken(user.id);

      logger.info('Email/password authentication successful', { userId: user.id });

      return {
        success: true,
        user: UserService.toUserResponse(user),
        accessToken,
        refreshToken,
        authProvider: 'email',
      };
    } catch (error) {
      logger.error('Email/password authentication failed', error);
      throw error;
    }
  }

  /**
   * ✅ UPDATED: Register with Email/Password
   * Handles vibhag creation based on hierarchy level
   */
  static async registerWithEmailPassword(
    email: string,
    password: string,
    fullName: string,
    phone?: string,
    registrationType?: string,
    district?: string,
    village?: string,
    hierarchyLevel?: number
  ): Promise<IAuthResponse> {
    try {
      console.log('═══════════════════════════════════');
      console.log('EMAIL REGISTRATION');
      console.log('═══════════════════════════════════');
      console.log('Registration Type:', registrationType);
      console.log('Hierarchy Level:', hierarchyLevel);
      console.log('Email:', email);
      console.log('Phone:', phone);
      console.log('District:', district);
      console.log('Village:', village);
      console.log('═══════════════════════════════════');

      // Step 1: Create Supabase auth account
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            phone,
            registration_type: registrationType,
          },
        },
      });

      if (authError || !authData.user) {
        throw new Error(authError?.message || 'Failed to create auth account');
      }

      const supabaseUid = authData.user.id;
      console.log('✅ Supabase Auth Created:', supabaseUid);

      // Step 2: Determine if vibhag should be created
      const effectiveHierarchyLevel = hierarchyLevel ?? 0;
      const shouldCreateVibhag = effectiveHierarchyLevel === 0 && registrationType === 'leader';

      console.log('Should Create Vibhag:', shouldCreateVibhag);
      console.log('Hierarchy Level:', effectiveHierarchyLevel);

      // Step 3: Handle vibhag for Level 0 LEADER ONLY
      if (shouldCreateVibhag) {
        // ✅ LEADER (Level 0) - Create vibhag
        console.log('🔵 Creating vibhag for leader...');

        // Check if vibhag already exists
        const { data: existingVibhag } = await supabase
          .from('vibhags')
          .select('id')
          .eq('district', district)
          .eq('vibhag_name', village)
          .is('deleted_at', null)
          .single();

        if (existingVibhag) {
          throw new Error(`Vibhag "${village}" already exists in ${district}`);
        }

        // Create user first (without vibhag_id)
        const { data: newUser, error: userError } = await supabase
          .from('users')
          .insert({
            auth_uid: supabaseUid,
            email,
            phone: phone || null,
            full_name: fullName,
            registration_type: registrationType,
            hierarchy_level: effectiveHierarchyLevel,
            district,
            village,
            agreement_accepted: true,
            is_active: true,
            is_verified: false,
            verification_status: 'pending',
          })
          .select()
          .single();

        if (userError || !newUser) {
          throw new Error('Failed to create user account');
        }

        console.log('✅ User created:', newUser.id);

        // Now create vibhag with leader_id
        const { data: newVibhag, error: vibhagError } = await supabase
          .from('vibhags')
          .insert({
            vibhag_name: village,
            district,
            leader_id: newUser.id, // ✅ CORRECT: User ID as leader
            is_active: true,
            verification_status: 'pending',
            total_members: 1,
          })
          .select()
          .single();

        if (vibhagError || !newVibhag) {
          // Rollback user creation
          await supabaseAdmin.from('users').delete().eq('id', newUser.id);
          throw new Error('Failed to create vibhag');
        }

        console.log('✅ Vibhag created:', newVibhag.id);

        // Update user with vibhag_id
        await supabaseAdmin.from('users').update({ vibhag_id: newVibhag.id }).eq('id', newUser.id);

        const accessToken = JWTUtil.generateAccessToken(newUser.id, phone, email, 'email');
        const refreshToken = JWTUtil.generateRefreshToken(newUser.id);

        await supabase
          .from('users')
          .update({
            refresh_token: refreshToken,
            refresh_token_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          })
          .eq('id', newUser.id);

        // ✅ FIX: Return proper user response structure
        return {
          success: true,
          user: {
            id: newUser.id,
            phone: newUser.phone || undefined,
            email: newUser.email || undefined,
            fullName: newUser.full_name,
            registrationType: newUser.registration_type as any,
            isVerified: newUser.is_verified,
          },
          accessToken,
          refreshToken,
          authProvider: 'email',
        };
      }

      // Step 4: For all other cases (Levels 1-7 or Level 0 non-leaders)
      console.log('🟠 Creating user without vibhag (Level 1-7 or member joining later)');

      const user = await UserService.create({
        authUid: supabaseUid,
        email,
        phone,
        fullName,
        registrationType: registrationType as any,
        district,
        village,
        agreementAccepted: true,
      });

      const accessToken = JWTUtil.generateAccessToken(user.id, phone, email, 'email');
      const refreshToken = JWTUtil.generateRefreshToken(user.id);

      return {
        success: true,
        user: UserService.toUserResponse(user),
        accessToken,
        refreshToken,
        authProvider: 'email',
      };
    } catch (error) {
      logger.error('Email registration failed', error);
      throw error;
    }
  }

  static async saveAgreement(userId: string): Promise<void> {
    await UserService.updateAgreement(userId);
  }
}