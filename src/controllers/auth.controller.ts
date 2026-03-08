import { Request, Response } from 'express';
import { supabase } from '../config/supabase.config';
import { JWTUtil } from '../utils/jwt.util';
import { Validators } from '../utils/validators.util';
import { InvitationService } from '../services/invitation.service';
import { OrgUnitService } from '../services/orgUnit.service';
import { RegistrationType } from '../types/user.types';

// ─────────────────────────────────────────────────────────────
// Role sets
// ─────────────────────────────────────────────────────────────

/** Roles that can self-register (no invitation required) */
const SELF_REGISTER_ROLES: RegistrationType[] = [
  RegistrationType.LEADER,
  RegistrationType.LEADERASSISTANT,
  RegistrationType.SABHASADH,
];

/** Only founder chairman — requires hidden activation code AND unique constraint */
const CHAIRMAN_ROLE = RegistrationType.FOUNDER_CHAIRMAN;

export class AuthController {
  // ─────────────────────────────────────────────────────────
  // HELPERS
  // ─────────────────────────────────────────────────────────

  private static handleError(error: any, res: Response): void {
    const statusCode = error.statusCode || 500;
    const message = error.message || 'Internal server error';
    res.status(statusCode).json({ success: false, message });
  }

  /** Generate access + refresh tokens and persist refresh token */
  private static async issueTokens(
    userId: string,
    phone: string | null,
    email: string | null
  ): Promise<{ access_token: string; refresh_token: string }> {
    const accessToken = JWTUtil.generateAccessToken(userId, phone ?? undefined, email ?? undefined, 'email');
    const refreshToken = JWTUtil.generateRefreshToken(userId);

    const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

    // Store in dedicated refresh_tokens table (Phase 2 security hardening)
    await supabase.from('refresh_tokens').upsert(
      {
        user_id: userId,
        token: refreshToken,
        expires_at: refreshExpiresAt.toISOString(),
        revoked: false,
      },
      { onConflict: 'user_id' }
    );

    // Also update users.last_login_at
    await supabase
      .from('users')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', userId);

    return { access_token: accessToken, refresh_token: refreshToken };
  }

  private static normalizePhone(phone?: string): string | null {
    if (!phone || phone.trim().length === 0) return null;
    return Validators.normalizePhone(phone.trim());
  }

  // ─────────────────────────────────────────────────────────
  // POST /auth/login
  // ─────────────────────────────────────────────────────────
  /**
   * Unified login. Uses Supabase email+password.
   * Looks up the user by auth_uid — never calls listUsers().
   */
  static async login(req: Request, res: Response): Promise<void> {
    try {
      const { email, password } = req.body;

      if (!email || !password) {
        res.status(400).json({ success: false, message: 'Email and password are required' });
        return;
      }

      // Step 1: Authenticate with Supabase
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: email.toLowerCase().trim(),
        password,
      });

      if (authError || !authData.user) {
        res.status(401).json({
          success: false,
          message: 'Invalid email or password. Please try again.',
        });
        return;
      }

      const supabaseUid = authData.user.id;

      // Step 2: Look up user by auth_uid (O(1) — never listUsers())
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('id, email, phone, full_name, registration_type, hierarchy_level, is_active, account_status, verification_notes, deleted_at')
        .eq('auth_uid', supabaseUid)
        .is('deleted_at', null)
        .maybeSingle();

      if (userError || !user) {
        res.status(404).json({
          success: false,
          message: 'User profile not found. Your account may not be fully set up yet. Please contact your administrator.',
        });
        return;
      }

      // Step 3: Check account status
      if (!user.is_active || user.account_status === 'SUSPENDED' || user.account_status === 'BANNED') {
        let reason = 'Please contact your administrator.';
        if (user.verification_notes?.includes('Reason:')) {
          reason = user.verification_notes.split('Reason:').pop()?.split('\n')[0].trim() ?? reason;
        }
        res.status(403).json({
          success: false,
          message: `Your account has been ${user.account_status?.toLowerCase() ?? 'deactivated'}. Reason: ${reason}`,
          account_status: user.account_status ?? 'INACTIVE',
        });
        return;
      }

      // Step 4: Issue tokens
      const tokens = await AuthController.issueTokens(user.id, user.phone, user.email);

