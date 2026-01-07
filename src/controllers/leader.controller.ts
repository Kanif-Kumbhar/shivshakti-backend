import { Request, Response } from 'express';
import { ApiResponse } from '../utils/apiResponse.util';
import { supabase } from '../config/supabase.config';

// Extend Request interface inline
interface AuthRequest extends Request {
  user?: {
    userId: string;
    phone: string;
  };
}

export class LeaderController {
  // ✅ Helper function to extract storage path from full URL
  private static extractStoragePath(url: string | null): string | null {
    if (!url) return null;

    try {
      // Extract path after 'user-documents/'
      const match = url.match(/user-documents\/(.+)$/);
      return match ? match[1] : null;
    } catch (error) {
      console.error('Error extracting storage path:', error);
      return null;
    }
  }

  // ✅ Helper function to generate signed URL
  private static async getSignedUrl(
    path: string | null,
    expiresIn: number = 3600 // 1 hour default
  ): Promise<string | null> {
    if (!path) return null;

    try {
      const { data, error } = await supabase.storage
        .from('user-documents')
        .createSignedUrl(path, expiresIn);

      if (error) {
        console.error(`❌ Failed to create signed URL for ${path}:`, error);
        return null;
      }

      return data.signedUrl;
    } catch (error) {
      console.error('❌ Error creating signed URL:', error);
      return null;
    }
  }

  // ✅ Helper function to transform user data with signed URLs
  private static async transformUserWithSignedUrls(user: any): Promise<any> {
    const photoPath = LeaderController.extractStoragePath(user.photo_url);
    const aadhaarPath = LeaderController.extractStoragePath(user.aadhaar_url);
    const panPath = LeaderController.extractStoragePath(user.pan_url);

    const [photoSignedUrl, aadhaarSignedUrl, panSignedUrl] = await Promise.all([
      LeaderController.getSignedUrl(photoPath, 3600),
      LeaderController.getSignedUrl(aadhaarPath, 3600),
      LeaderController.getSignedUrl(panPath, 3600),
    ]);

    return {
      id: user.id,
      user_id: user.id,
      phone: user.phone,
      firebase_uid: user.firebase_uid,
      full_name: user.full_name,
      name: user.full_name, // Alias for Flutter
      registration_type: user.registration_type,
      work: user.registration_type, // Alias for Flutter
      address: user.address || null,
      district: user.district || null,
      village: user.village || null,
      email: user.email || null,
      photo_url: photoSignedUrl,
      photourl: photoSignedUrl, // Alias for Flutter
      aadhaar_url: aadhaarSignedUrl,
      aadhaarurl: aadhaarSignedUrl, // Alias for Flutter
      pan_url: panSignedUrl,
      panurl: panSignedUrl, // Alias for Flutter
      is_verified: user.is_verified || false,
      verification_status: user.verification_status || 'pending',
      verified_by: user.verified_by,
      verified_at: user.verified_at,
      verification_notes: user.verification_notes,
      agreement_accepted: user.agreement_accepted || false,
      agreement_accepted_at: user.agreement_accepted_at,
      created_at: user.created_at,
      createdat: user.created_at, // Alias for Flutter
      updated_at: user.updated_at,
      last_login_at: user.last_login_at || null,
    };
  }

