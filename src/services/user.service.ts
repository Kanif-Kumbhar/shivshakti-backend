import supabase from '../config/supabase.config';
import { IUser, IUserCreateInput, IUserResponse } from '../types/user.types';
import { logger } from '../utils/logger.util';

export class UserService {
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

      return data as IUser | null;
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

      return data as IUser | null;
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
      return data as IUser;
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