      res.status(200).json({
        success: true,
        message: 'Login successful',
        data: {
          user_id: user.id,
          full_name: user.full_name,
          email: user.email,
          phone: user.phone,
          registration_type: user.registration_type,
          hierarchy_level: user.hierarchy_level,
          supabase_access_token: authData.session?.access_token,
          supabase_refresh_token: authData.session?.refresh_token,
          ...tokens,
        },
      });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  // ─────────────────────────────────────────────────────────
  // POST /auth/register-self
  // ─────────────────────────────────────────────────────────
  /**
   * Self-registration for village-level users (leader, leaderAssistant, sabhasadh)
   * and the founder chairman (requires activation code).
   */
  static async registerSelf(req: Request, res: Response): Promise<void> {
    try {
      const {
        email,
        password,
        full_name,
        phone,
        registration_type,
        district,
        village,
        vibhag_id,
        leader_id,
        dob,
        gender,
        address,
        aadhaar_url,
        photo_url,
        pin_hash,
        encrypted_recovery_key,
        recovery_key_salt,
        agreement_accepted,
        chairman_activation_code,
      } = req.body;

      // ── Validate registration_type ───────────────────────
      const isChairman = registration_type === CHAIRMAN_ROLE;
      const isSelfRegAllowed =
        isChairman || SELF_REGISTER_ROLES.includes(registration_type as RegistrationType);

      if (!isSelfRegAllowed) {
        res.status(403).json({
          success: false,
          message: `Self-registration is not allowed for role "${registration_type}". You must be invited by your superior.`,
        });
        return;
      }

      // ── Chairman guard ────────────────────────────────────
      if (isChairman) {
        const expectedCode = process.env.CHAIRMAN_ACTIVATION_CODE;
        if (!expectedCode || !chairman_activation_code || chairman_activation_code !== expectedCode) {
          res.status(403).json({
            success: false,
            message: 'Invalid chairman activation code.',
          });
          return;
        }

        // Enforce uniqueness: only 1 active chairman
        const { data: existingChairman } = await supabase
          .from('users')
          .select('id')
          .eq('registration_type', 'founderChairman')
          .eq('is_active', true)
          .is('deleted_at', null)
          .maybeSingle();

        if (existingChairman) {
          res.status(409).json({
            success: false,
            message: 'A Chairman account already exists. There can only be one active Chairman.',
          });
          return;
        }
      }

      // ── Required fields ──────────────────────────────────
      if (!email || !password || !full_name || !registration_type) {
        res.status(400).json({ success: false, message: 'email, password, full_name, and registration_type are required' });
        return;
      }

      if (!agreement_accepted) {
        res.status(400).json({ success: false, message: 'You must accept the agreement to register.' });
        return;
      }

      if (!aadhaar_url && !photo_url) {
        res.status(400).json({ success: false, message: 'At least one identity document (Aadhaar or Photo) is required.' });
        return;
      }

      if (!pin_hash) {
        res.status(400).json({ success: false, message: 'PIN is required to secure your account.' });
        return;
      }

      const normalizedEmail = email.toLowerCase().trim();
      const normalizedPhone = AuthController.normalizePhone(phone);

      if (!isChairman && !normalizedPhone) {
        res.status(400).json({ success: false, message: 'Phone number is required.' });
        return;
      }

      // ── Duplicate check ──────────────────────────────────
      const { data: existingEmail } = await supabase
        .from('users')
        .select('id')
        .eq('email', normalizedEmail)
        .is('deleted_at', null)
        .maybeSingle();

      if (existingEmail) {
        res.status(409).json({ success: false, message: 'This email is already registered. Please login instead.' });
        return;
      }

      if (normalizedPhone) {
        const { data: existingPhone } = await supabase
          .from('users')
          .select('id')
          .eq('phone', normalizedPhone)
          .is('deleted_at', null)
          .maybeSingle();

        if (existingPhone) {
          res.status(409).json({ success: false, message: 'This phone number is already registered.' });
          return;
        }
      }

      // ── Leader: validate vibhag doesn't already exist ────
      if (registration_type === RegistrationType.LEADER) {
        if (!district || !village) {
          res.status(400).json({ success: false, message: 'District and village name are required for Leader registration.' });
          return;
        }
        const { data: existingVibhag } = await supabase
          .from('vibhags')
          .select('id')
          .eq('district', district)
          .eq('vibhag_name', village)
          .is('deleted_at', null)
          .maybeSingle();

        if (existingVibhag) {
          res.status(409).json({
            success: false,
            message: `A vibhag named "${village}" already exists in ${district}. Please use a different village name.`,
          });
          return;
        }
      }

      // ── Sabhasadh / LeaderAssistant: validate vibhag ────
      if (
        registration_type === RegistrationType.SABHASADH ||
        registration_type === RegistrationType.LEADERASSISTANT
      ) {
        if (!vibhag_id && !(district && village)) {
          res.status(400).json({
            success: false,
            message: 'Please provide either vibhag_id or both district and village to associate with a vibhag.',
          });
          return;
        }
      }

      // ── Create Supabase Auth account ──────────────────────
      const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: true,
      });

