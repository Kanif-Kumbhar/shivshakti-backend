import { Request, Response } from 'express';
import admin from '../config/firebase.config';
import { supabase } from '../config/supabase.config';
import { JWTUtil } from '../utils/jwt.util';
import { Validators } from '../utils/validators.util';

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

  // =====================================================
  // SEND OTP
  // =====================================================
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

  // =====================================================
  // VERIFY FIREBASE TOKEN ONLY
  // =====================================================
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

  // =====================================================
  // CHECK LEADER PHONE
  // =====================================================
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

  // =====================================================
  // CHECK SABHASADH PHONE
  // =====================================================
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

  // =====================================================
  // CHECK USER PHONE
  // =====================================================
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

  // ✅ NEW: Email-only login (no PIN required)
  static async loginWithEmailOnly(req: Request, res: Response) {
    try {
      const { email, password } = req.body;

      console.log('═══════════════════════════════════');
      console.log('🔐 EMAIL-ONLY LOGIN');
      console.log('Email:', email);
      console.log('═══════════════════════════════════');

      // Try to authenticate with Supabase
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (authError) {
        console.log('❌ Supabase auth failed:', authError.message);
        res.status(401).json({
          success: false,
          message: 'Invalid credentials',
        });
        return;
      }

      console.log('✅ Supabase auth successful');
      console.log('User ID:', authData.user.id);

      // Find user in database
      const { data: user } = await supabase
        .from('users')
        .select('*')
        .eq('email', email)
        .is('deleted_at', null)
        .maybeSingle();

      const userId = user?.id || authData.user.id;
      const firebaseUid = user?.firebase_uid || authData.user.id;

      console.log('Database user ID:', userId);

      // Check status
      if (user && (user.account_status === 'SUSPENDED' || user.account_status === 'BANNED' || !user.is_active)) {
        console.log(`❌ Login blocked -> Status: ${user.account_status}`);
        let reason = 'Administrator action.';
        if (user.verification_notes && user.verification_notes.includes('Reason:')) {
          const parts = user.verification_notes.split('Reason:');
          reason = parts[parts.length - 1].split('\n')[0].trim();
        }
        res.status(403).json({
          success: false,
          error: `Your account has been ${user.account_status ? user.account_status.toLowerCase() : 'deactivated'}.\nReason: ${reason}`,
          account_status: user.account_status || 'INACTIVE'
        });
        return;
      }

      // Generate tokens
      const accessToken = JWTUtil.generateAccessToken(userId, user?.phone, email, 'email');

      const refreshToken = JWTUtil.generateRefreshToken(userId);

      // Update last login
      if (user) {
        await supabase
          .from('users')
          .update({
            last_login_at: new Date().toISOString(),
            refresh_token: refreshToken,
            refresh_token_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          })
          .eq('id', userId);
      }

      console.log('✅ Login successful');

      res.json({
        success: true,
        access_token: accessToken,
        refresh_token: refreshToken,
        user_id: userId,
        firebase_uid: firebaseUid,
      });
    } catch (error: any) {
      console.error('❌ Email login error:', error);
      AuthController.handleError(error, res);
    }
  }

  // ✅ NEW: Check and setup user for first-time email login
  static async checkAndSetupUser(req: Request, res: Response) {
    try {
      const { email, password } = req.body;

      console.log('═══════════════════════════════════');
      console.log('🔍 CHECK AND SETUP USER');
      console.log('Email:', email);
      console.log('Password length:', password.length);
      console.log('═══════════════════════════════════');

      // ✅ STEP 1: Try to find user in database by email
      console.log('🔍 Searching for user in database...');

      const { data: existingUser, error: userError } = await supabase
        .from('users')
        .select('*')
        .eq('email', email)
        .is('deleted_at', null)
        .maybeSingle();

      console.log('User query result:', {
        found: existingUser !== null,
        error: userError?.message,
        firebase_uid: existingUser?.firebase_uid,
      });

      // ✅ STEP 2: User NOT in database - check Supabase Auth
      if (!existingUser) {
        console.log('⚠️ User not found in database, checking Supabase Auth...');

        try {
          // ✅ Try to get user by email from Supabase Auth
          console.log('🔍 Looking up user in Supabase Auth by email...');

          const { data: authUserData, error: getUserError } = await supabase.auth.admin.listUsers();

          if (getUserError) {
            console.error('❌ Failed to list users:', getUserError);
            res.status(500).json({
              success: false,
              error: 'Failed to check user status',
            });
            return;
          }

          // Find user by email
          const authUser = authUserData.users.find((u: any) => u.email === email);

          if (!authUser) {
            console.log('❌ User not found in Supabase Auth');
            res.status(404).json({
              success: false,
              error: 'User not found. Please register first.',
            });
            return;
          }

          console.log('✅ User found in Supabase Auth');
          console.log('User ID:', authUser.id);
          console.log('Email confirmed:', authUser.email_confirmed_at);

          // ✅ Confirm email if not confirmed
          if (!authUser.email_confirmed_at) {
            console.log('⚠️ Email not confirmed - confirming now...');

            const { error: confirmError } = await supabase.auth.admin.updateUserById(authUser.id, {
              email_confirm: true,
            });

            if (confirmError) {
              console.error('❌ Failed to confirm email:', confirmError);
            } else {
              console.log('✅ Email confirmed');
            }
          }

          // ✅ Now verify password
          const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
            email,
            password,
          });

          if (authError) {
            console.log('❌ Invalid password:', authError.message);
            res.status(401).json({
              success: false,
              error: 'Invalid password',
            });
            return;
          }

          console.log('✅ Password verified');

          // ✅ Check if user exists in users table by firebase_uid
          const { data: dbUser } = await supabase
            .from('users')
            .select('*')
            .eq('firebase_uid', authUser.id)
            .is('deleted_at', null)
            .maybeSingle();

          if (dbUser) {
            console.log('✅ User found in database by firebase_uid');

            // Generate tokens
            const accessToken = JWTUtil.generateAccessToken(
              dbUser.id,
              dbUser.phone,
              dbUser.email,
              'email'
            );

            const refreshToken = JWTUtil.generateRefreshToken(dbUser.id);

            // Update last login
            await supabase
              .from('users')
              .update({
                last_login_at: new Date().toISOString(),
                refresh_token: refreshToken,
                refresh_token_expires_at: new Date(
                  Date.now() + 7 * 24 * 60 * 60 * 1000
                ).toISOString(),
              })
              .eq('id', dbUser.id);

            res.json({
              success: true,
              first_time_setup: false,
              direct_registration: true,
              message: 'User authenticated successfully',
              data: {
                access_token: accessToken,
                refresh_token: refreshToken,
                user_id: dbUser.id,
                firebase_uid: dbUser.firebase_uid,
              },
            });
            return;
          }

          // ✅ User in Supabase Auth but not in database - create database entry
          console.log('🆕 Creating database entry for Supabase Auth user...');

          const metadata = authUser.user_metadata || {};

          const { data: newDbUser, error: insertError } = await supabase
            .from('users')
            .insert({
              firebase_uid: authUser.id,
              email: email,
              full_name: metadata.full_name || authUser.email?.split('@')[0] || 'User',
              phone: metadata.phone || authUser.phone || null,
              registration_type: metadata.registration_type || 'groupLeaderAssistant',
              district: metadata.district || null,
              village: metadata.village || null,
              is_active: true,
              is_verified: false,
              verification_status: 'pending',
              agreement_accepted: false,
            })
            .select()
            .single();

          if (insertError) {
            console.error('❌ Failed to create database entry:', insertError);
            res.status(500).json({
              success: false,
              error: 'Failed to create user profile',
            });
            return;
          }

          console.log('✅ Database entry created:', newDbUser.id);

          // Generate tokens
          const accessToken = JWTUtil.generateAccessToken(
            newDbUser.id,
            newDbUser.phone,
            newDbUser.email,
            'email'
          );

          const refreshToken = JWTUtil.generateRefreshToken(newDbUser.id);

          // Update refresh token
          await supabase
            .from('users')
            .update({
              refresh_token: refreshToken,
              refresh_token_expires_at: new Date(
                Date.now() + 7 * 24 * 60 * 60 * 1000
              ).toISOString(),
              last_login_at: new Date().toISOString(),
            })
            .eq('id', newDbUser.id);

          res.json({
            success: true,
            first_time_setup: true,
            direct_registration: true,
            message: 'Account setup completed',
            data: {
              access_token: accessToken,
              refresh_token: refreshToken,
              user_id: newDbUser.id,
              firebase_uid: authUser.id,
            },
          });
          return;
        } catch (authCheckError: any) {
          console.error('❌ Auth check error:', authCheckError);
          res.status(500).json({
            success: false,
            error: 'Failed to verify user status',
          });
          return;
        }
      }

      // ✅ STEP 3: User EXISTS in database
      console.log('✅ User found in database:', {
        id: existingUser.id,
        full_name: existingUser.full_name,
        firebase_uid: existingUser.firebase_uid,
      });

      // Check status
      if (existingUser.account_status === 'SUSPENDED' || existingUser.account_status === 'BANNED' || !existingUser.is_active) {
        let reason = 'Administrator action.';
        if (existingUser.verification_notes && existingUser.verification_notes.includes('Reason:')) {
          const parts = existingUser.verification_notes.split('Reason:');
          reason = parts[parts.length - 1].split('\n')[0].trim();
        }
        res.status(403).json({
          success: false,
          error: `Your account has been ${existingUser.account_status ? existingUser.account_status.toLowerCase() : 'deactivated'}.\nReason: ${reason}`,
          account_status: existingUser.account_status || 'INACTIVE'
        });
        return;
      }

      // ✅ STEP 4: Check if user has Supabase account
      let supabaseUser = null;
      try {
        if (existingUser.firebase_uid) {
          // Check if it's a valid UUID format before calling getUserById
          const isValidUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(existingUser.firebase_uid);
          
          if (isValidUUID) {
            const { data: authUser } = await supabase.auth.admin.getUserById(
              existingUser.firebase_uid
            );
            supabaseUser = authUser?.user;
          } else {
            console.log(`ℹ️ firebase_uid '${existingUser.firebase_uid}' is not a valid UUID, skipping getUserById`);
          }
        }
      } catch (e) {
        console.log('ℹ️ Error looking up user in Supabase Auth by ID:', e);
      }

      try {
        if (!supabaseUser) {
          console.log('🔍 Looking up user in Supabase Auth by email...');
          const { data: authUserData, error: listError } = await supabase.auth.admin.listUsers();
          if (!listError && authUserData?.users) {
            const authUser = authUserData.users.find((u: any) => u.email === email);
            if (authUser) {
              supabaseUser = authUser;
              console.log('ℹ️ Found Supabase account by email, linking firebase_uid');
              
              // Ensure email is confirmed
              if (!authUser.email_confirmed_at) {
                await supabase.auth.admin.updateUserById(authUser.id, { email_confirm: true });
              }
            }
          }
        }
      } catch (e) {
        console.log('ℹ️ Error looking up user in Supabase Auth by email:', e);
      }

      // ✅ CASE A: User has Supabase account - verify password and return tokens
      if (supabaseUser) {
        console.log('ℹ️ User already has Supabase account');

        // Link firebase_uid if it wasn't already linked
        if (!existingUser.firebase_uid) {
          console.log('🔗 Linking existing Supabase account to database user...');
          
          // First-time setup: override any dummy password given by admin
          await supabase.auth.admin.updateUserById(supabaseUser.id, {
            password: password,
            email_confirm: true
          });

          await supabase
            .from('users')
            .update({ firebase_uid: supabaseUser.id })
            .eq('id', existingUser.id);
        }

        // Verify password
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (signInError) {
          console.log('❌ Invalid password:', signInError.message);
          res.status(401).json({
            success: false,
            error: 'Invalid password',
          });
          return;
        }

        console.log('✅ Password verified');

        // Generate tokens
        const accessToken = JWTUtil.generateAccessToken(
          existingUser.id,
          existingUser.phone,
          existingUser.email,
          'email'
        );

        const refreshToken = JWTUtil.generateRefreshToken(existingUser.id);

        // Update last login
        await supabase
          .from('users')
          .update({
            last_login_at: new Date().toISOString(),
            refresh_token: refreshToken,
            refresh_token_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          })
          .eq('id', existingUser.id);

        console.log('✅ Login successful');

        res.json({
          success: true,
          first_time_setup: false,
          message: 'User already registered',
          data: {
            access_token: accessToken,
            refresh_token: refreshToken,
            user_id: existingUser.id,
            firebase_uid: supabaseUser.id,
          },
        });
        return;
      }

      // ✅ CASE B: User in DB but NO Supabase account - create it (first-time setup)
      console.log('🆕 Creating Supabase account for existing database user...');

      try {
        const { data: newAuthUser, error: createError } = await supabase.auth.admin.createUser({
          email: email,
          password: password,
          email_confirm: true,
          user_metadata: {
            full_name: existingUser.full_name,
            phone: existingUser.phone,
            registration_type: existingUser.registration_type,
            district: existingUser.district,
            village: existingUser.village,
          },
        });

        if (createError) {
          console.error('❌ Failed to create Supabase user:', createError);
          res.status(500).json({
            success: false,
            error: `Failed to create account: ${createError.message}`,
          });
          return;
        }

        console.log('✅ Supabase account created:', newAuthUser.user.id);

        // Update user's firebase_uid in database
        const { error: updateError } = await supabase
          .from('users')
          .update({ firebase_uid: newAuthUser.user.id })
          .eq('id', existingUser.id);

        if (updateError) {
          console.error('⚠️ Failed to update firebase_uid:', updateError);
        } else {
          console.log('✅ firebase_uid updated in database');
        }

        // Generate tokens
        const accessToken = JWTUtil.generateAccessToken(
          existingUser.id,
          existingUser.phone,
          existingUser.email,
          'email'
        );

        const refreshToken = JWTUtil.generateRefreshToken(existingUser.id);

        // Update refresh token and last login
        await supabase
          .from('users')
          .update({
            refresh_token: refreshToken,
            refresh_token_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
            last_login_at: new Date().toISOString(),
          })
          .eq('id', existingUser.id);

        console.log('✅ First-time setup completed');

        res.json({
          success: true,
          first_time_setup: true,
          message: 'Account created successfully',
          data: {
            access_token: accessToken,
            refresh_token: refreshToken,
            user_id: existingUser.id,
            firebase_uid: newAuthUser.user.id,
          },
        });
        return;
      } catch (createUserError: any) {
        console.error('❌ Error creating Supabase user:', createUserError);
        res.status(500).json({
          success: false,
          error: 'Failed to create account',
        });
        return;
      }
    } catch (error: any) {
      console.error('❌ Server error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
      });
    }
  }

  // =====================================================
  // REGISTER CHAIRMAN (Self-registration)
  // =====================================================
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
        firebase_uid,
      } = req.body;

      console.log('═══════════════════════════════════');
      console.log('CHAIRMAN REGISTRATION REQUEST');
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

      const final_firebase_uid = firebase_uid || `CHAIRMAN_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      const { data: newChairman, error: insertError } = await supabase
        .from('users')
        .insert({
          firebase_uid: final_firebase_uid,
          full_name,
          phone: phone || `NO_PHONE_${email || Date.now()}`,
          email: email || null,
          registration_type: 'founderChairman',
          hierarchy_level: 7,
          state: 'Maharashtra',
          district: district || 'Maharashtra',
          village: village || 'Headquarters',
          address: address || null,
          dob: dob || null,
          gender: gender || null,
          pin_hash,
          encrypted_recovery_key: encrypted_recovery_key || null,
          recovery_key_salt: recovery_key_salt || null,
          agreement_accepted: true,
          agreement_accepted_at: new Date().toISOString(),
          is_active: true,
          is_verified: false,
          verification_status: 'pending',
        })
        .select()
        .single();

      if (insertError) {
        console.error('❌ Chairman creation error:', insertError);
        throw new Error(`Failed to create chairman: ${insertError.message}`);
      }

      const { data: verifiedChairman, error: updateError } = await supabase
        .from('users')
        .update({
          is_verified: true,
          verification_status: 'approved',
          verified_by: newChairman.id,
          verified_at: new Date().toISOString(),
        })
        .eq('id', newChairman.id)
        .select()
        .single();

      if (updateError) {
        console.error('❌ Chairman verification error:', updateError);
        throw new Error(`Failed to verify chairman: ${updateError.message}`);
      }

      const accessToken = JWTUtil.generateAccessToken(
        verifiedChairman.id,
        phone || undefined,
        email || undefined,
        phone ? 'phone' : 'email'
      );
      const refreshToken = JWTUtil.generateRefreshToken(verifiedChairman.id);

      await supabase
        .from('users')
        .update({
          refresh_token: refreshToken,
          refresh_token_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          last_login_at: new Date().toISOString(),
        })
        .eq('id', verifiedChairman.id);

      console.log('✅ CHAIRMAN ACCOUNT CREATED & VERIFIED');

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
          is_verified: verifiedChairman.is_verified,
          access_token: accessToken,
          refresh_token: refreshToken,
        },
      });
    } catch (error: any) {
      console.error('❌ Chairman registration error:', error);
      AuthController.handleError(error, res);
    }
  }
  // =====================================================
  // REGISTER LEADER (Self-registration)
  // =====================================================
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

      if (authType === 'unknown') {
        res.status(400).json({
          success: false,
          error: 'Invalid firebase_uid format',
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
          error: `Vibhag "${village}" already exists in ${district}`,
        });
        return;
      }

      const { data: newUser, error: userError } = await supabase
        .from('users')
        .insert({
          firebase_uid,
          full_name,
          phone: phone || `NO_PHONE_${email || Date.now()}`,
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
        })
        .select()
        .single();

      if (userError || !newUser) {
        console.error('User creation error:', userError);
        res.status(500).json({ success: false, error: 'Failed to create user account' });
        return;
      }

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
          access_token: accessToken,
          refresh_token: refreshToken,
        },
      });
    } catch (error: any) {
      console.error('Leader registration error:', error);
      AuthController.handleError(error, res);
    }
  }

  // =====================================================
  // REGISTER MEMBER (Self-registration for Sabhasadh)
  // =====================================================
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

      if (!firebase_uid || !full_name || !registration_type) {
        res.status(400).json({ success: false, error: 'Missing required fields' });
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
        res.status(409).json({
          success: false,
          error: 'User already registered with this account',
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
          res.status(409).json({ success: false, error: 'Phone number already registered' });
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
        res.status(404).json({ success: false, error: 'Vibhag not found' });
        return;
      }

      const { data: newUser, error: userError } = await supabase
        .from('users')
        .insert({
          firebase_uid,
          full_name,
          phone: phone || `NO_PHONE_${email || Date.now()}`,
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
        })
        .select()
        .single();

      if (userError) {
        console.error('Database error:', userError);
        throw userError;
      }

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
          leader_id: newUser.leader_id,
          access_token: accessToken,
          refresh_token: refreshToken,
        },
      });
    } catch (error: any) {
      console.error('Member registration error:', error);
      AuthController.handleError(error, res);
    }
  }

  // =====================================================
  // ✅ UPDATED: REGISTER USER BY ADMIN
  // =====================================================
  static async registerUserByAdmin(req: Request, res: Response): Promise<void> {
    try {
      const {
        full_name,
        phone,
        email,
        registration_type,
        dob,
        gender,
        address,
        district,
        village,
        state,
        division,
        zone,
        cluster,
        mini_cluster,
        aadhaar_url,
        pan_url,
        photo_url,
        superior_id,
      } = req.body;

      console.log('═══════════════════════════════════');
      console.log('ADMIN USER REGISTRATION');
      console.log('Superior ID:', superior_id);
      console.log('Email:', email);
      console.log('Phone:', phone);
      console.log('Registration Type:', registration_type);

      if (!full_name || !registration_type) {
        res.status(400).json({
          success: false,
          error: 'full_name and registration_type are required',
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

      if (!superior_id) {
        res.status(400).json({
          success: false,
          error: 'superior_id is required',
        });
        return;
      }

      const { data: superior, error: superiorError } = await supabase
        .from('users')
        .select('id, registration_type, hierarchy_level, organizational_unit_id')
        .eq('id', superior_id)
        .is('deleted_at', null)
        .single();

      if (superiorError || !superior) {
        res.status(404).json({
          success: false,
          error: 'Superior user not found',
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
          res.status(400).json({
            success: false,
            error: 'Phone number already registered',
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
          res.status(400).json({
            success: false,
            error: 'Email already registered',
          });
          return;
        }
      }

      const hierarchyLevel = await supabase.rpc('calculate_hierarchy_level', {
        reg_type: registration_type,
      });

      const userHierarchyLevel = hierarchyLevel.data || 0;

      const canCreateSameLevel =
        superior.registration_type === 'founderChairman' || superior.registration_type === 'cto';

      if (canCreateSameLevel) {
        if (userHierarchyLevel > superior.hierarchy_level) {
          res.status(403).json({
            success: false,
            error: `You can only create users at your level (${superior.hierarchy_level}) or below`,
          });
          return;
        }
      } else {
        if (userHierarchyLevel >= superior.hierarchy_level) {
          res.status(403).json({
            success: false,
            error: `You can only create users below your level (${superior.hierarchy_level})`,
          });
          return;
        }
      }

      // ✅ UPDATED: Use PENDING_SETUP_ prefix for email users
      const tempFirebaseUid = email ? `PENDING_SETUP_${email}` : `PENDING_${Date.now()}_${phone}`;

      let organizational_unit_id: string | null = superior.organizational_unit_id;
      let vibhag_id: string | null = null;
      let leader_id: string | null = null;

      if (userHierarchyLevel === 0 && registration_type === 'leader') {
        if (!district || !village) {
          res.status(400).json({
            success: false,
            error: 'District and village are required for leader registration',
          });
          return;
        }

        const { data: existingVibhag } = await supabase
          .from('vibhags')
          .select('id')
          .eq('district', district)
          .eq('vibhag_name', village)
          .is('deleted_at', null)
          .single();

        if (existingVibhag) {
          res.status(400).json({
            success: false,
            error: `Vibhag "${village}" already exists in ${district}`,
          });
          return;
        }

        const { data: newUser, error: userError } = await supabase
          .from('users')
          .insert({
            firebase_uid: tempFirebaseUid,
            full_name,
            phone: phone || `NO_PHONE_${email || Date.now()}`,
            email: email || null,
            registration_type,
            hierarchy_level: userHierarchyLevel,
            district,
            village,
            address,
            dob,
            gender,
            aadhaar_url,
            pan_url,
            photo_url,
            superior_id,
            pin_hash: null,
            encrypted_recovery_key: null,
            recovery_key_salt: null,
            agreement_accepted: false,
            is_active: true,
            is_verified: false,
            verification_status: 'pending',
          })
          .select()
          .single();

        if (userError || !newUser) {
          res.status(500).json({ success: false, error: 'Failed to create user' });
          return;
        }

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
          res.status(500).json({ success: false, error: 'Failed to create vibhag' });
          return;
        }

        await supabase.from('users').update({ vibhag_id: newVibhag.id }).eq('id', newUser.id);

        res.status(201).json({
          success: true,
          message: 'Leader account created. User should login to complete setup.',
          data: {
            user_id: newUser.id,
            vibhag_id: newVibhag.id,
            full_name: newUser.full_name,
            phone: newUser.phone,
            email: newUser.email,
            registration_type: newUser.registration_type,
            hierarchy_level: newUser.hierarchy_level,
            setup_required: true,
          },
        });
        return;
      }

      if (
        userHierarchyLevel === 0 &&
        ['sabhasadh', 'secretary', 'treasurer', 'leaderAssistant'].includes(registration_type)
      ) {
        if (!district || !village) {
          res.status(400).json({
            success: false,
            error: 'District and village are required',
          });
          return;
        }

        const { data: vibhag } = await supabase
          .from('vibhags')
          .select('id, leader_id')
          .eq('district', district)
          .eq('vibhag_name', village)
          .is('deleted_at', null)
          .single();

        if (!vibhag) {
          res.status(404).json({
            success: false,
            error: `Vibhag "${village}" not found in ${district}`,
          });
          return;
        }

        vibhag_id = vibhag.id;
        leader_id = vibhag.leader_id;
      }

      if (userHierarchyLevel >= 1) {
        const { data: orgUnit, error: orgError } = await supabase.rpc('get_org_unit_by_path', {
          p_state: state || null,
          p_division: division || null,
          p_zone: zone || null,
          p_cluster: cluster || null,
          p_mini_cluster: mini_cluster || null,
        });

        if (orgError || !orgUnit || orgUnit.length === 0) {
          console.log('⚠️ Organizational unit not found. Creating automatically...');
          
          let unit_type = 'unknown';
          let unit_name = 'Unknown';
          
          if (userHierarchyLevel === 1) { unit_type = 'mini_cluster'; unit_name = mini_cluster; }
          else if (userHierarchyLevel === 2) { unit_type = 'cluster'; unit_name = cluster; }
          else if (userHierarchyLevel === 3) { unit_type = 'zone'; unit_name = zone; }
          else if (userHierarchyLevel === 4) { unit_type = 'division'; unit_name = division; }
          else if (userHierarchyLevel === 5) { unit_type = 'state'; unit_name = state; }
          else if (userHierarchyLevel === 6) { unit_type = 'national'; unit_name = 'National'; }
          
          if (!unit_name) {
             res.status(400).json({ success: false, error: 'Incomplete location data to create organizational unit' });
             return;
          }

          const newUnit = {
            unit_name,
            unit_type,
            hierarchy_level: userHierarchyLevel,
            state: state || null,
            division: division || null,
            zone: zone || null,
            cluster: cluster || null,
            mini_cluster: mini_cluster || null,
            district: district || null,
            is_active: true,
            verification_status: 'approved',
            unit_code: `${unit_type.toUpperCase()}-${Date.now()}`
          };

          const { data: insertedUnit, error: insertError } = await supabase
            .from('organizational_units')
            .insert([newUnit])
            .select()
            .single();

          if (insertError || !insertedUnit) {
            console.error('❌ Failed to auto-create organizational unit:', insertError);
            res.status(500).json({
              success: false,
              error: 'Failed to auto-create missing organizational unit',
            });
            return;
          }
          
          console.log(`✅ Auto-created organizational unit: ${unit_name} (${insertedUnit.id})`);
          organizational_unit_id = insertedUnit.id;
        } else {
          organizational_unit_id = orgUnit[0].id;
        }
      }

      const { data: newUser, error: userError } = await supabase
        .from('users')
        .insert({
          firebase_uid: tempFirebaseUid,
          full_name,
          phone: phone || `NO_PHONE_${email || Date.now()}`,
          email: email || null,
          registration_type,
          hierarchy_level: userHierarchyLevel,
          state,
          division,
          zone,
          cluster,
          mini_cluster,
          district,
          village,
          address,
          dob,
          gender,
          aadhaar_url,
          pan_url,
          photo_url,
          pin_hash: null,
          encrypted_recovery_key: null,
          recovery_key_salt: null,
          agreement_accepted: false,
          organizational_unit_id,
          vibhag_id,
          leader_id,
          superior_id,
          is_active: true,
          is_verified: false,
          verification_status: 'pending',
        })
        .select()
        .single();

      if (userError || !newUser) {
        res.status(500).json({
          success: false,
          error: `Failed to create user: ${userError?.message}`,
        });
        return;
      }

      console.log('✅ User created successfully:', newUser.id);

      res.status(201).json({
        success: true,
        message: 'User account created. User should login to complete setup.',
        data: {
          user_id: newUser.id,
          full_name: newUser.full_name,
          phone: newUser.phone,
          email: newUser.email,
          registration_type: newUser.registration_type,
          hierarchy_level: newUser.hierarchy_level,
          setup_required: true,
        },
      });
    } catch (error: any) {
      console.error('❌ Registration error:', error);
      AuthController.handleError(error, res);
    }
  }
  // =====================================================
  // ✅ UPDATED: COMPLETE FIRST-TIME SETUP
  // =====================================================
  static async completeFirstTimeSetup(req: Request, res: Response): Promise<void> {
    try {
      const {
        phone,
        email,
        firebase_uid,
        supabase_uid, // ✅ ADDED
        aadhaar_url,
        pan_url,
        photo_url,
        pin_hash,
        encrypted_recovery_key,
        recovery_key_salt,
        agreement_accepted,
      } = req.body;

      console.log('═══════════════════════════════════');
      console.log('FIRST TIME SETUP');
      console.log('Phone:', phone);
      console.log('Email:', email);
      console.log('Firebase UID:', firebase_uid);
      console.log('Supabase UID:', supabase_uid);

      // ✅ Use supabase_uid if provided, otherwise firebase_uid
      const uid = supabase_uid || firebase_uid;

      if (!uid && !phone && !email) {
        res.status(400).json({
          success: false,
          error: 'UID or phone/email is required',
        });
        return;
      }

      if (!pin_hash) {
        res.status(400).json({
          success: false,
          error: 'PIN is required',
        });
        return;
      }

      if (!agreement_accepted) {
        res.status(400).json({
          success: false,
          error: 'Agreement must be accepted',
        });
        return;
      }

      let query = supabase.from('users').select('*').is('deleted_at', null);

      if (phone) {
        query = query.eq('phone', phone);
      } else if (email) {
        query = query.eq('email', email);
      } else {
        res.status(400).json({
          success: false,
          error: 'Phone or email is required',
        });
        return;
      }

      const { data: user, error: userError } = await query.single();

      if (userError || !user) {
        res.status(404).json({
          success: false,
          error: 'User not found. Please contact your administrator.',
        });
        return;
      }

      if (user.pin_hash && user.agreement_accepted) {
        res.status(400).json({
          success: false,
          error: 'Setup already completed. Please login.',
        });
        return;
      }

      const { data: updatedUser, error: updateError } = await supabase
        .from('users')
        .update({
          firebase_uid: uid, // ✅ UPDATED: Use uid (could be supabase_uid or firebase_uid)
          aadhaar_url: aadhaar_url || user.aadhaar_url,
          pan_url: pan_url || user.pan_url,
          photo_url: photo_url || user.photo_url,
          pin_hash,
          encrypted_recovery_key,
          recovery_key_salt,
          agreement_accepted: true,
          agreement_accepted_at: new Date().toISOString(),
          last_login_at: new Date().toISOString(),
        })
        .eq('id', user.id)
        .select()
        .single();

      if (updateError || !updatedUser) {
        res.status(500).json({
          success: false,
          error: 'Failed to complete setup',
        });
        return;
      }

      console.log('✅ Setup completed for user:', updatedUser.id);

      const accessToken = JWTUtil.generateAccessToken(
        updatedUser.id,
        updatedUser.phone || undefined,
        updatedUser.email || undefined,
        phone ? 'phone' : 'email'
      );
      const refreshToken = JWTUtil.generateRefreshToken(updatedUser.id);

      await supabase
        .from('users')
        .update({
          refresh_token: refreshToken,
          refresh_token_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        })
        .eq('id', updatedUser.id);

      res.status(200).json({
        success: true,
        message: 'Setup completed successfully',
        data: {
          user_id: updatedUser.id,
          firebase_uid: updatedUser.firebase_uid,
          full_name: updatedUser.full_name,
          phone: updatedUser.phone,
          email: updatedUser.email,
          registration_type: updatedUser.registration_type,
          hierarchy_level: updatedUser.hierarchy_level,
          is_verified: updatedUser.is_verified,
          access_token: accessToken,
          refresh_token: refreshToken,
        },
      });
    } catch (error: any) {
      console.error('❌ Setup error:', error);
      AuthController.handleError(error, res);
    }
  }

  // =====================================================
  // GET AVAILABLE LEADERS
  // =====================================================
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
          },
        ],
      });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  // =====================================================
  // COMPLETE REGISTRATION (Legacy)
  // =====================================================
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

      if (!phone && !email) {
        res.status(400).json({ success: false, error: 'Either phone or email is required' });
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

      const { data: newUser, error: insertError } = await supabase
        .from('users')
        .insert({
          firebase_uid,
          phone: phone || `NO_PHONE_${email || Date.now()}`,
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
        })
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
          access_token: accessToken,
          refresh_token: refreshToken,
        },
      });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  // =====================================================
  // LOGIN WITH PIN
  // =====================================================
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
        res.status(404).json({ success: false, error: 'User not found' });
        return;
      }

      if (user.account_status === 'SUSPENDED' || user.account_status === 'BANNED' || !user.is_active) {
        let reason = 'Administrator action.';
        if (user.verification_notes && user.verification_notes.includes('Reason:')) {
          const parts = user.verification_notes.split('Reason:');
          reason = parts[parts.length - 1].split('\n')[0].trim();
        }
        res.status(403).json({
          success: false,
          error: `Your account has been ${user.account_status ? user.account_status.toLowerCase() : 'deactivated'}.\nReason: ${reason}`,
          account_status: user.account_status || 'INACTIVE'
        });
        return;
      }

      if (!user.pin_hash) {
        res.status(400).json({
          success: false,
          error: 'PIN not set. Please complete setup first.',
          setup_required: true,
        });
        return;
      }

      if (user.pin_hash !== pin_hash) {
        res.status(401).json({ success: false, error: 'Invalid PIN' });
        return;
      }

      const accessToken = JWTUtil.generateAccessToken(
        user.id,
        user.phone || undefined,
        user.email || undefined,
        phone ? 'phone' : 'email'
      );
      const refreshToken = JWTUtil.generateRefreshToken(user.id);

      await supabase
        .from('users')
        .update({
          refresh_token: refreshToken,
          refresh_token_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          last_login_at: new Date().toISOString(),
        })
        .eq('id', user.id);

      res.status(200).json({
        success: true,
        message: 'Login successful',
        data: {
          user_id: user.id,
          firebase_uid: user.firebase_uid,
          phone: user.phone,
          email: user.email,
          full_name: user.full_name,
          registration_type: user.registration_type,
          hierarchy_level: user.hierarchy_level,
          is_verified: user.is_verified,
          access_token: accessToken,
          refresh_token: refreshToken,
        },
      });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  // =====================================================
  // VERIFY OTP
  // =====================================================
  static async verifyOTP(req: Request, res: Response) {
    try {
      const { phone, idToken } = req.body;

      const decodedToken = await admin.auth().verifyIdToken(idToken);
      const firebaseUid = decodedToken.uid;

      const { data: user } = await supabase
        .from('users')
        .select('*')
        .eq('phone', phone)
        .is('deleted_at', null)
        .single();

      if (user) {
        if (user.account_status === 'SUSPENDED' || user.account_status === 'BANNED' || !user.is_active) {
          let reason = 'Administrator action.';
          if (user.verification_notes && user.verification_notes.includes('Reason:')) {
            const parts = user.verification_notes.split('Reason:');
            reason = parts[parts.length - 1].split('\n')[0].trim();
          }
          res.status(403).json({
            success: false,
            error: `Your account has been ${user.account_status ? user.account_status.toLowerCase() : 'deactivated'}.\nReason: ${reason}`,
            account_status: user.account_status || 'INACTIVE'
          });
          return;
        }

        const accessToken = JWTUtil.generateAccessToken(user.id, phone);
        const refreshToken = JWTUtil.generateRefreshToken(user.id);

        await supabase
          .from('users')
          .update({
            refresh_token: refreshToken,
            last_login_at: new Date().toISOString(),
          })
          .eq('id', user.id);

        res.json({
          success: true,
          data: {
            user_id: user.id,
            firebase_uid: firebaseUid,
            phone: user.phone,
            access_token: accessToken,
            refresh_token: refreshToken,
            user_exists: true,
          },
        });
      } else {
        res.json({
          success: true,
          data: {
            firebase_uid: firebaseUid,
            phone,
            user_exists: false,
          },
        });
      }
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }

  // =====================================================
  // SAVE AGREEMENT
  // =====================================================
  static async saveAgreement(req: Request, res: Response) {
    try {
      const { agreement_accepted } = req.body;
      const userId = (req as any).user?.id;

      if (!userId) {
        res.status(401).json({ success: false, error: 'Unauthorized' });
        return;
      }

      await supabase
        .from('users')
        .update({
          agreement_accepted,
          agreement_accepted_at: new Date().toISOString(),
        })
        .eq('id', userId);

      res.json({
        success: true,
        message: 'Agreement saved successfully',
      });
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }

  // =====================================================
  // SAVE RECOVERY KEY
  // =====================================================
  static async saveRecoveryKey(req: Request, res: Response) {
    try {
      const { encrypted_recovery_key, recovery_key_salt } = req.body;
      const userId = (req as any).user?.id;

      if (!userId) {
        res.status(401).json({ success: false, error: 'Unauthorized' });
        return;
      }

      await supabase
        .from('users')
        .update({
          encrypted_recovery_key,
          recovery_key_salt,
        })
        .eq('id', userId);

      res.json({
        success: true,
        message: 'Recovery key saved successfully',
      });
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }

  // =====================================================
  // RECOVER PASSKEY
  // =====================================================
  static async recoverPasskey(req: Request, res: Response) {
    try {
      const { phone, email, recovery_key } = req.body;

      let query = supabase.from('users').select('*').is('deleted_at', null);

      if (phone) {
        query = query.eq('phone', phone);
      } else if (email) {
        query = query.eq('email', email);
      } else {
        res.status(400).json({ success: false, error: 'Phone or email is required' });
        return;
      }

      const { data: user, error } = await query.single();

      if (error || !user) {
        res.status(404).json({ success: false, error: 'User not found' });
        return;
      }

      if (!user.encrypted_recovery_key || !user.recovery_key_salt) {
        res.status(404).json({ success: false, error: 'No recovery key found' });
        return;
      }

      res.json({
        success: true,
        data: {
          encrypted_recovery_key: user.encrypted_recovery_key,
          recovery_key_salt: user.recovery_key_salt,
        },
      });
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }

  // =====================================================
  // VERIFY RECOVERY PASSKEY
  // =====================================================
  static async verifyRecoveryPasskey(req: Request, res: Response) {
    try {
      const { phone, email, recovery_passkey } = req.body;

      let query = supabase.from('users').select('*').is('deleted_at', null);

      if (phone) {
        query = query.eq('phone', phone);
      } else if (email) {
        query = query.eq('email', email);
      } else {
        res.status(400).json({ success: false, error: 'Phone or email is required' });
        return;
      }

      const { data: user, error } = await query.single();

      if (error || !user) {
        res.status(404).json({ success: false, error: 'User not found' });
        return;
      }

      res.json({
        success: true,
        data: {
          user_id: user.id,
          phone: user.phone,
          email: user.email,
        },
      });
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }

  // =====================================================
  // VERIFY SESSION
  // =====================================================
  static async verifySession(req: Request, res: Response) {
    try {
      const { user_id, refresh_token } = req.body;

      const { data: user, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', user_id)
        .eq('refresh_token', refresh_token)
        .is('deleted_at', null)
        .single();

      if (error || !user) {
        res.status(401).json({ success: false, error: 'Invalid session' });
        return;
      }

      if (user.refresh_token_expires_at && new Date(user.refresh_token_expires_at) < new Date()) {
        res.status(401).json({ success: false, error: 'Session expired' });
        return;
      }

      const accessToken = JWTUtil.generateAccessToken(
        user.id,
        user.phone || undefined,
        user.email || undefined,
        user.phone ? 'phone' : 'email'
      );

      res.json({
        success: true,
        data: {
          access_token: accessToken,
          user: {
            id: user.id,
            phone: user.phone,
            email: user.email,
            full_name: user.full_name,
            registration_type: user.registration_type,
          },
        },
      });
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }

  // =====================================================
  // SEND EMAIL LOGIN LINK
  // =====================================================
  static async sendEmailLoginLink(req: Request, res: Response) {
    try {
      const { email } = req.body;

      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: process.env.EMAIL_REDIRECT_URL,
        },
      });

      if (error) throw error;

      res.json({
        success: true,
        message: 'Login link sent to email',
      });
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }

  // =====================================================
  // LOGIN WITH EMAIL PASSWORD
  // =====================================================
  static async loginWithEmailPassword(req: Request, res: Response) {
    try {
      const { email, password } = req.body;

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) throw error;

      res.json({
        success: true,
        data: {
          access_token: data.session?.access_token,
          refresh_token: data.session?.refresh_token,
          user: data.user,
        },
      });
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }

  // =====================================================
  // REGISTER WITH EMAIL PASSWORD
  // =====================================================
  static async registerWithEmailPassword(req: Request, res: Response) {
    try {
      const { email, password, full_name, registration_type } = req.body;

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name,
            registration_type,
          },
        },
      });

      if (error) throw error;

      res.status(201).json({
        success: true,
        message: 'Registration successful',
        data: {
          user: data.user,
          session: data.session,
        },
      });
    } catch (error) {
      AuthController.handleError(error, res);
    }
  }
}