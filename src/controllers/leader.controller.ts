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
      // Example: https://xxx.supabase.co/storage/v1/object/public/user-documents/abc123/photo.jpg
      // Returns: abc123/photo.jpg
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

      console.log(`✅ Signed URL created for: ${path}`);
      return data.signedUrl;
    } catch (error) {
      console.error('❌ Error creating signed URL:', error);
      return null;
    }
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

      // ✅ Extract storage paths from full URLs
      const photoPath = LeaderController.extractStoragePath(user.photo_url);
      const aadhaarPath = LeaderController.extractStoragePath(user.aadhaar_url);
      const panPath = LeaderController.extractStoragePath(user.pan_url);

      console.log('📂 Extracted paths:', {
        photo: photoPath,
        aadhaar: aadhaarPath,
        pan: panPath,
      });

      // ✅ Generate signed URLs (expires in 1 hour)
      const [photoSignedUrl, aadhaarSignedUrl, panSignedUrl] = await Promise.all([
        LeaderController.getSignedUrl(photoPath, 3600),
        LeaderController.getSignedUrl(aadhaarPath, 3600),
        LeaderController.getSignedUrl(panPath, 3600),
      ]);

      console.log('🔐 Signed URLs generated:', {
        photo: !!photoSignedUrl,
        aadhaar: !!aadhaarSignedUrl,
        pan: !!panSignedUrl,
      });

      // Return snake_case for Flutter with signed URLs
      const profileData = {
        user_id: user.id,
        phone: user.phone,
        firebase_uid: user.firebase_uid,
        full_name: user.full_name,
        registration_type: user.registration_type,
        address: user.address || null,
        district: user.district || null,
        village: user.village || null,
        email: user.email || null,
        // ✅ Return signed URLs instead of original URLs
        photo_url: photoSignedUrl,
        aadhaar_url: aadhaarSignedUrl,
        pan_url: panSignedUrl,
        is_verified: user.is_verified || false,
        verification_status: user.verification_status || 'pending',
        agreement_accepted: user.agreement_accepted || false,
        agreement_accepted_at: user.agreement_accepted_at,
        created_at: user.created_at,
        updated_at: user.updated_at,
        last_login_at: user.last_login_at || null,
      };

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
      console.log('Update data:', req.body);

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

      // ✅ Generate signed URL for photo in response
      const photoPath = LeaderController.extractStoragePath(updatedUser.photo_url);
      const photoSignedUrl = await LeaderController.getSignedUrl(photoPath, 3600);

      const profileData = {
        user_id: updatedUser.id,
        phone: updatedUser.phone,
        full_name: updatedUser.full_name,
        registration_type: updatedUser.registration_type,
        address: updatedUser.address,
        district: updatedUser.district,
        village: updatedUser.village,
        email: updatedUser.email,
        photo_url: photoSignedUrl, // ✅ Return signed URL
      };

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

      // ✅ Generate signed URL for the new photo
      const photoPath = LeaderController.extractStoragePath(updatedUser.photo_url);
      const photoSignedUrl = await LeaderController.getSignedUrl(photoPath, 3600);

      const profileData = {
        user_id: updatedUser.id,
        photo_url: photoSignedUrl, // ✅ Return signed URL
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
}