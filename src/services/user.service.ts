import supabase from '../config/supabase.config';
import { IUser, IUserCreateInput, IUserResponse } from '../types/user.types';
import { logger } from '../utils/logger.util';

export class UserService {
  private static mapToUser(data: any): IUser {
    return {
      id: data.id,
      firebaseUid: data.firebase_uid,
      phone: data.phone,
      email: data.email,
      registrationType: data.registration_type,
      pinHash: data.pin_hash,
      district: data.district,
      village: data.village,
      fullName: data.full_name || '',
      address: data.address,
      aadhaarUrl: data.aadhaar_url,
      panUrl: data.pan_url,
      photoUrl: data.photo_url,
      isVerified: data.is_verified || false,
      verifiedBy: data.verified_by,
      verifiedAt: data.verified_at ? new Date(data.verified_at) : undefined,
      agreementAccepted: data.agreement_accepted || false,
      agreementAcceptedAt: data.agreement_accepted_at
        ? new Date(data.agreement_accepted_at)
        : undefined,
      encryptedRecoveryKey: data.encrypted_recovery_key,
      recoveryKeySalt: data.recovery_key_salt,
      leaderPhone: data.leader_phone,
      leaderUserId: data.leader_user_id,
      isActive: data.is_active !== false,
      lastLoginAt: data.last_login_at ? new Date(data.last_login_at) : undefined,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
      deletedAt: data.deleted_at ? new Date(data.deleted_at) : undefined,
    };
  }

