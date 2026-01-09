import { Request, Response } from 'express';
import { ApiResponse } from '../utils/apiResponse.util';
import { WorkLocationService } from '../services/workLocation.service';
import { logger } from '../utils/logger.util';

interface AuthRequest extends Request {
  user?: {
    userId: string;
    phone: string;
    role?: string;
  };
}

export class WorkLocationController {
  // Get work location for leader's vibhag
  static async getWorkLocation(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { vibhag_id, vibhagId } = req.query;
      const finalVibhagId = (vibhag_id || vibhagId) as string;

      if (!finalVibhagId) {
        ApiResponse.error(res, 'Vibhag ID is required', 400);
        return;
      }

      logger.info('📍 Fetching work location', {
        vibhagId: finalVibhagId,
        userId: authReq.user.userId,
      });

      const location = await WorkLocationService.getByVibhagId(finalVibhagId);

      if (!location) {
        ApiResponse.success(res, null, 'No work location configured');
        return;
      }

      ApiResponse.success(
        res,
        WorkLocationService.toResponse(location),
        'Work location fetched successfully'
      );
    } catch (error: any) {
      logger.error('❌ Get work location error', { error });
      ApiResponse.error(res, `Failed to fetch work location: ${error.message}`, 500);
    }
  }

  // Create work location (office setup)
  static async createWorkLocation(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const {
        vibhag_id,
        vibhagId,
        location_name,
        locationName,
        name,
        latitude,
        longitude,
        geofence_radius_meters,
        geofenceRadiusMeters,
        radius,
        street,
        city,
        state,
        pincode,
      } = req.body;

      const finalVibhagId = vibhag_id || vibhagId;
      const finalLocationName = location_name || locationName || name;
      const finalRadius = geofence_radius_meters || geofenceRadiusMeters || radius || 100;

      if (!finalVibhagId || !finalLocationName || !latitude || !longitude) {
        ApiResponse.error(
          res,
          'Vibhag ID, location name, latitude, and longitude are required',
          400
        );
        return;
      }

      logger.info('📍 Creating work location', {
        vibhagId: finalVibhagId,
        locationName: finalLocationName,
        userId: authReq.user.userId,
        userRole: authReq.user.role,
      });

      // Check if location already exists for this vibhag
      const existing = await WorkLocationService.getByVibhagId(finalVibhagId);
      if (existing && existing.isActive) {
        ApiResponse.error(res, 'Work location already exists for this vibhag', 409);
        return;
      }

      const location = await WorkLocationService.create(
        {
          vibhagId: finalVibhagId,
          locationName: finalLocationName,
          latitude: parseFloat(latitude),
          longitude: parseFloat(longitude),
          geofenceRadiusMeters: parseInt(finalRadius),
          street,
          city,
          state,
          pincode,
        },
        authReq.user.userId
      );

      ApiResponse.success(
        res,
        WorkLocationService.toResponse(location),
        'Work location created successfully',
        201
      );
    } catch (error: any) {
      logger.error('❌ Create work location error', { error: error.message, stack: error.stack });
      ApiResponse.error(res, `Failed to create work location: ${error.message}`, 500);
    }
  }

  // Update work location
  static async updateWorkLocation(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { location_id, locationId } = req.params;
      const finalLocationId = location_id || locationId;

      if (!finalLocationId) {
        ApiResponse.error(res, 'Location ID is required', 400);
        return;
      }

      const {
        location_name,
        locationName,
        name,
        latitude,
        longitude,
        geofence_radius_meters,
        geofenceRadiusMeters,
        radius,
        address,
        street,
        city,
        state,
        pincode,
        is_active,
        isActive,
      } = req.body;

      const updateData: any = {};

      if (location_name || locationName || name) {
        updateData.locationName = location_name || locationName || name;
      }
      if (latitude !== undefined) {
        updateData.latitude = parseFloat(latitude);
      }
      if (longitude !== undefined) {
        updateData.longitude = parseFloat(longitude);
      }
      if (geofence_radius_meters || geofenceRadiusMeters || radius) {
        updateData.geofenceRadiusMeters = parseInt(
          geofence_radius_meters || geofenceRadiusMeters || radius
        );
      }
      if (address !== undefined) {
        updateData.address = address;
      }
      if (street !== undefined) {
        updateData.street = street;
      }
      if (city !== undefined) {
        updateData.city = city;
      }
      if (state !== undefined) {
        updateData.state = state;
      }
      if (pincode !== undefined) {
        updateData.pincode = pincode;
      }
      if (is_active !== undefined || isActive !== undefined) {
        updateData.isActive = is_active ?? isActive;
      }

      const location = await WorkLocationService.update(
        finalLocationId,
        updateData,
        authReq.user.userId
      );

      logger.info('✅ Work location updated successfully', {
        locationId: finalLocationId,
      });

      ApiResponse.success(
        res,
        WorkLocationService.toResponse(location),
        'Work location updated successfully'
      );
    } catch (error: any) {
      logger.error('❌ Update work location error', { error: error.message });
      ApiResponse.error(res, `Failed to update work location: ${error.message}`, 500);
    }
  }

  // Delete/deactivate work location
  static async deleteWorkLocation(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { location_id, locationId } = req.params;
      const finalLocationId = location_id || locationId;

      if (!finalLocationId) {
        ApiResponse.error(res, 'Location ID is required', 400);
        return;
      }

      await WorkLocationService.deactivate(finalLocationId, authReq.user.userId);

      ApiResponse.success(res, null, 'Work location deactivated successfully');
    } catch (error: any) {
      logger.error('❌ Delete work location error', { error: error.message });
      ApiResponse.error(res, `Failed to delete work location: ${error.message}`, 500);
    }
  }

  // Check if user is within geofence
  static async checkGeofence(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { location_id, locationId, latitude, longitude } = req.body;
      const finalLocationId = location_id || locationId;

      if (!finalLocationId || !latitude || !longitude) {
        ApiResponse.error(res, 'Location ID, latitude, and longitude are required', 400);
        return;
      }

      const result = await WorkLocationService.checkGeofence(
        finalLocationId,
        parseFloat(latitude),
        parseFloat(longitude)
      );

      ApiResponse.success(
        res,
        {
          within_geofence: result.withinGeofence,
          withinGeofence: result.withinGeofence,
          distance: result.distance,
          distance_meters: result.distance,
          location_name: result.locationName,
          locationName: result.locationName,
          geofence_radius: result.radius,
          geofenceRadius: result.radius,
        },
        result.withinGeofence
          ? 'User is within geofence'
          : `User is ${result.distance}m away from office`
      );
    } catch (error: any) {
      logger.error('❌ Check geofence error', { error: error.message });
      ApiResponse.error(res, `Failed to check geofence: ${error.message}`, 500);
    }
  }
}