      if (authError || !authUser.user) {
        const isDuplicateAuth = authError?.message?.toLowerCase().includes('already');
        res.status(isDuplicateAuth ? 409 : 500).json({
          success: false,
          message: isDuplicateAuth
            ? 'This email is already registered in authentication. Please login instead.'
            : `Failed to create account: ${authError?.message ?? 'unknown error'}`,
        });
        return;
      }

      const authUid = authUser.user.id;

      // ── Resolve vibhag for sabhasadh / leaderAssistant ──
      let resolvedVibhagId: string | null = vibhag_id ?? null;
      let resolvedLeaderId: string | null = leader_id ?? null;

      if (!resolvedVibhagId && district && village) {
        const { data: vibhag } = await supabase
          .from('vibhags')
          .select('id, leader_id')
          .eq('district', district)
          .eq('vibhag_name', village)
          .is('deleted_at', null)
          .maybeSingle();

        if (!vibhag) {
          // Cleanup the Supabase Auth user we just created
          await supabase.auth.admin.deleteUser(authUid);
          res.status(404).json({
            success: false,
            message: `No vibhag found for village "${village}" in ${district}. Please verify the details or contact your leader.`,
          });
          return;
        }
        resolvedVibhagId = vibhag.id;
        resolvedLeaderId = vibhag.leader_id;
      }

      // ── Insert user record ───────────────────────────────
      const hierarchyLevel = isChairman ? 7 : 0;

      const { data: newUser, error: insertError } = await supabase
        .from('users')
        .insert({
          auth_uid: authUid,
          full_name,
          email: normalizedEmail,
          phone: normalizedPhone ?? `NO_PHONE_${normalizedEmail}`,
          registration_type,
          hierarchy_level: hierarchyLevel,
          district: district ?? null,
          village: village ?? null,
          address: address ?? null,
          dob: dob ?? null,
          gender: gender ?? null,
          aadhaar_url: aadhaar_url ?? null,
          photo_url: photo_url ?? null,
          pin_hash,
          encrypted_recovery_key: encrypted_recovery_key ?? null,
          recovery_key_salt: recovery_key_salt ?? null,
          agreement_accepted: true,
          agreement_accepted_at: new Date().toISOString(),
          vibhag_id: resolvedVibhagId,
          leader_id: resolvedLeaderId,
          is_active: true,
          is_verified: isChairman, // Chairman auto-verified; others need admin verification
          verification_status: isChairman ? 'approved' : 'pending',
          verified_by: isChairman ? null : null,
          verified_at: isChairman ? new Date().toISOString() : null,
        })
        .select('id, email, phone, full_name, registration_type, hierarchy_level')
        .single();

      if (insertError || !newUser) {
        // Cleanup Supabase Auth user
        await supabase.auth.admin.deleteUser(authUid);
        res.status(500).json({
          success: false,
          message: `Failed to create user profile: ${insertError?.message ?? 'unknown error'}`,
        });
        return;
      }

      // ── For leader: create vibhag automatically ──────────
      if (registration_type === RegistrationType.LEADER) {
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
          .select('id')
          .single();

        if (vibhagError || !newVibhag) {
          // Roll back — delete user
          await supabase.from('users').delete().eq('id', newUser.id);
          await supabase.auth.admin.deleteUser(authUid);
          res.status(500).json({ success: false, message: 'Failed to create your vibhag. Please try again.' });
          return;
        }

        // Link vibhag back to user
        await supabase.from('users').update({ vibhag_id: newVibhag.id }).eq('id', newUser.id);
      }

      const tokens = await AuthController.issueTokens(newUser.id, newUser.phone, newUser.email);

