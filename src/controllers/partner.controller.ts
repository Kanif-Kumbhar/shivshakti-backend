import { Request, Response } from 'express';
import { supabaseAdmin } from '../config/supabase.config';
import { ApiResponse } from '../utils/apiResponse.util';

export class PartnerController {
  private static normalizeDistrictName(value: string): string {
    return value
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  static async getDistricts(_req: Request, res: Response): Promise<void> {
    try {
      const { data, error } = await supabaseAdmin
        .from('vibhags_unified')
        .select('district')
        .eq('verification_status', 'verified')
        .is('deleted_at', null);

      if (error) {
        ApiResponse.error(res, `Failed to fetch districts: ${error.message}`, 500);
        return;
      }

      const districtMap = new Map<string, string>();

      for (const item of data || []) {
        if (!item.district?.trim()) continue;

        const normalizedDistrict = PartnerController.normalizeDistrictName(item.district);
        districtMap.set(normalizedDistrict.toLowerCase(), normalizedDistrict);
      }

      const districts = Array.from(districtMap.values()).sort((left, right) =>
        left.localeCompare(right),
      );

      ApiResponse.success(
        res,
        {
          districts,
          count: districts.length,
        },
        'Partner districts fetched successfully',
      );
    } catch (error: any) {
      ApiResponse.error(res, `Failed to fetch districts: ${error.message}`, 500);
    }
  }

  static async getLeadersByDistrict(req: Request, res: Response): Promise<void> {
    try {
      const district = String(req.query.district || '').trim();

      if (!district) {
        ApiResponse.error(res, 'district query param is required', 400);
        return;
      }

      const normalizedDistrict = PartnerController.normalizeDistrictName(district);

      const { data: leaders, error } = await supabaseAdmin
        .from('users')
        .select('id, full_name, phone, district, village, vibhag_id, photo_url')
        .eq('registration_type', 'leader')
        .ilike('district', normalizedDistrict)
        .eq('is_active', true)
        .eq('is_verified', true)
        .is('deleted_at', null)
        .order('full_name', { ascending: true });

      if (error) {
        ApiResponse.error(res, `Failed to fetch leaders: ${error.message}`, 500);
        return;
      }

      const formattedLeaders = (leaders || []).map((leader) => ({
        id: leader.id,
        full_name: leader.full_name,
        phone: leader.phone,
        district: leader.district,
        village: leader.village,
        vibhag_id: leader.vibhag_id,
        photo_url: leader.photo_url,
      }));

      ApiResponse.success(
        res,
        {
          district: normalizedDistrict,
          leaders: formattedLeaders,
          count: formattedLeaders.length,
        },
        'Partner leaders fetched successfully',
      );
    } catch (error: any) {
      ApiResponse.error(res, `Failed to fetch leaders: ${error.message}`, 500);
    }
  }

  static async getLeaderHierarchy(req: Request, res: Response): Promise<void> {
    try {
      const leaderId = String(req.params.leaderId || '').trim();

      if (!leaderId) {
        ApiResponse.error(res, 'leaderId param is required', 400);
        return;
      }

      const { data: leader, error: leaderError } = await supabaseAdmin
        .from('users')
        .select(`
          id,
          full_name,
          registration_type,
          district,
          village,
          vibhag_id,
          organizational_unit_id,
          zone,
          cluster,
          mini_cluster
        `)
        .eq('id', leaderId)
        .eq('registration_type', 'leader')
        .is('deleted_at', null)
        .maybeSingle();

      if (leaderError) {
        ApiResponse.error(res, `Failed to fetch leader: ${leaderError.message}`, 500);
        return;
      }

      if (!leader) {
        ApiResponse.error(res, 'Leader not found', 404);
        return;
      }

      let vibhagRow: Record<string, any> | null = null;
      if (leader.vibhag_id) {
        const { data, error } = await supabaseAdmin
          .from('vibhags_unified')
          .select('*')
          .eq('id', leader.vibhag_id)
          .is('deleted_at', null)
          .maybeSingle();

        if (error) {
          ApiResponse.error(res, `Failed to fetch leader vibhag: ${error.message}`, 500);
          return;
        }

        vibhagRow = data;
      }

      const orgUnitId =
        vibhagRow?.parent_id ||
        leader.organizational_unit_id ||
        vibhagRow?.organizational_unit_id ||
        null;

      let orgUnit: Record<string, any> | null = null;
      if (orgUnitId) {
        const { data, error } = await supabaseAdmin
          .from('organizational_units')
          .select('id, unit_name, unit_type, district, zone, cluster, mini_cluster, parent_id')
          .eq('id', orgUnitId)
          .is('deleted_at', null)
          .maybeSingle();

        if (error) {
          ApiResponse.error(res, `Failed to fetch organizational unit: ${error.message}`, 500);
          return;
        }

        orgUnit = data;
      }

      let parentOrgUnit: Record<string, any> | null = null;
      if (orgUnit?.parent_id) {
        const { data, error } = await supabaseAdmin
          .from('organizational_units')
          .select('id, unit_name, unit_type, district, zone, cluster, mini_cluster')
          .eq('id', orgUnit.parent_id)
          .is('deleted_at', null)
          .maybeSingle();

        if (error) {
          ApiResponse.error(res, `Failed to fetch parent organizational unit: ${error.message}`, 500);
          return;
        }

        parentOrgUnit = data;
      }

      const vibhagName =
        vibhagRow?.vibhag_name ||
        leader.village ||
        null;

      const miniClusterName =
        vibhagRow?.mini_cluster_name ||
        vibhagRow?.mini_cluster ||
        orgUnit?.mini_cluster ||
        (orgUnit?.unit_type === 'mini_cluster' ? orgUnit.unit_name : null) ||
        parentOrgUnit?.mini_cluster ||
        (parentOrgUnit?.unit_type === 'mini_cluster' ? parentOrgUnit.unit_name : null) ||
        leader.mini_cluster ||
        null;

      const clusterName =
        vibhagRow?.cluster ||
        vibhagRow?.cluster_name ||
        orgUnit?.cluster ||
        (orgUnit?.unit_type === 'cluster' ? orgUnit.unit_name : null) ||
        parentOrgUnit?.cluster ||
        (parentOrgUnit?.unit_type === 'cluster' ? parentOrgUnit.unit_name : null) ||
        leader.cluster ||
        null;

      const zoneName =
        vibhagRow?.zone ||
        orgUnit?.zone ||
        (orgUnit?.unit_type === 'zone' ? orgUnit.unit_name : null) ||
        parentOrgUnit?.zone ||
        (parentOrgUnit?.unit_type === 'zone' ? parentOrgUnit.unit_name : null) ||
        leader.zone ||
        null;

      const districtName =
        vibhagRow?.district ||
        orgUnit?.district ||
        parentOrgUnit?.district ||
        leader.district ||
        null;

      ApiResponse.success(
        res,
        {
          leader_id: leader.id,
          leader_name: leader.full_name,
          vibhag_id: leader.vibhag_id,
          organizational_unit_id: leader.organizational_unit_id,
          vibhag_name: vibhagName,
          mini_cluster_name: miniClusterName,
          cluster_name: clusterName,
          zone_name: zoneName,
          district: districtName,
        },
        'Partner leader hierarchy fetched successfully',
      );
    } catch (error: any) {
      ApiResponse.error(res, `Failed to fetch leader hierarchy: ${error.message}`, 500);
    }
  }
}
