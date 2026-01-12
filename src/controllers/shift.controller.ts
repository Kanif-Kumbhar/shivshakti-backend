import { Response } from 'express';
import { AuthRequest } from '../types/auth.types';
import supabase from '../config/supabase.config';
import { ApiResponse } from '../utils/apiResponse.util';
import { logger } from '../utils/logger.util';

export class ShiftController {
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

      // Check if user already has an active assignment
      const today = new Date().toISOString().split('T')[0];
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
            updated_at: new Date().toISOString(),
          })
          .eq('id', existing.id);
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
        .select()
        .single();

      if (error) {
        logger.error('Insert error details', {
          error: error.message,
          details: error.details,
          hint: error.hint,
        });
        throw error;
      }

      ApiResponse.success(res, data, 'Shift assigned successfully', 201);
    } catch (error: any) {
      logger.error('Assign work location error', { error: error.message });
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
      const today = new Date().toISOString().split('T')[0];

      let query = supabase
        .from('user_work_assignments')
        .select(
          `
          *,
          user:users!uwa_user_fkey(id, full_name, phone, photo_url, vibhag_id),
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

      ApiResponse.success(res, filteredData, 'Team shifts fetched successfully');
    } catch (error: any) {
      logger.error('Get team shifts error', { error: error.message });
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
      const today = new Date().toISOString().split('T')[0];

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
      logger.error('Get user work assignment error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch work assignment: ${error.message}`, 500);
    }
  }

  /**
   * Get my shift (current user's work assignment)
   * GET /api/v1/shifts/my-shift
   */
  static async getMyShift(req: AuthRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const today = new Date().toISOString().split('T')[0];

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

      ApiResponse.success(res, data || null, data ? 'Your shift details' : 'No shift assigned yet');
    } catch (error: any) {
      logger.error('Get my shift error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch shift: ${error.message}`, 500);
    }
  }

  /**
   * Get vibhag work assignments
   * GET /api/v1/shifts/work-assignments/vibhag/:vibhagId
   */
  static async getVibhagWorkAssignments(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { vibhagId } = req.params;
      const today = new Date().toISOString().split('T')[0];

      const { data, error } = await supabase
        .from('user_work_assignments')
        .select(
          `
          *,
          user:users!uwa_user_fkey(id, full_name, phone, photo_url, vibhag_id),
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

      ApiResponse.success(res, filteredData, 'Vibhag work assignments fetched successfully');
    } catch (error: any) {
      logger.error('Get vibhag work assignments error', { error: error.message });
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
        updated_at: new Date().toISOString(),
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

      ApiResponse.success(res, data, 'Work assignment updated successfully');
    } catch (error: any) {
      logger.error('Update work assignment error', { error: error.message });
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

      ApiResponse.success(res, null, 'Work assignment deleted successfully');
    } catch (error: any) {
      logger.error('Delete work assignment error', { error: error.message });
      ApiResponse.error(res, `Failed to delete work assignment: ${error.message}`, 500);
    }
  }
}