      res.status(201).json({
        success: true,
        message: isChairman
          ? 'Chairman account created successfully.'
          : `Account created. Your registration is pending verification by your ${registration_type === RegistrationType.LEADER ? 'administrator' : 'leader'}.`,
        data: {
          user_id: newUser.id,
          full_name: newUser.full_name,
          email: newUser.email,
          phone: newUser.phone,
          registration_type: newUser.registration_type,
          hierarchy_level: newUser.hierarchy_level,
          ...tokens,
        },
      });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  // ─────────────────────────────────────────────────────────
  // POST /auth/invite-user
  // ─────────────────────────────────────────────────────────
  /**
   * Invite a user at any level. JWT-protected.
   * Superior user creates the invitation; frontend delivers the token.
   * No user record is created yet.
   */
  static async inviteUser(req: Request, res: Response): Promise<void> {
    try {
      const callerUserId = (req as any).user?.userId;
      if (!callerUserId) {
        res.status(401).json({ success: false, message: 'Authentication required' });
        return;
      }

      const {
        target_email,
        target_phone,
        registration_type,
        superior_id,
        district,
        village,
        state,
        division,
        zone,
        cluster,
        mini_cluster,
        full_name,
      } = req.body;

      // ── Required fields ──────────────────────────────────
      if (!registration_type) {
        res.status(400).json({ success: false, message: 'registration_type is required' });
        return;
      }

      if (!target_email && !target_phone) {
        res.status(400).json({ success: false, message: 'Either target_email or target_phone is required' });
        return;
      }

      // ── Get caller's info ────────────────────────────────
      const { data: caller, error: callerError } = await supabase
        .from('users')
        .select('id, hierarchy_level, registration_type, is_active')
        .eq('id', callerUserId)
        .is('deleted_at', null)
        .single();

      if (callerError || !caller) {
        res.status(404).json({ success: false, message: 'Your user profile was not found.' });
        return;
      }

      if (!caller.is_active) {
        res.status(403).json({ success: false, message: 'Your account is not active.' });
        return;
      }

      // ── Calculate target hierarchy level ─────────────────
      const { data: targetLevel, error: levelError } = await supabase.rpc('calculate_hierarchy_level', {
        reg_type: registration_type,
      });

      if (levelError || targetLevel === null) {
        res.status(400).json({ success: false, message: `Unknown registration type: ${registration_type}` });
        return;
      }

      // ── Hierarchy permission check ───────────────────────
      const isFounderChairman = caller.registration_type === 'founderChairman';
      const isCTO = caller.registration_type === 'cto';
      const canCreateSameLevel = isFounderChairman || isCTO;

      if (canCreateSameLevel) {
        if (targetLevel > caller.hierarchy_level) {
          res.status(403).json({
            success: false,
            message: `You can only invite users at your level (${caller.hierarchy_level}) or below. The role "${registration_type}" is at level ${targetLevel}.`,
          });
          return;
        }
      } else {
        if (targetLevel >= caller.hierarchy_level) {
          res.status(403).json({
            success: false,
            message: `You can only invite users below your level (${caller.hierarchy_level}). The role "${registration_type}" is at level ${targetLevel}.`,
          });
          return;
        }
      }

      // ── Validate no active invitation already exists ─────
      if (target_email) {
        const { data: existingInv } = await supabase
          .from('user_invitations')
          .select('id')
          .eq('target_email', target_email.toLowerCase().trim())
          .eq('status', 'pending')
          .maybeSingle();

        if (existingInv) {
          res.status(409).json({
            success: false,
            message: 'A pending invitation already exists for this email. Revoke it before creating a new one.',
          });
          return;
        }

        // Check not already registered
        const { data: existingUser } = await supabase
          .from('users')
          .select('id')
          .eq('email', target_email.toLowerCase().trim())
          .is('deleted_at', null)
          .maybeSingle();

        if (existingUser) {
          res.status(409).json({ success: false, message: 'This email is already registered.' });
          return;
        }
      }

      // ── Create org unit if needed (but don't fail if it can't be found yet) ──
      let organizationalUnitId: string | null = null;
      if (targetLevel >= 1) {
        try {
          organizationalUnitId = await OrgUnitService.findOrCreate(targetLevel, {
            state, division, zone, cluster, mini_cluster, district,
          });
        } catch {
          // Non-fatal for invitations — the unit will be created upon activation
        }
      }

      const effectiveSuperiorId = superior_id ?? callerUserId;

      // ── Create invitation ────────────────────────────────
      const result = await InvitationService.createInvitation({
        invited_by: callerUserId,
        target_email: target_email ? target_email.toLowerCase().trim() : undefined,
        target_phone: target_phone ?? undefined,
        registration_type,
        hierarchy_level: targetLevel,
        superior_id: effectiveSuperiorId,
        organizational_unit_id: organizationalUnitId ?? undefined,
        district,
        village,
        state,
        division,
        zone,
        cluster,
        mini_cluster,
        metadata: full_name ? { full_name } : undefined,
      });

      res.status(201).json({
        success: true,
        message: 'Invitation created successfully. Share the invitation code with the user.',
        data: {
          ...result,
          expires_in_hours: 72,
          registration_type,
          target_email: target_email ?? null,
          target_phone: target_phone ?? null,
          note: 'The user must use this code along with their email and password to activate their account.',
        },
      });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  // ─────────────────────────────────────────────────────────
  // POST /auth/activate-account
  // ─────────────────────────────────────────────────────────
  /**
   * First-time account activation for invited users (L1–L6).
   * User provides: invitation_token, email, password, pin_hash, documents, agreement.
   * Creates Supabase Auth + users record atomically.
   */
  static async activateAccount(req: Request, res: Response): Promise<void> {
    let createdAuthUid: string | null = null;

    try {
      const {
        invitation_token,
        email,
        password,
        full_name,
        phone,
        dob,
        gender,
        address,
        pin_hash,
        encrypted_recovery_key,
        recovery_key_salt,
        aadhaar_url,
        photo_url,
        agreement_accepted,
      } = req.body;

      // ── Required fields ──────────────────────────────────
      const missing: string[] = [];
      if (!invitation_token) missing.push('invitation_token');
      if (!email) missing.push('email');
      if (!password) missing.push('password');
      if (!full_name) missing.push('full_name');
      if (!pin_hash) missing.push('pin_hash');

      if (missing.length > 0) {
        res.status(400).json({
          success: false,
          message: `Missing required fields: ${missing.join(', ')}`,
        });
        return;
      }

      if (!agreement_accepted) {
        res.status(400).json({ success: false, message: 'You must accept the agreement to activate your account.' });
        return;
      }

      if (!aadhaar_url && !photo_url) {
        res.status(400).json({
          success: false,
          message: 'At least one identity document (Aadhaar or Photo) must be uploaded.',
        });
        return;
      }

      const normalizedEmail = email.toLowerCase().trim();
      const normalizedPhone = AuthController.normalizePhone(phone);

      // ── Validate invitation token ─────────────────────────
      const invitation = await InvitationService.validateToken(invitation_token);

      // If invitation has a target_email, verify it matches
      if (invitation.target_email && invitation.target_email.toLowerCase() !== normalizedEmail) {
        res.status(400).json({
          success: false,
          message: 'The email you provided does not match the invitation. Please use the email the invitation was sent to.',
        });
        return;
      }

      // ── Duplicate check ──────────────────────────────────
      const { data: existingUser } = await supabase
        .from('users')
        .select('id')
        .eq('email', normalizedEmail)
        .is('deleted_at', null)
        .maybeSingle();

      if (existingUser) {
        res.status(409).json({
          success: false,
          message: 'An account with this email already exists. Please login instead.',
        });
        return;
      }

      // ── Create Supabase Auth account ──────────────────────
      const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: true,
      });

      if (authError || !authUser.user) {
        const isDuplicate = authError?.message?.toLowerCase().includes('already');
        res.status(isDuplicate ? 409 : 500).json({
          success: false,
          message: isDuplicate
            ? 'An account with this email already exists in authentication. Please login instead.'
            : `Failed to create authentication account: ${authError?.message ?? 'unknown'}`,
        });
        return;
      }

      createdAuthUid = authUser.user.id;

      // ── Resolve/create organizational unit ───────────────
      let organizationalUnitId: string | null = invitation.organizational_unit_id;
      if (!organizationalUnitId && invitation.hierarchy_level >= 1) {
        try {
          organizationalUnitId = await OrgUnitService.findOrCreate(invitation.hierarchy_level, {
            state: invitation.state ?? undefined,
            division: invitation.division ?? undefined,
            zone: invitation.zone ?? undefined,
            cluster: invitation.cluster ?? undefined,
            mini_cluster: invitation.mini_cluster ?? undefined,
            district: invitation.district ?? undefined,
          });
        } catch (orgError: any) {
          // Log but don't fail — user can be linked later
          console.error('⚠️ Could not resolve org unit during activation:', orgError.message);
        }
      }

      // ── Resolve vibhag for L0 non-leader roles ────────────
      let vibhagId: string | null = null;
      let leaderId: string | null = invitation.superior_id;

      if (invitation.hierarchy_level === 0) {
        if (invitation.village && invitation.district) {
          const { data: vibhag } = await supabase
            .from('vibhags')
            .select('id, leader_id')
            .eq('district', invitation.district)
            .eq('vibhag_name', invitation.village)
            .is('deleted_at', null)
            .maybeSingle();

          vibhagId = vibhag?.id ?? null;
          leaderId = vibhag?.leader_id ?? invitation.superior_id;
        }
      }

      // ── Insert users record ──────────────────────────────
      const { data: newUser, error: insertError } = await supabase
        .from('users')
        .insert({
          auth_uid: createdAuthUid,
          full_name: full_name ?? invitation.metadata?.full_name,
          email: normalizedEmail,
          phone: normalizedPhone ?? `NO_PHONE_${normalizedEmail}`,
          registration_type: invitation.registration_type,
          hierarchy_level: invitation.hierarchy_level,
          state: invitation.state,
          division: invitation.division,
          zone: invitation.zone,
          cluster: invitation.cluster,
          mini_cluster: invitation.mini_cluster,
          district: invitation.district,
          village: invitation.village,
          address: address ?? null,
          dob: dob ?? null,
          gender: gender ?? null,
          aadhaar_url: aadhaar_url ?? null,
          photo_url: photo_url ?? null,
          pin_hash,
          encrypted_recovery_key: encrypted_recovery_key ?? null,
          recovery_key_salt: recovery_key_salt ?? null,
          agreement_accepted: true,
          agreement_accepted_at: new Date().toISOString(),
          organizational_unit_id: organizationalUnitId,
          vibhag_id: vibhagId,
          leader_id: leaderId,
          superior_id: invitation.superior_id,
          is_active: true,
          is_verified: false,
          verification_status: 'pending',
        })
        .select('id, email, phone, full_name, registration_type, hierarchy_level')
        .single();

      if (insertError || !newUser) {
        // Roll back Supabase Auth user
        await supabase.auth.admin.deleteUser(createdAuthUid!);
        res.status(500).json({
          success: false,
          message: `Failed to create user profile: ${insertError?.message ?? 'unknown'}`,
        });
        return;
      }

      // ── Mark invitation as accepted ───────────────────────
      await InvitationService.markAccepted(invitation.id);

      // ── Issue tokens ─────────────────────────────────────
      const tokens = await AuthController.issueTokens(newUser.id, newUser.phone, newUser.email);

      res.status(201).json({
        success: true,
        message: 'Account activated successfully. Your registration is pending verification by your superior.',
        data: {
          user_id: newUser.id,
          full_name: newUser.full_name,
          email: newUser.email,
          phone: newUser.phone,
          registration_type: newUser.registration_type,
          hierarchy_level: newUser.hierarchy_level,
          ...tokens,
        },
      });
    } catch (error: any) {
      // If Supabase Auth account was created but user record failed, clean up
      if (createdAuthUid) {
        try {
          await supabase.auth.admin.deleteUser(createdAuthUid);
        } catch {
          // best-effort cleanup
        }
      }
      AuthController.handleError(error, res);
    }
  }

