import { Response } from 'express';
import { supabase } from '../config/supabase.config';
import { ApiResponse } from '../utils/apiResponse.util';
import { logger } from '../utils/logger.util';
import { AuthRequest } from '../types/auth.types';

export class ShiftController {
  static async getShiftTemplates(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { vibhag_id, vibhagId } = req.query;

      let query = supabase.from('shift_templates').select('*').eq('is_active', true);

      if (vibhag_id || vibhagId) {
        query = query.eq('vibhag_id', (vibhag_id || vibhagId) as string);
      }

      const { data, error } = await query.order('shift_name');

      if (error) throw error;

      ApiResponse.success(res, data || [], 'Shift templates fetched successfully');
    } catch (error: any) {
      logger.error('Get shift templates error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch shifts: ${error.message}`, 500);
    }
  }

  static async createShiftTemplate(req: AuthRequest, res: Response): Promise<void> {
    try {
      const {
        vibhag_id,
        vibhagId,
        shift_name,
        shiftName,
        shift_code,
        shiftCode,
        start_time,
        startTime,
        end_time,
        endTime,
        grace_period_minutes,
        gracePeriodMinutes,
        description,
      } = req.body;

      const shiftData = {
        vibhag_id: vibhag_id || vibhagId,
        shift_name: shift_name || shiftName,
        shift_code: shift_code || shiftCode,
        start_time: start_time || startTime,
        end_time: end_time || endTime,
        grace_period_minutes: grace_period_minutes || gracePeriodMinutes || 15,
        description,
        created_by: req.user!.userId,
      };

      const { data, error } = await supabase
        .from('shift_templates')
        .insert(shiftData)
        .select()
        .single();

      if (error) throw error;

      logger.info('Shift template created', {
        shiftId: data.id,
        createdBy: req.user!.userId,
      });

      ApiResponse.success(res, data, 'Shift template created successfully', 201);
    } catch (error: any) {
      logger.error('Create shift template error', { error: error.message });
      ApiResponse.error(res, `Failed to create shift: ${error.message}`, 500);
    }
  }

  static async assignShift(req: AuthRequest, res: Response): Promise<void> {
    try {
      const {
        user_id,
        userId,
        shift_template_id,
        shiftTemplateId,
        work_location_id,
        workLocationId,
        effective_from,
        effectiveFrom,
        effective_until,
        effectiveUntil,
        notes,
      } = req.body;

      const finalUserId = user_id || userId;
      const finalShiftId = shift_template_id || shiftTemplateId;
      const finalLocationId = work_location_id || workLocationId;

      // Check if user already has an active assignment
      const { data: existing } = await supabase
        .from('user_shift_assignments')
        .select('id')
        .eq('user_id', finalUserId)
        .lte('effective_from', new Date().toISOString().split('T')[0])
        .or(`effective_until.is.null,effective_until.gte.${new Date().toISOString().split('T')[0]}`)
        .maybeSingle();

      if (existing) {
        // End the existing assignment
        await supabase
          .from('user_shift_assignments')
          .update({
            effective_until: new Date().toISOString().split('T')[0],
            updated_at: new Date().toISOString(),
          })
          .eq('id', existing.id);
      }

      const assignmentData = {
        user_id: finalUserId,
        shift_template_id: finalShiftId,
        work_location_id: finalLocationId,
        effective_from: effective_from || effectiveFrom || new Date().toISOString().split('T')[0],
        effective_until: effective_until || effectiveUntil || null,
        assigned_by: req.user!.userId,
        notes,
      };

      const { data, error } = await supabase
        .from('user_shift_assignments')
        .insert(assignmentData)
        .select(
          `
          *,
          shift:shift_templates(*),
          location:work_locations(*),
          assignedBy:users!user_shift_assignments_assigned_by_fkey(full_name)
        `
        )
        .single();

      if (error) throw error;

      logger.info('Shift assigned', {
        assignmentId: data.id,
        userId: finalUserId,
        assignedBy: req.user!.userId,
      });

      ApiResponse.success(res, data, 'Shift assigned successfully', 201);
    } catch (error: any) {
      logger.error('Assign shift error', { error: error.message });
      ApiResponse.error(res, `Failed to assign shift: ${error.message}`, 500);
    }
  }

  static async getMyShift(req: AuthRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const today = new Date().toISOString().split('T')[0];

      const { data, error } = await supabase
        .from('user_shift_assignments')
        .select(
          `
          *,
          shift:shift_templates(*),
          location:work_locations(*),
          assignedBy:users!user_shift_assignments_assigned_by_fkey(full_name, phone)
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

  static async getTeamShifts(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { vibhag_id, vibhagId } = req.query;
      const today = new Date().toISOString().split('T')[0];

      let query = supabase
        .from('user_shift_assignments')
        .select(
          `
          *,
          user:users(id, full_name, phone, photo_url, vibhag_id),
          shift:shift_templates(*),
          location:work_locations(*)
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
}