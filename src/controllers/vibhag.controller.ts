import { Request, Response } from 'express';
import { supabase } from '../config/supabase.config';

export class VibhagController {
  // Find Vibhag by district and vibhag_name
  static async findVibhag(req: Request, res: Response): Promise<void> {
    try {
      const { district, vibhag_name } = req.body;

      console.log(`🔍 Finding Vibhag: ${vibhag_name}, ${district}`);

      if (!district || !vibhag_name) {
        res.status(400).json({
          success: false,
          error: 'District and vibhag_name are required',
        });
        return;
      }

      // Find vibhag with leader details
      const { data: vibhag, error } = await supabase
        .from('vibhags')
        .select(`
          id,
          vibhag_name,
          district,
          leader_id,
          is_active,
          verification_status,
          total_members,
          created_at
        `)
        .eq('district', district)
        .eq('vibhag_name', vibhag_name)
        .is('deleted_at', null)
        .single();

      if (error || !vibhag) {
        console.log('❌ Vibhag not found');
        res.status(404).json({
          success: false,
          error: `Vibhag not found for ${vibhag_name}, ${district}`,
        });
        return;
      }

      // Check if vibhag is active
      if (!vibhag.is_active) {
        res.status(400).json({
          success: false,
          error: 'Vibhag exists but is not active',
        });
        return;
      }

      // Check verification status
      if (vibhag.verification_status !== 'verified') {
        res.status(400).json({
          success: false,
          error: `Vibhag is ${vibhag.verification_status}. Please wait for admin verification.`,
        });
        return;
      }

      console.log('✅ Vibhag found:', vibhag.id);

      res.status(200).json({
        success: true,
        data: {
          vibhag_id: vibhag.id,
          vibhag_name: vibhag.vibhag_name,
          district: vibhag.district,
          leader_id: vibhag.leader_id,
          is_active: vibhag.is_active,
          verification_status: vibhag.verification_status,
          total_members: vibhag.total_members,
        },
      });
    } catch (error: any) {
      console.error('❌ Find Vibhag error:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Internal server error',
      });
    }
  }

  // Get Vibhag details by ID
  static async getVibhagById(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;

      const { data: vibhag, error } = await supabase
        .from('vibhags')
        .select(`
          *,
          leader:users!vibhags_leader_id_fkey(
            id,
            full_name,
            phone,
            is_verified
          )
        `)
        .eq('id', id)
        .is('deleted_at', null)
        .single();

      if (error || !vibhag) {
        res.status(404).json({
          success: false,
          error: 'Vibhag not found',
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: vibhag,
      });
    } catch (error: any) {
      console.error('❌ Get Vibhag error:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Internal server error',
      });
    }
  }
}