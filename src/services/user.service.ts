import supabase from '../config/supabase.config';
import { IUser, IUserCreateInput, IUserResponse } from '../types/user.types';
import { logger } from '../utils/logger.util';

export class UserService {
  // Helper method to map snake_case database columns to camelCase TypeScript
  private static mapToUser(data: any): IUser {
    return {
      id: data.id,
      firebaseUid: data.firebase_uid,
      phone: data.phone,
      registrationType: data.registration_type,
      district: data.district,
      village: data.village,
      fullName: data.full_name,
      address: data.address,
      email: data.email,
      aadhaarUrl: data.aadhaar_url,
      panUrl: data.pan_url,
      photoUrl: data.photo_url,
      isVerified: data.is_verified,
      verifiedBy: data.verified_by,
      verifiedAt: data.verified_at ? new Date(data.verified_at) : undefined,
      agreementAccepted: data.agreement_accepted,
      agreementAcceptedAt: data.agreement_accepted_at
        ? new Date(data.agreement_accepted_at)
        : undefined,
      encryptedRecoveryKey: data.encrypted_recovery_key,
      recoveryKeySalt: data.recovery_key_salt,
      isActive: data.is_active,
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
        // PGRST116 is "not found" error
        throw error;
      }

      return data ? this.mapToUser(data) : null;
    } catch (error) {
      logger.error('Error finding user by phone', { phone, error });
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

  static async create(userData: IUserCreateInput): Promise<IUser> {
    try {
      const { data, error } = await supabase
        .from('users')
        .insert([
          {
            firebase_uid: userData.firebaseUid,
            phone: userData.phone,
            registration_type: userData.registrationType,
            district: userData.district,
            village: userData.village,
            full_name: userData.fullName,
            address: userData.address,
            email: userData.email,
            aadhaar_url: userData.aadhaarUrl,
            pan_url: userData.panUrl,
            photo_url: userData.photoUrl,
            agreement_accepted: userData.agreementAccepted || false,
            agreement_accepted_at: userData.agreementAccepted ? new Date().toISOString() : null,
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

  static toUserResponse(user: IUser): IUserResponse {
    return {
      id: user.id,
      phone: user.phone,
      fullName: user.fullName,
      registrationType: user.registrationType,
      isVerified: user.isVerified,
      district: user.district,
      village: user.village,
      email: user.email,
    };
  }
}