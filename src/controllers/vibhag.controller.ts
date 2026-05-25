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

  // Get all Bhags (Vibhags) under a Mini Cluster with statistics
  static async getBhagsUnderMiniCluster(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as any;
      const mHeadId = authReq.user.userId;

      // 1. Get Mini Cluster Head's unit info
      const { data: mHead, error: mHeadError } = await supabaseAdmin
        .from('users')
        .select('id, organizational_unit_id, vibhag_id, registration_type')
        .eq('id', mHeadId)
        .single();

      if (mHeadError || !mHead) {
        res.status(404).json({ success: false, error: 'Mini Cluster Head not found' });
        return;
      }

      // Determine the Mini Cluster ID to use (could be organizational_unit_id or vibhag_id depending on setup)
      const miniClusterId = mHead.organizational_unit_id || mHead.vibhag_id;

      if (!miniClusterId) {
        res.status(400).json({ success: false, error: 'Mini Cluster Head is not assigned to any Mini Cluster' });
        return;
      }

      // 2. Fetch all Vibhags under this Mini Cluster using the unified view so
      // we keep the real vibhag table id (used by work_locations) while still
      // filtering by organizational unit parent_id.
      const { data: bhags, error: bhagsError } = await supabaseAdmin
        .from('vibhags_unified')
        .select('id, vibhag_name, total_members, verification_status, leader_id, created_at, organizational_unit_id, parent_id')
        .eq('parent_id', miniClusterId)
        .is('deleted_at', null);

      if (bhagsError) {
        res.status(500).json({ success: false, error: bhagsError.message });
        return;
      }

      // 3. For each Bhag, fetch Leader info and pending counts
      const bhagsWithStats = await Promise.all(
        (bhags || []).map(async (bhag) => {
          // Fetch leader details
          let leader = null;
          if (bhag.leader_id) {
            const { data: leaderData } = await supabaseAdmin
              .from('users')
              .select('id, full_name, phone, photo_url')
              .eq('id', bhag.leader_id)
              .single();
            leader = leaderData;
          }

          // Fetch pending/verified counts for Leaders specifically
          // Query users table where vibhag_id = bhag.id and registration_type = 'leader'
          const { data: leaderStats } = await supabaseAdmin
            .from('users')
            .select('verification_status')
            .eq('vibhag_id', bhag.id)
            .eq('registration_type', 'leader')
            .is('deleted_at', null);

          const pendingLeaders = (leaderStats || []).filter(u => u.verification_status === 'pending').length;
          const verifiedLeaders = (leaderStats || []).filter(u => u.verification_status === 'approved' || u.verification_status === 'verified').length;

          return {
            id: bhag.id,
            name: bhag.vibhag_name,
            organizational_unit_id: bhag.organizational_unit_id,
            total_members: bhag.total_members || 0,
            verification_status: bhag.verification_status,
            created_at: bhag.created_at,
            pending_leaders: pendingLeaders,
            verified_leaders: verifiedLeaders,
            leader: leader ? {
              id: leader.id,
              full_name: leader.full_name,
              phone: leader.phone,
              photo_url: leader.photo_url
            } : null
          };
        })
      );

      res.status(200).json({
        success: true,
        data: bhagsWithStats
      });
    } catch (error: any) {
      console.error('❌ Get Bhags under Mini Cluster error:', error);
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
