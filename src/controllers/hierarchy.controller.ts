import { Request, Response } from 'express';
import { supabase, supabaseAdmin } from '../config/supabase.config';

export class HierarchyController {
  
  // GET /api/v1/hierarchy/overview
  // Returns aggregated stats for the Organization Overview Dashboard
  static async getOverview(req: Request, res: Response): Promise<void> {
    try {
      console.log('📊 Fetching Organization Overview Stats...');

      // Run queries in parallel for efficiency
      const [
        totalMembersRes,
        activeMembersRes,
        totalLeadersRes,
        pendingApprovalsRes,
        totalVibhagsRes
      ] = await Promise.all([
        // Total Sabhasadh Members
        supabaseAdmin.from('users').select('*', { head: true, count: 'exact' }).eq('registration_type', 'sabhasadh').is('deleted_at', null),
        // Active Members
        supabaseAdmin.from('users').select('*', { head: true, count: 'exact' }).eq('registration_type', 'sabhasadh').eq('is_active', true).is('deleted_at', null),
        // Total Leaders (Level 0 and up, excluding Sabhasadh)
        supabaseAdmin.from('users').select('*', { head: true, count: 'exact' }).neq('registration_type', 'sabhasadh').is('deleted_at', null),
        // Pending Approvals (Status pending)
        supabaseAdmin.from('users').select('*', { head: true, count: 'exact' }).eq('verification_status', 'pending').is('deleted_at', null),
        // Total Vibhags
        supabaseAdmin.from('vibhags').select('*', { head: true, count: 'exact' }).is('deleted_at', null),
        supabase.from('vibhags_unified').select('*', { head: true, count: 'exact' }).is('deleted_at', null)
      ]);

      const stats = {
        total_members: totalMembersRes.count || 0,
        active_members: activeMembersRes.count || 0,
        total_leaders: totalLeadersRes.count || 0,
        pending_approvals: pendingApprovalsRes.count || 0,
        total_vibhags: totalVibhagsRes.count || 0,
      };

      console.log('✅ Organization Stats retrieved:', stats);

      res.status(200).json({
        success: true,
        data: stats,
      });

    } catch (error: any) {
      console.error('❌ Error fetching hierarchy overview:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Internal server error',
      });
    }
  }

  // GET /api/v1/hierarchy/level/:levelId
  // Returns a paginated list of users at a specific hierarchy level
  static async getLevelMembers(req: Request, res: Response): Promise<void> {
    try {
      const levelId = parseInt(req.params.levelId, 10);
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;
      const status = req.query.status as string; // 'pending', 'approved', 'rejected'
      
      const unitId = req.query.unitId as string;

      const offset = (page - 1) * limit;

      console.log(`📋 Fetching level ${levelId} members (Page ${page}, Limit ${limit}, Status: ${status || 'all'}, Unit: ${unitId || 'all'})`);

      if (isNaN(levelId) || levelId < 0 || levelId > 7) {
        res.status(400).json({ success: false, error: 'Invalid hierarchy level' });
        return;
      }

      // Build Query
      let query = supabase
        .from('users')
        .select(`
          id,
          auth_uid,
          full_name,
          phone,
          registration_type,
          hierarchy_level,
          state,
          division,
          zone,
          cluster,
          mini_cluster,
          village,
          is_active,
          verification_status,
          photo_url,
          created_at,
          organizational_unit_id,
          vibhag_id
        `, { count: 'exact' })
        .eq('hierarchy_level', levelId)
        .is('deleted_at', null);

      if (status) {
         query = query.eq('verification_status', status);
      }

      if (unitId) {
         // Users might be linked to unit via `organizational_unit_id` or `vibhag_id` (if it's a vibhag)
         query = query.or(`organizational_unit_id.eq.${unitId},vibhag_id.eq.${unitId}`);
      }

      // Pagination
      query = query.range(offset, offset + limit - 1).order('created_at', { ascending: false });

      const { data: members, count, error } = await query;

      if (error) {
        throw error;
      }

      // If Level 0, we might want to also fetch Vibhag information for leaders
      // We'll keep it simple for now, relying on the client to map `village` or `vibhag_id`.

      res.status(200).json({
        success: true,
        data: {
          members: members || [],
          pagination: {
            page,
            limit,
            total: count || 0,
            has_more: count ? offset + members.length < count : false,
          }
        },
      });

    } catch (error: any) {
      console.error('❌ Error fetching hierarchy level members:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Internal server error',
      });
    }
  }

  // GET /api/v1/hierarchy/units
  // Returns organizational units, optionally filtered by level, parentId, and district
  static async getUnits(req: Request, res: Response): Promise<void> {
    try {
      const level = parseInt(req.query.level as string, 10);
      const parentId = req.query.parentId as string;
      const district = req.query.district as string;

      console.log(`🏢 Fetching organizational units (Level: ${isNaN(level) ? 'all' : level}, Parent: ${parentId || 'none'}, District: ${district || 'any'})`);

      let query = supabase
        .from('organizational_units')
        .select('*')
        .is('deleted_at', null)
        .order('unit_name', { ascending: true });

      if (!isNaN(level)) {
        query = query.eq('hierarchy_level', level);
      }

      const isValidParentId =
        parentId &&
        /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(parentId);

      if (isValidParentId) {
        query = query.eq('parent_id', parentId);
      }

      if (district) {
        query = query.ilike('district', district);
      }

      const { data: units, error } = await query;

      if (error) {
        throw error;
      }

      res.status(200).json({
        success: true,
        data: units || [],
      });

    } catch (error: any) {
      console.error('❌ Error fetching organizational units:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Internal server error',
      });
    }
  }

  // PUT /api/v1/hierarchy/units/:id/verify
  // Allows top management (Chairman) to verify or reject an organizational unit.
  // For level-0 units (Vibhags), this also syncs the `vibhags` table so that
  // location_selection_screen can detect the verified status correctly.
  static async verifyUnit(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { status, notes } = req.body;

      if (!id) {
        res.status(400).json({ success: false, error: 'Unit ID is required' });
        return;
      }

      const validStatuses = ['approved', 'rejected', 'pending'];
      if (!status || !validStatuses.includes(status)) {
        res.status(400).json({
          success: false,
          error: `Invalid status. Must be one of: ${validStatuses.join(', ')}`,
        });
        return;
      }

      // 1️⃣ Fetch the unit first so we know its level, name, and district
      const { data: existingUnit, error: fetchError } = await supabase
        .from('organizational_units')
        .select('*')
        .eq('id', id)
        .single();

      if (fetchError || !existingUnit) {
        res.status(404).json({ success: false, error: 'Unit not found' });
        return;
      }

      // 🔐 JURISDICTION CHECK for Mini Cluster Heads
      const authReq = req as any;
      const userRole = authReq.user.role;
      const userId = authReq.user.userId;

      if (userRole === 'miniclusterhead') {
        const { data: user, error: userError } = await supabaseAdmin
          .from('users')
          .select('organizational_unit_id, district')
          .eq('id', userId)
          .single();

        if (userError || !user) {
          res.status(403).json({ success: false, error: 'Authorization error: User details not found' });
          return;
        }

        // MCH can only verify units at level 0 (Vibhag) that belong to their Mini Cluster
        const isParentMatch = existingUnit.parent_id === user.organizational_unit_id;
        const isVibhag = existingUnit.hierarchy_level === 0;

        if (!isVibhag || !isParentMatch) {
          console.warn(`🚫 MCH ${userId} attempted to verify unauthorized unit ${id}`);
          res.status(403).json({ 
            success: false, 
            error: 'Permission denied: You can only verify Bhags within your own Mini Cluster' 
          });
          return;
        }
      }

      console.log(`✅ Verifying unit "${existingUnit.unit_name}" (level ${existingUnit.hierarchy_level}) → ${status}`);

      // 2️⃣ Update organizational_units
      const { data: updatedUnit, error: updateError } = await supabase
        .from('organizational_units')
        .update({ verification_status: status })
        .eq('id', id)
        .select()
        .single();

      if (updateError) {
        console.error('❌ Error updating organizational_units:', updateError);
        res.status(500).json({ success: false, error: updateError.message });
        return;
      }

      // 3️⃣ If this is a Vibhag (hierarchy_level = 0), also sync the `vibhags` table.
      //    location_selection_screen checks vibhags.verification_status === 'verified'.
      //    approved → 'verified', rejected → 'pending'
      if (existingUnit.hierarchy_level === 0) {
        const vibhagStatus = status === 'approved' ? 'verified' : 'pending';
        const unitName = existingUnit.unit_name;
        const district = existingUnit.district;

        console.log(`🔄 Syncing vibhags table: "${unitName}" (${district}) → ${vibhagStatus}`);

        // Match by vibhag_name AND district (composite key equivalent)
        let vibhagQuery = supabase
          .from('vibhags')
          .update({ verification_status: vibhagStatus })
          .eq('vibhag_name', unitName)
          .is('deleted_at', null);

        if (district) {
          vibhagQuery = vibhagQuery.eq('district', district);
        }

        const { error: vibhagError } = await vibhagQuery;

        if (vibhagError) {
          // Non-fatal: log but don't fail the request
          console.warn(`⚠️ Could not sync vibhags table: ${vibhagError.message}`);
        } else {
          console.log(`✅ vibhags table synced successfully`);
        }
      }

      res.status(200).json({
        success: true,
        data: updatedUnit,
        message: `Unit ${status === 'approved' ? 'verified' : 'rejected'} successfully`,
      });

    } catch (error: any) {
      console.error('❌ Error verifying unit:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Internal server error',
      });
    }
  }

  // POST /api/v1/hierarchy/resolve-superiors
  // Manually triggers superior resolution for a newly activated/verified user
  // This is safely called by an admin or automatically after user activation
  static async resolveSuperiors(req: Request, res: Response): Promise<void> {
    try {
      const { user_id, hierarchy_level, organizational_unit_id } = req.body;

      if (!user_id || hierarchy_level === undefined || !organizational_unit_id) {
        res.status(400).json({ 
          success: false, 
          error: 'user_id, hierarchy_level, and organizational_unit_id are required' 
        });
        return;
      }

      console.log(`🔗 Resolving superiors for user ${user_id} at level ${hierarchy_level}`);

      const { data, error } = await supabase.rpc('resolve_pending_superiors', {
        p_new_user_id: user_id,
        p_hierarchy_level: hierarchy_level,
        p_organizational_unit_id: organizational_unit_id,
      });

      if (error) {
        throw error;
      }

      res.status(200).json({
        success: true,
        message: 'Superiors resolved successfully',
        resolved_count: data || 0,
      });

    } catch (error: any) {
      console.error('❌ Error resolving superiors:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Internal server error',
      });
    }
  }

  // GET /api/v1/hierarchy/public/districts
  // Returns a list of unique districts from verified vibhags
  static async getPublicDistricts(req: Request, res: Response): Promise<void> {
    try {
      console.log('🌍 Fetching public districts...');

      const { data, error } = await supabaseAdmin
        .from('vibhags_unified')
        .select('district')
        .eq('verification_status', 'verified')
        .is('deleted_at', null);

      if (error) throw error;

      // Extract unique districts and sort
      const districts = Array.from(new Set(data.map(item => item.district)))
        .filter(d => !!d)
        .sort();

      res.status(200).json({
        success: true,
        data: districts,
      });

    } catch (error: any) {
      console.error('❌ Error fetching districts:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Internal server error',
      });
    }
  }

  // GET /api/v1/hierarchy/public/vibhags?district=...
  // Returns a list of verified vibhags for a given district
  static async getPublicVibhags(req: Request, res: Response): Promise<void> {
    try {
      const district = req.query.district as string;
      console.log(`🌍 Fetching public vibhags for district: ${district || 'all'}`);

      let query = supabaseAdmin
        .from('vibhags_unified')
        .select('id, vibhag_name, district')
        .eq('verification_status', 'verified')
        .is('deleted_at', null);

      if (district) {
        query = query.eq('district', district);
      }

      const { data, error } = await query.order('vibhag_name', { ascending: true });

      if (error) throw error;

      res.status(200).json({
        success: true,
        data: data || [],
      });

    } catch (error: any) {
      console.error('❌ Error fetching vibhags:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Internal server error',
      });
    }
  }

}
