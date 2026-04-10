import { Request, Response } from 'express';
import { ApiResponse } from '../utils/apiResponse.util';
import { supabase, supabaseAdmin } from '../config/supabase.config';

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
      // Handles both:
      // Public URL:  .../object/public/user-documents/uuid/photo_123.jpg
      // Signed URL:  .../object/sign/user-documents/uuid/photo_123.jpg?token=...
      const match = url.match(/\/user-documents\/([^?]+)/);
      const path = match ? match[1] : null;
      console.log('📂 Extracted storage path:', path ?? 'null');
      return path;
    } catch (error) {
      console.error('Error extracting storage path:', error);
      return null;
    }
  }

  private static async getSignedUrl(
  path: string | null,
  expiresIn: number = 604800
): Promise<string | null> {
  if (!path) return null;
  try {
    const { data, error } = await supabaseAdmin.storage  // ← was supabase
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


 static async transformUserWithSignedUrls(user: any): Promise<any> {
  console.log('🔄 Transforming user data for:', user.full_name);

  const generateSignedUrl = async (rawUrl: string | null): Promise<string | null> => {
    if (!rawUrl) return null;

    // Extract storage path from full Supabase URL
    // Handles both /object/public/... and /object/sign/... formats
    let storagePath: string | null = null;

    const publicMatch = rawUrl.match(/\/object\/(?:public|sign)\/user-documents\/(.+?)(\?|$)/);
    if (publicMatch) {
      storagePath = publicMatch[1];
    } else if (!rawUrl.startsWith('http')) {
      // Already a plain path
      storagePath = rawUrl;
    }

    if (!storagePath) return rawUrl; // Return as-is if can't parse

    console.log('📂 Extracted storage path:', storagePath);

    try {
      const { data, error } = await supabaseAdmin.storage
        .from('user-documents')
        .createSignedUrl(storagePath, 3600 * 24 * 7); // 7 days

      if (error || !data?.signedUrl) {
        // Fallback: return original URL if signing fails
        return rawUrl;
      }
      return data.signedUrl;
    } catch {
      return rawUrl; // Fallback to original
    }
  };

  const storagePaths = {
    photo: user.photo_url || null,
    aadhaar: user.aadhaar_url || null,
    pan: user.pan_url || null,
  };

  console.log('📂 Storage paths:', {
    photo: storagePaths.photo ? 'exists' : 'null',
    aadhaar: storagePaths.aadhaar ? 'exists' : 'null',
    pan: storagePaths.pan ? 'exists' : 'null',
  });

  const [photoUrl, aadhaarUrl, panUrl] = await Promise.all([
    generateSignedUrl(storagePaths.photo),
    generateSignedUrl(storagePaths.aadhaar),
    generateSignedUrl(storagePaths.pan),
  ]);

  console.log('✅ Signed URLs generated successfully');

  return {
    ...user,
    photo_url: photoUrl,
    aadhaar_url: aadhaarUrl,
    pan_url: panUrl,
  };
}

  static async transformUserWithStats(user: any, requesterType: string): Promise<any> {
    const transformed = await UserController.transformUserWithSignedUrls(user);

    // Flatten vibhag name if joined
    if (user.vibhags) {
       transformed.vibhag_name = user.vibhags.vibhag_name;
       transformed.vibhagName = user.vibhags.vibhag_name;
       transformed.unit_name = user.vibhags.vibhag_name;
    }

    // Fallback to mini_cluster for unit name if vibhag is missing
    if (!transformed.unit_name && user.mini_cluster) {
      transformed.unit_name = user.mini_cluster;
      transformed.unitName = user.mini_cluster;
    }

    // If requester is MHead and target is a leader, add sabhasadh count
    if (
      requesterType === 'miniClusterHead' &&
      (user.registration_type === 'leader' || user.registration_type === 'groupLeaderAssistant')
    ) {
      const { count } = await supabaseAdmin
        .from('users')
        .select('id', { count: 'exact', head: true })
        .eq('leader_id', user.id)
        .is('deleted_at', null);

      return {
        ...transformed,
        sabhasadh_count: count || 0,
      };
    }

    return transformed;
  }

  static async updateDocuments(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const userId = authReq.user.userId;

      console.log('═══════════════════════════════════');
      console.log('📄 UPDATE DOCUMENTS');
      console.log('User ID:', userId);
      console.log('Body:', req.body);
      console.log('═══════════════════════════════════');

      // Extract document URLs (support both naming conventions)
      const photoUrl = req.body.photo_url || req.body.photoUrl;
      const aadhaarUrl = req.body.aadhaar_url || req.body.aadhaarUrl;
      const panUrl = req.body.pan_url || req.body.panUrl;
      const agreementAccepted = req.body.agreement_accepted ?? req.body.agreementAccepted;

      // Build update object
      const updateData: any = {
        updated_at: new Date().toISOString(),
      };

      if (photoUrl) {
        updateData.photo_url = photoUrl;
      }

      if (aadhaarUrl) {
        updateData.aadhaar_url = aadhaarUrl;
      }

      if (panUrl) {
        updateData.pan_url = panUrl;
      }

      if (agreementAccepted !== undefined) {
        updateData.agreement_accepted = agreementAccepted;
        if (agreementAccepted) {
          updateData.agreement_accepted_at = new Date().toISOString();
        }
      }

      console.log('📝 Update data:', updateData);

      // Update user in database
      const { data: updatedUser, error } = await supabaseAdmin
        .from('users')
        .update(updateData)
        .eq('id', userId)
        .is('deleted_at', null)
        .select()
        .single();

      if (error) {
        console.error('❌ Database error:', error);
        ApiResponse.error(res, `Failed to update documents: ${error.message}`, 500);
        return;
      }

      if (!updatedUser) {
        console.error('❌ User not found');
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      console.log('✅ Documents updated successfully');

      // Transform user data with signed URLs
      const transformedUser = await UserController.transformUserWithSignedUrls(updatedUser);

      ApiResponse.success(res, transformedUser, 'Documents updated successfully');
    } catch (error: any) {
      console.error('❌ Update documents error:', error);
      ApiResponse.error(res, `Failed to update documents: ${error.message}`, 500);
    }
  }

// PATCH /api/v1/user/resubmit-verification
static resubmitVerification = async (req: Request, res: Response): Promise<void> => {
  try {
    const authReq = req as AuthRequest;

    if (!authReq.user) {
      ApiResponse.error(res, 'Unauthorized', 401);
      return;
    }

    const userId = authReq.user.userId;

    // Only allow resubmission if currently rejected
    const { data: currentUser, error: fetchError } = await supabase
      .from('users')
      .select('verification_status')
      .eq('id', userId)
      .single();

    if (fetchError || !currentUser) {
      ApiResponse.error(res, 'User not found', 404);
      return;
    }

    if (currentUser.verification_status !== 'rejected') {
      ApiResponse.error(
        res,
        `Cannot resubmit. Current status is '${currentUser.verification_status}'. Only rejected accounts can resubmit.`,
        400
      );
      return;
    }

    const {
      full_name, phone, address, dob, gender,
      aadhaar_url, pan_url, photo_url,
    } = req.body;

    const updateData: Record<string, any> = {
      verification_status: 'pending',    // ← reset rejected → pending
      verification_notes: null,          // ← clear old rejection reason (stored here)
      is_verified: false,                // ← ensure not verified
      verified_by: null,                 // ← clear previous verifier
      verified_at: null,                 // ← clear previous verify timestamp
      updated_at: new Date().toISOString(),
    };

    if (full_name)   updateData.full_name   = full_name;
    if (phone)       updateData.phone       = phone;
    if (address)     updateData.address     = address;
    if (dob)         updateData.dob         = dob;
    if (gender)      updateData.gender      = gender;
    if (aadhaar_url) updateData.aadhaar_url = aadhaar_url;
    if (pan_url)     updateData.pan_url     = pan_url;
    if (photo_url)   updateData.photo_url   = photo_url;

    const { data: updatedUser, error: updateError } = await supabaseAdmin
      .from('users')
      .update(updateData)
      .eq('id', userId)
      .select()
      .single();

    if (updateError) {
      console.error('resubmitVerification DB error:', updateError);
      ApiResponse.error(res, updateError.message, 500);
      return;
    }

    ApiResponse.success(res, updatedUser, 'Verification resubmitted successfully. Pending review.');
  } catch (error: any) {
    console.error('resubmitVerification error:', error);
    ApiResponse.error(res, error.message, 500);
  }
};
  
  // ========================================
  // PROFILE ROUTES
  // ========================================

  static async getProfile(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      console.log('═══════════════════════════════════');
      console.log('📥 GET PROFILE REQUEST');
      console.log('Auth user:', authReq.user);
      console.log('═══════════════════════════════════');

      if (!authReq.user) {
        console.error('❌ No user in request');
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const requestedUserId = (req.query.user_id || req.query.userId) as string | undefined;
      const authenticatedUserId = authReq.user.userId;
      const targetUserId = requestedUserId || authenticatedUserId;

      console.log('🔍 Target user ID:', targetUserId);

      // Authorization check for cross-user access
      if (requestedUserId && requestedUserId !== authenticatedUserId) {
        const { data: authUser, error: authError } = await supabaseAdmin
          .from('users')
          .select('registration_type, vibhag_id')
          .eq('id', authenticatedUserId)
          .single();

        if (authError || !authUser) {
          console.error('❌ Auth user lookup failed:', authError);
          ApiResponse.error(res, 'Unauthorized', 401);
          return;
        }

        const { data: targetUser, error: targetError } = await supabaseAdmin
          .from('users')
          .select('vibhag_id, registration_type')
          .eq('id', targetUserId)
          .single();

        if (targetError || !targetUser) {
          console.error('❌ Target user lookup failed:', targetError);
          ApiResponse.error(res, 'User not found', 404);
          return;
        }

        const isLeader = authUser.registration_type === 'leader';
        const sameVibhag = authUser.vibhag_id && authUser.vibhag_id === targetUser.vibhag_id;

        if (!isLeader && !sameVibhag) {
          console.error('❌ Unauthorized: Different vibhag');
          ApiResponse.error(res, 'Unauthorized: Can only view profiles in your group', 403);
          return;
        }

        if (isLeader && targetUser.vibhag_id !== authUser.vibhag_id) {
          console.error('❌ Unauthorized: Leader different vibhag');
          ApiResponse.error(res, 'Unauthorized: Can only view members in your vibhag', 403);
          return;
        }
      }

      console.log('🔍 Fetching user from database...');
      const { data: user, error } = await supabaseAdmin
        .from('users')
        .select('*')
        .eq('id', targetUserId)
        .is('deleted_at', null)
        .single();

      if (error) {
        console.error('❌ Database error:', error);
        ApiResponse.error(res, `Database error: ${error.message}`, 500);
        return;
      }

      if (!user) {
        console.error('❌ User not found');
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      console.log('✅ User found:', user.full_name);

      // ✅ Vibhag data
      let vibhagData = null;
      if (user.vibhag_id) {
        console.log('🔍 Fetching vibhag data...');
        const { data: vibhag } = await supabaseAdmin
          .from('vibhags')
          .select('id, vibhag_name, district')
          .eq('id', user.vibhag_id)
          .single();

        vibhagData = vibhag;
        console.log('✅ Vibhag data loaded');
      }

      // ✅ Leader data
      let leaderData = null;
      if (user.leader_id) {
        console.log('🔍 Fetching leader data...');
        const { data: leader } = await supabaseAdmin
          .from('users')
          .select('id, full_name, phone, photo_url')
          .eq('id', user.leader_id)
          .single();

        leaderData = leader;
        console.log('✅ Leader data loaded');
      }

      // ✅ Transform user data with signed URLs (with error handling)
      console.log('🔄 Transforming user data...');
      let profileData;
      try {
        profileData = await UserController.transformUserWithSignedUrls(user);
        console.log('✅ User data transformed');
      } catch (transformError: any) {
        console.error('⚠️ Transform error (non-fatal):', transformError.message);
        // Fallback to basic user data if transform fails
        profileData = { ...user };
      }

      // Add vibhag info
      if (vibhagData) {
        profileData.vibhag_name = vibhagData.vibhag_name;
        profileData.vibhag_district = vibhagData.district;
      }

      // Add leader info
      if (leaderData) {
        profileData.leader_name = leaderData.full_name;
        profileData.leader_phone = leaderData.phone;

        try {
          const leaderPhotoPath = UserController.extractStoragePath(leaderData.photo_url);
          const leaderPhotoUrl = await UserController.getSignedUrl(leaderPhotoPath);
          profileData.leader_photo_url = leaderPhotoUrl;
          profileData.leaderPhotoUrl = leaderPhotoUrl;
        } catch (photoError: any) {
          console.error('⚠️ Leader photo URL error (non-fatal):', photoError.message);
          profileData.leader_photo_url = leaderData.photo_url;
          profileData.leaderPhotoUrl = leaderData.photo_url;
        }
      }

      console.log('✅ Profile fetch successful');
      ApiResponse.success(res, profileData, 'Profile fetched successfully');
    } catch (error: any) {
      console.error('❌ Profile fetch error:', error);
      console.error('Error stack:', error.stack);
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

      const { data: updatedUser, error } = await supabaseAdmin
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

      const { data: updatedUser, error } = await supabaseAdmin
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
      const photoSignedUrl = await UserController.getSignedUrl(photoPath);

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

      const { data: user, error: fetchError } = await supabaseAdmin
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

      const { error: updateError } = await supabaseAdmin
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

      const { error } = await supabaseAdmin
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

  // ========================================
  // GROUP/VIBHAG ROUTES (NEW) 🆕
  // ========================================

  /**
   * Get user's organization directory
   * GET /api/v1/user/directory
   */
  static async getDirectory(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      // 1. Get current user's org unit and info
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('id, organizational_unit_id, hierarchy_level, vibhag_id, registration_type, district, mini_cluster')
        .eq('id', authReq.user.userId)
        .single();

      if (userError || !user) {
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      // If user has an org unit, fetch its hierarchy
      if (user.organizational_unit_id) {
        // Fetch descendant org units
        const { data: units, error: unitsError } = await supabase
          .rpc('get_descendant_org_units', { parent_unit_id: user.organizational_unit_id });

        // Fetch users in those units
        const { data: users, error: usersError } = await supabase
          .rpc('get_users_in_org_hierarchy', { parent_unit_id: user.organizational_unit_id });

        if (unitsError) console.error('Error fetching org units:', unitsError);
        if (usersError) console.error('Error fetching org users:', usersError);

        // Also get the current unit itself
        const { data: currentUnit } = await supabase
          .from('organizational_units')
          .select('*')
          .eq('id', user.organizational_unit_id)
          .single();

        let allUnits = currentUnit ? [currentUnit, ...(units || [])] : (units || []);

        if (user.registration_type === 'miniClusterHead' && user.district) {
          const { data: districtUnits } = await supabase
            .from('organizational_units')
            .select('*')
            .eq('district', user.district)
            .eq('unit_type', 'vibhag')
            .eq('is_active', true)
            .is('deleted_at', null);

          if (districtUnits) {
            for (const du of districtUnits) {
              if (!allUnits.some((u: any) => u.id === du.id)) {
                allUnits.push(du);
              }
            }
          }
        }
        
        // 🔍 Enrich Units: RPC might miss key fields like head_user_id or district
        const missingFields = allUnits.some((u: any) => u.head_user_id === undefined || !u.district);
        if (missingFields && allUnits.length > 0) {
          const unitIds = allUnits.map((u: any) => u.id);
          const { data: enrichedUnits } = await supabase
            .from('organizational_units')
            .select('id, head_user_id, district, mini_cluster, cluster, zone, division, state, parent_id, unit_code, unit_name, unit_type, hierarchy_level, hierarchy_path')
            .in('id', unitIds);
            
          if (enrichedUnits) {
            for (const unit of allUnits) {
              const eu = enrichedUnits.find((u: any) => u.id === unit.id);
              if (eu) {
                Object.assign(unit, eu);
              }
            }
          }
        }

        const vibhagUnitIds = allUnits
          .filter((unit: any) => unit.hierarchy_level === 0)
          .map((unit: any) => unit.id);
        
        const unitHeadIds = allUnits
          .filter((unit: any) => unit.head_user_id)
          .map((unit: any) => unit.head_user_id);

        let vibhagUsers: any[] = [];
        if (vibhagUnitIds.length > 0 || unitHeadIds.length > 0) {
          let extraUsersQuery = supabase
            .from('users')
            .select('id, full_name, registration_type, hierarchy_level, organizational_unit_id, vibhag_id, photo_url')
            .is('deleted_at', null);
          
          if (vibhagUnitIds.length > 0 && unitHeadIds.length > 0) {
             extraUsersQuery = extraUsersQuery.or(`vibhag_id.in.(${vibhagUnitIds.join(',')}),id.in.(${unitHeadIds.join(',')})`);
          } else if (vibhagUnitIds.length > 0) {
             extraUsersQuery = extraUsersQuery.in('vibhag_id', vibhagUnitIds);
          } else {
             extraUsersQuery = extraUsersQuery.in('id', unitHeadIds);
          }

          const { data: extraUsers, error: extraUsersError } = await extraUsersQuery;

          if (extraUsersError) {
            console.error('Error fetching vibhag users:', extraUsersError);
          } else {
            vibhagUsers = extraUsers || [];
          }
        }

        // Also get user's own profile in this directory if not included
        const allUsers = [...(users || [])];

        for (const extraUser of vibhagUsers) {
          const existingUser = allUsers.find((u: any) => u.id === extraUser.id);
          const matchedUnit = allUnits.find((unit: any) => unit.id === extraUser.vibhag_id);
          
          if (existingUser) {
            // Update existing user with vibhag_id if missing
            existingUser.vibhag_id = existingUser.vibhag_id ?? extraUser.vibhag_id;
            existingUser.organizational_unit_id = existingUser.organizational_unit_id ?? extraUser.organizational_unit_id ?? extraUser.vibhag_id;
            if (matchedUnit) existingUser.unit_name = matchedUnit.unit_name;
            continue;
          }

          allUsers.push({
            ...extraUser,
            organizational_unit_id: extraUser.organizational_unit_id ?? extraUser.vibhag_id,
            unit_name: matchedUnit?.unit_name,
          });
        }

        const isUserIncluded = allUsers.some((u: any) => u.id === user.id);
        
        // ✅ Broaden for MCH: Include all leaders in their district
        if (user.registration_type === 'miniClusterHead' && user.district) {
          const { data: districtLeaders } = await supabase
            .from('users')
            .select('id, full_name, registration_type, hierarchy_level, organizational_unit_id, vibhag_id, photo_url')
            .eq('registration_type', 'leader')
            .eq('district', user.district)
            .is('deleted_at', null);

          if (districtLeaders) {
            for (const dl of districtLeaders) {
              if (!allUsers.some((u: any) => u.id === dl.id)) {
                allUsers.push({
                  ...dl,
                  organizational_unit_id: dl.organizational_unit_id ?? dl.vibhag_id
                });
              }
            }
          }
        }
        
        if (!isUserIncluded) {
          const { data: me } = await supabase
            .from('users')
            .select('id, full_name, registration_type, hierarchy_level, organizational_unit_id')
            .eq('id', user.id)
            .single();
            
          if (me) {
            allUsers.unshift({
               ...me, 
               unit_name: currentUnit?.unit_name 
            });
          }
        }

        ApiResponse.success(res, {
          units: allUnits,
          users: allUsers
        }, 'Directory fetched successfully');
        return;
      } 
      
      // Fallback for users without an organizational_unit_id (like basic sabhasadh or leaders tracking specific vibhags)
      if (user.vibhag_id) {
        const { data: vibhagUsers, error: vibhagError } = await supabase
          .from('users')
          .select('id, full_name, registration_type, hierarchy_level, vibhag_id')
          .eq('vibhag_id', user.vibhag_id)
          .is('deleted_at', null)
          .order('hierarchy_level', { ascending: false });
          
        if (vibhagError) {
          throw vibhagError;
        }
        
        const { data: currentVibhag } = await supabase
          .from('vibhags')
          .select('id, vibhag_name')
          .eq('id', user.vibhag_id)
          .single();

        const unitList = currentVibhag ? [{
          id: currentVibhag.id,
          unit_name: currentVibhag.vibhag_name,
          unit_type: 'vibhag',
          hierarchy_level: 0
        }] : [];
        
        const userList = (vibhagUsers || []).map(u => ({
          ...u,
          organizational_unit_id: u.vibhag_id,
          unit_name: currentVibhag?.vibhag_name
        }));

        ApiResponse.success(res, {
          units: unitList,
          users: userList
        }, 'Directory fetched successfully from Vibhag');
        return;
      }
      
      // If neither, return empty
      ApiResponse.success(res, { units: [], users: [] }, 'No directory available');
      
    } catch (error: any) {
      console.error('Directory fetch error:', error);
      ApiResponse.error(res, `Failed to fetch directory: ${error.message}`, 500);
    }
  }

  // ========================================

  /**
   * Get user's group information
   * GET /api/v1/user/my-group
   */
  static async getMyGroup(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const userId = authReq.user.userId;

      // Get user with vibhag info
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('id, vibhag_id, leader_id')
        .eq('id', userId)
        .is('deleted_at', null)
        .single();

      if (userError || !user) {
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      if (!user.vibhag_id) {
        ApiResponse.error(res, 'No group assigned', 404);
        return;
      }

      // Get vibhag details
      const { data: vibhag, error: vibhagError } = await supabase
        .from('vibhags')
        .select('id, vibhag_name, description, created_at')
        .eq('id', user.vibhag_id)
        .single();

      if (vibhagError || !vibhag) {
        ApiResponse.error(res, 'Group not found', 404);
        return;
      }

      // Get member count
      const { count: memberCount } = await supabase
        .from('users')
        .select('*', { count: 'exact', head: true })
        .eq('vibhag_id', user.vibhag_id)
        .eq('is_verified', true)
        .is('deleted_at', null);

      // Get leader info
      let leaderData = {
        id: null,
        name: 'Group Leader',
        phone: '',
        photo_url: null,
      };

      if (user.leader_id) {
        const { data: leader } = await supabase
          .from('users')
          .select('id, full_name, phone, photo_url')
          .eq('id', user.leader_id)
          .single();

        if (leader) {
          const leaderPhotoPath = UserController.extractStoragePath(leader.photo_url);
          const leaderPhotoUrl = await UserController.getSignedUrl(leaderPhotoPath);

          leaderData = {
            id: leader.id,
            name: leader.full_name || 'Group Leader',
            phone: leader.phone || '',
            photo_url: leaderPhotoUrl,
          };
        }
      }

      const groupData = {
        id: vibhag.id,
        group_name: vibhag.vibhag_name || 'My Group',
        groupName: vibhag.vibhag_name || 'My Group',
        description: vibhag.description,
        group_leader: leaderData.name,
        groupLeader: leaderData.name,
        leader_id: leaderData.id,
        leaderId: leaderData.id,
        leader_phone: leaderData.phone,
        leaderPhone: leaderData.phone,
        leader_photo_url: leaderData.photo_url,
        leaderPhotoUrl: leaderData.photo_url,
        total_members: memberCount || 0,
        totalMembers: memberCount || 0,
        max_members: 200,
        maxMembers: 200,
        established: vibhag.created_at,
        created_at: vibhag.created_at,
        createdAt: vibhag.created_at,
      };

      ApiResponse.success(res, groupData, 'Group information fetched successfully');
    } catch (error: any) {
      console.error('Get my group error:', error);
      ApiResponse.error(res, `Failed to fetch group information: ${error.message}`, 500);
    }
  }

  /**
   * Get members in user's vibhag
   * GET /api/v1/user/vibhag-members?vibhag_id=xxx
   */
  static async getVibhagMembers(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const userId = authReq.user.userId;
      const { vibhag_id } = req.query;

      // If no vibhag_id provided, get user's vibhag
      let targetVibhagId = vibhag_id as string;

      if (!targetVibhagId) {
        const { data: user, error: userError } = await supabase
          .from('users')
          .select('vibhag_id')
          .eq('id', userId)
          .single();

        if (userError || !user || !user.vibhag_id) {
          ApiResponse.error(res, 'No group assigned', 404);
          return;
        }

        targetVibhagId = user.vibhag_id;
      }

      // Get all members in the vibhag (exclude current user)
      const { data: members, error } = await supabase
        .from('users')
        .select('id, full_name, phone, photo_url, registration_type, created_at')
        .eq('vibhag_id', targetVibhagId)
        .eq('is_verified', true)
        .neq('id', userId)
        .is('deleted_at', null)
        .order('full_name', { ascending: true });

      if (error) {
        console.error('Get members error:', error);
        throw error;
      }

      // Transform members with signed URLs
      const transformedMembers = await Promise.all(
        (members || []).map(async (member) => {
          const photoPath = UserController.extractStoragePath(member.photo_url);
          const photoUrl = await UserController.getSignedUrl(photoPath);

          return {
            id: member.id,
            name: member.full_name,
            phone: member.phone,
            photo_url: photoUrl,
            photoUrl: photoUrl,
            role: member.registration_type,
            joined_date: member.created_at,
            joinedDate: member.created_at,
          };
        })
      );

      ApiResponse.success(res, transformedMembers, 'Members fetched successfully');
    } catch (error: any) {
      console.error('Get vibhag members error:', error);
      ApiResponse.error(res, `Failed to fetch members: ${error.message}`, 500);
    }
  }

  /**
   * Get specific member profile
   * GET /api/v1/user/member/:userId
   */
  static async getMemberProfile(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { userId } = req.params;
      const requestingUserId = authReq.user.userId;

      // Get the member's profile
      const { data: member, error: memberError } = await supabase
        .from('users')
        .select('*')
        .eq('id', userId)
        .is('deleted_at', null)
        .single();

      if (memberError || !member) {
        ApiResponse.error(res, 'Member not found', 404);
        return;
      }

      // Check if requesting user can view this profile (same vibhag or leader)
      const { data: requestingUser, error: authError } = await supabase
        .from('users')
        .select('vibhag_id, registration_type')
        .eq('id', requestingUserId)
        .single();

      if (authError || !requestingUser) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const canView =
        requestingUser.registration_type === 'leader' ||
        requestingUser.vibhag_id === member.vibhag_id;

      if (!canView) {
        ApiResponse.error(res, 'Access denied', 403);
        return;
      }

      // Get vibhag name
      let vibhagName = null;
      if (member.vibhag_id) {
        const { data: vibhag } = await supabase
          .from('vibhags')
          .select('vibhag_name')
          .eq('id', member.vibhag_id)
          .single();

        vibhagName = vibhag?.vibhag_name;
      }

      const memberData = await UserController.transformUserWithSignedUrls(member);
      memberData.vibhag_name = vibhagName;
      memberData.vibhagName = vibhagName;

      ApiResponse.success(res, memberData, 'Member profile fetched successfully');
    } catch (error: any) {
      console.error('Get member profile error:', error);
      ApiResponse.error(res, `Failed to fetch member profile: ${error.message}`, 500);
    }
  }

  // ========================================
  // VERIFICATION ROUTES (LEADER ONLY) 🔒
  // ========================================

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

      const { data: requester, error: requesterError } = await supabase
        .from('users')
        .select('id, full_name, district, village, registration_type, mini_cluster, vibhag_id')
        .eq('id', leaderId)
        .in('registration_type', ['leader', 'groupLeaderAssistant', 'miniClusterHead', 'founderChairman'])
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (requesterError || !requester) {
        ApiResponse.error(res, 'Unauthorized access to verification', 403);
        return;
      }

      const requestedUserType = req.query.user_type as string || (requester.registration_type === 'miniClusterHead' ? 'leader' : 'sabhasadh');

      let query = supabase
        .from('users')
        .select(
          `
          id,
          full_name,
          phone,
          registration_type,
          district,
          village,
          email,
          dob,
          gender,
          address,
          mini_cluster,
          photo_url,
          aadhaar_url,
          pan_url,
          created_at,
          account_status,
          vibhag_id,
          vibhags!users_vibhag_id_fkey(vibhag_name)
        `,
          { count: 'exact' }
        )
        .eq('verification_status', 'pending')
        .eq('is_verified', false)
        .is('deleted_at', null);

      // Jurisdiction and User Type logic
      if (requester.registration_type === 'founderChairman') {
        // Chairman sees everything, no specific jurisdiction filter
        query = query.eq('registration_type', requestedUserType);
      } else if (requester.registration_type === 'miniClusterHead') {
        // MCH sees leaders in their mini cluster or assigned to them
        query = query.eq('registration_type', requestedUserType);
        
        if (requester.vibhag_id && requester.vibhag_id !== 'null') {
          query = query.or(`vibhag_id.eq.${requester.vibhag_id},superior_id.eq.${requester.id}`);
        } else if (requester.district && requester.mini_cluster) {
          query = query.or(`superior_id.eq.${requester.id},district.eq.${requester.district}`);
        } else {
          query = query.eq('superior_id', requester.id);
        }
      } else {
        // Leaders see sabhasadh in their district/village
        query = query
          .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
          .eq('district', requester.district)
          .eq('village', requester.village);
      }

      const {
        data: members,
        error,
        count,
      } = await query
        .order('created_at', { ascending: true })
        .range(offset, offset + limit - 1);

      if (error) throw error;

      const transformedMembers = await Promise.all(
        (members || []).map((member) => UserController.transformUserWithStats(member, requester.registration_type))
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

      const { data: requester, error: requesterError } = await supabase
        .from('users')
        .select('id, registration_type, district, village, full_name, vibhag_id, mini_cluster')
        .eq('id', leaderId)
        .in('registration_type', ['leader', 'miniClusterHead'])
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (requesterError || !requester) {
        ApiResponse.error(res, 'Unauthorized to approve members', 403);
        return;
      }

      let memberQuery = supabase
        .from('users')
        .select('*')
        .eq('id', memberIdToApprove)
        .eq('verification_status', 'pending')
        .is('deleted_at', null);

      if (requester.registration_type === 'miniClusterHead') {
        memberQuery = memberQuery.eq('registration_type', 'leader');

        if (requester.vibhag_id && requester.vibhag_id !== 'null') {
          memberQuery = memberQuery.or(`vibhag_id.eq.${requester.vibhag_id},superior_id.eq.${requester.id}`);
        } else if (requester.district && requester.mini_cluster) {
          memberQuery = memberQuery.or(`superior_id.eq.${requester.id},district.eq.${requester.district}`);
        } else {
          memberQuery = memberQuery.eq('superior_id', requester.id);
        }
      } else {
        memberQuery = memberQuery
          .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
          .eq('district', requester.district)
          .eq('village', requester.village);
      }

      const { data: member, error: memberError } = await memberQuery.single();

      if (memberError || !member) {
        ApiResponse.error(res, 'Member not found or not in your jurisdiction for verification', 404);
        return;
      }

      const { data: updatedMember, error: updateError } = await supabase
        .from('users')
        .update({
          is_verified: true,
          verification_status: 'approved',
          verified_by: leaderId,
          verified_at: new Date().toISOString(),
          verification_notes: `Approved by ${requester.registration_type === 'miniClusterHead' ? 'Mini Cluster Head' : 'Leader'}: ${requester.full_name}`,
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

      const { data: requester, error: requesterError } = await supabase
        .from('users')
        .select('id, registration_type, district, village, full_name, vibhag_id, mini_cluster')
        .eq('id', leaderId)
        .in('registration_type', ['leader', 'miniClusterHead'])
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (requesterError || !requester) {
        ApiResponse.error(res, 'Unauthorized to reject members', 403);
        return;
      }

      let memberQuery = supabase
        .from('users')
        .select('*')
        .eq('id', memberIdToReject)
        .eq('verification_status', 'pending')
        .is('deleted_at', null);

      if (requester.registration_type === 'miniClusterHead') {
        memberQuery = memberQuery.eq('registration_type', 'leader');

        if (requester.vibhag_id && requester.vibhag_id !== 'null') {
          memberQuery = memberQuery.or(`vibhag_id.eq.${requester.vibhag_id},superior_id.eq.${requester.id}`);
        } else if (requester.district && requester.mini_cluster) {
          memberQuery = memberQuery.or(`superior_id.eq.${requester.id},district.eq.${requester.district}`);
        } else {
          memberQuery = memberQuery.eq('superior_id', requester.id);
        }
      } else {
        memberQuery = memberQuery
          .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
          .eq('district', requester.district)
          .eq('village', requester.village);
      }

      const { data: member, error: memberError } = await memberQuery.single();

      if (memberError || !member) {
        ApiResponse.error(res, 'Member not found or not in your jurisdiction', 404);
        return;
      }

      const { data: updatedMember, error: updateError } = await supabase
        .from('users')
        .update({
          is_verified: false,
          verification_status: 'rejected',
          verified_by: leaderId,
          verified_at: new Date().toISOString(),
          verification_notes: `Rejected by ${requester.registration_type === 'miniClusterHead' ? 'Mini Cluster Head' : 'Leader'}: ${requester.full_name}\nReason: ${rejectionReasonText.trim()}`,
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

  static async updateMemberStatus(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const leaderId = authReq.user.userId;
      const memberId = req.params.id;
      const { status, reason } = req.body;

      if (!memberId || !status) {
        ApiResponse.error(res, 'Member ID and status are required', 400);
        return;
      }

      const validStatuses = ['ACTIVE', 'SUSPENDED', 'BANNED'];
      if (!validStatuses.includes(status.toUpperCase())) {
        ApiResponse.error(res, 'Invalid status', 400);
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
        ApiResponse.error(res, 'Only Leaders can update member status', 403);
        return;
      }

      const { data: member, error: memberError } = await supabase
        .from('users')
        .select('*')
        .eq('id', memberId)
        .in('registration_type', ['sabhasadh', 'secretary', 'treasurer', 'groupLeaderAssistant'])
        .eq('district', leader.district)
        .eq('village', leader.village)
        .is('deleted_at', null)
        .single();

      if (memberError || !member) {
        ApiResponse.error(res, 'Member not found or not in your jurisdiction', 404);
        return;
      }

      const isActive = status.toUpperCase() === 'ACTIVE';

      const updateData: any = {
        is_active: isActive,
        account_status: status.toUpperCase(),
        updated_at: new Date().toISOString(),
      };

      if (reason) {
        let currentNotes = member.verification_notes || '';
        if (currentNotes) currentNotes += '\n\n';
        const action = status.toUpperCase() === 'ACTIVE' ? 'Reactivated' : status.toUpperCase() === 'SUSPENDED' ? 'Suspended' : 'Banned';
        updateData.verification_notes = currentNotes + `${action} by Leader: ${leader.full_name}\nReason: ${reason}\nDate: ${new Date().toISOString()}`;
      }

      const { data: updatedMember, error: updateError } = await supabase
        .from('users')
        .update(updateData)
        .eq('id', memberId)
        .select()
        .single();

      if (updateError) {
        console.error('Error updating member status:', updateError);
        throw updateError;
      }

      const transformedMember = await UserController.transformUserWithSignedUrls(updatedMember);

      ApiResponse.success(
        res,
        { member: transformedMember },
        `Member status updated to ${status.toUpperCase()} successfully`
      );
    } catch (error: any) {
      console.error('Update member status error:', error);
      ApiResponse.error(res, `Failed to update member status: ${error.message}`, 500);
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

      const { data: requester, error: requesterError } = await supabase
        .from('users')
        .select('id, full_name, district, village, registration_type, mini_cluster, vibhag_id')
        .eq('id', leaderId)
        .in('registration_type', ['leader', 'groupLeaderAssistant', 'miniClusterHead', 'founderChairman'])
        .is('deleted_at', null)
        .single();

      if (requesterError || !requester) {
        ApiResponse.error(res, 'Unauthorized access to statistics', 403);
        return;
      }

      const requestedUserType = req.query.user_type as string || (requester.registration_type === 'miniClusterHead' ? 'leader' : 'sabhasadh');

      let baseQuery = supabase
        .from('users')
        .select('*', { count: 'exact', head: true })
        .is('deleted_at', null);

      if (requester.registration_type === 'founderChairman') {
        baseQuery = baseQuery.eq('registration_type', requestedUserType);
      } else if (requester.registration_type === 'miniClusterHead') {
        // MCH sees leaders in their district or assigned to them explicitly
        baseQuery = baseQuery.eq('registration_type', requestedUserType);
        const filterStr = `superior_id.eq.${requester.id},district.eq.${requester.district}`;
        console.log(`[DEBUG] getVerificationStats - MCH: ${requester.full_name}, district: ${requester.district}, filter: ${filterStr}`);
        baseQuery = baseQuery.or(filterStr);
      } else {
        baseQuery = baseQuery
          .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
          .eq('district', requester.district)
          .eq('village', requester.village);
      }

      const { count: pending } = await baseQuery.eq('verification_status', 'pending');
      const { count: approved } = await baseQuery.eq('verification_status', 'approved');
      const { count: rejected } = await baseQuery.eq('verification_status', 'rejected');

      ApiResponse.success(
        res,
        {
          pending: pending || 0,
          approved: approved || 0,
          rejected: rejected || 0,
          total: (pending || 0) + (approved || 0) + (rejected || 0),
          jurisdiction: requester.registration_type === 'miniClusterHead' ? { vibhag_id: requester.vibhag_id } : { district: requester.district, village: requester.village },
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

      const { data: requester, error: requesterError } = await supabase
        .from('users')
        .select('id, full_name, district, village, registration_type, mini_cluster, vibhag_id')
        .eq('id', leaderId)
        .in('registration_type', ['leader', 'groupLeaderAssistant', 'miniClusterHead', 'founderChairman'])
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (requesterError || !requester) {
        ApiResponse.error(res, 'Unauthorized access to verification', 403);
        return;
      }

      const requestedUserType = req.query.user_type as string || (requester.registration_type === 'miniClusterHead' ? 'leader' : 'sabhasadh');

      let query = supabase
        .from('users')
        .select(
          `
          id,
          full_name,
          phone,
          registration_type,
          district,
          village,
          email,
          dob,
          gender,
          address,
          mini_cluster,
          photo_url,
          aadhaar_url,
          pan_url,
          verified_at,
          verified_by,
          account_status,
          vibhag_id,
          vibhags!users_vibhag_id_fkey(vibhag_name)
        `,
          { count: 'exact' }
        )
        .eq('verification_status', 'approved')
        .eq('is_verified', true)
        .is('deleted_at', null);

      if (requester.registration_type === 'founderChairman') {
        query = query.eq('registration_type', requestedUserType);
      } else if (requester.registration_type === 'miniClusterHead') {
        // MCH sees leaders in their mini cluster or assigned to them
        query = query.eq('registration_type', requestedUserType);
        
        if (requester.vibhag_id && requester.vibhag_id !== 'null') {
          query = query.or(`vibhag_id.eq.${requester.vibhag_id},superior_id.eq.${requester.id}`);
        } else if (requester.district && requester.mini_cluster) {
          query = query.or(`superior_id.eq.${requester.id},district.eq.${requester.district}`);
        } else {
          query = query.eq('superior_id', requester.id);
        }
      } else {
        query = query
          .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
          .eq('district', requester.district)
          .eq('village', requester.village);
      }
      const {
        data: members,
        error,
        count,
      } = await query
        .order('verified_at', { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw error;

      const transformedMembers = await Promise.all(
        (members || []).map((member) => UserController.transformUserWithStats(member, requester.registration_type))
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

      const { data: requester, error: requesterError } = await supabase
        .from('users')
        .select('id, full_name, district, village, registration_type, mini_cluster, vibhag_id')
        .eq('id', leaderId)
        .in('registration_type', ['leader', 'groupLeaderAssistant', 'miniClusterHead', 'founderChairman'])
        .is('deleted_at', null)
        .single();

      if (requesterError || !requester) {
        ApiResponse.error(res, 'Unauthorized access to rejected members', 403);
        return;
      }

      const requestedUserType = req.query.user_type as string || (requester.registration_type === 'miniClusterHead' ? 'leader' : 'sabhasadh');

      let query = supabase
        .from('users')
        .select('*, vibhags!users_vibhag_id_fkey (vibhag_name)')
        .eq('verification_status', 'rejected')
        .is('deleted_at', null);

      if (requester.registration_type === 'founderChairman') {
        query = query.eq('registration_type', requestedUserType);
      } else if (requester.registration_type === 'miniClusterHead') {
        // MCH sees leaders in their mini cluster or assigned to them
        query = query.eq('registration_type', requestedUserType);
        
        const filterStr = `superior_id.eq.${requester.id},district.eq.${requester.district}`;
        console.log(`[DEBUG] getRejectedMembers - MCH: ${requester.full_name}, district: ${requester.district}, filter: ${filterStr}`);
        query = query.or(filterStr);
      } else {
        query = query
          .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
          .eq('district', requester.district)
          .eq('village', requester.village);
      }
      const { data: members, error } = await query.order('verified_at', { ascending: false });

      if (error) throw error;

      const transformedMembers = await Promise.all(
        (members || []).map((member) => UserController.transformUserWithStats(member, requester.registration_type))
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

  /**
   * Get Quick Stats for Sabhasadh Dashboard
   * GET /api/v1/user/sabhasadh-stats
   */
  static async getSabhasadhStats(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const userId = authReq.user.userId;

      // 1. Get user to find vibhag_id
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('vibhag_id')
        .eq('id', userId)
        .single();

      if (userError || !user) {
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      // 2. Daily Time-Tracking Attendance Stats (Current Month)
      const now = new Date();
      // Format as YYYY-MM-DD precisely using UTC boundaries to avoid timezone shift
      const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().split('T')[0];
      
      const { data: attendanceData } = await supabase
        .from('attendance_records')
        .select('status')
        .eq('user_id', userId)
        .gte('attendance_date', startOfMonth);

      const totalAttendance = attendanceData?.length || 0;
      const presentDays = attendanceData?.filter(a => a.status === 'present').length || 0;
      const attendancePercentage = totalAttendance > 0 ? Math.round((presentDays / totalAttendance) * 100) : 0;
      
      const attendanceStat = {
        title: `${presentDays}/${totalAttendance} Attendance`,
        subtitle: 'This month',
        value: totalAttendance > 0 ? `${attendancePercentage}%` : '-',
        trend: attendancePercentage >= 80 ? 'up' : 'down'
      };

      // 3. Next Meeting
      let nextMeetingStat = {
        title: 'Next Meeting',
        subtitle: 'No upcoming meetings',
        value: '-'
      };

      if (user.vibhag_id) {
        const today = new Date().toISOString().split('T')[0];
        const { data: upcomingMeetings } = await supabase
          .from('meetings')
          .select('title, scheduled_date, start_time')
          .eq('vibhag_id', user.vibhag_id)
          .in('status', ['upcoming'])
          .gte('scheduled_date', today)
          .order('scheduled_date', { ascending: true })
          .limit(1);

        if (upcomingMeetings && upcomingMeetings.length > 0) {
          const meeting = upcomingMeetings[0];
          const meetingDate = new Date(meeting.scheduled_date);
          const daysDiff = Math.ceil((meetingDate.getTime() - new Date(today).getTime()) / (1000 * 3600 * 24));
          
          nextMeetingStat = {
            title: 'Next Meeting',
            subtitle: new Date(meeting.scheduled_date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
            value: daysDiff === 0 ? 'Today' : `${daysDiff} Days`
          };
        }
      }

      // 4. Active Tasks (Pending Grievances + Enquiries)
      const { count: pendingGrievances } = await supabase
        .from('grievances')
        .select('*', { count: 'exact', head: true })
        .eq('submitted_by', userId)
        .in('status', ['pending', 'investigating']);

      const { count: pendingEnquiries } = await supabase
        .from('business_enquiries')
        .select('*', { count: 'exact', head: true })
        .eq('submitted_by', userId)
        .in('status', ['pending', 'contacted']);

      const totalTasks = (pendingGrievances || 0) + (pendingEnquiries || 0);
      const activeTasksStat = {
        title: `${totalTasks} Active Tasks`,
        subtitle: 'Pending completion',
        value: totalTasks > 0 ? 'Action Needed' : 'All Clear'
      };

      // 5. Referrals / Members in Vibhag
      let membersStat = {
        title: '0 Referrals',
        subtitle: 'Active members',
        value: '-'
      };

      if (user.vibhag_id) {
        const { count: activeMembers } = await supabase
          .from('users')
          .select('*', { count: 'exact', head: true })
          .eq('vibhag_id', user.vibhag_id)
          .eq('is_active', true)
          .eq('is_verified', true);
          
        membersStat = {
          title: `${Math.max(0, (activeMembers || 1) - 1)} Peers`,
          subtitle: 'Active members in group',
          value: 'View'
        };
      }

      ApiResponse.success(res, {
        attendance: attendanceStat,
        nextMeeting: nextMeetingStat,
        activeTasks: activeTasksStat,
        members: membersStat
      }, 'Sabhasadh stats fetched successfully');
    } catch (error: any) {
      console.error('Get Sabhasadh stats error:', error);
      ApiResponse.error(res, `Failed to fetch stats: ${error.message}`, 500);
    }
  }

  // ========================================
  // CHAIRMAN VERIFICATION ROUTES 👑
  // ========================================

  /**
   * Get all pending leaders (Chairman only)
   * GET /api/v1/user/verification/pending-leaders
   */
  static async getPendingLeaders(req: Request, res: Response): Promise<void> {
    try {
      console.log('👑 [Chairman] Fetching pending leaders...');
      
      const { data: leaders, error, count } = await supabaseAdmin  // ← CHANGE THIS
        .from('users')
        .select(`
          id,
          full_name,
          phone,
          registration_type,
          hierarchy_level,
          district,
          village,
          photo_url,
          aadhaar_url,
          pan_url,
          created_at,
          verification_status,
          is_active,
          vibhag_id
        `, { count: 'exact' })
        .eq('registration_type', 'leader')
        .eq('verification_status', 'pending')
        .is('deleted_at', null)
        .order('created_at', { ascending: true });

      if (error) {
        console.error('❌ Supabase error in getPendingLeaders:', error);
        throw error;
      }

      console.log(`📊 Found ${leaders?.length || 0} pending leaders (Total count: ${count})`);
      if (leaders && leaders.length > 0) {
        console.log('📝 Sample leader:', leaders[0].full_name, 'Status:', leaders[0].verification_status);
      }

      const transformedLeaders = await Promise.all(
        (leaders || []).map((leader) => UserController.transformUserWithSignedUrls(leader))
      );

      ApiResponse.success(res, transformedLeaders, 'Pending leaders fetched successfully');
    } catch (error: any) {
      console.error('❌ Get pending leaders error:', error);
      ApiResponse.error(res, `Failed to fetch pending leaders: ${error.message}`, 500);
    }
  }

  /**
   * Approve or reject a leader candidate (Chairman only)
   * POST /api/v1/user/verification/verify-leader
   */
 static async verifyLeader(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;
      const chairmanId = authReq.user?.userId;

      const { leader_id, leaderId, status, reason } = req.body;
      const targetLeaderId = leader_id || leaderId;
      const newStatus = status?.toLowerCase();

      if (!targetLeaderId || !['approved', 'rejected'].includes(newStatus)) {
        ApiResponse.error(res, 'Leader ID and valid status (approved/rejected) are required', 400);
        return;
      }

      // 1. Get Chairman's name
      const { data: chairman } = await supabaseAdmin
        .from('users')
        .select('full_name')
        .eq('id', chairmanId)
        .single();

      // 2. Update User record
      const isApproved = newStatus === 'approved';
      const { data: updatedUser, error: userError } = await supabaseAdmin
        .from('users')
        .update({
          is_verified: isApproved,
          verification_status: newStatus,
          verified_by: chairmanId,
          verified_at: new Date().toISOString(),
          verification_notes: `${isApproved ? 'Approved' : 'Rejected'} by Chairman: ${chairman?.full_name || 'Chairman'}${reason ? '\nReason: ' + reason : ''}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', targetLeaderId)
        .select()
        .single();

      if (userError) throw userError;

      // 3. Update associated Vibhag
      await supabaseAdmin
        .from('vibhags')
        .update({
          verification_status: isApproved ? 'approved' : 'rejected',
          updated_at: new Date().toISOString(),
        })
        .eq('leader_id', targetLeaderId);

      const transformedUser = await UserController.transformUserWithSignedUrls(updatedUser);
      ApiResponse.success(res, transformedUser, `Leader ${newStatus} successfully`);
    } catch (error: any) {
      console.error('Verify leader error:', error);
      ApiResponse.error(res, `Failed to verify leader: ${error.message}`, 500);
    }
  }

}