  static async getProfile(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      console.log('📱 Fetching profile for user:', authReq.user.userId);

      const { data: user, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', authReq.user.userId)
        .is('deleted_at', null)
        .single();

      if (error || !user) {
        console.log('❌ User not found:', authReq.user.userId);
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      console.log('✅ Profile fetched successfully');

      const profileData = await LeaderController.transformUserWithSignedUrls(user);

      ApiResponse.success(res, profileData, 'Profile fetched successfully');
    } catch (error) {
      console.error('❌ Profile fetch error:', error);
      ApiResponse.error(res, 'Failed to fetch profile', 500);
    }
  }

  static async updateProfile(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { full_name, fullName, address, district, village, email } = req.body;

      console.log('📤 Updating profile for user:', authReq.user.userId);

      // Build update object
      const updateData: any = { updated_at: new Date().toISOString() };

      if (full_name || fullName) {
        updateData.full_name = full_name || fullName;
      }
      if (address !== undefined) updateData.address = address;
      if (district !== undefined) updateData.district = district;
      if (village !== undefined) updateData.village = village;
      if (email !== undefined) updateData.email = email;

      const { data: updatedUser, error } = await supabase
        .from('users')
        .update(updateData)
        .eq('id', authReq.user.userId)
        .select()
        .single();

      if (error) {
        console.error('Update error:', error);
        ApiResponse.error(res, 'Failed to update profile', 500);
        return;
      }

      if (!updatedUser) {
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      console.log('✅ Profile updated successfully');

      const profileData = await LeaderController.transformUserWithSignedUrls(updatedUser);

      ApiResponse.success(res, profileData, 'Profile updated successfully');
    } catch (error) {
      console.error('❌ Profile update error:', error);
      ApiResponse.error(res, 'Failed to update profile', 500);
    }
  }

  static async updateProfilePhoto(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { photo_url, photoUrl } = req.body;
      const imageUrl = photo_url || photoUrl;

      if (!imageUrl) {
        ApiResponse.error(res, 'Photo URL is required', 400);
        return;
      }

      console.log('📸 Updating profile photo for user:', authReq.user.userId);

      const { data: updatedUser, error } = await supabase
        .from('users')
        .update({
          photo_url: imageUrl,
          updated_at: new Date().toISOString(),
        })
        .eq('id', authReq.user.userId)
        .select()
        .single();

      if (error) {
        throw error;
      }

      console.log('✅ Profile photo updated successfully');

      // Generate signed URL for the new photo
      const photoPath = LeaderController.extractStoragePath(updatedUser.photo_url);
      const photoSignedUrl = await LeaderController.getSignedUrl(photoPath, 3600);

      const profileData = {
        user_id: updatedUser.id,
        photo_url: photoSignedUrl,
      };

      ApiResponse.success(res, profileData, 'Profile photo updated successfully');
    } catch (error) {
      console.error('❌ Profile photo update error:', error);
      ApiResponse.error(res, 'Failed to update profile photo', 500);
    }
  }

  static async changePin(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { current_pin, new_pin } = req.body;

      console.log('🔐 Changing PIN for user:', authReq.user.userId);

      // Get current user
      const { data: user, error: fetchError } = await supabase
        .from('users')
        .select('pin_hash')
        .eq('id', authReq.user.userId)
        .single();

      if (fetchError || !user) {
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      // Verify current PIN
      if (user.pin_hash !== current_pin) {
        ApiResponse.error(res, 'Current PIN is incorrect', 401);
        return;
      }

      // Update to new PIN
      const { error: updateError } = await supabase
        .from('users')
        .update({
          pin_hash: new_pin,
          updated_at: new Date().toISOString(),
        })
        .eq('id', authReq.user.userId);

      if (updateError) {
        throw updateError;
      }

      console.log('✅ PIN changed successfully');

      ApiResponse.success(res, null, 'PIN changed successfully');
    } catch (error) {
      console.error('❌ PIN change error:', error);
      ApiResponse.error(res, 'Failed to change PIN', 500);
    }
  }

