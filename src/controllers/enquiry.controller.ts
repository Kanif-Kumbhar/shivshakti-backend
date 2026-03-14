import { Response } from 'express';
import { AuthRequest } from '../types/auth.types';
import { supabase, supabaseAdmin } from '../config/supabase.config';
import { ApiResponse } from '../utils/apiResponse.util';
import { logger } from '../utils/logger.util';

export class EnquiryController {
  /**
   * Submit new business enquiry
   * POST /api/v1/enquiries
   */
  static async submitEnquiry(req: AuthRequest, res: Response): Promise<void> {
    try {
      const {
        customer_name,
        customerName,
        customer_mobile,
        customerMobile,
        customer_address,
        customerAddress,
        service_type,
        serviceType,
        notes,
      } = req.body;

      const userId = req.user!.userId;

      // Get user's vibhag_id
      const { data: userData, error: userError } = await supabase
        .from('users')
        .select('vibhag_id, full_name')
        .eq('id', userId)
        .single();

      if (userError) {
        logger.error('User lookup error', { error: userError.message, userId });
        throw userError;
      }

      if (!userData?.vibhag_id) {
        ApiResponse.error(res, 'User not assigned to any vibhag', 400);
        return;
      }

      // Format mobile number
      const finalMobile = customer_mobile || customerMobile;
      const formattedMobile = `+91${finalMobile}`;

      // Insert enquiry
      const enquiryData = {
        customer_name: customer_name || customerName,
        customer_mobile: formattedMobile,
        customer_address: customer_address || customerAddress || null,
        service_type: service_type || serviceType,
        submitted_by: userId,
        vibhag_id: userData.vibhag_id,
        notes: notes || null,
        status: 'pending',
      };

      const { data: enquiry, error: insertError } = await supabase
        .from('business_enquiries')
        .insert(enquiryData)
        .select(
          `
          *,
          submitter:users!be_submitted_by_fkey(id, full_name, phone, photo_url),
          vibhag:vibhags!be_vibhag_fkey(id, vibhag_name, district)
        `
        )
        .single();

      if (insertError) {
        logger.error('Insert enquiry error', {
          error: insertError.message,
          details: insertError.details,
          hint: insertError.hint,
        });
        throw insertError;
      }

      logger.info('Enquiry submitted', {
        enquiryId: enquiry.id,
        enquiryNumber: enquiry.enquiry_number,
        userId,
        vibhagId: userData.vibhag_id,
        serviceType: enquiry.service_type,
      });

      ApiResponse.success(
        res,
        {
          enquiry_number: enquiry.enquiry_number,
          enquiry,
        },
        'Enquiry submitted successfully',
        201
      );
    } catch (error: any) {
      logger.error('Submit enquiry error', { error: error.message });
      ApiResponse.error(res, `Failed to submit enquiry: ${error.message}`, 500);
    }
  }

  /**
   * Get my enquiries
   * GET /api/v1/enquiries/my-enquiries
   */
  static async getMyEnquiries(req: AuthRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const { status, service_type, serviceType, limit = 50, offset = 0 } = req.query;

      let query = supabase
        .from('business_enquiries')
        .select(
          `
          *,
          submitter:users!be_submitted_by_fkey(id, full_name, phone, photo_url),
          vibhag:vibhags!be_vibhag_fkey(id, vibhag_name, district)
        `
        )
        .eq('submitted_by', userId);

      if (status) {
        query = query.eq('status', status as string);
      }

      if (service_type || serviceType) {
        query = query.eq('service_type', (service_type || serviceType) as string);
      }

      const { data, error } = await query
        .order('created_at', { ascending: false })
        .range(Number(offset), Number(offset) + Number(limit) - 1);

      if (error) {
        logger.error('Get my enquiries error', { error: error.message, userId });
        throw error;
      }

      logger.info('Fetched my enquiries', {
        userId,
        count: data?.length || 0,
        status,
      });

      ApiResponse.success(res, data || [], 'Enquiries fetched successfully');
    } catch (error: any) {
      logger.error('Get my enquiries error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch enquiries: ${error.message}`, 500);
    }
  }

