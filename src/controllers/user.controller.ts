import { Request, Response } from 'express';
import { ApiResponse } from '../utils/apiResponse.util';
import { supabase } from '../config/supabase.config';

interface AuthRequest extends Request {
  user?: {
    userId: string;
    phone: string;
  };
}

export class UserController {
  private static extractStoragePath(url: string | null): string | null {
    if (!url) return null;

    try {
      const match = url.match(/user-documents\/(.+)$/);
      return match ? match[1] : null;
    } catch (error) {
      console.error('Error extracting storage path:', error);
      return null;
    }
  }

  private static async getSignedUrl(
    path: string | null,
    expiresIn: number = 3600
  ): Promise<string | null> {
    if (!path) return null;

    try {
      const { data, error } = await supabase.storage
        .from('user-documents')
        .createSignedUrl(path, expiresIn);

      if (error) {
        console.error(`Failed to create signed URL for ${path}:`, error);
        return null;
      }

      return data.signedUrl;
    } catch (error) {
      console.error('Error creating signed URL:', error);
      return null;
    }
  }

  private static async transformUserWithSignedUrls(user: any): Promise<any> {
    const photoPath = UserController.extractStoragePath(user.photo_url);
    const aadhaarPath = UserController.extractStoragePath(user.aadhaar_url);
    const panPath = UserController.extractStoragePath(user.pan_url);

    const [photoSignedUrl, aadhaarSignedUrl, panSignedUrl] = await Promise.all([
      UserController.getSignedUrl(photoPath, 3600),
      UserController.getSignedUrl(aadhaarPath, 3600),
      UserController.getSignedUrl(panPath, 3600),
    ]);

    return {
      id: user.id,
      user_id: user.id,
      phone: user.phone,
      firebase_uid: user.firebase_uid,
      full_name: user.full_name,
      name: user.full_name,
      registration_type: user.registration_type,
      work: user.registration_type,
      address: user.address || null,
      district: user.district || null,
      village: user.village || null,
      email: user.email || null,
      dob: user.dob || null,
      date_of_birth: user.dob || null,
      gender: user.gender || null,
      photo_url: photoSignedUrl,
      photourl: photoSignedUrl,
      aadhaar_url: aadhaarSignedUrl,
      aadhaarurl: aadhaarSignedUrl,
      pan_url: panSignedUrl,
      panurl: panSignedUrl,
      is_verified: user.is_verified || false,
      verification_status: user.verification_status || 'pending',
      verified_by: user.verified_by,
      verified_at: user.verified_at,
      verification_notes: user.verification_notes,
      agreement_accepted: user.agreement_accepted || false,
      agreement_accepted_at: user.agreement_accepted_at,
      created_at: user.created_at,
      createdat: user.created_at,
      updated_at: user.updated_at,
      last_login_at: user.last_login_at || null,
      vibhag_id: user.vibhag_id || null,
      vibhag_name: user.vibhag_name || null,
      leader_id: user.leader_id || null,
      leader_name: user.leader_name || null,
    };
  }

