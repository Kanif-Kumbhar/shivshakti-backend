import { Response } from 'express';
import { supabase } from '../config/supabase.config';
import { ApiResponse } from '../utils/apiResponse.util';
import { logger } from '../utils/logger.util';
import { WorkLocationService } from '../services/workLocation.service';
import { AuthRequest } from '../types/auth.types';

export class AttendanceController {
  static async getMonthlySummary(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { user_id, userId, year, month } = req.query;
      const finalUserId = (user_id || userId || req.user!.userId) as string;

      let { data, error } = await supabase
        .from('attendance_monthly_summary')
        .select('*')
        .eq('user_id', finalUserId)
        .eq('year', year)
        .eq('month', month)
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        data = {
          user_id: finalUserId,
          year: Number(year),
          month: Number(month),
          total_working_days: 0,
          days_present: 0,
          days_absent: 0,
          days_late: 0,
          attendance_percentage: 0,
        };
      }

      ApiResponse.success(res, data, 'Monthly summary fetched successfully');
    } catch (error: any) {
      logger.error('Get monthly summary error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch summary: ${error.message}`, 500);
    }
  }

  static async getTodayAttendance(req: AuthRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const today = new Date().toISOString().split('T')[0];

      const { data, error } = await supabase
        .from('attendance_records')
        .select(
          `
          *,
          shift:shift_templates(shift_name, start_time, end_time),
          location:work_locations(location_name, latitude, longitude)
        `
        )
        .eq('user_id', userId)
        .eq('attendance_date', today)
        .maybeSingle();

      if (error) throw error;

      ApiResponse.success(
        res,
        data || { status: 'not_clocked_in', attendance_date: today },
        data ? "Today's attendance found" : 'Not clocked in yet'
      );
    } catch (error: any) {
      logger.error('Get today attendance error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch today's attendance: ${error.message}`, 500);
    }
  }

  static async clockIn(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { latitude, longitude, accuracy, device_id, deviceId } = req.body;
      const userId = req.user!.userId;
      const finalDeviceId = device_id || deviceId;

      // Get user's shift assignment
      const { data: shiftAssignment, error: shiftError } = await supabase
        .from('user_shift_assignments')
        .select(
          `
          *,
          shift:shift_templates(*),
          location:work_locations(*)
        `
        )
        .eq('user_id', userId)
        .lte('effective_from', new Date().toISOString().split('T')[0])
        .or(`effective_until.is.null,effective_until.gte.${new Date().toISOString().split('T')[0]}`)
        .maybeSingle();

      if (shiftError) throw shiftError;

      if (!shiftAssignment) {
        ApiResponse.error(res, 'No active shift assignment found. Contact your leader.', 400);
        return;
      }

      // Validate geofence
      const geofenceResult = await WorkLocationService.checkGeofence(
        shiftAssignment.work_location_id,
        parseFloat(latitude),
        parseFloat(longitude)
      );

      if (!geofenceResult.withinGeofence) {
        await supabase.from('attendance_logs').insert({
          user_id: userId,
          punch_type: 'in',
          result: 'failed',
          error_code: 'GEOFENCE_VIOLATION',
          error_message: `Outside geofence. Distance: ${geofenceResult.distance}m`,
          latitude: parseFloat(latitude),
          longitude: parseFloat(longitude),
          device_id: finalDeviceId,
        });

        ApiResponse.error(
          res,
          `You are ${geofenceResult.distance}m away from ${geofenceResult.locationName}. Must be within ${geofenceResult.radius}m`,
          400
        );
        return;
      }

      // Check if already clocked in
      const today = new Date().toISOString().split('T')[0];
      const { data: existing } = await supabase
        .from('attendance_records')
        .select('id, punch_in_time')
        .eq('user_id', userId)
        .eq('attendance_date', today)
        .maybeSingle();

      if (existing) {
        ApiResponse.error(
          res,
          `Already clocked in today at ${new Date(existing.punch_in_time).toLocaleTimeString()}`,
          400
        );
        return;
      }

      const now = new Date();
      const scheduledInTime = new Date(`${today}T${shiftAssignment.shift.start_time}`);
      const scheduledOutTime = new Date(`${today}T${shiftAssignment.shift.end_time}`);

      // Create attendance record
      const { data: record, error } = await supabase
        .from('attendance_records')
        .insert({
          user_id: userId,
          vibhag_id: shiftAssignment.location.vibhag_id,
          shift_template_id: shiftAssignment.shift_template_id,
          work_location_id: shiftAssignment.work_location_id,
          attendance_date: today,
          punch_in_time: now.toISOString(),
          punch_in_lat: parseFloat(latitude),
          punch_in_lng: parseFloat(longitude),
          punch_in_accuracy: accuracy ? parseFloat(accuracy) : null,
          punch_in_device_id: finalDeviceId,
          scheduled_in_time: scheduledInTime.toISOString(),
          scheduled_out_time: scheduledOutTime.toISOString(),
          status: 'present',
        })
        .select()
        .single();

      if (error) throw error;

      // Log success
      await supabase.from('attendance_logs').insert({
        user_id: userId,
        punch_type: 'in',
        result: 'success',
        latitude: parseFloat(latitude),
        longitude: parseFloat(longitude),
        accuracy: accuracy ? parseFloat(accuracy) : null,
        device_id: finalDeviceId,
        attendance_record_id: record.id,
      });

      logger.info('Clock-in successful', { userId, recordId: record.id });

      ApiResponse.success(
        res,
        {
          id: record.id,
          punch_in_time: record.punch_in_time,
          punchInTime: record.punch_in_time,
          location_name: geofenceResult.locationName,
          locationName: geofenceResult.locationName,
          status: record.status,
        },
        'Clocked in successfully',
        201
      );
    } catch (error: any) {
      logger.error('Clock-in error', { error: error.message });
      ApiResponse.error(res, `Failed to clock in: ${error.message}`, 500);
    }
  }

  static async clockOut(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { latitude, longitude, accuracy, device_id, deviceId } = req.body;
      const userId = req.user!.userId;
      const finalDeviceId = device_id || deviceId;
      const today = new Date().toISOString().split('T')[0];

      const { data: record, error: fetchError } = await supabase
        .from('attendance_records')
        .select('*')
        .eq('user_id', userId)
        .eq('attendance_date', today)
        .maybeSingle();

      if (fetchError) throw fetchError;

      if (!record) {
        ApiResponse.error(res, 'No clock-in record found for today', 400);
        return;
      }

      if (record.punch_out_time) {
        ApiResponse.error(
          res,
          `Already clocked out at ${new Date(record.punch_out_time).toLocaleTimeString()}`,
          400
        );
        return;
      }

      const punchIn = new Date(record.punch_in_time);
      const punchOut = new Date();
      const workingMinutes = Math.floor((punchOut.getTime() - punchIn.getTime()) / 60000);

      const { data: updated, error } = await supabase
        .from('attendance_records')
        .update({
          punch_out_time: punchOut.toISOString(),
          punch_out_lat: parseFloat(latitude),
          punch_out_lng: parseFloat(longitude),
          punch_out_accuracy: accuracy ? parseFloat(accuracy) : null,
          punch_out_device_id: finalDeviceId,
          working_minutes: workingMinutes,
        })
        .eq('id', record.id)
        .select()
        .single();

      if (error) throw error;

      await supabase.from('attendance_logs').insert({
        user_id: userId,
        punch_type: 'out',
        result: 'success',
        latitude: parseFloat(latitude),
        longitude: parseFloat(longitude),
        device_id: finalDeviceId,
        attendance_record_id: record.id,
      });

      ApiResponse.success(
        res,
        {
          id: updated.id,
          punch_out_time: updated.punch_out_time,
          punchOutTime: updated.punch_out_time,
          working_minutes: updated.working_minutes,
          workingMinutes: updated.working_minutes,
          status: updated.status,
        },
        'Clocked out successfully'
      );
    } catch (error: any) {
      logger.error('Clock-out error', { error: error.message });
      ApiResponse.error(res, `Failed to clock out: ${error.message}`, 500);
    }
  }

  static async getAttendanceHistory(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { user_id, userId, start_date, startDate, end_date, endDate, limit } = req.query;
      const finalUserId = (user_id || userId || req.user!.userId) as string;
      const finalLimit = limit ? parseInt(limit as string) : 30;

      let query = supabase
        .from('attendance_records')
        .select(
          `
          *,
          shift:shift_templates(shift_name),
          location:work_locations(location_name)
        `
        )
        .eq('user_id', finalUserId)
        .order('attendance_date', { ascending: false })
        .limit(finalLimit);

      if (start_date || startDate) {
        query = query.gte('attendance_date', (start_date || startDate) as string);
      }
      if (end_date || endDate) {
        query = query.lte('attendance_date', (end_date || endDate) as string);
      }

      const { data, error } = await query;

      if (error) throw error;

      ApiResponse.success(res, data || [], 'Attendance history fetched successfully');
    } catch (error: any) {
      logger.error('Get attendance history error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch history: ${error.message}`, 500);
    }
  }

  static async getTeamAttendance(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { date, vibhag_id, vibhagId } = req.query;
      const targetDate = (date as string) || new Date().toISOString().split('T')[0];

      let query = supabase
        .from('attendance_records')
        .select(
          `
          *,
          user:users(id, full_name, phone, photo_url),
          shift:shift_templates(shift_name),
          location:work_locations(location_name)
        `
        )
        .eq('attendance_date', targetDate);

      if (vibhag_id || vibhagId) {
        query = query.eq('vibhag_id', (vibhag_id || vibhagId) as string);
      }

      const { data, error } = await query.order('punch_in_time', { ascending: false });

      if (error) throw error;

      ApiResponse.success(res, data || [], 'Team attendance fetched successfully');
    } catch (error: any) {
      logger.error('Get team attendance error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch team attendance: ${error.message}`, 500);
    }
  }

  static async getMemberAttendanceDetails(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { user_id } = req.params;
      const { start_date, end_date } = req.query;

      let query = supabase
        .from('attendance_records')
        .select(
          `
          *,
          shift:shift_templates(shift_name, start_time, end_time),
          location:work_locations(location_name)
        `
        )
        .eq('user_id', user_id)
        .order('attendance_date', { ascending: false });

      if (start_date) {
        query = query.gte('attendance_date', start_date as string);
      }
      if (end_date) {
        query = query.lte('attendance_date', end_date as string);
      }

      const { data, error } = await query;

      if (error) throw error;

      ApiResponse.success(res, data || [], 'Member attendance details fetched successfully');
    } catch (error: any) {
      logger.error('Get member attendance details error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch member details: ${error.message}`, 500);
    }
  }

  static async createManualEntry(req: AuthRequest, res: Response): Promise<void> {
    try {
      const {
        user_id,
        userId,
        date,
        punch_in_time,
        punchInTime,
        punch_out_time,
        punchOutTime,
        reason,
        notes,
      } = req.body;

      const finalUserId = user_id || userId;
      const createdBy = req.user!.userId;

      // Get user's shift assignment for that date
      const { data: shiftAssignment } = await supabase
        .from('user_shift_assignments')
        .select(
          `
        shift_template_id, 
        work_location_id,
        location:work_locations(vibhag_id)
      `
        )
        .eq('user_id', finalUserId)
        .lte('effective_from', date)
        .or(`effective_until.is.null,effective_until.gte.${date}`)
        .maybeSingle();

      if (!shiftAssignment) {
        ApiResponse.error(res, 'No shift assignment found for this date', 400);
        return;
      }

      // ✅ Safely access vibhag_id
      const vibhagId = (shiftAssignment.location as any)?.vibhag_id;

      if (!vibhagId) {
        ApiResponse.error(res, 'Invalid shift assignment data', 500);
        return;
      }

      const punchIn = new Date(punch_in_time || punchInTime);
      const punchOut =
        punch_out_time || punchOutTime ? new Date(punch_out_time || punchOutTime) : null;
      const workingMinutes = punchOut
        ? Math.floor((punchOut.getTime() - punchIn.getTime()) / 60000)
        : null;

      const { data, error } = await supabase
        .from('attendance_records')
        .insert({
          user_id: finalUserId,
          vibhag_id: vibhagId, // ✅ Use the extracted vibhagId
          shift_template_id: shiftAssignment.shift_template_id,
          work_location_id: shiftAssignment.work_location_id,
          attendance_date: date,
          punch_in_time: punchIn.toISOString(),
          punch_out_time: punchOut?.toISOString() || null,
          working_minutes: workingMinutes,
          status: 'manual_entry',
          manual_entry_reason: reason,
          manual_entry_notes: notes,
          manual_entry_by: createdBy,
        })
        .select()
        .single();

      if (error) throw error;

      logger.info('Manual attendance entry created', {
        createdBy,
        forUser: finalUserId,
        date,
      });

      ApiResponse.success(res, data, 'Manual attendance entry created successfully', 201);
    } catch (error: any) {
      logger.error('Create manual entry error', { error: error.message });
      ApiResponse.error(res, `Failed to create manual entry: ${error.message}`, 500);
    }
  }

  static async getAttendanceStats(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { vibhag_id, vibhagId, year, month } = req.query;
      const targetYear = year ? parseInt(year as string) : new Date().getFullYear();
      const targetMonth = month ? parseInt(month as string) : new Date().getMonth() + 1;

      let query = supabase
        .from('attendance_monthly_summary')
        .select('*')
        .eq('year', targetYear)
        .eq('month', targetMonth);

      if (vibhag_id || vibhagId) {
        const { data: users } = await supabase
          .from('users')
          .select('id')
          .eq('vibhag_id', (vibhag_id || vibhagId) as string);

        const userIds = users?.map((u) => u.id) || []; // ✅ Map the array

        if (userIds.length > 0) {
          query = query.in('user_id', userIds);
        }
      }

      const { data, error } = await query;

      if (error) throw error;

      // Calculate aggregate stats
      const totalMembers = data?.length || 0;
      const stats = {
        total_members: totalMembers,
        average_attendance:
          totalMembers > 0
            ? data!.reduce((acc, curr) => acc + curr.attendance_percentage, 0) / totalMembers
            : 0,
        total_present_days: data?.reduce((acc, curr) => acc + curr.days_present, 0) || 0,
        total_absent_days: data?.reduce((acc, curr) => acc + curr.days_absent, 0) || 0,
        total_late_days: data?.reduce((acc, curr) => acc + curr.days_late, 0) || 0,
      };

      ApiResponse.success(res, { stats, members: data }, 'Attendance stats fetched successfully');
    } catch (error: any) {
      logger.error('Get attendance stats error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch stats: ${error.message}`, 500);
    }
  }
}