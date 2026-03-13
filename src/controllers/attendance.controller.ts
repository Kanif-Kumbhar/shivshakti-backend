import { Response } from 'express';
import { supabase, supabaseAdmin } from '../config/supabase.config';
import { ApiResponse } from '../utils/apiResponse.util';
import { logger } from '../utils/logger.util';
import { WorkLocationService } from '../services/workLocation.service';
import { AuthRequest } from '../types/auth.types';
import moment from 'moment-timezone';

// Set default timezone for India
const TIMEZONE = 'Asia/Kolkata';
const MINIMUM_WORK_HOURS = 4;
const MINIMUM_OVERTIME_MINUTES = 30;
const OVERTIME_GRACE_PERIOD = 15;

// Roles that don't require geofence validation
const GEOFENCE_EXEMPT_ROLES = ['sabhasadh'];

interface WorkLocationData {
  workLocationId: string;
  location: any;
  vibhagId: string;
}

export class AttendanceController {
  /**
   * Helper: Get work location for user (handles both assignments and vibhag-based)
   */
  private static async getUserWorkLocation(
    userId: string,
    today: string
  ): Promise<WorkLocationData | null> {
    try {
      // First try to get explicit work assignment
      const { data: workAssignment } = await supabase
        .from('user_work_assignments')
        .select(
          `
          work_location_id,
          location:work_locations(*)
        `
        )
        .eq('user_id', userId)
        .lte('effective_from', today)
        .or(`effective_until.is.null,effective_until.gte.${today}`)
        .maybeSingle();

      if (workAssignment && workAssignment.location) {
        const location = Array.isArray(workAssignment.location)
          ? workAssignment.location[0]
          : workAssignment.location;

        logger.info('✅ Found explicit work assignment', { userId });
        return {
          workLocationId: workAssignment.work_location_id,
          location: location,
          vibhagId: location.vibhag_id,
        };
      }

      // No assignment - check if leader and get vibhag location
      const { data: user } = await supabase
        .from('users')
        .select('registration_type, vibhag_id')
        .eq('id', userId)
        .single();

      const userRole = user?.registration_type?.toLowerCase();
      const vibhagId = user?.vibhag_id;

      const rolesWithVibhagAccess = [
        'leader',
        'vibhag_pramukh',
        'leader_assistant',
        'cluster_head',
        'admin',
      ];

      if (rolesWithVibhagAccess.includes(userRole) && vibhagId) {
        const { data: location } = await supabase
          .from('work_locations')
          .select('*')
          .eq('vibhag_id', vibhagId)
          .eq('is_active', true)
          .single();

        if (location) {
          logger.info('✅ Found vibhag location for leader', { userId, locationId: location.id });
          return {
            workLocationId: location.id,
            location: location,
            vibhagId: location.vibhag_id,
          };
        }
      }

      return null;
    } catch (error) {
      logger.error('❌ Error getting user work location', { userId, error });
      return null;
    }
  }

  /**
   * Helper: Check if user's role requires geofence validation
   */
  private static async shouldEnforceGeofence(userId: string): Promise<boolean> {
    try {
      const { data: user, error } = await supabase
        .from('users')
        .select('registration_type')
        .eq('id', userId)
        .single();

      if (error) {
        logger.warn('⚠️ Could not fetch user role for geofence check', {
          userId,
          error: error.message,
        });
        return true;
      }

      const userRole = user?.registration_type?.toLowerCase();
      const shouldEnforce = !GEOFENCE_EXEMPT_ROLES.includes(userRole);

      logger.info('🔒 Geofence check', { userId, role: userRole, enforce: shouldEnforce });

      return shouldEnforce;
    } catch (error) {
      logger.error('❌ Error in shouldEnforceGeofence', { error });
      return true;
    }
  }

