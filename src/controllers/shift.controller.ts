import { Response } from 'express';
import { AuthRequest } from '../types/auth.types';
import supabase from '../config/supabase.config';
import { ApiResponse } from '../utils/apiResponse.util';
import { logger } from '../utils/logger.util';
import moment from 'moment-timezone';

const TIMEZONE = 'Asia/Kolkata';

export class ShiftController {
  /**
   * Get my shift (current user's work assignment with fallback to vibhag location)
   * GET /api/v1/shifts/my-shift
   */
  static async getMyShift(req: AuthRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const today = moment.tz(TIMEZONE).format('YYYY-MM-DD');

      logger.info('📋 Fetching shift for user', { userId });

      // First, try to get explicit work assignment (for sabhasadhs and assigned members)
      const { data: workAssignment, error: assignmentError } = await supabase
        .from('user_work_assignments')
        .select(
          `
          *,
          location:work_locations!uwa_location_fkey(*),
          assigned_by_user:users!uwa_assigned_by_fkey(full_name, phone)
        `
        )
        .eq('user_id', userId)
        .lte('effective_from', today)
        .or(`effective_until.is.null,effective_until.gte.${today}`)
        .maybeSingle();

      if (assignmentError && assignmentError.code !== 'PGRST116') {
        throw assignmentError;
      }

      if (workAssignment && workAssignment.location) {
        const location = Array.isArray(workAssignment.location)
          ? workAssignment.location[0]
          : workAssignment.location;

        logger.info('✅ Found work assignment', {
          userId,
          locationId: workAssignment.work_location_id,
        });

        ApiResponse.success(
          res,
          {
            has_shift: true,
            work_location_id: workAssignment.work_location_id,
            location: location,
            effective_from: workAssignment.effective_from,
            effective_until: workAssignment.effective_until,
            assigned_by: workAssignment.assigned_by_user,
            assignment_type: 'explicit',
            notes: workAssignment.notes,
          },
          'Work assignment found'
        );
        return;
      }

      // No explicit assignment - check if user is leader/admin and get vibhag location
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('registration_type, vibhag_id, full_name')
        .eq('id', userId)
        .single();

      if (userError) throw userError;

      const userRole = user?.registration_type?.toLowerCase();
      const vibhagId = user?.vibhag_id;

      logger.info('👤 User info', { role: userRole, vibhagId, userName: user?.full_name });

      // Leaders, cluster_heads, etc. get their vibhag's work location
      const rolesWithVibhagAccess = [
        'leader',
        'vibhag_pramukh',
        'leader_assistant',
        'cluster_head',
        'admin',
      ];

      if (rolesWithVibhagAccess.includes(userRole) && vibhagId) {
        const { data: location, error: locationError } = await supabase
          .from('work_locations')
          .select('*')
          .eq('vibhag_id', vibhagId)
          .eq('is_active', true)
          .maybeSingle();

        if (locationError && locationError.code !== 'PGRST116') {
          throw locationError;
        }

        if (location) {
          logger.info('✅ Found vibhag location for leader', {
            locationId: location.id,
            locationName: location.location_name,
            vibhagId,
          });

          ApiResponse.success(
            res,
            {
              has_shift: true,
              role_exempt: true,
              work_location_id: location.id,
              location: location,
              assignment_type: 'vibhag_based',
              effective_from: today,
              effective_until: null,
              message: 'Using vibhag work location (role-based access)',
            },
            'Vibhag work location found'
          );
          return;
        } else {
          logger.warn('⚠️ No work location configured for vibhag', { vibhagId, userRole });
          ApiResponse.error(
            res,
            'No work location configured for your vibhag. Please contact admin to set up office location.',
            404
          );
          return;
        }
      }

      // No work assignment and not a leader role
      logger.warn('⚠️ No work assignment found', { userId, role: userRole });
      ApiResponse.error(
        res,
        'No work assignment found. Please contact your leader to assign you to a work location.',
        404
      );
    } catch (error: any) {
      logger.error('❌ Get my shift error', { error: error.message, stack: error.stack });
      ApiResponse.error(res, `Failed to fetch work assignment: ${error.message}`, 500);
    }
  }

  /**
   * Assign work location to user (creates fixed shift based on office hours)
   * POST /api/v1/shifts/work-assignments
   */
  static async assignWorkLocation(req: AuthRequest, res: Response): Promise<void> {
    try {
      const {
        user_id,
        userId,
        work_location_id,
        workLocationId,
        effective_from,
        effectiveFrom,
        effective_until,
        effectiveUntil,
        notes,
      } = req.body;

      const finalUserId = user_id || userId;
      const finalLocationId = work_location_id || workLocationId;

      if (!finalUserId || !finalLocationId) {
        ApiResponse.error(res, 'user_id and work_location_id are required', 400);
        return;
      }

      const today = moment.tz(TIMEZONE).format('YYYY-MM-DD');

      // Check if user already has an active assignment
      const { data: existing } = await supabase
        .from('user_work_assignments')
        .select('id')
        .eq('user_id', finalUserId)
        .lte('effective_from', today)
        .or(`effective_until.is.null,effective_until.gte.${today}`)
        .maybeSingle();

      if (existing) {
        // End the existing assignment
        await supabase
          .from('user_work_assignments')
          .update({
            effective_until: today,
            updated_at: moment.tz(TIMEZONE).toISOString(),
          })
          .eq('id', existing.id);

        logger.info('📝 Ended existing assignment', {
          existingId: existing.id,
          userId: finalUserId,
        });
      }

      const assignmentData = {
        user_id: finalUserId,
        work_location_id: finalLocationId,
        effective_from: effective_from || effectiveFrom || today,
        effective_until: effective_until || effectiveUntil || null,
        assigned_by: req.user!.userId,
        notes: notes || null,
      };

      // Insert with correct foreign key relationships
      const { data, error } = await supabase
        .from('user_work_assignments')
        .insert(assignmentData)
        .select(
          `
          *,
          location:work_locations!uwa_location_fkey(*),
          user:users!uwa_user_fkey(full_name, phone),
          assigned_by_user:users!uwa_assigned_by_fkey(full_name)
        `
        )
        .single();

      if (error) {
        logger.error('❌ Insert error details', {
          error: error.message,
          details: error.details,
          hint: error.hint,
        });
        throw error;
      }

      logger.info('✅ Work assignment created', {
        assignmentId: data.id,
        userId: finalUserId,
        locationId: finalLocationId,
      });

      ApiResponse.success(res, data, 'Work assignment created successfully', 201);
    } catch (error: any) {
      logger.error('❌ Assign work location error', { error: error.message });
      ApiResponse.error(res, `Failed to assign shift: ${error.message}`, 500);
    }
  }

  /**
   * Get team shifts (all work assignments for vibhag)
   * GET /api/v1/shifts/team-shifts?vibhag_id=xxx
   */
  static async getTeamShifts(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { vibhag_id, vibhagId } = req.query;
      const today = moment.tz(TIMEZONE).format('YYYY-MM-DD');

      let query = supabase
        .from('user_work_assignments')
        .select(
          `
          *,
          user:users!uwa_user_fkey(id, full_name, phone, photo_url, vibhag_id, registration_type),
          location:work_locations!uwa_location_fkey(id, location_name, city, state, office_start_time, office_end_time, grace_period_minutes)
        `
        )
        .lte('effective_from', today)
        .or(`effective_until.is.null,effective_until.gte.${today}`);

      const { data, error } = await query;

      if (error) throw error;

      // Filter by vibhag if provided
      let filteredData = data || [];
      if (vibhag_id || vibhagId) {
        filteredData = filteredData.filter(
          (assignment: any) => assignment.user?.vibhag_id === (vibhag_id || vibhagId)
        );
      }

      logger.info('📋 Team shifts fetched', {
        count: filteredData.length,
        vibhagId: vibhag_id || vibhagId,
      });

      ApiResponse.success(res, filteredData, 'Team shifts fetched successfully');
    } catch (error: any) {
      logger.error('❌ Get team shifts error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch team shifts: ${error.message}`, 500);
    }
  }

  /**
   * Get user's work assignment
   * GET /api/v1/shifts/work-assignments/user/:userId
   */
  static async getUserWorkAssignment(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { userId } = req.params;
      const today = moment.tz(TIMEZONE).format('YYYY-MM-DD');

      const { data, error } = await supabase
        .from('user_work_assignments')
        .select(
          `
          *,
          location:work_locations!uwa_location_fkey(*),
          assigned_by_user:users!uwa_assigned_by_fkey(full_name, phone)
        `
        )
        .eq('user_id', userId)
        .lte('effective_from', today)
        .or(`effective_until.is.null,effective_until.gte.${today}`)
        .maybeSingle();

      if (error) throw error;

      ApiResponse.success(res, data || null, data ? 'Work assignment found' : 'No work assignment');
    } catch (error: any) {
      logger.error('❌ Get user work assignment error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch work assignment: ${error.message}`, 500);
    }
  }

  /**
   * Get vibhag work assignments
   * GET /api/v1/shifts/work-assignments/vibhag/:vibhagId
   */
  static async getVibhagWorkAssignments(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { vibhagId } = req.params;
      const today = moment.tz(TIMEZONE).format('YYYY-MM-DD');

      const { data, error } = await supabase
        .from('user_work_assignments')
        .select(
          `
          *,
          user:users!uwa_user_fkey(id, full_name, phone, photo_url, vibhag_id, registration_type),
          location:work_locations!uwa_location_fkey(*),
          assigned_by_user:users!uwa_assigned_by_fkey(full_name)
        `
        )
        .lte('effective_from', today)
        .or(`effective_until.is.null,effective_until.gte.${today}`);

      if (error) throw error;

      // Filter by vibhag
      const filteredData = (data || []).filter(
        (assignment: any) => assignment.user?.vibhag_id === vibhagId
      );

      logger.info('📋 Vibhag work assignments fetched', {
        count: filteredData.length,
        vibhagId,
      });

      ApiResponse.success(res, filteredData, 'Vibhag work assignments fetched successfully');
    } catch (error: any) {
      logger.error('❌ Get vibhag work assignments error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch work assignments: ${error.message}`, 500);
    }
  }

  /**
   * Update work assignment
   * PUT /api/v1/shifts/work-assignments/:assignmentId
   */
  static async updateWorkAssignment(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { assignmentId } = req.params;
      const {
        work_location_id,
        workLocationId,
        effective_from,
        effectiveFrom,
        effective_until,
        effectiveUntil,
        notes,
      } = req.body;

      const updateData: any = {
        updated_at: moment.tz(TIMEZONE).toISOString(),
      };

      if (work_location_id || workLocationId) {
        updateData.work_location_id = work_location_id || workLocationId;
      }
      if (effective_from || effectiveFrom) {
        updateData.effective_from = effective_from || effectiveFrom;
      }
      if (effective_until !== undefined || effectiveUntil !== undefined) {
        updateData.effective_until = effective_until || effectiveUntil;
      }
      if (notes !== undefined) {
        updateData.notes = notes;
      }

      const { data, error } = await supabase
        .from('user_work_assignments')
        .update(updateData)
        .eq('id', assignmentId)
        .select(
          `
          *,
          location:work_locations!uwa_location_fkey(*),
          assigned_by_user:users!uwa_assigned_by_fkey(full_name)
        `
        )
        .single();

      if (error) throw error;

      logger.info('✅ Work assignment updated', { assignmentId });

      ApiResponse.success(res, data, 'Work assignment updated successfully');
    } catch (error: any) {
      logger.error('❌ Update work assignment error', { error: error.message });
      ApiResponse.error(res, `Failed to update work assignment: ${error.message}`, 500);
    }
  }

  /**
   * Delete work assignment
   * DELETE /api/v1/shifts/work-assignments/:assignmentId
   */
  static async deleteWorkAssignment(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { assignmentId } = req.params;

      const { error } = await supabase
        .from('user_work_assignments')
        .delete()
        .eq('id', assignmentId);

      if (error) throw error;

      logger.info('🗑️ Work assignment deleted', { assignmentId });

      ApiResponse.success(res, null, 'Work assignment deleted successfully');
    } catch (error: any) {
      logger.error('❌ Delete work assignment error', { error: error.message });
      ApiResponse.error(res, `Failed to delete work assignment: ${error.message}`, 500);
    }
  }

  /**
   * Bulk assign work locations (for multiple users)
   * POST /api/v1/shifts/work-assignments/bulk
   */
  static async bulkAssignWorkLocation(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { user_ids, userIds, work_location_id, workLocationId, effective_from, notes } =
        req.body;

      const finalUserIds = user_ids || userIds;
      const finalLocationId = work_location_id || workLocationId;

      if (!finalUserIds || !Array.isArray(finalUserIds) || finalUserIds.length === 0) {
        ApiResponse.error(res, 'user_ids array is required', 400);
        return;
      }

      if (!finalLocationId) {
        ApiResponse.error(res, 'work_location_id is required', 400);
        return;
      }

      const today = moment.tz(TIMEZONE).format('YYYY-MM-DD');
      const assignedBy = req.user!.userId;

      const assignments = finalUserIds.map((userId: string) => ({
        user_id: userId,
        work_location_id: finalLocationId,
        effective_from: effective_from || today,
        effective_until: null,
        assigned_by: assignedBy,
        notes: notes || null,
      }));

      const { data, error } = await supabase
        .from('user_work_assignments')
        .insert(assignments)
        .select();

      if (error) throw error;

      logger.info('✅ Bulk work assignments created', {
        count: data.length,
        locationId: finalLocationId,
      });

      ApiResponse.success(res, data, `${data.length} work assignments created successfully`, 201);
    } catch (error: any) {
      logger.error('❌ Bulk assign work location error', { error: error.message });
      ApiResponse.error(res, `Failed to bulk assign: ${error.message}`, 500);
    }
  }
}