  static async findByPhone(phone: string): Promise<IUser | null> {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('phone', phone)
        .is('deleted_at', null)
        .single();

      if (error && error.code !== 'PGRST116') {
        throw error;
      }

      return data ? this.mapToUser(data) : null;
    } catch (error) {
      logger.error('Error finding user by phone', { phone, error });
      throw error;
    }
  }

  static async findByEmail(email: string): Promise<IUser | null> {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('email', email)
        .is('deleted_at', null)
        .single();

      if (error && error.code !== 'PGRST116') {
        throw error;
      }

      return data ? this.mapToUser(data) : null;
    } catch (error) {
      logger.error('Error finding user by email', { email, error });
      throw error;
    }
  }

  static async findById(id: string): Promise<IUser | null> {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', id)
        .is('deleted_at', null)
        .single();

      if (error && error.code !== 'PGRST116') {
        throw error;
      }

      return data ? this.mapToUser(data) : null;
    } catch (error) {
      logger.error('Error finding user by ID', { id, error });
      throw error;
    }
  }

  static async findByFirebaseUid(firebaseUid: string): Promise<IUser | null> {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('firebase_uid', firebaseUid)
        .is('deleted_at', null)
        .single();

      if (error && error.code !== 'PGRST116') {
        throw error;
      }

      return data ? this.mapToUser(data) : null;
    } catch (error) {
      logger.error('Error finding user by Firebase UID', { firebaseUid, error });
      throw error;
    }
  }

  static async create(userData: IUserCreateInput): Promise<IUser> {
    try {
      const { data, error } = await supabase
        .from('users')
        .insert([
          {
            firebase_uid: userData.firebaseUid,
            phone: userData.phone,
            email: userData.email,
            registration_type: userData.registrationType,
            pin_hash: userData.pinHash,
            district: userData.district,
            village: userData.village,
            full_name: userData.fullName,
            address: userData.address,
            aadhaar_url: userData.aadhaarUrl,
            pan_url: userData.panUrl,
            photo_url: userData.photoUrl,
            encrypted_recovery_key: userData.encryptedRecoveryKey,
            recovery_key_salt: userData.recoveryKeySalt,
            agreement_accepted: userData.agreementAccepted || false,
            agreement_accepted_at: userData.agreementAccepted ? new Date().toISOString() : null,
            leader_phone: userData.leaderPhone,
            leader_user_id: userData.leaderUserId,
            is_active: true,
            is_verified: false,
            verification_status: 'pending',
          },
        ])
        .select()
        .single();

      if (error) throw error;

      logger.info('User created successfully', { userId: data.id });
      return this.mapToUser(data);
    } catch (error) {
      logger.error('Error creating user', { userData, error });
      throw error;
    }
  }

  static async updateAgreement(userId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('users')
        .update({
          agreement_accepted: true,
          agreement_accepted_at: new Date().toISOString(),
        })
        .eq('id', userId);

      if (error) throw error;

      logger.info('User agreement updated', { userId });
    } catch (error) {
      logger.error('Error updating agreement', { userId, error });
      throw error;
    }
  }

  static async updateLastLogin(userId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('users')
        .update({
          last_login_at: new Date().toISOString(),
        })
        .eq('id', userId);

      if (error) throw error;
    } catch (error) {
      logger.error('Error updating last login', { userId, error });
    }
  }

  static async updateProfile(
    userId: string,
    updateData: {
      fullName?: string;
      address?: string;
      district?: string;
      village?: string;
      email?: string;
      phone?: string;
    }
  ): Promise<IUser> {
    try {
      const dbUpdateData: any = {
        updated_at: new Date().toISOString(),
      };

      if (updateData.fullName !== undefined) {
        dbUpdateData.full_name = updateData.fullName;
      }
      if (updateData.address !== undefined) {
        dbUpdateData.address = updateData.address;
      }
      if (updateData.district !== undefined) {
        dbUpdateData.district = updateData.district;
      }
      if (updateData.village !== undefined) {
        dbUpdateData.village = updateData.village;
      }
      if (updateData.email !== undefined) {
        dbUpdateData.email = updateData.email;
      }
      if (updateData.phone !== undefined) {
        dbUpdateData.phone = updateData.phone;
      }

      const { data, error } = await supabase
        .from('users')
        .update(dbUpdateData)
        .eq('id', userId)
        .select()
        .single();

      if (error) {
        logger.error('Update profile error', { userId, error });
        throw error;
      }

      logger.info('Profile updated successfully', { userId });
      return this.mapToUser(data);
    } catch (error) {
      logger.error('Error updating profile', { userId, error });
      throw error;
    }
  }

  static async updateProfilePhoto(userId: string, photoUrl: string): Promise<IUser> {
    try {
      const { data, error } = await supabase
        .from('users')
        .update({
          photo_url: photoUrl,
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId)
        .select()
        .single();

      if (error) {
        logger.error('Update profile photo error', { userId, error });
        throw error;
      }

      logger.info('Profile photo updated successfully', { userId });
      return this.mapToUser(data);
    } catch (error) {
      logger.error('Error updating profile photo', { userId, error });
      throw error;
    }
  }

  static async updatePin(userId: string, newPinHash: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('users')
        .update({
          pin_hash: newPinHash,
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId);

      if (error) {
        logger.error('Update PIN error', { userId, error });
        throw error;
      }

      logger.info('PIN updated successfully', { userId });
    } catch (error) {
      logger.error('Error updating PIN', { userId, error });
      throw error;
    }
  }

  static async softDelete(userId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('users')
        .update({
          deleted_at: new Date().toISOString(),
          is_active: false,
        })
        .eq('id', userId);

      if (error) {
        logger.error('Soft delete error', { userId, error });
        throw error;
      }

      logger.info('User soft deleted successfully', { userId });
    } catch (error) {
      logger.error('Error soft deleting user', { userId, error });
      throw error;
    }
  }

  static async verifyUser(userId: string, verifiedBy: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('users')
        .update({
          is_verified: true,
          verified_by: verifiedBy,
          verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId);

      if (error) {
        logger.error('Verify user error', { userId, error });
        throw error;
      }

      logger.info('User verified successfully', { userId });
    } catch (error) {
      logger.error('Error verifying user', { userId, error });
      throw error;
    }
  }

  static toUserResponse(user: IUser): IUserResponse {
    return {
      id: user.id,
      phone: user.phone,
      email: user.email,
      fullName: user.fullName,
      registrationType: user.registrationType,
      isVerified: user.isVerified,
      district: user.district,
      village: user.village,
    };
  }

  static toDetailedResponse(user: IUser): any {
    return {
      id: user.id,
      user_id: user.id,
      firebase_uid: user.firebaseUid,
      phone: user.phone,
      email: user.email,
      full_name: user.fullName,
      registration_type: user.registrationType,
      address: user.address,
      district: user.district,
      village: user.village,
      aadhaar_url: user.aadhaarUrl,
      pan_url: user.panUrl,
      photo_url: user.photoUrl,
      is_verified: user.isVerified,
      verified_by: user.verifiedBy,
      verified_at: user.verifiedAt?.toISOString(),
      agreement_accepted: user.agreementAccepted,
      agreement_accepted_at: user.agreementAcceptedAt?.toISOString(),
      is_active: user.isActive,
      last_login_at: user.lastLoginAt?.toISOString(),
      created_at: user.createdAt.toISOString(),
      updated_at: user.updatedAt.toISOString(),
      leader_phone: user.leaderPhone,
      leader_user_id: user.leaderUserId,
    };
  }
}