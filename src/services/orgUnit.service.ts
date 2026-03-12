import { supabase } from '../config/supabase.config';

export interface OrgUnitPath {
  state?: string;
  division?: string;
  zone?: string;
  cluster?: string;
  mini_cluster?: string;
  district?: string;
}

export class OrgUnitService {
  /**
   * Given a hierarchy level and location path strings, find or create the
   * organizational unit, and set parent_id correctly.
   * Returns the org unit id.
   */
  static async findOrCreate(hierarchyLevel: number, path: OrgUnitPath): Promise<string | null> {
    if (hierarchyLevel === 0) return null; // village-level users don't need org unit

    const { unit_type, unit_name } = OrgUnitService.getUnitTypeAndName(hierarchyLevel, path);

    if (!unit_name) return null;

    // Try to find existing via RPC first
    const { data: existing, error: rpcError } = await supabase.rpc('get_org_unit_by_path', {
      p_state: path.state ?? null,
      p_division: path.division ?? null,
      p_zone: path.zone ?? null,
      p_cluster: path.cluster ?? null,
      p_mini_cluster: path.mini_cluster ?? null,
    });

    if (!rpcError && existing && existing.length > 0) {
      return existing[0].id as string;
    }

    // Not found — create it, try to find its parent too
    const parent_id = await OrgUnitService.findParentId(hierarchyLevel, path);
    const link_status = parent_id ? 'active' : (hierarchyLevel < 6 ? 'pending_parent' : 'active');

    const unitCode = `${unit_type.toUpperCase()}-${Date.now()}`;

    const { data: newUnit, error: insertError } = await supabase
      .from('organizational_units')
      .insert({
        unit_name,
        unit_type,
        hierarchy_level: hierarchyLevel,
        unit_code: unitCode,
        state: path.state ?? null,
        division: path.division ?? null,
        zone: path.zone ?? null,
        cluster: path.cluster ?? null,
        mini_cluster: path.mini_cluster ?? null,
        district: path.district ?? null,
        parent_id: parent_id ?? null,
        link_status,
        is_active: true,
        verification_status: 'approved',
      })
      .select('id')
      .single();

    if (insertError || !newUnit) {
      throw Object.assign(
        new Error('Failed to create organizational unit: ' + (insertError?.message ?? 'unknown')),
        { statusCode: 500 }
      );
    }

    // After creating this unit, try to link any orphan children whose path matches
    await OrgUnitService.linkOrphanChildren(newUnit.id, hierarchyLevel, path);

    return newUnit.id as string;
  }

  /**
   * After a new org unit is created, search for children with status=pending_parent
   * whose path data matches and update their parent_id.
   */
  private static async linkOrphanChildren(
    newUnitId: string,
    newLevel: number,
    path: OrgUnitPath
  ): Promise<void> {
    if (newLevel < 1) return;

    // Children are one level below
    const childLevel = newLevel - 1;

    let query = supabase
      .from('organizational_units')
      .select('id')
      .eq('link_status', 'pending_parent')
      .eq('hierarchy_level', childLevel);

    // Match on the path fields at this level
    if (newLevel >= 5 && path.state) query = query.eq('state', path.state);
    if (newLevel >= 4 && path.division) query = query.eq('division', path.division);
    if (newLevel >= 3 && path.zone) query = query.eq('zone', path.zone);
    if (newLevel >= 2 && path.cluster) query = query.eq('cluster', path.cluster);
    if (newLevel >= 1 && path.mini_cluster) query = query.eq('mini_cluster', path.mini_cluster);

    const { data: children } = await query;

    if (children && children.length > 0) {
      const childIds = children.map((c: any) => c.id);
      await supabase
        .from('organizational_units')
        .update({ parent_id: newUnitId, link_status: 'active' })
        .in('id', childIds);

      // Recursively link children of the newly resolved orphans
      for (const childId of childIds) {
        await OrgUnitService.linkOrphanChildren(childId, childLevel, path);
      }
    }
  }

  /**
   * Find the parent org unit id for a given level and path.
   */
  private static async findParentId(
    hierarchyLevel: number,
    path: OrgUnitPath
  ): Promise<string | null> {
    if (hierarchyLevel >= 6) return null; // kendra has no parent in org units

    // Parent is one level up
    const parentLevel = hierarchyLevel + 1;
    const { unit_type: parentType } = OrgUnitService.getUnitTypeAndName(parentLevel, path);

    let query = supabase
      .from('organizational_units')
      .select('id')
      .eq('unit_type', parentType)
      .eq('hierarchy_level', parentLevel);

    if (path.state) query = query.eq('state', path.state);
    if (path.division) query = query.eq('division', path.division);
    if (path.zone) query = query.eq('zone', path.zone);
    if (path.cluster) query = query.eq('cluster', path.cluster);

    const { data } = await query.maybeSingle();
    return data?.id ?? null;
  }

  private static getUnitTypeAndName(
    level: number,
    path: OrgUnitPath
  ): { unit_type: string; unit_name: string } {
    switch (level) {
      case 1: return { unit_type: 'mini_cluster', unit_name: path.mini_cluster ?? '' };
      case 2: return { unit_type: 'cluster', unit_name: path.cluster ?? '' };
      case 3: return { unit_type: 'zone', unit_name: path.zone ?? '' };
      case 4: return { unit_type: 'division', unit_name: path.division ?? '' };
      case 5: return { unit_type: 'state', unit_name: path.state ?? '' };
      case 6: return { unit_type: 'kendra', unit_name: 'Kendra' };
      default: return { unit_type: 'unknown', unit_name: '' };
    }
  }
}