  static async getProfile(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const requestedUserId = (req.query.user_id || req.query.userId) as string | undefined;
      const authenticatedUserId = authReq.user.userId;
      const targetUserId = requestedUserId || authenticatedUserId;

      // Authorization check for cross-user access
      if (requestedUserId && requestedUserId !== authenticatedUserId) {
        const { data: authUser, error: authError } = await supabase
          .from('users')
          .select('registration_type, vibhag_id')
          .eq('id', authenticatedUserId)
          .single();

        if (authError || !authUser) {
          ApiResponse.error(res, 'Unauthorized', 401);
          return;
        }

        if (authUser.registration_type !== 'leader') {
          ApiResponse.error(res, 'Unauthorized: Only leaders can view other profiles', 403);
          return;
        }

        const { data: targetUser, error: targetError } = await supabase
          .from('users')
          .select('vibhag_id')
          .eq('id', targetUserId)
          .single();

        if (targetError || !targetUser) {
          ApiResponse.error(res, 'User not found', 404);
          return;
        }

        if (targetUser.vibhag_id !== authUser.vibhag_id) {
          ApiResponse.error(res, 'Unauthorized: Can only view members in your vibhag', 403);
          return;
        }
      }

      const { data: user, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', targetUserId)
        .is('deleted_at', null)
        .single();

      if (error) {
        ApiResponse.error(res, `Database error: ${error.message}`, 500);
        return;
      }

      if (!user) {
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      let vibhagData = null;
      if (user.vibhag_id) {
        const { data: vibhag } = await supabase
          .from('vibhags')
          .select('id, vibhag_name, district')
          .eq('id', user.vibhag_id)
          .single();

        vibhagData = vibhag;
      }

      let leaderData = null;
      if (user.leader_id) {
        const { data: leader } = await supabase
          .from('users')
          .select('id, full_name, phone')
          .eq('id', user.leader_id)
          .single();

        leaderData = leader;
      }

      const profileData = await UserController.transformUserWithSignedUrls(user);

      if (vibhagData) {
        profileData.vibhag_name = vibhagData.vibhag_name;
        profileData.vibhag_district = vibhagData.district;
      }

      if (leaderData) {
        profileData.leader_name = leaderData.full_name;
        profileData.leader_phone = leaderData.phone;
      }

      ApiResponse.success(res, profileData, 'Profile fetched successfully');
    } catch (error: any) {
      console.error('Profile fetch error:', error);
      ApiResponse.error(res, `Failed to fetch profile: ${error.message}`, 500);
    }
  }

  static async updateProfile(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const {
        full_name,
        fullName,
        address,
        district,
        village,
        email,
        dob,
        date_of_birth,
        gender,
        photo_url,
        photoUrl,
      } = req.body;

      const updateData: any = { updated_at: new Date().toISOString() };

      // Handle both camelCase and snake_case field names
      if (full_name || fullName) {
        updateData.full_name = full_name || fullName;
      }
      if (address !== undefined) {
        updateData.address = address;
      }
      if (district !== undefined) {
        updateData.district = district;
      }
      if (village !== undefined) {
        updateData.village = village;
      }
      if (email !== undefined) {
        updateData.email = email;
      }
      if (dob || date_of_birth) {
        updateData.dob = dob || date_of_birth;
      }
      if (gender !== undefined) {
        updateData.gender = gender;
      }
      if (photo_url || photoUrl) {
        updateData.photo_url = photo_url || photoUrl;
      }

      const { data: updatedUser, error } = await supabase
        .from('users')
        .update(updateData)
        .eq('id', authReq.user.userId)
        .select()
        .single();

      if (error) {
        console.error('Database update error:', error);
        ApiResponse.error(res, `Failed to update profile: ${error.message}`, 500);
        return;
      }

      if (!updatedUser) {
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      const profileData = await UserController.transformUserWithSignedUrls(updatedUser);

      ApiResponse.success(res, profileData, 'Profile updated successfully');
    } catch (error: any) {
      console.error('Profile update error:', error);
      ApiResponse.error(res, `Failed to update profile: ${error.message}`, 500);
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
        console.error('Update photo error:', error);
        throw error;
      }

      const photoPath = UserController.extractStoragePath(updatedUser.photo_url);
      const photoSignedUrl = await UserController.getSignedUrl(photoPath, 3600);

      const profileData = {
        user_id: updatedUser.id,
        photo_url: photoSignedUrl,
        full_name: updatedUser.full_name,
        registration_type: updatedUser.registration_type,
      };

      ApiResponse.success(res, profileData, 'Profile photo updated successfully');
    } catch (error: any) {
      console.error('Profile photo update error:', error);
      ApiResponse.error(res, `Failed to update profile photo: ${error.message}`, 500);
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

      const { data: user, error: fetchError } = await supabase
        .from('users')
        .select('pin_hash')
        .eq('id', authReq.user.userId)
        .single();

      if (fetchError || !user) {
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      if (user.pin_hash !== current_pin) {
        ApiResponse.error(res, 'Current PIN is incorrect', 401);
        return;
      }

      const { error: updateError } = await supabase
        .from('users')
        .update({
          pin_hash: new_pin,
          updated_at: new Date().toISOString(),
        })
        .eq('id', authReq.user.userId);

      if (updateError) throw updateError;

      ApiResponse.success(res, null, 'PIN changed successfully');
    } catch (error: any) {
      console.error('PIN change error:', error);
      ApiResponse.error(res, `Failed to change PIN: ${error.message}`, 500);
    }
  }

  static async deleteAccount(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { error } = await supabase
        .from('users')
        .update({
          deleted_at: new Date().toISOString(),
          is_active: false,
          refresh_token: null,
          refresh_token_expires_at: null,
        })
        .eq('id', authReq.user.userId);

      if (error) throw error;

      ApiResponse.success(res, null, 'Account deleted successfully');
    } catch (error: any) {
      console.error('Account deletion error:', error);
      ApiResponse.error(res, `Failed to delete account: ${error.message}`, 500);
    }
  }