  // ─────────────────────────────────────────────────────────
  // POST /auth/refresh-token
  // ─────────────────────────────────────────────────────────
  static async refreshToken(req: Request, res: Response): Promise<void> {
    try {
      const { refresh_token } = req.body;

      if (!refresh_token) {
        res.status(400).json({ success: false, message: 'refresh_token is required' });
        return;
      }

      // Verify the JWT refresh token signature
      let payload: any;
      try {
        payload = JWTUtil.verifyRefreshToken(refresh_token);
      } catch {
        res.status(401).json({ success: false, message: 'Invalid or expired refresh token. Please login again.' });
        return;
      }

      // Check it's not revoked in DB
      const { data: storedToken, error } = await supabase
        .from('refresh_tokens')
        .select('id, revoked, expires_at')
        .eq('user_id', payload.userId)
        .eq('token', refresh_token)
        .single();

      if (error || !storedToken) {
        res.status(401).json({ success: false, message: 'Refresh token not recognized. Please login again.' });
        return;
      }

      if (storedToken.revoked) {
        res.status(401).json({ success: false, message: 'This session has been revoked. Please login again.' });
        return;
      }

      if (new Date(storedToken.expires_at) < new Date()) {
        res.status(401).json({ success: false, message: 'Refresh token expired. Please login again.' });
        return;
      }

      // Get user
      const { data: user } = await supabase
        .from('users')
        .select('id, email, phone, is_active, deleted_at')
        .eq('id', payload.userId)
        .single();

      if (!user || !user.is_active || user.deleted_at) {
        res.status(403).json({ success: false, message: 'Account is not active.' });
        return;
      }

      const tokens = await AuthController.issueTokens(user.id, user.phone, user.email);

      res.status(200).json({ success: true, data: tokens });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  // ─────────────────────────────────────────────────────────
  // POST /auth/logout
  // ─────────────────────────────────────────────────────────
  static async logout(req: Request, res: Response): Promise<void> {
    try {
      const { refresh_token } = req.body;
      const userId = (req as any).user?.userId;

      if (userId && refresh_token) {
        await supabase
          .from('refresh_tokens')
          .update({ revoked: true, revoked_at: new Date().toISOString() })
          .eq('user_id', userId)
          .eq('token', refresh_token);
      }

      res.status(200).json({ success: true, message: 'Logged out successfully' });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  // ─────────────────────────────────────────────────────────
  // GET /auth/invitations  (JWT-protected)
  // ─────────────────────────────────────────────────────────
  static async getMyInvitations(req: Request, res: Response): Promise<void> {
    try {
      const callerUserId = (req as any).user?.userId;
      const invitations = await InvitationService.getPendingByInviter(callerUserId);
      res.status(200).json({ success: true, data: invitations });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  // ─────────────────────────────────────────────────────────
  // DELETE /auth/invitations/:id  (JWT-protected)
  // ─────────────────────────────────────────────────────────
  static async revokeInvitation(req: Request, res: Response): Promise<void> {
    try {
      const callerUserId = (req as any).user?.userId;
      const { id } = req.params;

      await InvitationService.revokeInvitation(id, callerUserId);
      res.status(200).json({ success: true, message: 'Invitation revoked successfully.' });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  // ─────────────────────────────────────────────────────────
  // POST /auth/check-email  (utility — public)
  // ─────────────────────────────────────────────────────────
  static async checkEmail(req: Request, res: Response): Promise<void> {
    try {
      const { email } = req.body;
      if (!email) {
        res.status(400).json({ success: false, message: 'email is required' });
        return;
      }

      const normalized = email.toLowerCase().trim();
      const { data: user } = await supabase
        .from('users')
        .select('id, registration_type, is_active, is_verified')
        .eq('email', normalized)
        .is('deleted_at', null)
        .maybeSingle();

      res.status(200).json({
        success: true,
        exists: !!user,
        data: user
          ? {
              registration_type: user.registration_type,
              is_active: user.is_active,
              is_verified: user.is_verified,
            }
          : null,
      });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  // ─────────────────────────────────────────────────────────
  // POST /auth/verify-session  (keep for compatibility)
  // ─────────────────────────────────────────────────────────
  static async verifySession(req: Request, res: Response): Promise<void> {
    try {
      const authHeader = req.headers.authorization;
      const token = authHeader?.split(' ')[1];

      if (!token) {
        res.status(401).json({ success: false, message: 'Token required' });
        return;
      }

      const decoded = JWTUtil.verifyAccessToken(token);

      const { data: user } = await supabase
        .from('users')
        .select('id, full_name, email, phone, registration_type, hierarchy_level, is_active, is_verified')
        .eq('id', decoded.userId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!user || !user.is_active) {
        res.status(403).json({ success: false, message: 'Session invalid or account deactivated.' });
        return;
      }

      res.status(200).json({
        success: true,
        data: {
          user_id: user.id,
          full_name: user.full_name,
          email: user.email,
          phone: user.phone,
          registration_type: user.registration_type,
          hierarchy_level: user.hierarchy_level,
          is_verified: user.is_verified,
        },
      });
    } catch {
      res.status(401).json({ success: false, message: 'Invalid or expired token' });
    }
  }
}