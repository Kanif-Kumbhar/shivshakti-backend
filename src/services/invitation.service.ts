import crypto from 'crypto';
import { supabase, supabaseAdmin } from '../config/supabase.config';

export interface InvitationData {
  invited_by: string;
  target_email?: string;
  target_phone?: string;
  registration_type: string;
  hierarchy_level: number;
  superior_id?: string;
  superior_resolution_status?: 'resolved' | 'pending'; // NEW
  intended_superior_level?: number; // NEW
  organizational_unit_id?: string;
  district?: string;
  village?: string;
  state?: string;
  division?: string;
  zone?: string;
  cluster?: string;
  mini_cluster?: string;
  metadata?: Record<string, any>;
}

export interface ValidatedInvitation {
  id: string;
  invited_by: string;
  target_email: string | null;
  target_phone: string | null;
  registration_type: string;
  hierarchy_level: number;
  superior_id: string | null;
  superior_resolution_status: 'resolved' | 'pending'; // NEW
  intended_superior_level: number | null; // NEW
  organizational_unit_id: string | null;
  district: string | null;
  village: string | null;
  state: string | null;
  division: string | null;
  zone: string | null;
  cluster: string | null;
  mini_cluster: string | null;
  metadata: Record<string, any> | null;
}

export class InvitationService {
  // 72 hours expiry for invitations
  private static readonly EXPIRY_HOURS = 72;

  /**
   * Generate a cryptographically secure invitation token.
   * Format: 12 uppercase alphanumeric characters, easy to share verbally.
   */
  static generateToken(): string {
    const bytes = crypto.randomBytes(9);
    return bytes
      .toString('base64')
      .replace(/[^A-Z0-9]/gi, '')
      .toUpperCase()
      .substring(0, 12)
      .padEnd(12, '0');
  }

  /**
   * Create a new invitation record and return the token.
   */
  static async createInvitation(data: InvitationData): Promise<{
    invitation_id: string;
    invitation_token: string;
    expires_at: string;
  }> {
    const token = InvitationService.generateToken();
    const expiresAt = new Date(Date.now() + InvitationService.EXPIRY_HOURS * 60 * 60 * 1000);

    const { data: invitation, error } = await supabase
      .from('user_invitations')
      .insert({
        invited_by: data.invited_by,
        target_email: data.target_email ?? null,
        target_phone: data.target_phone ?? null,
        registration_type: data.registration_type,
        hierarchy_level: data.hierarchy_level,
        superior_id: data.superior_id ?? null,
        superior_resolution_status: data.superior_resolution_status ?? 'resolved', // NEW
        intended_superior_level: data.intended_superior_level ?? null, // NEW
        organizational_unit_id: data.organizational_unit_id ?? null,
        district: data.district ?? null,
        village: data.village ?? null,
        state: data.state ?? null,
        division: data.division ?? null,
        zone: data.zone ?? null,
        cluster: data.cluster ?? null,
        mini_cluster: data.mini_cluster ?? null,
        invitation_token: token,
        token_expires_at: expiresAt.toISOString(),
        status: 'pending',
        metadata: data.metadata ?? null,
      })
      .select('id')
      .single();

    if (error || !invitation) {
      throw Object.assign(
        new Error('Failed to create invitation: ' + (error?.message ?? 'unknown')),
        { statusCode: 500 }
      );
    }

    return {
      invitation_id: invitation.id,
      invitation_token: token,
      expires_at: expiresAt.toISOString(),
    };
  }

  /**
   * Validate an invitation token. Returns invitation data if valid.
   * Throws with appropriate HTTP status code on failure.
   */
  static async validateToken(token: string): Promise<ValidatedInvitation> {
    const { data: invitation, error } = await supabase
      .from('user_invitations')
      .select('*')
      .eq('invitation_token', token)
      .single();

    if (error || !invitation) {
      throw Object.assign(
        new Error('Invalid invitation token. Please check the code and try again.'),
        { statusCode: 404 }
      );
    }

    if (invitation.status === 'accepted') {
      throw Object.assign(
        new Error('This invitation has already been used. Please request a new one.'),
        { statusCode: 409 }
      );
    }

    if (invitation.status === 'revoked') {
      throw Object.assign(
        new Error('This invitation has been revoked. Please contact your superior.'),
        { statusCode: 403 }
      );
    }

    if (invitation.status === 'expired' || new Date(invitation.token_expires_at) < new Date()) {
      await supabaseAdmin.from('user_invitations').update({ status: 'expired' }).eq('id', invitation.id);

      throw Object.assign(
        new Error(
          `This invitation expired on ${new Date(invitation.token_expires_at).toLocaleString(
            'en-IN',
            {
              timeZone: 'Asia/Kolkata',
            }
          )}. Please request a new invitation.`
        ),
        { statusCode: 410 }
      );
    }

    // Normalise the two new fields so callers never get undefined
    return {
      ...invitation,
      superior_resolution_status: invitation.superior_resolution_status ?? 'resolved',
      intended_superior_level: invitation.intended_superior_level ?? null,
    } as ValidatedInvitation;
  }

  /**
   * Mark an invitation as accepted.
   */
  static async markAccepted(invitationId: string): Promise<void> {
    const { error } = await supabase
      .from('user_invitations')
      .update({ status: 'accepted', accepted_at: new Date().toISOString() })
      .eq('id', invitationId);

    if (error) {
      throw Object.assign(new Error('Failed to mark invitation as accepted: ' + error.message), {
        statusCode: 500,
      });
    }
  }

  /**
   * List all pending invitations created by a given user.
   */
  static async getPendingByInviter(userId: string) {
    const { data, error } = await supabase
      .from('user_invitations')
      .select(
        'id, target_email, target_phone, registration_type, hierarchy_level, ' +
          'superior_resolution_status, intended_superior_level, ' + // NEW — included in list view
          'token_expires_at, status, created_at'
      )
      .eq('invited_by', userId)
      .in('status', ['pending'])
      .order('created_at', { ascending: false });

    if (error) throw Object.assign(new Error(error.message), { statusCode: 500 });
    return data ?? [];
  }

  /**
   * Revoke an invitation (only if still pending and created by same user).
   */
  static async revokeInvitation(invitationId: string, revokedBy: string): Promise<void> {
    const { data: invitation } = await supabase
      .from('user_invitations')
      .select('id, invited_by, status')
      .eq('id', invitationId)
      .single();

    if (!invitation) {
      throw Object.assign(new Error('Invitation not found.'), { statusCode: 404 });
    }

    if (invitation.invited_by !== revokedBy) {
      throw Object.assign(new Error('You can only revoke invitations you created.'), {
        statusCode: 403,
      });
    }

    if (invitation.status !== 'pending') {
      throw Object.assign(
        new Error(`Cannot revoke an invitation with status: ${invitation.status}`),
        { statusCode: 400 }
      );
    }

    const { error } = await supabase
      .from('user_invitations')
      .update({ status: 'revoked' })
      .eq('id', invitationId);

    if (error) throw Object.assign(new Error(error.message), { statusCode: 500 });
  }
}