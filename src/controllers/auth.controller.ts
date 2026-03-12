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
    const accessToken = JWTUtil.generateAccessToken(
      userId,
      phone ?? undefined,
      email ?? undefined,
      'email'
    );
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
        .select(
          'id, email, phone, full_name, registration_type, hierarchy_level, is_active, account_status, is_verified, verification_status, verification_notes, deleted_at'
        )
        .eq('auth_uid', supabaseUid)
        .is('deleted_at', null)
        .maybeSingle();

      if (userError || !user) {
        res.status(404).json({
          success: false,
          message:
            'User profile not found. Your account may not be fully set up yet. Please contact your administrator.',
        });
        return;
      }

      // Step 3: Check account status
      if (
        !user.is_active ||
        user.account_status === 'SUSPENDED' ||
        user.account_status === 'BANNED'
      ) {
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
          is_verified: user.is_verified,
          verification_status: user.verification_status,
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
        mini_cluster_head_id, // NEW — optional, sent when leader picks an MC Head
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
        if (
          !expectedCode ||
          !chairman_activation_code ||
          chairman_activation_code !== expectedCode
        ) {
          res.status(403).json({ success: false, message: 'Invalid chairman activation code.' });
          return;
        }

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
        res.status(400).json({
          success: false,
          message: 'email, password, full_name, and registration_type are required',
        });
        return;
      }

      if (!agreement_accepted) {
        res
          .status(400)
          .json({ success: false, message: 'You must accept the agreement to register.' });
        return;
      }

      // Documents are now optional during initial registration (deferred upload flow)

      if (!pin_hash) {
        res
          .status(400)
          .json({ success: false, message: 'PIN is required to secure your account.' });
        return;
      }

      const normalizedEmail = email.toLowerCase().trim();
      const normalizedPhone = AuthController.normalizePhone(phone);

      if (!isChairman && !normalizedPhone) {
        res.status(400).json({ success: false, message: 'Phone number is required.' });
        return;
      }

      // ── Duplicate email check ────────────────────────────
      const { data: existingEmail } = await supabase
        .from('users')
        .select('id')
        .eq('email', normalizedEmail)
        .is('deleted_at', null)
        .maybeSingle();

      if (existingEmail) {
        res.status(409).json({
          success: false,
          message: 'This email is already registered. Please login instead.',
        });
        return;
      }

      // ── Duplicate phone check ────────────────────────────
      if (normalizedPhone) {
        const { data: existingPhone } = await supabase
          .from('users')
          .select('id')
          .eq('phone', normalizedPhone)
          .is('deleted_at', null)
          .maybeSingle();

        if (existingPhone) {
          res
            .status(409)
            .json({ success: false, message: 'This phone number is already registered.' });
          return;
        }
      }

      // ── Leader: validate vibhag + optional MC Head ────────
      if (registration_type === RegistrationType.LEADER) {
        if (!district || !village) {
          res.status(400).json({
            success: false,
            message: 'District and village name are required for Leader registration.',
          });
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

        // Validate MC Head if provided
        if (mini_cluster_head_id) {
          const { data: mcHead } = await supabase
            .from('users')
            .select('id, hierarchy_level, is_active, organizational_unit_id')
            .eq('id', mini_cluster_head_id)
            .eq('hierarchy_level', 1)
            .eq('is_active', true)
            .is('deleted_at', null)
            .maybeSingle();

          if (!mcHead) {
            res.status(400).json({
              success: false,
              message: 'Selected Mini Cluster Head not found or inactive.',
            });
            return;
          }
        }
      }

      // ── Sabhasadh / LeaderAssistant: validate vibhag ─────
      if (
        registration_type === RegistrationType.SABHASADH ||
        registration_type === RegistrationType.LEADERASSISTANT
      ) {
        if (!vibhag_id && !(district && village)) {
          res.status(400).json({
            success: false,
            message: 'Please provide either vibhag_id or both district and village.',
          });
          return;
        }

        // Resolve vibhag by district+village if vibhag_id not directly given
        if (!vibhag_id && district && village) {
          const { data: matchedVibhag } = await supabase
            .from('vibhags')
            .select('id, leader_id, is_active')
            .eq('district', district)
            .eq('vibhag_name', village)
            .eq('is_active', true)
            .is('deleted_at', null)
            .maybeSingle();

          if (!matchedVibhag) {
            res.status(404).json({
              success: false,
              message: `No active vibhag found for "${village}" in ${district}. Ask your Group Leader to register first.`,
            });
            return;
          }

          // Write back to req.body for use in INSERT below
          req.body.vibhag_id = matchedVibhag.id;
          req.body.leader_id = matchedVibhag.leader_id;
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

      // Resolve final vibhag + leader from req.body
      // (may have been overwritten above for sabhasadh district+village path)
      const resolvedVibhagId: string | null = req.body.vibhag_id ?? null;
      const resolvedLeaderId: string | null = req.body.leader_id ?? null;

      // ── Build superior + resolution fields ───────────────
      const isSabhasadh = registration_type === RegistrationType.SABHASADH;
      const isLeader = registration_type === RegistrationType.LEADER;
      const hierarchyLevel = isChairman ? 7 : 0;

      // Sabhasadh → superior is the leader of their vibhag
      // Leader    → superior is the MC Head they picked (or null = pending)
      // Others    → null
      const superiorId: string | null = isSabhasadh
        ? (resolvedLeaderId ?? null)
        : isLeader
          ? (mini_cluster_head_id ?? null)
          : null;

      const superiorResolutionStatus: string =
        isLeader && !mini_cluster_head_id ? 'pending' : 'resolved';

      const intendedSuperiorLevel: number | null = isLeader && !mini_cluster_head_id ? 1 : null;

      // ── Insert user record ───────────────────────────────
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
          superior_id: superiorId,
          superior_resolution_status: superiorResolutionStatus,
          intended_superior_level: intendedSuperiorLevel,
          is_active: true,
          // Sabhasadh auto-verified (Leader vouches implicitly via vibhag match)
          // Chairman auto-verified
          // Leader is pending — MC Head or admin must verify
          is_verified: isChairman || isSabhasadh,
          verification_status: isChairman || isSabhasadh ? 'approved' : 'pending',
          verified_by: isSabhasadh ? (resolvedLeaderId ?? null) : null,
          verified_at: isChairman || isSabhasadh ? new Date().toISOString() : null,
        })
        .select('id, email, phone, full_name, registration_type, hierarchy_level, is_verified, verification_status')
        .single();

      if (insertError || !newUser) {
        await supabase.auth.admin.deleteUser(authUid);
        res.status(500).json({
          success: false,
          message: `Failed to create user profile: ${insertError?.message ?? 'unknown error'}`,
        });
        return;
      }

      // ── For Leader: create vibhag + optionally link MC Head org unit ──
      if (isLeader) {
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
          await supabase.from('users').delete().eq('id', newUser.id);
          await supabase.auth.admin.deleteUser(authUid);
          res.status(500).json({
            success: false,
            message: 'Failed to create your vibhag. Please try again.',
          });
          return;
        }

        // Link vibhag back to user
        const updatePayload: Record<string, any> = { vibhag_id: newVibhag.id };

        // If leader selected a MC Head, copy their org unit id onto the leader
        // so the sync_vibhag_to_org_unit trigger resolves the parent correctly
        if (mini_cluster_head_id) {
          const { data: mcHead } = await supabase
            .from('users')
            .select('organizational_unit_id')
            .eq('id', mini_cluster_head_id)
            .maybeSingle();

          if (mcHead?.organizational_unit_id) {
            updatePayload.organizational_unit_id = mcHead.organizational_unit_id;
          }
        }

        await supabase.from('users').update(updatePayload).eq('id', newUser.id);
      }

      const tokens = await AuthController.issueTokens(newUser.id, newUser.phone, newUser.email);

      res.status(201).json({
        success: true,
        message: isChairman
          ? 'Chairman account created successfully.'
          : isSabhasadh
            ? 'Welcome! Your account has been verified and you are now part of your vibhag.'
            : isLeader
              ? mini_cluster_head_id
                ? 'Account created. Your registration is pending verification by your Mini Cluster Head.'
                : 'Account created. Your registration is pending verification by an administrator.'
              : `Account created. Your registration is pending verification by your leader.`,
        data: {
          user_id: newUser.id,
          full_name: newUser.full_name,
          email: newUser.email,
          phone: newUser.phone,
          registration_type: newUser.registration_type,
          hierarchy_level: newUser.hierarchy_level,
          is_verified: isChairman || isSabhasadh,
          verification_status: isChairman || isSabhasadh ? 'approved' : 'pending',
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
      email,           // Flutter sends 'email'
      phone,           // Flutter sends 'phone'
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
      dob,
      gender,
      address,
      aadhaar_url,
      pan_url,
      is_unit_creator,
    } = req.body;

    // ── Normalize — accept both field naming conventions ──
    const effectiveEmail =
      (target_email ?? email ?? '').toString().toLowerCase().trim() || null;
    const effectivePhone = target_phone ?? phone ?? null;

    // ── Required fields ──────────────────────────────────
    if (!registration_type) {
      res.status(400).json({ success: false, message: 'registration_type is required' });
      return;
    }

    if (!effectiveEmail && !effectivePhone) {
      res.status(400).json({ success: false, message: 'Either email or phone is required' });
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
    const { data: targetLevel, error: levelError } = await supabase.rpc(
      'calculate_hierarchy_level',
      { reg_type: registration_type }
    );

    if (levelError || targetLevel === null) {
      res.status(400).json({
        success: false,
        message: `Unknown registration type: ${registration_type}`,
      });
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

    // ── Check for duplicate pending invitation ───────────
    if (effectiveEmail) {
      const { data: existingInv } = await supabase
        .from('user_invitations')
        .select('id')
        .eq('target_email', effectiveEmail)
        .eq('status', 'pending')
        .maybeSingle();

      if (existingInv) {
        res.status(409).json({
          success: false,
          message:
            'A pending invitation already exists for this email. Revoke it before creating a new one.',
        });
        return;
      }

      // ── Check not already registered ──────────────────
      const { data: existingUser } = await supabase
        .from('users')
        .select('id')
        .eq('email', effectiveEmail)
        .is('deleted_at', null)
        .maybeSingle();

      if (existingUser) {
        res.status(409).json({ success: false, message: 'This email is already registered.' });
        return;
      }
    }

    // ── Check for duplicate pending invitation by phone ──
    if (effectivePhone && !effectiveEmail) {
      const normalizedPhone = Validators.normalizePhone(effectivePhone);
      const { data: existingPhoneInv } = await supabase
        .from('user_invitations')
        .select('id')
        .eq('target_phone', normalizedPhone)
        .eq('status', 'pending')
        .maybeSingle();

      if (existingPhoneInv) {
        res.status(409).json({
          success: false,
          message:
            'A pending invitation already exists for this phone. Revoke it before creating a new one.',
        });
        return;
      }

      const { data: existingPhoneUser } = await supabase
        .from('users')
        .select('id')
        .eq('phone', normalizedPhone)
        .is('deleted_at', null)
        .maybeSingle();

      if (existingPhoneUser) {
        res.status(409).json({ success: false, message: 'This phone is already registered.' });
        return;
      }
    }

    // ── Create org unit if needed ────────────────────────
    // Non-fatal: if parent levels are empty (head roles creating new units),
    // the org unit will be resolved upon account activation.
    let organizationalUnitId: string | null = null;
    if (targetLevel >= 1) {
      try {
        organizationalUnitId = await OrgUnitService.findOrCreate(targetLevel, {
          state,
          division,
          zone,
          cluster,
          mini_cluster,
          district,
        });
      } catch {
        // Non-fatal — unit will be created upon activation
        console.log(
          `ℹ️ Could not pre-create org unit for ${registration_type} (level ${targetLevel}) — will resolve on activation`
        );
      }
    }

    // ── Superior ID resolution ────────────────────────────
    const isDirectParent = targetLevel === caller.hierarchy_level - 1;
    const effectiveSuperiorId: string | null =
      superior_id ?? (isDirectParent ? callerUserId : null);

    const superiorResolutionStatus = effectiveSuperiorId ? 'resolved' : 'pending';
    const intendedSuperiorLevel = effectiveSuperiorId ? null : targetLevel + 1;

    // ── Create invitation ────────────────────────────────
    const result = await InvitationService.createInvitation({
      invited_by: callerUserId,
      target_email: effectiveEmail ?? undefined,
      target_phone: effectivePhone ?? undefined,
      registration_type,
      hierarchy_level: targetLevel,
      superior_id: effectiveSuperiorId ?? undefined,
      superior_resolution_status: superiorResolutionStatus,
      intended_superior_level: intendedSuperiorLevel ?? undefined,
      organizational_unit_id: organizationalUnitId ?? undefined,
      district,
      village,
      state,
      division,
      zone,
      cluster,
      mini_cluster,
      metadata: {
        ...(full_name ? { full_name } : {}),
        ...(dob ? { dob } : {}),
        ...(gender ? { gender } : {}),
        ...(address ? { address } : {}),
        ...(aadhaar_url ? { aadhaar_url } : {}),
        ...(pan_url ? { pan_url } : {}),
        is_unit_creator: is_unit_creator ?? false,
      },
    });

    res.status(201).json({
      success: true,
      message: 'Invitation created successfully. Share the invitation code with the user.',
      data: {
        ...result,
        expires_in_hours: 72,
        registration_type,
        target_email: effectiveEmail,
        target_phone: effectivePhone,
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
        res.status(400).json({
          success: false,
          message: 'You must accept the agreement to activate your account.',
        });
        return;
      }

      // Documents are now optional during initial activation (deferred upload flow)

      const normalizedEmail = email.toLowerCase().trim();
      const normalizedPhone = AuthController.normalizePhone(phone);

      // ── Validate invitation token ─────────────────────────
      const invitation = await InvitationService.validateToken(invitation_token);

      if (invitation.target_email && invitation.target_email.toLowerCase() !== normalizedEmail) {
        res.status(400).json({
          success: false,
          message:
            'The email you provided does not match the invitation. Please use the email the invitation was sent to.',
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

      // ── Resolve / create organizational unit ─────────────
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

      // ── Build superior resolution fields from invitation ──
      const invSuperiorResolution: string =
        (invitation as any).superior_resolution_status ??
        (invitation.superior_id ? 'resolved' : 'pending');
      const invIntendedSuperiorLevel: number | null =
        (invitation as any).intended_superior_level ?? null;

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
          superior_resolution_status: invSuperiorResolution,
          intended_superior_level: invIntendedSuperiorLevel,
          is_active: true,
          is_verified: false,
          verification_status: 'pending',
        })
        .select('id, email, phone, full_name, registration_type, hierarchy_level')
        .single();

      if (insertError || !newUser) {
        await supabase.auth.admin.deleteUser(createdAuthUid!);
        res.status(500).json({
          success: false,
          message: `Failed to create user profile: ${insertError?.message ?? 'unknown'}`,
        });
        return;
      }

      // ── Mark invitation as accepted ───────────────────────
      await InvitationService.markAccepted(invitation.id);

      // ── Auto-resolve pending users waiting on this new user ──
      // When a new L1/L2/etc. user activates, check if anyone at level-1
      // was waiting for a superior at this level in this org unit.
      if (organizationalUnitId && invitation.hierarchy_level >= 1) {
        try {
          await supabase.rpc('resolve_pending_superiors', {
            p_new_user_id: newUser.id,
            p_hierarchy_level: invitation.hierarchy_level,
            p_organizational_unit_id: organizationalUnitId,
          });
        } catch (rpcErr: any) {
          // Non-fatal — log and continue
          console.warn('⚠️ resolve_pending_superiors failed (non-fatal):', rpcErr.message);
        }
      }

      // ── Issue tokens ─────────────────────────────────────
      const tokens = await AuthController.issueTokens(newUser.id, newUser.phone, newUser.email);

      res.status(201).json({
        success: true,
        message:
          'Account activated successfully. Your registration is pending verification by your superior.',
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
      if (createdAuthUid) {
        try {
          await supabase.auth.admin.deleteUser(createdAuthUid);
        } catch {
          /* best-effort */
        }
      }
      AuthController.handleError(error, res);
    }
  }

  // GET /auth/invitation-info?token=TOKEN
// Public route — returns safe invitation metadata for the "Activate Account" sheet
static async getInvitationInfo(req: Request, res: Response): Promise<void> {
  try {
    const { token } = req.query;

    if (!token || typeof token !== 'string' || token.trim().length === 0) {
      res.status(400).json({
        success: false,
        message: 'token query parameter is required',
      });
      return;
    }

    const upperToken = token.trim().toUpperCase();

    const { data: invitation, error } = await supabase
      .from('user_invitations')
      .select('*')
      .eq('invitation_token', upperToken)
      .eq('status', 'pending')
      // ✅ REMOVED: .is('deleted_at', null)  ← this column doesn't exist
      .maybeSingle() as {
        data: {
          id: string;
          invitation_token: string;
          status: string;
          token_expires_at: string | null;
          registration_type: string;
          hierarchy_level: number;
          target_email: string | null;
          target_phone: string | null;
          metadata: Record<string, any> | null;
          state: string | null;
          division: string | null;
          zone: string | null;
          cluster: string | null;
          mini_cluster: string | null;
          district: string | null;
          village: string | null;
        } | null;
        error: any;
      };

    // ── Log the raw error so you can see it in server logs ──
    if (error) {
      console.error('❌ invitation-info DB error:', error);
      res.status(500).json({
        success: false,
        message: 'Database error while looking up invitation.',
      });
      return;
    }

    if (!invitation) {
      res.status(404).json({
        success: false,
        message: 'Invalid or expired invitation token. Please check the token and try again.',
      });
      return;
    }

    // Check expiry
    if (invitation.token_expires_at && new Date(invitation.token_expires_at) < new Date()) {
      await supabase
        .from('user_invitations')
        .update({ status: 'expired' })
        .eq('id', invitation.id);

      res.status(410).json({
        success: false,
        message: `This invitation token expired on ${new Date(
          invitation.token_expires_at
        ).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}. Please request a new one.`,
      });
      return;
    }

    // ✅ Return safe public fields only
    res.status(200).json({
      success: true,
      data: {
        full_name:         invitation.metadata?.fullname
                        ?? invitation.metadata?.full_name
                        ?? null,
        email:             invitation.target_email     ?? null,
        phone:             invitation.target_phone     ?? null,
        registration_type: invitation.registration_type,
        hierarchy_level:   invitation.hierarchy_level,
        state:             invitation.state            ?? null,
        division:          invitation.division         ?? null,
        zone:              invitation.zone             ?? null,
        cluster:           invitation.cluster          ?? null,
        mini_cluster:      invitation.mini_cluster     ?? null,
        district:          invitation.district         ?? null,
        village:           invitation.village          ?? null,
        expires_at:        invitation.token_expires_at ?? null,
      },
    });
  } catch (error: any) {
    console.error('❌ getInvitationInfo crash:', error);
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
        res.status(401).json({
          success: false,
          message: 'Invalid or expired refresh token. Please login again.',
        });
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
        res
          .status(401)
          .json({ success: false, message: 'Refresh token not recognized. Please login again.' });
        return;
      }

      if (storedToken.revoked) {
        res
          .status(401)
          .json({ success: false, message: 'This session has been revoked. Please login again.' });
        return;
      }

      if (new Date(storedToken.expires_at) < new Date()) {
        res
          .status(401)
          .json({ success: false, message: 'Refresh token expired. Please login again.' });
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
        .select(
          'id, full_name, email, phone, registration_type, hierarchy_level, is_active, is_verified'
        )
        .eq('id', decoded.userId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!user || !user.is_active) {
        res
          .status(403)
          .json({ success: false, message: 'Session invalid or account deactivated.' });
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

  // ─────────────────────────────────────────────────────────
  // GET /auth/lookup-vibhag  (PUBLIC — no JWT needed)
  // Called by Sabhasadh registration step 1
  // Flutter sends: ?district=Nashik&name=Ozar
  // Returns: vibhag card data if found, 404 if not
  // ─────────────────────────────────────────────────────────
  static async lookupVibhag(req: Request, res: Response): Promise<void> {
    try {
      const { district, name } = req.query as { district: string; name: string };

      if (!district || !name) {
        res.status(400).json({
          success: false,
          message: 'district and name query params are required',
        });
        return;
      }

      const { data: vibhag, error } = await supabase
        .from('vibhags')
        .select(
          `
        id,
        vibhag_name,
        district,
        total_members,
        is_active,
        leader_id,
        users!vibhags_leader_id_fkey (
          id,
          full_name,
          phone,
          photo_url
        )
      `
        )
        .eq('district', district.trim())
        .ilike('vibhag_name', name.trim())
        .eq('is_active', true)
        .is('deleted_at', null)
        .maybeSingle();

      if (error) {
        res.status(500).json({ success: false, message: 'Lookup failed.' });
        return;
      }

      if (!vibhag) {
        res.status(404).json({
          success: false,
          message: `No active vibhag found for "${name}" in ${district}. Ask your Group Leader to register first.`,
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: {
          vibhag_id: vibhag.id,
          vibhag_name: vibhag.vibhag_name,
          district: vibhag.district,
          total_members: vibhag.total_members,
          leader: vibhag.users
            ? {
                id: (vibhag.users as any).id,
                full_name: (vibhag.users as any).full_name,
                phone: (vibhag.users as any).phone,
                photo_url: (vibhag.users as any).photo_url,
              }
            : null,
        },
      });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }

  // ─────────────────────────────────────────────────────────
  // GET /auth/lookup-mini-cluster-heads  (PUBLIC — no JWT)
  // Called by Leader registration step 2
  // Flutter sends: ?district=Nashik
  // Returns: list of active Mini Cluster Heads in that district
  // ─────────────────────────────────────────────────────────
  static async lookupMiniClusterHeads(req: Request, res: Response): Promise<void> {
    try {
      const { district } = req.query as { district: string };

      if (!district) {
        res.status(400).json({
          success: false,
          message: 'district query param is required',
        });
        return;
      }

      const { data: heads, error } = await supabase
        .from('users')
        .select('id, full_name, phone, photo_url, mini_cluster, organizational_unit_id')
        .eq('hierarchy_level', 1)
        .eq('registration_type', 'miniClusterHead')
        .eq('district', district.trim())
        .eq('is_active', true)
        .eq('is_verified', true)
        .is('deleted_at', null)
        .order('full_name', { ascending: true });

      if (error) {
        res.status(500).json({ success: false, message: 'Lookup failed.' });
        return;
      }

      res.status(200).json({
        success: true,
        data: heads ?? [],
        // Empty array is valid — leader can proceed without selecting one
        // superior_resolution_status will be set to 'pending' in that case
      });
    } catch (error: any) {
      AuthController.handleError(error, res);
    }
  }
}