  /**
   * Get monthly summary
   */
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
          days_half_day: 0,
          total_working_minutes: 0,
          total_overtime_minutes: 0,
          attendance_percentage: 0,
          punctuality_percentage: 0,
        };
      }

      ApiResponse.success(res, data, 'Monthly summary fetched successfully');
    } catch (error: any) {
      logger.error('❌ Get monthly summary error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch summary: ${error.message}`, 500);
    }
  }

  /**
   * Get today's attendance
   */
  static async getTodayAttendance(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { user_id, userId, date } = req.query;
      const finalUserId = (user_id || userId || req.user!.userId) as string;
      const today = (date as string) || moment.tz(TIMEZONE).format('YYYY-MM-DD');

      const { data, error } = await supabase
        .from('attendance_records')
        .select(
          `
          *,
          location:work_locations(location_name, city, latitude, longitude, geofence_radius_meters)
        `
        )
        .eq('user_id', finalUserId)
        .eq('attendance_date', today)
        .maybeSingle();

      if (error) throw error;

      ApiResponse.success(
        res,
        data || { status: 'not_clocked_in', attendance_date: today },
        data ? "Today's attendance found" : 'Not clocked in yet'
      );
    } catch (error: any) {
      logger.error('❌ Get today attendance error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch today's attendance: ${error.message}`, 500);
    }
  }

  /**
   * Clock In
   */
  static async clockIn(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { latitude, longitude, accuracy, device_id, deviceId, skip_geofence } = req.body;
      const userId = req.user!.userId;
      const finalDeviceId = device_id || deviceId;

      const now = moment.tz(TIMEZONE);
      const today = now.format('YYYY-MM-DD');

      logger.info('⏰ Clock-in attempt', { userId, today });

      // 🔥 Use AttendanceController.getUserWorkLocation instead of this.getUserWorkLocation
      const workLocationData = await AttendanceController.getUserWorkLocation(userId, today);

      if (!workLocationData) {
        logger.warn('⚠️ No work location found', { userId });
        ApiResponse.error(res, 'No active work location found. Contact your leader or admin.', 400);
        return;
      }

      const { workLocationId, location, vibhagId } = workLocationData;

      logger.info('📍 Work location found', {
        userId,
        locationId: workLocationId,
        locationName: location.location_name,
      });

      // 🔥 Use AttendanceController.shouldEnforceGeofence
      const enforceGeofence =
        skip_geofence === true ? false : await AttendanceController.shouldEnforceGeofence(userId);

      logger.info('🔒 Geofence enforcement decision', { userId, enforceGeofence, skip_geofence });

      if (enforceGeofence) {
        const geofenceResult = await WorkLocationService.checkGeofence(
          workLocationId,
          parseFloat(latitude),
          parseFloat(longitude)
        );

        logger.info('📍 Geofence check result', {
          userId,
          withinGeofence: geofenceResult.withinGeofence,
          distance: geofenceResult.distance,
        });

        if (!geofenceResult.withinGeofence) {
          await supabaseAdmin.from('attendance_logs').insert({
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
      }

      const { data: existing } = await supabase
        .from('attendance_records')
        .select('id, punch_in_time')
        .eq('user_id', userId)
        .eq('attendance_date', today)
        .maybeSingle();

      if (existing) {
        const punchInTimeIST = moment(existing.punch_in_time).tz(TIMEZONE).format('hh:mm A');
        ApiResponse.error(res, `Already clocked in today at ${punchInTimeIST}`, 400);
        return;
      }

      const scheduledInTime = moment.tz(
        `${today} ${location.office_start_time || '10:30:00'}`,
        TIMEZONE
      );
      const scheduledOutTime = moment.tz(
        `${today} ${location.office_end_time || '18:00:00'}`,
        TIMEZONE
      );

      const gracePeriod = location.grace_period_minutes || 15;
      const graceEnd = scheduledInTime.clone().add(gracePeriod, 'minutes');
      const status = now.isSameOrBefore(graceEnd) ? 'present' : 'late';

      logger.info('⏱️ Status determination', {
        userId,
        scheduledIn: scheduledInTime.format('HH:mm'),
        actualIn: now.format('HH:mm'),
        graceEnd: graceEnd.format('HH:mm'),
        gracePeriod,
        status,
      });

      const { data: record, error } = await supabase
        .from('attendance_records')
        .insert({
          user_id: userId,
          vibhag_id: vibhagId,
          shift_template_id: null,
          work_location_id: workLocationId,
          attendance_date: today,
          punch_in_time: now.toISOString(),
          punch_in_lat: parseFloat(latitude) || null,
          punch_in_lng: parseFloat(longitude) || null,
          punch_in_accuracy: accuracy ? parseFloat(accuracy) : null,
          punch_in_device_id: finalDeviceId,
          scheduled_in_time: scheduledInTime.toISOString(),
          scheduled_out_time: scheduledOutTime.toISOString(),
          status,
        })
        .select()
        .single();

      if (error) throw error;

      await supabaseAdmin.from('attendance_logs').insert({
        user_id: userId,
        punch_type: 'in',
        result: 'success',
        latitude: parseFloat(latitude) || null,
        longitude: parseFloat(longitude) || null,
        accuracy: accuracy ? parseFloat(accuracy) : null,
        device_id: finalDeviceId,
        attendance_record_id: record.id,
      });

      logger.info('✅ Clock-in successful', { userId, recordId: record.id, status });

      ApiResponse.success(
        res,
        {
          id: record.id,
          punch_in_time: record.punch_in_time,
          punchInTime: record.punch_in_time,
          location_name: location.location_name,
          locationName: location.location_name,
          status: record.status,
          geofence_enforced: enforceGeofence,
        },
        'Clocked in successfully',
        201
      );
    } catch (error: any) {
      logger.error('❌ Clock-in error', { error: error.message, stack: error.stack });
      ApiResponse.error(res, `Failed to clock in: ${error.message}`, 500);
    }
  }

  /**
   * Clock Out
   */
  static async clockOut(req: AuthRequest, res: Response): Promise<void> {
    try {
      const {
        latitude,
        longitude,
        accuracy,
        device_id,
        deviceId,
        early_departure_reason,
        skip_geofence,
      } = req.body;
      const userId = req.user!.userId;
      const finalDeviceId = device_id || deviceId;

      const now = moment.tz(TIMEZONE);
      const today = now.format('YYYY-MM-DD');

      logger.info('⏰ Clock-out attempt', { userId, today });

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
        const punchOutTimeIST = moment(record.punch_out_time).tz(TIMEZONE).format('hh:mm A');
        ApiResponse.error(res, `Already clocked out at ${punchOutTimeIST}`, 400);
        return;
      }

      const punchIn = moment(record.punch_in_time).tz(TIMEZONE);
      const punchOut = now;
      const workingMinutes = punchOut.diff(punchIn, 'minutes');
      const workingHours = workingMinutes / 60;

      const isEarlyDeparture = workingHours < MINIMUM_WORK_HOURS;

      if (isEarlyDeparture && (!early_departure_reason || early_departure_reason.trim() === '')) {
        ApiResponse.error(
          res,
          `You worked only ${workingHours.toFixed(1)} hours (minimum ${MINIMUM_WORK_HOURS} hours required). Please provide a reason for early departure.`,
          400,
          {
            requiresReason: true,
            workedHours: parseFloat(workingHours.toFixed(1)),
            minimumHours: MINIMUM_WORK_HOURS,
            statusType: 'early_departure',
          }
        );
        return;
      }

      if (isEarlyDeparture && early_departure_reason && early_departure_reason.trim().length < 10) {
        ApiResponse.error(res, 'Please provide a detailed reason (minimum 10 characters)', 400);
        return;
      }

      const scheduledOut = moment(record.scheduled_out_time).tz(TIMEZONE);
      const overtimeMinutesRaw = punchOut.diff(scheduledOut, 'minutes');

      let overtimeMinutes = 0;
      let hasOvertime = false;

      if (!isEarlyDeparture && overtimeMinutesRaw > MINIMUM_OVERTIME_MINUTES) {
        overtimeMinutes = overtimeMinutesRaw;
        hasOvertime = true;
      }

      let finalStatus = record.status;

      if (isEarlyDeparture) {
        finalStatus = 'early_departure';
      } else if (hasOvertime && record.status === 'present') {
        finalStatus = 'overtime';
      }

      const { data: updated, error } = await supabase
        .from('attendance_records')
        .update({
          punch_out_time: punchOut.toISOString(),
          punch_out_lat: parseFloat(latitude) || null,
          punch_out_lng: parseFloat(longitude) || null,
          punch_out_accuracy: accuracy ? parseFloat(accuracy) : null,
          punch_out_device_id: finalDeviceId,
          working_minutes: workingMinutes,
          overtime_minutes: overtimeMinutes,
          status: finalStatus,
          notes: isEarlyDeparture ? early_departure_reason : record.notes,
        })
        .eq('id', record.id)
        .select()
        .single();

      if (error) throw error;

      await supabaseAdmin.from('attendance_logs').insert({
        user_id: userId,
        punch_type: 'out',
        result: 'success',
        latitude: parseFloat(latitude) || null,
        longitude: parseFloat(longitude) || null,
        accuracy: accuracy ? parseFloat(accuracy) : null,
        device_id: finalDeviceId,
        attendance_record_id: record.id,
      });

      logger.info('✅ Clock-out successful', { userId, recordId: record.id, finalStatus });

      let message = 'Clocked out successfully';
      if (isEarlyDeparture) {
        message = `Clocked out - Early Departure (${workingHours.toFixed(1)}h worked)`;
      } else if (hasOvertime) {
        const overtimeHours = (overtimeMinutes / 60).toFixed(1);
        message = `Clocked out - Overtime recorded (${overtimeHours}h extra)`;
      }

      ApiResponse.success(
        res,
        {
          id: updated.id,
          punch_out_time: updated.punch_out_time,
          punchOutTime: updated.punch_out_time,
          working_minutes: updated.working_minutes,
          workingMinutes: updated.working_minutes,
          overtime_minutes: updated.overtime_minutes,
          overtimeMinutes: updated.overtime_minutes,
          status: updated.status,
          isEarlyDeparture,
          hasOvertime,
          workedHours: parseFloat(workingHours.toFixed(1)),
          overtimeHours: hasOvertime ? parseFloat((overtimeMinutes / 60).toFixed(1)) : 0,
        },
        message
      );
    } catch (error: any) {
      logger.error('❌ Clock-out error', { error: error.message });
      ApiResponse.error(res, `Failed to clock out: ${error.message}`, 500);
    }
  }

  /**
   * Create manual entry
   */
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

      // 🔥 Use AttendanceController.getUserWorkLocation
      const workLocationData = await AttendanceController.getUserWorkLocation(finalUserId, date);

      if (!workLocationData) {
        ApiResponse.error(res, 'No work location found for this user on this date', 400);
        return;
      }

      const { workLocationId, location, vibhagId } = workLocationData;

      const punchIn = moment.tz(punch_in_time || punchInTime, TIMEZONE);
      const punchOut =
        punch_out_time || punchOutTime ? moment.tz(punch_out_time || punchOutTime, TIMEZONE) : null;
      const workingMinutes = punchOut ? punchOut.diff(punchIn, 'minutes') : null;

      const scheduledInTime = moment.tz(
        `${date} ${location.office_start_time || '10:30:00'}`,
        TIMEZONE
      );
      const scheduledOutTime = moment.tz(
        `${date} ${location.office_end_time || '18:00:00'}`,
        TIMEZONE
      );

      const { data, error } = await supabase
        .from('attendance_records')
        .insert({
          user_id: finalUserId,
          vibhag_id: vibhagId,
          shift_template_id: null,
          work_location_id: workLocationId,
          attendance_date: date,
          punch_in_time: punchIn.toISOString(),
          punch_out_time: punchOut?.toISOString() || null,
          scheduled_in_time: scheduledInTime.toISOString(),
          scheduled_out_time: scheduledOutTime.toISOString(),
          working_minutes: workingMinutes,
          status: 'manual_entry',
          is_manual_entry: true,
          manual_entry_reason: reason,
          manual_entry_notes: notes,
          manual_entry_by: createdBy,
        })
        .select()
        .single();

      if (error) throw error;

      logger.info('✅ Manual entry created', { userId: finalUserId, date, createdBy });

      ApiResponse.success(res, data, 'Manual attendance entry created successfully', 201);
    } catch (error: any) {
      logger.error('❌ Create manual entry error', { error: error.message });
      ApiResponse.error(res, `Failed to create manual entry: ${error.message}`, 500);
    }
  }

  // ... Keep all other methods (getAttendanceHistory, getTeamAttendance, etc.) as they were
  // Just make sure they don't call this.anything - use AttendanceController.anything instead

  static async getAttendanceHistory(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { user_id, userId, start_date, startDate, end_date, endDate, limit, year, month } =
        req.query;
      const finalUserId = (user_id || userId || req.user!.userId) as string;
      const finalLimit = limit ? parseInt(limit as string) : 30;

      let query = supabase
        .from('attendance_records')
        .select(
          `
          *,
          location:work_locations(location_name, city)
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

      if (year && month) {
        const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
        const endDate = moment(`${year}-${month}`, 'YYYY-MM').endOf('month').format('YYYY-MM-DD');
        query = query.gte('attendance_date', startDate).lte('attendance_date', endDate);
      }

      const { data, error } = await query;

      if (error) throw error;

      ApiResponse.success(res, data || [], 'Attendance history fetched successfully');
    } catch (error: any) {
      logger.error('❌ Get attendance history error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch history: ${error.message}`, 500);
    }
  }

  static async getTeamAttendance(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { date, vibhag_id, vibhagId } = req.query;
      const targetDate = (date as string) || moment.tz(TIMEZONE).format('YYYY-MM-DD');

      let query = supabase
        .from('attendance_records')
        .select(
          `
          *,
          user:users(id, full_name, phone, photo_url, registration_type),
          location:work_locations(location_name, city)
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
      logger.error('❌ Get team attendance error', { error: error.message });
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
          location:work_locations(location_name, city)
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
      logger.error('❌ Get member attendance details error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch member details: ${error.message}`, 500);
    }
  }

  static async getYearlySummary(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { user_id, userId, year } = req.query;
      const finalUserId = (user_id || userId || req.user!.userId) as string;
      const targetYear = year ? parseInt(year as string) : moment.tz(TIMEZONE).year();
      const currentMonth = moment.tz(TIMEZONE).month() + 1;
      const currentYear = moment.tz(TIMEZONE).year();

      const maxMonth = targetYear === currentYear ? currentMonth : 12;

      const { data: monthlySummaries, error } = await supabase
        .from('attendance_monthly_summary')
        .select('*')
        .eq('user_id', finalUserId)
        .eq('year', targetYear)
        .lte('month', maxMonth)
        .order('month', { ascending: true });

      if (error) throw error;

      const totalMonthsWithData = monthlySummaries?.length || 0;

      if (totalMonthsWithData === 0) {
        ApiResponse.success(
          res,
          {
            year: targetYear,
            total_months_with_data: 0,
            total_present_days: 0,
            total_absent_days: 0,
            total_late_days: 0,
            total_half_days: 0,
            total_working_hours: 0,
            total_overtime_hours: 0,
            average_attendance: 0,
            average_punctuality: 0,
            monthly_trends: [],
          },
          'No attendance data for this year'
        );
        return;
      }

      const yearlyStats = monthlySummaries.reduce(
        (acc, month) => {
          acc.total_present_days += month.days_present || 0;
          acc.total_absent_days += month.days_absent || 0;
          acc.total_late_days += month.days_late || 0;
          acc.total_half_days += month.days_half_day || 0;
          acc.total_working_minutes += month.total_working_minutes || 0;
          acc.total_overtime_minutes += month.total_overtime_minutes || 0;
          acc.sum_attendance_percentage += month.attendance_percentage || 0;
          acc.sum_punctuality_percentage += month.punctuality_percentage || 0;
          return acc;
        },
        {
          total_present_days: 0,
          total_absent_days: 0,
          total_late_days: 0,
          total_half_days: 0,
          total_working_minutes: 0,
          total_overtime_minutes: 0,
          sum_attendance_percentage: 0,
          sum_punctuality_percentage: 0,
        }
      );

      const monthNames = [
        'Jan',
        'Feb',
        'Mar',
        'Apr',
        'May',
        'Jun',
        'Jul',
        'Aug',
        'Sep',
        'Oct',
        'Nov',
        'Dec',
      ];

      const monthlyTrends = monthlySummaries.map((month) => ({
        month: monthNames[month.month - 1],
        month_number: month.month,
        attendance: parseFloat((month.attendance_percentage || 0).toFixed(1)),
        punctuality: parseFloat((month.punctuality_percentage || 0).toFixed(1)),
        present_days: month.days_present || 0,
        absent_days: month.days_absent || 0,
        late_days: month.days_late || 0,
      }));

      const result = {
        year: targetYear,
        total_months_with_data: totalMonthsWithData,
        total_present_days: yearlyStats.total_present_days,
        total_absent_days: yearlyStats.total_absent_days,
        total_late_days: yearlyStats.total_late_days,
        total_half_days: yearlyStats.total_half_days,
        total_working_hours: Math.round(yearlyStats.total_working_minutes / 60),
        total_overtime_hours: Math.round(yearlyStats.total_overtime_minutes / 60),
        average_attendance: parseFloat(
          (yearlyStats.sum_attendance_percentage / totalMonthsWithData).toFixed(1)
        ),
        average_punctuality: parseFloat(
          (yearlyStats.sum_punctuality_percentage / totalMonthsWithData).toFixed(1)
        ),
        monthly_trends: monthlyTrends,
      };

      ApiResponse.success(res, result, 'Yearly summary fetched successfully');
    } catch (error: any) {
      logger.error('❌ Get yearly summary error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch yearly summary: ${error.message}`, 500);
    }
  }

  static async getAttendanceStats(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { vibhag_id, vibhagId, year, month } = req.query;
      const targetYear = year ? parseInt(year as string) : moment.tz(TIMEZONE).year();
      const targetMonth = month ? parseInt(month as string) : moment.tz(TIMEZONE).month() + 1;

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

        const userIds = users?.map((u) => u.id) || [];

        if (userIds.length > 0) {
          query = query.in('user_id', userIds);
        } else {
          ApiResponse.success(
            res,
            {
              stats: {
                total_members: 0,
                average_attendance: 0,
                total_present_days: 0,
                total_absent_days: 0,
                total_late_days: 0,
              },
              members: [],
            },
            'Attendance stats fetched successfully'
          );
          return;
        }
      }

      const { data, error } = await query;

      if (error) throw error;

      const totalMembers = data?.length || 0;
      const stats = {
        total_members: totalMembers,
        average_attendance:
          totalMembers > 0
            ? data!.reduce((acc, curr) => acc + (curr.attendance_percentage || 0), 0) / totalMembers
            : 0,
        total_present_days: data?.reduce((acc, curr) => acc + (curr.days_present || 0), 0) || 0,
        total_absent_days: data?.reduce((acc, curr) => acc + (curr.days_absent || 0), 0) || 0,
        total_late_days: data?.reduce((acc, curr) => acc + (curr.days_late || 0), 0) || 0,
      };

      ApiResponse.success(res, { stats, members: data }, 'Attendance stats fetched successfully');
    } catch (error: any) {
      logger.error('❌ Get attendance stats error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch stats: ${error.message}`, 500);
    }
  }
}