import supabase from '../config/supabase.config';
import {
  IWorkLocation,
  IWorkLocationCreateInput,
  IWorkLocationResponse,
  IWorkLocationUpdateInput,
} from '../types/workLocation.types';
import { logger } from '../utils/logger.util';

export class WorkLocationService {
  // Helper to map DB columns to TypeScript interface
  private static mapToWorkLocation(data: any): IWorkLocation {
    return {
      id: data.id,
      vibhagId: data.vibhag_id,
      locationName: data.location_name,
      latitude: parseFloat(data.latitude),
      longitude: parseFloat(data.longitude),
      geofenceRadiusMeters: data.geofence_radius_meters,
      street: data.street,
      city: data.city,
      state: data.state,
      pincode: data.pincode,
      isActive: data.is_active,
      createdBy: data.created_by,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    };
  }

  // Build full address from components
  private static buildAddress(location: IWorkLocation): string {
    return [location.street, location.city, location.state, location.pincode]
      .filter(Boolean)
      .join(', ');
  }

  // Create work location
  static async create(
    locationData: IWorkLocationCreateInput,
    userId: string
  ): Promise<IWorkLocation> {
    try {
      const { data, error } = await supabase
        .from('work_locations')
        .insert([
          {
            vibhag_id: locationData.vibhagId,
            location_name: locationData.locationName,
            latitude: locationData.latitude,
            longitude: locationData.longitude,
            geofence_radius_meters: locationData.geofenceRadiusMeters || 100,
            street: locationData.street,
            city: locationData.city,
            state: locationData.state,
            pincode: locationData.pincode,
            is_active: true,
            created_by: userId,
          },
        ])
        .select()
        .single();

      if (error) {
        logger.error('❌ Create work location error', { error });
        throw error;
      }

      return this.mapToWorkLocation(data);
    } catch (error) {
      logger.error('❌ Error creating work location', { error });
      throw error;
    }
  }

  // Get work location by vibhag ID
  static async getByVibhagId(vibhagId: string): Promise<IWorkLocation | null> {
    try {
      const { data, error } = await supabase
        .from('work_locations')
        .select('*')
        .eq('vibhag_id', vibhagId)
        .eq('is_active', true)
        .maybeSingle();

      if (error) {
        logger.error('❌ Error getting work location', { vibhagId, error });
        throw error;
      }

      return data ? this.mapToWorkLocation(data) : null;
    } catch (error) {
      logger.error('❌ Error getting work location', { vibhagId, error });
      throw error;
    }
  }

  // Get work location by ID
  static async getById(locationId: string): Promise<IWorkLocation | null> {
    try {
      const { data, error } = await supabase
        .from('work_locations')
        .select('*')
        .eq('id', locationId)
        .maybeSingle();

      if (error) {
        logger.error('❌ Error getting work location by ID', { locationId, error });
        throw error;
      }

      return data ? this.mapToWorkLocation(data) : null;
    } catch (error) {
      logger.error('❌ Error getting work location by ID', { locationId, error });
      throw error;
    }
  }

  // Update work location
  static async update(
    locationId: string,
    updateData: IWorkLocationUpdateInput,
    userId: string
  ): Promise<IWorkLocation> {
    try {
      const dbUpdateData: any = {
        updated_at: new Date().toISOString(),
      };

      if (updateData.locationName !== undefined) {
        dbUpdateData.location_name = updateData.locationName;
      }
      if (updateData.latitude !== undefined) {
        dbUpdateData.latitude = updateData.latitude;
      }
      if (updateData.longitude !== undefined) {
        dbUpdateData.longitude = updateData.longitude;
      }
      if (updateData.geofenceRadiusMeters !== undefined) {
        dbUpdateData.geofence_radius_meters = updateData.geofenceRadiusMeters;
      }
      if (updateData.street !== undefined) {
        dbUpdateData.street = updateData.street;
      }
      if (updateData.city !== undefined) {
        dbUpdateData.city = updateData.city;
      }
      if (updateData.state !== undefined) {
        dbUpdateData.state = updateData.state;
      }
      if (updateData.pincode !== undefined) {
        dbUpdateData.pincode = updateData.pincode;
      }
      if (updateData.isActive !== undefined) {
        dbUpdateData.is_active = updateData.isActive;
      }

      const { data, error } = await supabase
        .from('work_locations')
        .update(dbUpdateData)
        .eq('id', locationId)
        .eq('created_by', userId)
        .select()
        .single();

      if (error) {
        logger.error('❌ Update work location error', { error });
        throw error;
      }

      return this.mapToWorkLocation(data);
    } catch (error) {
      logger.error('❌ Error updating work location', { error });
      throw error;
    }
  }

  // Deactivate work location
  static async deactivate(locationId: string, userId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('work_locations')
        .update({
          is_active: false,
          updated_at: new Date().toISOString(),
        })
        .eq('id', locationId)
        .eq('created_by', userId);

      if (error) {
        logger.error('❌ Deactivate work location error', { error });
        throw error;
      }

    } catch (error) {
      logger.error('❌ Error deactivating work location', { error });
      throw error;
    }
  }

  // Check geofence
  static async checkGeofence(
    locationId: string,
    userLat: number,
    userLng: number
  ): Promise<{
    withinGeofence: boolean;
    distance: number;
    locationName: string;
    radius: number;
  }> {
    try {
      const location = await this.getById(locationId);

      if (!location) {
        throw new Error('Work location not found');
      }

      const distance = this.calculateDistance(
        userLat,
        userLng,
        location.latitude,
        location.longitude
      );

      const withinGeofence = distance <= location.geofenceRadiusMeters;

      return {
        withinGeofence,
        distance: Math.round(distance),
        locationName: location.locationName,
        radius: location.geofenceRadiusMeters,
      };
    } catch (error) {
      logger.error('❌ Error checking geofence', { error });
      throw error;
    }
  }

  // Haversine formula
  private static calculateDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const R = 6371000;
    const dLat = this.toRad(lat2 - lat1);
    const dLng = this.toRad(lng2 - lng1);

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRad(lat1)) *
        Math.cos(this.toRad(lat2)) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  private static toRad(degrees: number): number {
    return degrees * (Math.PI / 180);
  }

  static toResponse(location: IWorkLocation): IWorkLocationResponse {
    return {
      id: location.id,
      vibhag_id: location.vibhagId,
      vibhagId: location.vibhagId,
      location_name: location.locationName,
      locationName: location.locationName,
      name: location.locationName,
      latitude: location.latitude,
      longitude: location.longitude,
      geofence_radius_meters: location.geofenceRadiusMeters,
      geofenceRadiusMeters: location.geofenceRadiusMeters,
      radius: location.geofenceRadiusMeters,
      street: location.street,
      city: location.city,
      state: location.state,
      pincode: location.pincode,
      address: this.buildAddress(location), // Dynamically generated
      is_active: location.isActive,
      isActive: location.isActive,
      created_by: location.createdBy,
      createdBy: location.createdBy,
      created_at: location.createdAt.toISOString(),
      createdAt: location.createdAt.toISOString(),
      updated_at: location.updatedAt.toISOString(),
      updatedAt: location.updatedAt.toISOString(),
    };
  }
}