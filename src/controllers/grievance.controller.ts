import { Response } from 'express';
import { AuthRequest } from '../types/auth.types';
import { supabase, supabaseAdmin } from '../config/supabase.config';
import { ApiResponse } from '../utils/apiResponse.util';
import { logger } from '../utils/logger.util';
import { FileUploadUtil } from '../utils/fileupload.utils';

export class GrievanceController {
  /**
   * Submit new grievance with file upload
   * POST /api/v1/grievances
   */
  static async submitGrievance(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { category, subject, description, priority = 'normal' } = req.body;
      const userId = req.user!.userId;
      const files = (req.files as Express.Multer.File[]) || [];

      logger.info('Submitting grievance', {
        userId,
        category,
        priority,
        filesCount: files.length,
      });

      // Get user's vibhag_id
      const { data: userData, error: userError } = await supabase
        .from('users')
        .select('vibhag_id, full_name')
        .eq('id', userId)
        .single();

      if (userError) throw userError;
      if (!userData?.vibhag_id) {
        ApiResponse.error(res, 'User not assigned to any vibhag', 400);
        return;
      }

      // First create the grievance (without attachments)
      const grievanceData = {
        category,
        subject,
        description,
        priority,
        submitted_by: userId,
        vibhag_id: userData.vibhag_id,
        status: 'pending',
        attachments: [],
      };

      const { data: grievance, error: insertError } = await supabase
        .from('grievances')
        .insert(grievanceData)
        .select('*')
        .single();

      if (insertError) {
        logger.error('Insert grievance error', {
          error: insertError.message,
          details: insertError.details,
        });
        throw insertError;
      }

      logger.info('Grievance created', {
        grievanceId: grievance.id,
        grievanceNumber: grievance.grievance_number,
      });

      // Upload files if any
      const attachmentUrls: string[] = [];
      if (files.length > 0) {
        logger.info(`Uploading ${files.length} files...`);

        for (const file of files) {
          try {
            const url = await FileUploadUtil.uploadToStorage(
              file.buffer,
              file.originalname,
              userId,
              grievance.grievance_number,
              file.mimetype
            );
            attachmentUrls.push(url);
          } catch (uploadError: any) {
            logger.error('File upload error', {
              fileName: file.originalname,
              error: uploadError.message,
            });
            // Continue with other files
          }
        }

        // Update grievance with attachment URLs
        if (attachmentUrls.length > 0) {
          const { error: updateError } = await supabase
            .from('grievances')
            .update({ attachments: attachmentUrls })
            .eq('id', grievance.id);

          if (updateError) {
            logger.error('Update attachments error', { error: updateError.message });
          } else {
            logger.info(`${attachmentUrls.length} files uploaded successfully`);
          }
        }
      }

      // Fetch complete grievance with relations
      const { data: completeGrievance, error: fetchError } = await supabase
        .from('grievances')
        .select(
          `
          *,
          submitter:users!submitted_by(id, full_name, phone, photo_url),
          vibhag:vibhags!vibhag_id(id, vibhag_name, district)
        `
        )
        .eq('id', grievance.id)
        .single();

      if (fetchError) {
        logger.error('Fetch complete grievance error', { error: fetchError.message });
      }

      logger.info('Grievance submitted successfully', {
        grievanceId: grievance.id,
        grievanceNumber: grievance.grievance_number,
        attachments: attachmentUrls.length,
      });

      ApiResponse.success(
        res,
        {
          grievance_number: grievance.grievance_number,
          grievance: completeGrievance || { ...grievance, attachments: attachmentUrls },
        },
        'Grievance submitted successfully',
        201
      );
    } catch (error: any) {
      logger.error('Submit grievance error', { error: error.message });
      ApiResponse.error(res, `Failed to submit grievance: ${error.message}`, 500);
    }
  }

  /**
   * Get my grievances
   * GET /api/v1/grievances/my-grievances
   */
  static async getMyGrievances(req: AuthRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const { status, category, limit = 50, offset = 0 } = req.query;

      let query = supabase
        .from('grievances')
        .select(
          `
          *,
          submitter:users!submitted_by(id, full_name, phone, photo_url),
          vibhag:vibhags!vibhag_id(id, vibhag_name, district)
        `
        )
        .eq('submitted_by', userId);

      if (status) query = query.eq('status', status as string);
      if (category) query = query.eq('category', category as string);

      const { data, error } = await query
        .order('created_at', { ascending: false })
        .range(Number(offset), Number(offset) + Number(limit) - 1);

      if (error) throw error;

      logger.info('Fetched my grievances', { userId, count: data?.length || 0 });

      ApiResponse.success(res, data || [], 'Grievances fetched successfully');
    } catch (error: any) {
      logger.error('Get my grievances error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch grievances: ${error.message}`, 500);
    }
  }

  /**
   * Get vibhag grievances (for leaders)
   * GET /api/v1/grievances/vibhag-grievances
   */
  static async getVibhagGrievances(req: AuthRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const { status, category, limit = 50, offset = 0 } = req.query;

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
        .from('grievances')
        .select(
          `
          *,
          submitter:users!submitted_by(id, full_name, phone, photo_url),
          vibhag:vibhags!vibhag_id(id, vibhag_name, district)
        `
        )
        .eq('vibhag_id', userData.vibhag_id);

      if (status) query = query.eq('status', status as string);
      if (category) query = query.eq('category', category as string);

      const { data, error } = await query
        .order('created_at', { ascending: false })
        .range(Number(offset), Number(offset) + Number(limit) - 1);

      if (error) throw error;

      logger.info('Fetched vibhag grievances', { userId, count: data?.length || 0 });

      ApiResponse.success(res, data || [], 'Vibhag grievances fetched successfully');
    } catch (error: any) {
      logger.error('Get vibhag grievances error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch grievances: ${error.message}`, 500);
    }
  }

  /**
   * Get grievance by ID
   * GET /api/v1/grievances/:grievanceId
   */
  static async getGrievanceById(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { grievanceId } = req.params;
      const userId = req.user!.userId;

      const { data: grievance, error } = await supabase
        .from('grievances')
        .select(
          `
          *,
          submitter:users!submitted_by(id, full_name, phone, photo_url),
          vibhag:vibhags!vibhag_id(id, vibhag_name, district),
          resolver:users!resolved_by(id, full_name)
        `
        )
        .eq('id', grievanceId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          ApiResponse.error(res, 'Grievance not found', 404);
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

      if (grievance.submitted_by !== userId && grievance.vibhag_id !== userData?.vibhag_id) {
        ApiResponse.error(res, 'Access denied', 403);
        return;
      }

      ApiResponse.success(res, grievance, 'Grievance details fetched successfully');
    } catch (error: any) {
      logger.error('Get grievance by ID error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch grievance: ${error.message}`, 500);
    }
  }

  /**
   * Get grievance counts
   * GET /api/v1/grievances/stats/counts
   */
  static async getGrievanceCounts(req: AuthRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;

      const { data: grievances, error } = await supabase
        .from('grievances')
        .select('status, priority')
        .eq('submitted_by', userId);

      if (error) throw error;

      const counts = {
        total: grievances?.length || 0,
        pending: 0,
        investigating: 0,
        resolved: 0,
        closed: 0,
        by_priority: {
          normal: 0,
          urgent: 0,
          critical: 0,
        },
      };

      grievances?.forEach((grievance: any) => {
        const status = grievance.status;
        if (status in counts) {
          (counts as any)[status]++;
        }

        const priority = grievance.priority;
        if (priority in counts.by_priority) {
          (counts.by_priority as any)[priority]++;
        }
      });

      ApiResponse.success(res, counts, 'Grievance counts fetched successfully');
    } catch (error: any) {
      logger.error('Get grievance counts error', { error: error.message });
      ApiResponse.error(res, `Failed to fetch counts: ${error.message}`, 500);
    }
  }

  /**
   * Delete grievance
   * DELETE /api/v1/grievances/:grievanceId
   */
  static async deleteGrievance(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { grievanceId } = req.params;
      const userId = req.user!.userId;

      const { data: grievance, error: fetchError } = await supabase
        .from('grievances')
        .select('submitted_by, created_at, grievance_number')
        .eq('id', grievanceId)
        .single();

      if (fetchError) {
        if (fetchError.code === 'PGRST116') {
          ApiResponse.error(res, 'Grievance not found', 404);
          return;
        }
        throw fetchError;
      }

      if (grievance.submitted_by !== userId) {
        ApiResponse.error(res, 'You can only delete your own grievances', 403);
        return;
      }

      const createdAt = new Date(grievance.created_at);
      const now = new Date();
      const hoursDiff = (now.getTime() - createdAt.getTime()) / (1000 * 60 * 60);

      if (hoursDiff > 24) {
        ApiResponse.error(res, 'You can only delete grievances within 24 hours', 403);
        return;
      }

      // Delete files from storage
      await FileUploadUtil.deleteFolder(userId, grievance.grievance_number);

      // Delete grievance
      const { error } = await supabaseAdmin.from('grievances').delete().eq('id', grievanceId);

      if (error) throw error;

      logger.info('Grievance deleted', { grievanceId, userId });

      ApiResponse.success(res, null, 'Grievance deleted successfully');
    } catch (error: any) {
      logger.error('Delete grievance error', { error: error.message });
      ApiResponse.error(res, `Failed to delete grievance: ${error.message}`, 500);
    }
  }
}