  /**
   * Get vibhag enquiries (for leaders)
   * GET /api/v1/enquiries/vibhag-enquiries
   */
  static async getVibhagEnquiries(req: AuthRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const { status, service_type, serviceType, limit = 50, offset = 0 } = req.query;

      // Get user's vibhag_id
      const { data: userData, error: userError } = await supabase
        .from('users')
        .select('vibhag_id')
        .eq('id', userId)
        .single();

      if (userError) throw userError;

      if (!userData?.vibhag_id) {
        ApiResponse.error(res, 'User not assigned to any vibhag', 400);
        return;
      }

      let query = supabase
        .from('business_enquiries')
        .select(
          `
          *,
          submitter:users!be_submitted_by_fkey(id, full_name, phone, photo_url),
          vibhag:vibhags!be_vibhag_fkey(id, vibhag_name, district)
        `
        )
        .eq('vibhag_id', userData.vibhag_id);

      if (status) {
        query = query.eq('status', status as string);
      }

      if (service_type || serviceType) {
        query = query.eq('service_type', (service_type || serviceType) as string);
      }

      const { data, error } = await query
        .order('created_at', { ascending: false })
        .range(Number(offset), Number(offset) + Number(limit) - 1);

      if (error) throw error;

      logger.info('Fetched vibhag enquiries', {
        userId,
        vibhagId: userData.vibhag_id,
        count: data?.length || 0,
        status,
      });

      ApiResponse.success(res, data || [], 'Vibhag enquiries fetched successfully');
    } catch (error: any) {
      logger.error('Get vibhag enquiries error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch vibhag enquiries: ${error.message}`, 500);
    }
  }

  /**
   * Get enquiry by ID
   * GET /api/v1/enquiries/:enquiryId
   */
  static async getEnquiryById(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { enquiryId } = req.params;
      const userId = req.user!.userId;

      const { data: enquiry, error } = await supabase
        .from('business_enquiries')
        .select(
          `
          *,
          submitter:users!be_submitted_by_fkey(id, full_name, phone, photo_url),
          vibhag:vibhags!be_vibhag_fkey(id, vibhag_name, district)
        `
        )
        .eq('id', enquiryId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          ApiResponse.error(res, 'Enquiry not found', 404);
          return;
        }
        throw error;
      }

      // Check access permission
      const { data: userData } = await supabase
        .from('users')
        .select('vibhag_id')
        .eq('id', userId)
        .single();

      if (enquiry.submitted_by !== userId && enquiry.vibhag_id !== userData?.vibhag_id) {
        logger.warn('Unauthorized enquiry access attempt', {
          userId,
          enquiryId,
        });
        ApiResponse.error(res, 'Access denied', 403);
        return;
      }

      logger.info('Fetched enquiry details', { enquiryId, userId });