  static async deleteAccount(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      console.log('🗑️ Soft deleting account for user:', authReq.user.userId);

      // Soft delete by setting deleted_at
      const { error } = await supabase
        .from('users')
        .update({
          deleted_at: new Date().toISOString(),
          is_active: false,
          refresh_token: null,
          refresh_token_expires_at: null,
        })
        .eq('id', authReq.user.userId);

      if (error) {
        throw error;
      }

      console.log('✅ Account deleted successfully');

      ApiResponse.success(res, null, 'Account deleted successfully');
    } catch (error) {
      console.error('❌ Account deletion error:', error);
      ApiResponse.error(res, 'Failed to delete account', 500);
    }
  }

  // ========================================
  // 🆕 VERIFICATION ENDPOINTS FOR LEADER
  // ========================================

  /**
   * Get all pending members for verification (Sabhasadh, Secretary, Treasurer)
   * Only accessible by verified Leaders
   */
  // ✅ Optimized Pending Members Query
  static async getPendingMembers(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;
      const leaderId = authReq.user.userId;

      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 50;
      const offset = (page - 1) * limit;

      // Get leader info
      const { data: leader, error: leaderError } = await supabase
        .from('users')
        .select('district, village')
        .eq('id', leaderId)
        .eq('registration_type', 'leader')
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (leaderError || !leader) {
        ApiResponse.error(res, 'Only Leaders can access this endpoint', 403);
        return;
      }

      // ✅ Optimized query with specific field selection
      const {
        data: members,
        error,
        count,
      } = await supabase
        .from('users')
        .select(
          `
        id,
        full_name,
        phone,
        registration_type,
        district,
        village,
        photo_url,
        aadhaar_url,
        pan_url,
        created_at
      `,
          { count: 'exact' }
        )
        .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
        .eq('district', leader.district)
        .eq('village', leader.village)
        .eq('verification_status', 'pending')
        .eq('is_verified', false)
        .is('deleted_at', null)
        .order('created_at', { ascending: true })
        .range(offset, offset + limit - 1);

      if (error) throw error;

      const transformedMembers = await Promise.all(
        (members || []).map((member) => LeaderController.transformUserWithSignedUrls(member))
      );

      ApiResponse.success(
        res,
        {
          members: transformedMembers,
          pagination: {
            page,
            limit,
            total: count || 0,
            totalPages: Math.ceil((count || 0) / limit),
            hasMore: offset + limit < (count || 0),
          },
        },
        'Pending members fetched successfully'
      );
    } catch (error: any) {
      console.error('❌ Get pending members error:', error);
      ApiResponse.error(res, 'Failed to fetch pending members', 500);
    }
  }

  /**
   * Approve a member (Sabhasadh, Secretary, or Treasurer)
   * Only accessible by verified Leaders
   */
  static async approveMember(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const leaderId = authReq.user.userId;
      const { member_id, memberId } = req.body;
      const memberIdToApprove = member_id || memberId;

      if (!memberIdToApprove) {
        ApiResponse.error(res, 'Member ID is required', 400);
        return;
      }

      console.log('✅ Approving member:', memberIdToApprove, 'by leader:', leaderId);

      // Verify leader exists and is active
      const { data: leader, error: leaderError } = await supabase
        .from('users')
        .select('registration_type, district, village, is_verified, full_name')
        .eq('id', leaderId)
        .eq('registration_type', 'leader')
        // .eq('is_verified', true)
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (leaderError || !leader) {
        console.log('❌ Invalid leader or not authorized');
        ApiResponse.error(res, 'Only verified Leaders can approve members', 403);
        return;
      }

      // Get member to verify
      const { data: member, error: memberError } = await supabase
        .from('users')
        .select('*')
        .eq('id', memberIdToApprove)
        .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
        .eq('district', leader.district)
        .eq('village', leader.village)
        .eq('verification_status', 'pending')
        .is('deleted_at', null)
        .single();

      if (memberError || !member) {
        console.log('❌ Member not found or not eligible for verification');
        ApiResponse.error(res, 'Member not found or not eligible for verification', 404);
        return;
      }

      console.log('✅ Member found:', member.full_name, '-', member.registration_type);

      // Update member verification status
      const { data: updatedMember, error: updateError } = await supabase
        .from('users')
        .update({
          is_verified: true,
          verification_status: 'approved',
          verified_by: leaderId,
          verified_at: new Date().toISOString(),
          verification_notes: `Approved by Leader: ${leader.full_name}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', memberIdToApprove)
        .select()
        .single();

      if (updateError) {
        console.error('❌ Error updating member:', updateError);
        throw updateError;
      }

      console.log('✅ Member approved successfully:', updatedMember.full_name);

      const transformedMember = await LeaderController.transformUserWithSignedUrls(updatedMember);

      ApiResponse.success(
        res,
        {
          member: transformedMember,
        },
        'Member approved successfully'
      );
    } catch (error: any) {
      console.error('❌ Approve member error:', error);
      ApiResponse.error(res, 'Failed to approve member', 500);
    }
  }

  /**
   * Reject a member with reason
   * Only accessible by verified Leaders
   */
  static async rejectMember(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const leaderId = authReq.user.userId;
      const { member_id, memberId, reason, rejection_reason, rejectionReason } = req.body;
      const memberIdToReject = member_id || memberId;
      const rejectionReasonText = reason || rejection_reason || rejectionReason;

      if (!memberIdToReject) {
        ApiResponse.error(res, 'Member ID is required', 400);
        return;
      }

      if (!rejectionReasonText || rejectionReasonText.trim().length === 0) {
        ApiResponse.error(res, 'Rejection reason is required', 400);
        return;
      }

      if (rejectionReasonText.trim().length < 10) {
        ApiResponse.error(res, 'Rejection reason must be at least 10 characters', 400);
        return;
      }

      console.log('❌ Rejecting member:', memberIdToReject, 'by leader:', leaderId);
      console.log('Reason:', rejectionReasonText);

      // Verify leader
      const { data: leader, error: leaderError } = await supabase
        .from('users')
        .select('registration_type, district, village, is_verified, full_name')
        .eq('id', leaderId)
        .eq('registration_type', 'leader')
        .eq('is_verified', true)
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (leaderError || !leader) {
        console.log('❌ Invalid leader or not authorized');
        ApiResponse.error(res, 'Only verified Leaders can reject members', 403);
        return;
      }

      // Get member
      const { data: member, error: memberError } = await supabase
        .from('users')
        .select('*')
        .eq('id', memberIdToReject)
        .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
        .eq('district', leader.district)
        .eq('village', leader.village)
        .is('deleted_at', null)
        .single();

      if (memberError || !member) {
        console.log('❌ Member not found or not eligible');
        ApiResponse.error(res, 'Member not found or not eligible', 404);
        return;
      }

      console.log('✅ Member found:', member.full_name, '-', member.registration_type);

      // Update member status to rejected with reason
      const { data: updatedMember, error: updateError } = await supabase
        .from('users')
        .update({
          is_verified: false,
          verification_status: 'rejected',
          verified_by: leaderId,
          verified_at: new Date().toISOString(),
          verification_notes: `Rejected by Leader: ${leader.full_name}\nReason: ${rejectionReasonText.trim()}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', memberIdToReject)
        .select()
        .single();

      if (updateError) {
        console.error('❌ Error updating member:', updateError);
        throw updateError;
      }

      console.log('✅ Member rejected successfully:', updatedMember.full_name);

      const transformedMember = await LeaderController.transformUserWithSignedUrls(updatedMember);

      ApiResponse.success(
        res,
        {
          member: transformedMember,
        },
        'Member rejected successfully'
      );
    } catch (error: any) {
      console.error('❌ Reject member error:', error);
      ApiResponse.error(res, 'Failed to reject member', 500);
    }
  }

  /**
   * Get verification statistics for leader dashboard
   */
  static async getVerificationStats(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const leaderId = authReq.user.userId;

      console.log('📊 Fetching verification stats for leader:', leaderId);

      // Verify leader
      const { data: leader, error: leaderError } = await supabase
        .from('users')
        .select('district, village, registration_type, is_verified')
        .eq('id', leaderId)
        .eq('registration_type', 'leader')
        .eq('is_verified', true)
        .is('deleted_at', null)
        .single();

      if (leaderError || !leader) {
        console.log('❌ Leader not found or not authorized');
        ApiResponse.error(res, 'Only verified Leaders can access statistics', 403);
        return;
      }

      // Get counts for each status
      const { count: pending } = await supabase
        .from('users')
        .select('*', { count: 'exact', head: true })
        .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
        .eq('district', leader.district)
        .eq('village', leader.village)
        .eq('verification_status', 'pending')
        .is('deleted_at', null);

      const { count: approved } = await supabase
        .from('users')
        .select('*', { count: 'exact', head: true })
        .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
        .eq('district', leader.district)
        .eq('village', leader.village)
        .eq('verification_status', 'approved')
        .is('deleted_at', null);

      const { count: rejected } = await supabase
        .from('users')
        .select('*', { count: 'exact', head: true })
        .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
        .eq('district', leader.district)
        .eq('village', leader.village)
        .eq('verification_status', 'rejected')
        .is('deleted_at', null);

      console.log('✅ Stats fetched:', { pending, approved, rejected });

      ApiResponse.success(
        res,
        {
          pending: pending || 0,
          approved: approved || 0,
          rejected: rejected || 0,
          total: (pending || 0) + (approved || 0) + (rejected || 0),
          district: leader.district,
          village: leader.village,
        },
        'Statistics fetched successfully'
      );
    } catch (error: any) {
      console.error('❌ Get stats error:', error);
      ApiResponse.error(res, 'Failed to fetch statistics', 500);
    }
  }

  /**
   * Get all verified members (approved by this leader)
   */
  static async getVerifiedMembers(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;
      const leaderId = authReq.user.userId;

      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 50;
      const offset = (page - 1) * limit;

      const { data: leader, error: leaderError } = await supabase
        .from('users')
        .select('district, village')
        .eq('id', leaderId)
        .eq('registration_type', 'leader')
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (leaderError || !leader) {
        ApiResponse.error(res, 'Only Leaders can access this endpoint', 403);
        return;
      }

      // ✅ Optimized query
      const {
        data: members,
        error,
        count,
      } = await supabase
        .from('users')
        .select(
          `
        id,
        full_name,
        phone,
        registration_type,
        district,
        village,
        photo_url,
        verified_at,
        verified_by
      `,
          { count: 'exact' }
        )
        .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
        .eq('district', leader.district)
        .eq('village', leader.village)
        .eq('verification_status', 'approved')
        .eq('is_verified', true)
        .is('deleted_at', null)
        .order('verified_at', { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw error;

      const transformedMembers = await Promise.all(
        (members || []).map((member) => LeaderController.transformUserWithSignedUrls(member))
      );

      ApiResponse.success(
        res,
        {
          members: transformedMembers,
          pagination: {
            page,
            limit,
            total: count || 0,
            totalPages: Math.ceil((count || 0) / limit),
            hasMore: offset + limit < (count || 0),
          },
        },
        'Verified members fetched successfully'
      );
    } catch (error: any) {
      console.error('❌ Get verified members error:', error);
      ApiResponse.error(res, 'Failed to fetch verified members', 500);
    }
  }

  /**
   * Get all rejected members
   */
  static async getRejectedMembers(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const leaderId = authReq.user.userId;

      console.log('❌ Fetching rejected members for leader:', leaderId);

      // Verify leader
      const { data: leader, error: leaderError } = await supabase
        .from('users')
        .select('district, village, registration_type, is_verified')
        .eq('id', leaderId)
        .eq('registration_type', 'leader')
        .eq('is_verified', true)
        .is('deleted_at', null)
        .single();

      if (leaderError || !leader) {
        ApiResponse.error(res, 'Only verified Leaders can access this endpoint', 403);
        return;
      }

      // Get rejected members
      const { data: members, error } = await supabase
        .from('users')
        .select('*')
        .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
        .eq('district', leader.district)
        .eq('village', leader.village)
        .eq('verification_status', 'rejected')
        .is('deleted_at', null)
        .order('verified_at', { ascending: false });

      if (error) {
        throw error;
      }

      const transformedMembers = await Promise.all(
        (members || []).map((member) => LeaderController.transformUserWithSignedUrls(member))
      );

      ApiResponse.success(
        res,
        {
          members: transformedMembers,
          count: transformedMembers.length,
        },
        'Rejected members fetched successfully'
      );
    } catch (error: any) {
      console.error('❌ Get rejected members error:', error);
      ApiResponse.error(res, 'Failed to fetch rejected members', 500);
    }
  }
}