  static async getPendingMembers(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;
      const leaderId = authReq.user?.userId;

      if (!leaderId) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 50;
      const offset = (page - 1) * limit;

      const { data: leader, error: leaderError } = await supabase
        .from('users')
        .select('district, village, registration_type')
        .eq('id', leaderId)
        .eq('registration_type', 'leader')
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (leaderError || !leader) {
        ApiResponse.error(res, 'Only Leaders can access this endpoint', 403);
        return;
      }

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
        (members || []).map((member) => UserController.transformUserWithSignedUrls(member))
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
      console.error('Get pending members error:', error);
      ApiResponse.error(res, `Failed to fetch pending members: ${error.message}`, 500);
    }
  }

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

      const { data: leader, error: leaderError } = await supabase
        .from('users')
        .select('registration_type, district, village, full_name')
        .eq('id', leaderId)
        .eq('registration_type', 'leader')
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (leaderError || !leader) {
        ApiResponse.error(res, 'Only Leaders can approve members', 403);
        return;
      }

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
        ApiResponse.error(res, 'Member not found or not eligible for verification', 404);
        return;
      }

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
        console.error('Error updating member:', updateError);
        throw updateError;
      }

      const transformedMember = await UserController.transformUserWithSignedUrls(updatedMember);

      ApiResponse.success(
        res,
        {
          member: transformedMember,
        },
        'Member approved successfully'
      );
    } catch (error: any) {
      console.error('Approve member error:', error);
      ApiResponse.error(res, `Failed to approve member: ${error.message}`, 500);
    }
  }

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

      const { data: leader, error: leaderError } = await supabase
        .from('users')
        .select('registration_type, district, village, full_name')
        .eq('id', leaderId)
        .eq('registration_type', 'leader')
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (leaderError || !leader) {
        ApiResponse.error(res, 'Only Leaders can reject members', 403);
        return;
      }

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
        ApiResponse.error(res, 'Member not found or not eligible', 404);
        return;
      }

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
        console.error('Error updating member:', updateError);
        throw updateError;
      }

      const transformedMember = await UserController.transformUserWithSignedUrls(updatedMember);

      ApiResponse.success(
        res,
        {
          member: transformedMember,
        },
        'Member rejected successfully'
      );
    } catch (error: any) {
      console.error('Reject member error:', error);
      ApiResponse.error(res, `Failed to reject member: ${error.message}`, 500);
    }
  }

  static async getVerificationStats(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const leaderId = authReq.user.userId;

      const { data: leader, error: leaderError } = await supabase
        .from('users')
        .select('district, village, registration_type')
        .eq('id', leaderId)
        .eq('registration_type', 'leader')
        .is('deleted_at', null)
        .single();

      if (leaderError || !leader) {
        ApiResponse.error(res, 'Only Leaders can access statistics', 403);
        return;
      }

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
      console.error('Get stats error:', error);
      ApiResponse.error(res, `Failed to fetch statistics: ${error.message}`, 500);
    }
  }

  static async getVerifiedMembers(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;
      const leaderId = authReq.user?.userId;

      if (!leaderId) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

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
        (members || []).map((member) => UserController.transformUserWithSignedUrls(member))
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
      console.error('Get verified members error:', error);
      ApiResponse.error(res, `Failed to fetch verified members: ${error.message}`, 500);
    }
  }

  static async getRejectedMembers(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const leaderId = authReq.user.userId;

      const { data: leader, error: leaderError } = await supabase
        .from('users')
        .select('district, village, registration_type')
        .eq('id', leaderId)
        .eq('registration_type', 'leader')
        .is('deleted_at', null)
        .single();

      if (leaderError || !leader) {
        ApiResponse.error(res, 'Only Leaders can access this endpoint', 403);
        return;
      }

      const { data: members, error } = await supabase
        .from('users')
        .select('*')
        .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
        .eq('district', leader.district)
        .eq('village', leader.village)
        .eq('verification_status', 'rejected')
        .is('deleted_at', null)
        .order('verified_at', { ascending: false });

      if (error) throw error;

      const transformedMembers = await Promise.all(
        (members || []).map((member) => UserController.transformUserWithSignedUrls(member))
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
      console.error('Get rejected members error:', error);
      ApiResponse.error(res, `Failed to fetch rejected members: ${error.message}`, 500);
    }
  }
}