      ApiResponse.success(res, enquiry, 'Enquiry details fetched successfully');
    } catch (error: any) {
      logger.error('Get enquiry by ID error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch enquiry: ${error.message}`, 500);
    }
  }

  /**
   * Get enquiry counts
   * GET /api/v1/enquiries/stats/counts
   */
  static async getEnquiryCounts(req: AuthRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;

      const { data: enquiries, error } = await supabase
        .from('business_enquiries')
        .select('status')
        .eq('submitted_by', userId);

      if (error) throw error;

      const counts = {
        total: enquiries?.length || 0,
        pending: 0,
        contacted: 0,
        completed: 0,
        cancelled: 0,
      };

      enquiries?.forEach((enquiry: any) => {
        const status = enquiry.status;
        if (status in counts) {
          counts[status as keyof typeof counts]++;
        }
      });

      logger.info('Fetched enquiry counts', { userId, counts });

      ApiResponse.success(res, counts, 'Enquiry counts fetched successfully');
    } catch (error: any) {
      logger.error('Get enquiry counts error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch counts: ${error.message}`, 500);
    }
  }

  /**
   * Get enquiry statistics (time-based)
   * GET /api/v1/enquiries/stats/analytics
   */
  static async getEnquiryStatistics(req: AuthRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;

      const { data: enquiries, error } = await supabase
        .from('business_enquiries')
        .select('status, created_at, service_type')
        .eq('submitted_by', userId);

      if (error) throw error;

      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const startOfWeek = new Date(now);
      startOfWeek.setDate(now.getDate() - now.getDay());
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

      let thisMonth = 0;
      let thisWeek = 0;
      let today = 0;

      const serviceTypeCounts: { [key: string]: number } = {};
      const statusCounts: { [key: string]: number } = {};

      enquiries?.forEach((enquiry: any) => {
        const createdAt = new Date(enquiry.created_at);

        if (createdAt >= startOfMonth) thisMonth++;
        if (createdAt >= startOfWeek) thisWeek++;
        if (createdAt >= startOfDay) today++;

        // Count by service type
        const serviceType = enquiry.service_type;
        serviceTypeCounts[serviceType] = (serviceTypeCounts[serviceType] || 0) + 1;

        // Count by status
        const status = enquiry.status;
        statusCounts[status] = (statusCounts[status] || 0) + 1;
      });

      const stats = {
        total: enquiries?.length || 0,
        this_month: thisMonth,
        this_week: thisWeek,
        today: today,
        by_service_type: serviceTypeCounts,
        by_status: statusCounts,
      };

      logger.info('Fetched enquiry statistics', { userId, stats });

      ApiResponse.success(res, stats, 'Statistics fetched successfully');
    } catch (error: any) {
      logger.error('Get statistics error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch statistics: ${error.message}`, 500);
    }
  }

  /**
   * Update enquiry status
   * PATCH /api/v1/enquiries/:enquiryId/status
   */
  static async updateEnquiryStatus(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { enquiryId } = req.params;
      const { status, notes } = req.body;
      const userId = req.user!.userId;

      // Check if user has permission to update
      const { data: enquiry, error: fetchError } = await supabase
        .from('business_enquiries')
        .select('submitted_by, vibhag_id')
        .eq('id', enquiryId)
        .single();

      if (fetchError) {
        if (fetchError.code === 'PGRST116') {
          ApiResponse.error(res, 'Enquiry not found', 404);
          return;
        }
        throw fetchError;
      }

      // Check permission
      const { data: userData } = await supabase
        .from('users')
        .select('vibhag_id')
        .eq('id', userId)
        .single();

      const isOwner = enquiry.submitted_by === userId;
      const isLeader = enquiry.vibhag_id === userData?.vibhag_id;

      if (!isOwner && !isLeader) {
        ApiResponse.error(res, 'You do not have permission to update this enquiry', 403);
        return;
      }

      const updateData: any = {
        status,
        updated_at: new Date().toISOString(),
      };

      if (notes) {
        updateData.notes = notes;
      }

      const { data, error } = await supabase
        .from('business_enquiries')
        .update(updateData)
        .eq('id', enquiryId)
        .select()
        .single();

      if (error) throw error;

      logger.info('Enquiry status updated', {
        enquiryId,
        oldStatus: enquiry,
        newStatus: status,
        updatedBy: userId,
      });

      ApiResponse.success(res, data, 'Status updated successfully');
    } catch (error: any) {
      logger.error('Update status error', { error: error.message });
      ApiResponse.error(res, `Failed to update status: ${error.message}`, 500);
    }
  }

  /**
   * Update enquiry notes
   * PATCH /api/v1/enquiries/:enquiryId/notes
   */
  static async updateEnquiryNotes(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { enquiryId } = req.params;
      const { notes } = req.body;
      const userId = req.user!.userId;

      // Check if user owns the enquiry
      const { data: enquiry, error: fetchError } = await supabase
        .from('business_enquiries')
        .select('submitted_by')
        .eq('id', enquiryId)
        .single();

      if (fetchError) {
        if (fetchError.code === 'PGRST116') {
          ApiResponse.error(res, 'Enquiry not found', 404);
          return;
        }
        throw fetchError;
      }

      if (enquiry.submitted_by !== userId) {
        ApiResponse.error(res, 'You can only update your own enquiries', 403);
        return;
      }

      const { data, error } = await supabase
        .from('business_enquiries')
        .update({
          notes,
          updated_at: new Date().toISOString(),
        })
        .eq('id', enquiryId)
        .select()
        .single();

      if (error) throw error;

      logger.info('Enquiry notes updated', { enquiryId, userId });

      ApiResponse.success(res, data, 'Notes updated successfully');
    } catch (error: any) {
      logger.error('Update notes error', { error: error.message });
      ApiResponse.error(res, `Failed to update notes: ${error.message}`, 500);
    }
  }

  /**
   * Delete enquiry (within 24 hours)
   * DELETE /api/v1/enquiries/:enquiryId
   */
  static async deleteEnquiry(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { enquiryId } = req.params;
      const userId = req.user!.userId;

      // Check if user owns the enquiry and it's within 24 hours
      const { data: enquiry, error: fetchError } = await supabase
        .from('business_enquiries')
        .select('submitted_by, created_at')
        .eq('id', enquiryId)
        .single();

      if (fetchError) {
        if (fetchError.code === 'PGRST116') {
          ApiResponse.error(res, 'Enquiry not found', 404);
          return;
        }
        throw fetchError;
      }

      if (enquiry.submitted_by !== userId) {
        ApiResponse.error(res, 'You can only delete your own enquiries', 403);
        return;
      }

      const createdAt = new Date(enquiry.created_at);
      const now = new Date();
      const hoursDiff = (now.getTime() - createdAt.getTime()) / (1000 * 60 * 60);

      if (hoursDiff > 24) {
        ApiResponse.error(res, 'You can only delete enquiries within 24 hours of creation', 403);
        return;
      }

      const { error } = await supabaseAdmin.from('business_enquiries').delete().eq('id', enquiryId);

      if (error) throw error;

      logger.info('Enquiry deleted', { enquiryId, userId });

      ApiResponse.success(res, null, 'Enquiry deleted successfully');
    } catch (error: any) {
      logger.error('Delete enquiry error', { error: error.message });
      ApiResponse.error(res, `Failed to delete enquiry: ${error.message}`, 500);
    }
  }

  /**
   * Search enquiries
   * GET /api/v1/enquiries/search
   */
  static async searchEnquiries(req: AuthRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const { q, status, service_type, serviceType, from_date, fromDate, to_date, toDate } =
        req.query;

      let query = supabase
        .from('business_enquiries')
        .select(
          `
          *,
          submitter:users!be_submitted_by_fkey(id, full_name, phone, photo_url),
          vibhag:vibhags!be_vibhag_fkey(id, vibhag_name, district)
        `
        )
        .eq('submitted_by', userId);

      // Search query
      if (q) {
        query = query.or(
          `customer_name.ilike.%${q}%,customer_mobile.ilike.%${q}%,enquiry_number.ilike.%${q}%`
        );
      }

      // Status filter
      if (status) {
        query = query.eq('status', status as string);
      }

      // Service type filter
      if (service_type || serviceType) {
        query = query.eq('service_type', (service_type || serviceType) as string);
      }

      // Date range filters
      if (from_date || fromDate) {
        query = query.gte('created_at', (from_date || fromDate) as string);
      }

      if (to_date || toDate) {
        query = query.lte('created_at', (to_date || toDate) as string);
      }

      const { data, error } = await query.order('created_at', { ascending: false });

      if (error) throw error;

      logger.info('Search enquiries', {
        userId,
        query: q,
        resultsCount: data?.length || 0,
      });

      ApiResponse.success(res, data || [], 'Search results fetched successfully');
    } catch (error: any) {
      logger.error('Search enquiries error', { error: error.message });
      ApiResponse.error(res, `Failed to search enquiries: ${error.message}`, 500);
    }
  }
}