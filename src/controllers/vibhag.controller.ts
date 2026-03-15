import { Request, Response } from 'express';
import { supabase, supabaseAdmin } from '../config/supabase.config';

export class VibhagController {
  // Find Vibhag by district and vibhag_name
  static async findVibhag(req: Request, res: Response): Promise<void> {
    try {
      const { district, vibhag_name } = req.body;

      console.log(`🔍 Finding Vibhag: ${vibhag_name}, ${district}`);

      if (!district || !vibhag_name) {
        res.status(400).json({ success: false, error: 'District and vibhag_name are required' });
        return;
      }

      const { data: vibhag, error } = await supabaseAdmin
        .from('vibhags')
        .select('id,vibhag_name,district,leader_id,is_active,verification_status,total_members,created_at')
        .eq('district', district)
        .ilike('vibhag_name', vibhag_name.trim())
        .is('deleted_at', null)
        .maybeSingle();

      if (error) {
        console.log(`❌ Vibhag query error for "${vibhag_name}" in "${district}": ${error.message}`);
        res.status(500).json({ success: false, error: error.message });
        return;
      }

      if (!vibhag) {
        console.log(`❌ Vibhag not found for "${vibhag_name}" in "${district}"`);
        res.status(404).json({ success: false, error: `Vibhag not found for ${vibhag_name}, ${district}` });
        return;
      }

      if (!vibhag.is_active) {
        res.status(400).json({ success: false, error: 'Vibhag exists but is not active' });
        return;
      }

      if (!['approved', 'verified'].includes(vibhag.verification_status)) {
        res.status(400).json({
          success: false,
          error: `Vibhag is ${vibhag.verification_status}. Please wait for admin verification.`,
        });
        return;
      }

      console.log('✅ Vibhag found:', vibhag.id);

      // ✅ users table is also snake_case: full_name, photo_url, is_verified, deleted_at
      let leader: {
        id: string;
        full_name: string;
        phone: string;
        photo_url: string | null;
      } | null = null;

      if (vibhag.leader_id) {
        const { data: leaderData, error: leaderError } = await supabaseAdmin
          .from('users')
          .select('id,full_name,phone,photo_url')
          .eq('id', vibhag.leader_id)
          .is('deleted_at', null)
          .maybeSingle();

        if (!leaderError && leaderData) {
          leader = leaderData;
          console.log('👤 Leader details:', JSON.stringify(leader));
        } else {
          console.warn('⚠️ Leader fetch error:', leaderError?.message);
        }
      } else {
        console.log('👤 No leader assigned to this vibhag');
      }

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
          leader: leader
            ? {
                id: leader.id,
                full_name: leader.full_name,
                phone: leader.phone,
                photo_url: leader.photo_url,
              }
            : null,
        },
      });
    } catch (error: any) {
      console.error('❌ Find Vibhag error:', error);
      res.status(500).json({ success: false, error: error.message || 'Internal server error' });
    }
  }

  // Get Vibhag details by ID
  static async getVibhagById(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;

      const { data: vibhag, error } = await supabaseAdmin
        .from('vibhags')
        .select('id,vibhag_name,district,leader_id,is_active,verification_status,total_members,total_sabhasadhs,has_secretary,has_treasurer,created_at,updated_at')
        .eq('id', id)
        .is('deleted_at', null)
        .maybeSingle();

      if (error || !vibhag) {
        res.status(404).json({ success: false, error: 'Vibhag not found' });
        return;
      }

      let leader: {
        id: string;
        full_name: string;
        phone: string;
        is_verified: boolean;
      } | null = null;

      if (vibhag.leader_id) {
        const { data: leaderData } = await supabaseAdmin
          .from('users')
          .select('id,full_name,phone,is_verified')
          .eq('id', vibhag.leader_id)
          .is('deleted_at', null)
          .maybeSingle();

        if (leaderData) leader = leaderData;
      }

      res.status(200).json({
        success: true,
        data: {
          ...vibhag,
          leader: leader
            ? {
                id: leader.id,
                full_name: leader.full_name,
                phone: leader.phone,
                is_verified: leader.is_verified,
              }
            : null,
        },
      });
    } catch (error: any) {
      console.error('❌ Get Vibhag error:', error);
      res.status(500).json({ success: false, error: error.message || 'Internal server error' });
    }
  }
}