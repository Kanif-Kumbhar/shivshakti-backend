import { Request, Response } from 'express';
import { ApiResponse } from '../utils/apiResponse.util';
import {
  supabase,
  supabaseAdmin,
  partnerSupabaseAdmin,
} from '../config/supabase.config';

interface AuthRequest extends Request {
  user?: {
    userId: string;
    phone: string;
  };
}

export class UserController {
  private static readonly partnerSchema =
    process.env.PARTNER_SUPABASE_SCHEMA?.trim() || 'public';
  private static readonly partnerTable =
    process.env.PARTNER_SUPABASE_TABLE?.trim() || 'partners';
  private static readonly partnerJobsTable =
    process.env.PARTNER_SUPABASE_JOBS_TABLE?.trim() || 'jobs';
  private static readonly partnerStatsCacheTable =
    process.env.PARTNER_SUPABASE_STATS_CACHE_TABLE?.trim() || 'partners_stats_cache';
  private static readonly professionsTable =
    process.env.PARTNER_SUPABASE_PROFESSIONS_TABLE?.trim() || 'professions';

  private static extractStoragePath(url: string | null): string | null {
    if (!url) return null;

    try {
      // Handles both:
      // Public URL:  .../object/public/user-documents/uuid/photo_123.jpg
      // Signed URL:  .../object/sign/user-documents/uuid/photo_123.jpg?token=...
      const match = url.match(/\/user-documents\/([^?]+)/);
      const path = match ? match[1] : null;
      console.log('📂 Extracted storage path:', path ?? 'null');
      return path;
    } catch (error) {
      console.error('Error extracting storage path:', error);
      return null;
    }
  }

  private static async getSignedUrl(
  path: string | null,
  expiresIn: number = 604800
): Promise<string | null> {
  if (!path) return null;
  try {
    const { data, error } = await supabaseAdmin.storage  // ← was supabase
      .from('user-documents')
      .createSignedUrl(path, expiresIn);
    if (error) {
      console.error(`Failed to create signed URL for ${path}:`, error);
      return null;
    }
    return data.signedUrl;
  } catch (error) {
    console.error('Error creating signed URL:', error);
    return null;
  }
}


 static async transformUserWithSignedUrls(user: any): Promise<any> {
  console.log('🔄 Transforming user data for:', user.full_name);

  const generateSignedUrl = async (rawUrl: string | null): Promise<string | null> => {
    if (!rawUrl) return null;

    // Extract storage path from full Supabase URL
    // Handles both /object/public/... and /object/sign/... formats
    let storagePath: string | null = null;

    const publicMatch = rawUrl.match(/\/object\/(?:public|sign)\/user-documents\/(.+?)(\?|$)/);
    if (publicMatch) {
      storagePath = publicMatch[1];
    } else if (!rawUrl.startsWith('http')) {
      // Already a plain path
      storagePath = rawUrl;
    }

    if (!storagePath) return rawUrl; // Return as-is if can't parse

    console.log('📂 Extracted storage path:', storagePath);

    try {
      const { data, error } = await supabaseAdmin.storage
        .from('user-documents')
        .createSignedUrl(storagePath, 3600 * 24 * 7); // 7 days

      if (error || !data?.signedUrl) {
        // Fallback: return original URL if signing fails
        return rawUrl;
      }
      return data.signedUrl;
    } catch {
      return rawUrl; // Fallback to original
    }
  };

  const storagePaths = {
    photo: user.photo_url || null,
    aadhaar: user.aadhaar_url || null,
    pan: user.pan_url || null,
  };

  console.log('📂 Storage paths:', {
    photo: storagePaths.photo ? 'exists' : 'null',
    aadhaar: storagePaths.aadhaar ? 'exists' : 'null',
    pan: storagePaths.pan ? 'exists' : 'null',
  });

  const [photoUrl, aadhaarUrl, panUrl] = await Promise.all([
    generateSignedUrl(storagePaths.photo),
    generateSignedUrl(storagePaths.aadhaar),
    generateSignedUrl(storagePaths.pan),
  ]);

  console.log('✅ Signed URLs generated successfully');

  return {
    ...user,
    photo_url: photoUrl,
    aadhaar_url: aadhaarUrl,
    pan_url: panUrl,
  };
}

  static async transformUserWithStats(user: any, requesterType: string): Promise<any> {
    const transformed = await UserController.transformUserWithSignedUrls(user);

    // If they have an organizational unit, use that first
    if (user.organizational_units && user.organizational_units.unit_name) {
       transformed.unit_name = user.organizational_units.unit_name;
       transformed.unitName = user.organizational_units.unit_name;
    }

    // Flatten vibhag name if joined (and no org unit name was found)
    if (user.vibhags && !transformed.unit_name) {
       transformed.vibhag_name = user.vibhags.vibhag_name;
       transformed.vibhagName = user.vibhags.vibhag_name;
       transformed.unit_name = user.vibhags.vibhag_name;
    }

    // Fallback to mini_cluster for unit name if vibhag is missing
    if (!transformed.unit_name && user.mini_cluster) {
      transformed.unit_name = user.mini_cluster;
      transformed.unitName = user.mini_cluster;
    }

    // If requester is MHead and target is a leader, add sabhasadh count
    if (
      requesterType === 'miniClusterHead' &&
      (user.registration_type === 'leader' || user.registration_type === 'groupLeaderAssistant')
    ) {
      const { count } = await supabaseAdmin
        .from('users')
        .select('id', { count: 'exact', head: true })
        .eq('leader_id', user.id)
        .is('deleted_at', null);

      return {
        ...transformed,
        sabhasadh_count: count || 0,
      };
    }

    return transformed;
  }

  private static firstString(
    row: Record<string, any>,
    keys: string[],
  ): string | null {
    for (const key of keys) {
      const value = row[key];
      if (value === null || value === undefined) continue;
      const text = String(value).trim();
      if (text && text.toLowerCase() !== 'null') {
        return text;
      }
    }
    return null;
  }

  private static firstNumber(row: Record<string, any>, keys: string[]): number {
    for (const key of keys) {
      const value = row[key];
      if (typeof value === 'number') return value;
      if (typeof value === 'string') {
        const parsed = Number(
          value.replace(/,/g, '').replace(/rs/gi, '').trim(),
        );
        if (!Number.isNaN(parsed)) return parsed;
      }
    }
    return 0;
  }

  private static firstBoolean(row: Record<string, any>, keys: string[]): boolean {
    for (const key of keys) {
      const value = row[key];
      if (typeof value === 'boolean') return value;
      if (typeof value === 'number') return value !== 0;
      if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (['true', '1', 'yes', 'verified', 'approved'].includes(normalized)) {
          return true;
        }
      }
    }
    return false;
  }

  private static firstDate(row: Record<string, any>, keys: string[]): string | null {
    for (const key of keys) {
      const value = row[key];
      if (typeof value !== 'string') continue;
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) {
        return date.toISOString();
      }
    }
    return null;
  }

  private static getPartnerStatusTone(statusLabel: string): 'active' | 'warning' | 'inactive' {
    const normalized = statusLabel.trim().toLowerCase();
    if (
      normalized.includes('active') ||
      normalized.includes('approved') ||
      normalized.includes('verified')
    ) {
      return 'active';
    }
    if (
      normalized.includes('pending') ||
      normalized.includes('review') ||
      normalized.includes('hold')
    ) {
      return 'warning';
    }
    return 'inactive';
  }

  private static mapPartnerRow(row: Record<string, any>) {
    const title =
      UserController.firstString(row, [
        'partner_name',
        'business_name',
        'company_name',
        'shop_name',
        'name',
        'full_name',
      ]) || 'Unnamed Partner';

    const subtitle =
      UserController.firstString(row, [
        'profession_name',
        'service_name',
        'service_category',
        'category',
        'business_type',
        'profession',
      ]) || 'Partner';

    const city = UserController.firstString(row, ['city', 'district']);
    const locality = UserController.firstString(row, ['area', 'village']);
    const location = [locality, city].filter(Boolean).join(', ');
    const phone = UserController.firstString(row, [
      'phone',
      'mobile',
      'mobile_number',
      'contact_number',
    ]);
    const email = UserController.firstString(row, ['email']);
    const statusLabel =
      UserController.firstString(row, [
        'status',
        'partner_status',
        'account_status',
        'verification_status',
      ]) || 'Unknown';
    const revenueValue = UserController.firstNumber(row, [
      'total_revenue',
      'revenue',
      'lifetime_revenue',
      'gross_revenue',
    ]);
    const jobsValue = Math.round(
      UserController.firstNumber(row, [
        'jobs_completed',
        'completed_jobs',
        'total_jobs',
        'orders_count',
        'total_orders',
        'bookings_count',
      ]),
    );
    const ratingValue = UserController.firstNumber(row, [
      'rating',
      'avg_rating',
      'average_rating',
    ]);
    const isVerified =
      UserController.firstBoolean(row, ['is_verified', 'verified', 'kyc_verified']) ||
      statusLabel.toLowerCase().includes('verified');
    const lastActivity =
      UserController.firstDate(row, [
        'updated_at',
        'last_active_at',
        'last_order_at',
        'created_at',
      ]) || new Date(0).toISOString();

    const keyHighlights = [
      jobsValue > 0 ? `${jobsValue} jobs` : null,
      revenueValue > 0 ? `Rs ${revenueValue.toFixed(0)} revenue` : null,
      ratingValue > 0 ? `${ratingValue.toFixed(1)} rating` : null,
      location || null,
    ]
      .filter(Boolean)
      .slice(0, 3);

    const photoUrl = UserController.firstString(row, [
      'photo_url',
      'profile_photo_url',
      'profile_photo',
      'profile_image',
      'photo',
      'avatar',
      'avatar_url',
      'image_url',
    ]);

    return {
      id:
        UserController.firstString(row, ['id', 'partner_id']) ||
        title,
      title,
      subtitle,
      location,
      phone,
      email,
      photo_url: photoUrl,
      categoryLabel: subtitle,
      statusLabel,
      statusTone: UserController.getPartnerStatusTone(statusLabel),
      isVerified,
      revenueValue,
      jobsValue,
      ratingValue,
      lastActivity,
      keyHighlights,
      raw: row,
    };
  }

  static async transformPartnerWithSignedUrls(partner: any): Promise<any> {
    if (!partner || !partner.photo_url) return partner;

    const signedUrl = await UserController.signPartnerStorageUrl(partner.photo_url);
    if (!signedUrl) return partner;

    return {
      ...partner,
      photo_url: signedUrl,
    };
  }

  private static async mapPartnerToVerificationMember(
    row: Record<string, any>,
  ): Promise<any> {
    const mappedPartner = UserController.mapPartnerRow(row);
    const partnerWithPhoto = await UserController.transformPartnerWithSignedUrls(
      mappedPartner,
    );
    const partnerType =
      UserController.firstString(row, [
        'profession_name',
        'profession',
        'service_name',
        'partner_type',
        'registration_type',
        'user_type',
        'type',
      ]) || 'worker';
    const location =
      UserController.firstString(row, [
        'address_text',
        'village',
        'area',
        'address',
        'location',
      ]) || '';
    const status =
      UserController.firstString(row, [
        'account_status',
        'status',
        'partner_status',
        'verification_status',
      ]) || 'ACTIVE';
    const joinedDate =
      UserController.firstDate(row, ['created_at', 'joined_at', 'createdAt']) ||
      mappedPartner.lastActivity;
    const subscriptionEndDate = UserController.firstDate(row, [
      'subscription_end_date',
      'subscriptionEndDate',
      'subscription_ends_at',
      'subscriptionEndsAt',
      'subscription_expiry',
      'subscriptionExpiry',
      'subscription_expires',
      'subscriptionExpires',
      'plan_expires_at',
      'expires_at',
      'valid_until',
    ]);
    const partnerStats =
      row.partner_stats && typeof row.partner_stats === 'object'
        ? row.partner_stats
        : {};

    return {
      id: mappedPartner.id,
      name: mappedPartner.title,
      full_name: mappedPartner.title,
      phone: mappedPartner.phone || '',
      email: mappedPartner.email,
      work: partnerType.toLowerCase().includes('worker') ? 'worker' : partnerType,
      registration_type: 'worker',
      partner_type: partnerType,
      profession_id: UserController.getPartnerProfessionId(row),
      profession_name:
        UserController.firstString(row, [
          'profession_name',
          'profession',
          'service_name',
          'category',
          'work_type',
        ]) || partnerType,
      district: UserController.firstString(row, ['district', 'city']) || '',
      village: location,
      address_text: UserController.firstString(row, ['address_text']) || location,
      vibhag_name:
        UserController.firstString(row, [
          'vibhag_name',
          'vibhagName',
          'leader_vibhag',
          'leaderVibhag',
        ]) || location,
      address: UserController.firstString(row, ['address_text', 'address']) || '',
      gender:
        UserController.firstString(row, [
          'gender',
          'sex',
          'user_gender',
          'partner_gender',
        ]) || null,
      photo_url: partnerWithPhoto.photo_url,
      verified_at:
        UserController.firstDate(row, ['verified_at', 'updated_at', 'created_at']) ||
        new Date(0).toISOString(),
      created_at: joinedDate,
      joined_date: joinedDate,
      subscription_end_date: subscriptionEndDate,
      account_status: status,
      verification_status: 'approved',
      is_verified: true,
      revenueValue: mappedPartner.revenueValue,
      jobsValue: mappedPartner.jobsValue,
      ratingValue: mappedPartner.ratingValue,
      total_earnings: UserController.firstNumber(row, [
        'total_earnings',
        'total_earning',
        'earnings',
        'lifetime_earnings',
        'total_revenue',
      ]),
      total_jobs: UserController.firstNumber(row, [
        'total_jobs',
        'jobs_completed',
        'completed_jobs',
        'orders_count',
        'bookings_count',
      ]),
      completed_jobs: UserController.firstNumber(row, [
        'completed_jobs',
        'completed_job',
        'jobs_completed',
        'completed_orders',
      ]),
      cancelled_jobs: UserController.firstNumber(row, [
        'cancelled_jobs',
        'cancelled_job',
        'canceled_jobs',
        'jobs_cancelled',
      ]),
      rating: mappedPartner.ratingValue,
      source: 'partner',
      partner_stats: partnerStats,
      raw: row,
    };
  }

  private static async signPartnerStorageUrl(rawUrl: string | null): Promise<string | null> {
    if (!rawUrl) return null;

    console.log('🔄 Attempting to sign partner photo:', rawUrl);

    let storagePath: string | null = null;

    const publicMatch = rawUrl.match(/\/object\/(?:public|sign)\/(?:user-documents|partner-documents)\/(.+?)(\?|$)/);
    if (publicMatch) {
      storagePath = publicMatch[1];
    } else if (!rawUrl.startsWith('http')) {
      storagePath = rawUrl;
    }

    if (!storagePath) return rawUrl;

    const possibleBuckets = ['partner-documents', 'user-documents', 'partners', 'avatars', 'public'];
    let signedUrl: string | null = null;

    try {
      for (const bucket of possibleBuckets) {
        const { data, error } = await partnerSupabaseAdmin.storage
          .from(bucket)
          .createSignedUrl(storagePath, 3600 * 24 * 7);

        if (!error && data?.signedUrl) {
          signedUrl = data.signedUrl;
          console.log(`✅ Success in bucket: [${bucket}]`);
          break;
        } else if (error) {
          console.log(`ℹ️ Tried bucket [${bucket}]: ${error.message}`);
        }
      }

      if (!signedUrl) {
        const { data: mainData, error: mainError } = await supabaseAdmin.storage
          .from('user-documents')
          .createSignedUrl(storagePath, 3600 * 24 * 7);

        if (!mainError && mainData?.signedUrl) {
          signedUrl = mainData.signedUrl;
        }
      }

      if (!signedUrl) return rawUrl;
      return signedUrl;
    } catch {
      return rawUrl;
    }
  }

  private static partnerMatchesLeader(
    row: Record<string, any>,
    leader: { id?: string | null; auth_uid?: string | null; phone?: string | null; vibhag_id?: string | null },
  ): boolean {
    const leaderIdKeys = [
      'leader_id',
      'assigned_leader_id',
      'lead_id',
      'coordinator_id',
      'manager_id',
      'owner_id',
      'user_id',
    ];
    const authKeys = ['leader_auth_uid', 'assigned_leader_auth_uid', 'auth_uid'];
    const phoneKeys = ['leader_phone', 'assigned_leader_phone', 'contact_owner_phone'];
    const vibhagKeys = ['vibhag_id', 'leader_vibhag_id', 'assigned_vibhag_id'];

    const matchAny = (keys: string[], expected?: string | null) => {
      if (!expected) return false;
      const target = expected.trim().toLowerCase();
      return keys.some((key) => {
        const value = row[key];
        return value !== undefined && value !== null && String(value).trim().toLowerCase() === target;
      });
    };

    return (
      matchAny(leaderIdKeys, leader.id) ||
      matchAny(authKeys, leader.auth_uid) ||
      matchAny(phoneKeys, leader.phone) ||
      matchAny(vibhagKeys, leader.vibhag_id)
    );
  }

  private static partnerRowsContainLeaderKeys(rows: Record<string, any>[]): boolean {
    const knownKeys = new Set([
      'leader_id',
      'assigned_leader_id',
      'lead_id',
      'coordinator_id',
      'manager_id',
      'owner_id',
      'user_id',
      'leader_auth_uid',
      'assigned_leader_auth_uid',
      'auth_uid',
      'leader_phone',
      'assigned_leader_phone',
      'contact_owner_phone',
      'vibhag_id',
      'leader_vibhag_id',
      'assigned_vibhag_id',
    ]);

    return rows.some((row) => Object.keys(row).some((key) => knownKeys.has(key)));
  }

  private static async getLeaderContext(leaderId: string) {
    const { data: leader, error: leaderError } = await supabaseAdmin
      .from('users')
      .select(`
        id,
        auth_uid,
        phone,
        full_name,
        vibhag_id,
        registration_type,
        vibhags!users_vibhag_id_fkey(vibhag_name)
      `)
      .eq('id', leaderId)
      .single();

    if (leaderError || !leader) {
      return { leader: null, error: leaderError };
    }

    return { leader, error: null };
  }

  private static async getVisiblePartnerRowsForLeader(leader: any): Promise<{
    rows: Record<string, any>[];
    hasLeaderKeys: boolean;
    error: any;
  }> {
    const { data: partnerRows, error } = await partnerSupabaseAdmin
      .schema(UserController.partnerSchema)
      .from(UserController.partnerTable)
      .select('*');

    const rows = ((partnerRows as Record<string, any>[] | null) || []).map(
      (row) => ({ ...row }),
    );
    const statsRows = await UserController.getPartnerStatsRows();
    const professionNameById = await UserController.getProfessionNameById();
    const rowsWithStats = UserController.mergePartnerStatsIntoRows(rows, statsRows);
    const rowsWithDetails = UserController.mergeProfessionsIntoRows(
      rowsWithStats,
      professionNameById,
    );

    const hasLeaderKeys = UserController.partnerRowsContainLeaderKeys(rowsWithDetails);
    const filteredRows = hasLeaderKeys
      ? rowsWithDetails.filter((row) =>
          UserController.partnerMatchesLeader(row, {
            id: leader.id,
            auth_uid: leader.auth_uid,
            phone: leader.phone,
            vibhag_id: leader.vibhag_id,
          }),
        )
      : rowsWithDetails;

    return {
      rows: filteredRows,
      hasLeaderKeys,
      error,
    };
  }

  private static getPartnerIdentityValues(row: Record<string, any>): string[] {
    const values = new Set<string>();
    const candidateKeys = [
      'id',
      'partner_id',
      'user_id',
      'auth_uid',
      'phone',
      'mobile',
      'email',
    ];

    for (const key of candidateKeys) {
      const value = row[key];
      if (value === null || value === undefined) continue;
      const text = String(value).trim().toLowerCase();
      if (text) values.add(text);
    }

    return Array.from(values);
  }

  private static partnerStatsMatchesPartner(
    statsRow: Record<string, any>,
    partnerIdentityValues: string[],
  ): boolean {
    const relationKeys = [
      'partner_id',
      'partnerId',
      'user_id',
      'userId',
      'worker_id',
      'workerId',
      'provider_id',
      'service_partner_id',
      'auth_uid',
      'phone',
      'mobile',
      'email',
    ];

    for (const key of relationKeys) {
      const value = statsRow[key];
      if (value === null || value === undefined) continue;
      const text = String(value).trim().toLowerCase();
      if (text && partnerIdentityValues.includes(text)) {
        return true;
      }
    }

    return false;
  }

  private static async getPartnerStatsRows(): Promise<Record<string, any>[]> {
    const { data, error } = await partnerSupabaseAdmin
      .schema(UserController.partnerSchema)
      .from(UserController.partnerStatsCacheTable)
      .select('*');

    if (error) {
      console.warn(
        `⚠️ Failed to fetch ${UserController.partnerStatsCacheTable}: ${error.message}`,
      );
      return [];
    }

    return ((data as Record<string, any>[] | null) || []).map((row) => ({ ...row }));
  }

  private static mergePartnerStatsIntoRows(
    rows: Record<string, any>[],
    statsRows: Record<string, any>[],
  ): Record<string, any>[] {
    if (statsRows.length === 0) return rows;

    return rows.map((row) => {
      const partnerIdentityValues = UserController.getPartnerIdentityValues(row);
      const stats = statsRows.find((statsRow) =>
        UserController.partnerStatsMatchesPartner(statsRow, partnerIdentityValues),
      );

      if (!stats) return row;

      return {
        ...stats,
        ...row,
        partner_stats: stats,
      };
    });
  }

  private static getPartnerProfessionId(row: Record<string, any>): string | null {
    return UserController.firstString(row, [
      'profession_id',
      'professionId',
      'profession_type_id',
      'professionTypeId',
      'partner_type_id',
      'partnerTypeId',
      'service_id',
      'serviceId',
      'category_id',
      'categoryId',
      'work_type_id',
      'workTypeId',
    ]);
  }

  private static getProfessionName(row: Record<string, any>): string | null {
    return UserController.firstString(row, [
      'profession_name',
      'professionName',
      'name',
      'title',
      'service_name',
      'serviceName',
      'category_name',
      'categoryName',
      'type_name',
      'typeName',
    ]);
  }

  private static async getProfessionNameById(): Promise<Map<string, string>> {
    const { data, error } = await partnerSupabaseAdmin
      .schema(UserController.partnerSchema)
      .from(UserController.professionsTable)
      .select('*');

    if (error) {
      console.warn(
        `⚠️ Failed to fetch ${UserController.professionsTable}: ${error.message}`,
      );
      return new Map();
    }

    const names = new Map<string, string>();
    for (const profession of (data as Record<string, any>[] | null) || []) {
      const id = UserController.firstString(profession, [
        'id',
        'profession_id',
        'professionId',
      ]);
      const name = UserController.getProfessionName(profession);
      if (id && name) {
        names.set(id.trim().toLowerCase(), name);
      }
    }

    return names;
  }

  private static mergeProfessionsIntoRows(
    rows: Record<string, any>[],
    professionNameById: Map<string, string>,
  ): Record<string, any>[] {
    if (professionNameById.size === 0) return rows;

    return rows.map((row) => {
      const professionId = UserController.getPartnerProfessionId(row);
      if (!professionId) return row;

      const professionName = professionNameById.get(
        professionId.trim().toLowerCase(),
      );
      if (!professionName) return row;

      return {
        ...row,
        profession_id: professionId,
        profession_name: professionName,
      };
    });
  }

  private static findPartnerRowById(
    rows: Record<string, any>[],
    partnerId: string,
  ): Record<string, any> | null {
    const target = partnerId.trim().toLowerCase();

    for (const row of rows) {
      const mappedId = (
        UserController.firstString(row, ['id', 'partner_id']) || ''
      ).trim().toLowerCase();
      if (mappedId && mappedId === target) {
        return row;
      }

      const identityValues = UserController.getPartnerIdentityValues(row);
      if (identityValues.includes(target)) {
        return row;
      }
    }

    return null;
  }

  private static getPartnerJobStatusTone(statusLabel: string): 'active' | 'warning' | 'inactive' {
    const normalized = statusLabel.trim().toLowerCase();
    if (
      normalized.includes('completed') ||
      normalized.includes('done') ||
      normalized.includes('success') ||
      normalized.includes('closed')
    ) {
      return 'active';
    }
    if (
      normalized.includes('pending') ||
      normalized.includes('progress') ||
      normalized.includes('assigned') ||
      normalized.includes('open')
    ) {
      return 'warning';
    }
    return 'inactive';
  }

  private static mapPartnerJobRow(row: Record<string, any>) {
    const title =
      UserController.firstString(row, [
        'job_title',
        'title',
        'service_name',
        'work_name',
        'name',
      ]) || 'Job';
    const statusLabel =
      UserController.firstString(row, [
        'status',
        'job_status',
        'work_status',
        'booking_status',
      ]) || 'Unknown';
    const customerName = UserController.firstString(row, [
      'customer_name',
      'client_name',
      'name',
      'full_name',
    ]);
    const phone = UserController.firstString(row, [
      'customer_phone',
      'client_phone',
      'phone',
      'mobile',
    ]);
    const locality = UserController.firstString(row, [
      'address',
      'location',
      'area',
      'village',
    ]);
    const district = UserController.firstString(row, ['city', 'district']);
    const amountValue = UserController.firstNumber(row, [
      'amount',
      'price',
      'total_amount',
      'final_amount',
      'job_amount',
    ]);
    const createdAt =
      UserController.firstDate(row, ['created_at', 'booked_at', 'assigned_at']) ||
      new Date(0).toISOString();
    const completedAt = UserController.firstDate(row, [
      'completed_at',
      'closed_at',
      'updated_at',
    ]);
    const jobPhotoUrl = UserController.firstString(row, [
      'job_photo',
      'job_photo_url',
      'completion_photo',
      'photo_url',
      'photo',
      'image_url',
    ]);
    const reviewRating = UserController.firstNumber(row, [
      'job_rating',
      'rating',
      'review_rating',
    ]);
    const reviewText = UserController.firstString(row, [
      'job_review',
      'review',
      'review_text',
      'customer_review',
      'feedback',
    ]);
    const location = [locality, district].filter(Boolean).join(', ');
    const normalizedStatus = statusLabel.trim().toLowerCase();
    const isCompleted =
      normalizedStatus.includes('completed') ||
      normalizedStatus.includes('done') ||
      normalizedStatus.includes('closed');

    return {
      id: UserController.firstString(row, ['id', 'job_id', 'booking_id', 'order_id']) || title,
      title,
      statusLabel,
      statusTone: UserController.getPartnerJobStatusTone(statusLabel),
      customerName,
      phone,
      location,
      amountValue,
      description:
        UserController.firstString(row, [
          'description',
          'job_description',
          'service_description',
          'notes',
          'remark',
        ]) || '',
      createdAt,
      completedAt,
      jobPhotoUrl,
      jobReview: reviewText
        ? {
            text: reviewText,
            rating: reviewRating > 0 ? reviewRating : null,
          }
        : null,
      isCompleted,
      raw: row,
    };
  }

  private static async transformPartnerJobWithSignedUrls(job: any): Promise<any> {
    if (!job || !job.jobPhotoUrl) return job;

    const signedJobPhoto = await UserController.signPartnerStorageUrl(job.jobPhotoUrl);
    if (!signedJobPhoto) return job;

    return {
      ...job,
      jobPhotoUrl: signedJobPhoto,
    };
  }

  private static rowMatchesPartnerJob(
    row: Record<string, any>,
    partnerIdentityValues: string[],
  ): boolean {
    const relationKeys = [
      'partner_id',
      'assigned_partner_id',
      'service_partner_id',
      'provider_id',
      'vendor_id',
      'worker_id',
      'partner_user_id',
      'partner_auth_uid',
      'partner_phone',
    ];

    for (const key of relationKeys) {
      const value = row[key];
      if (value === null || value === undefined) continue;
      const text = String(value).trim().toLowerCase();
      if (text && partnerIdentityValues.includes(text)) {
        return true;
      }
    }

    return false;
  }

  private static async getPartnerJobsForLeader(leaderId: string, partnerId: string) {
    const { leader, error: leaderError } = await UserController.getLeaderContext(leaderId);
    if (leaderError || !leader) {
      return { error: leaderError || new Error('Leader not found') };
    }

    const {
      rows: visiblePartnerRows,
      error: partnerRowsError,
    } = await UserController.getVisiblePartnerRowsForLeader(leader);
    if (partnerRowsError) {
      return { error: partnerRowsError };
    }
    const partnerRow = UserController.findPartnerRowById(visiblePartnerRows, partnerId);

    if (!partnerRow) {
      return { error: new Error('Partner not found') };
    }

    const { data: jobsRows, error: jobsError } = await partnerSupabaseAdmin
      .schema(UserController.partnerSchema)
      .from(UserController.partnerJobsTable)
      .select('*')
      .limit(500);

    if (jobsError) {
      return { error: jobsError };
    }

    const partnerIdentityValues = UserController.getPartnerIdentityValues(partnerRow);
    const jobs = await Promise.all(
      (((jobsRows as Record<string, any>[] | null) || []) as Record<string, any>[])
        .filter((row) => UserController.rowMatchesPartnerJob(row, partnerIdentityValues))
        .map(async (row) =>
          UserController.transformPartnerJobWithSignedUrls(
            UserController.mapPartnerJobRow({ ...row }),
          ),
        ),
    );

    jobs.sort((a: any, b: any) => {
      const left = new Date(b.completedAt || b.createdAt).getTime();
      const right = new Date(a.completedAt || a.createdAt).getTime();
      return left - right;
    });

    return {
      error: null,
      partner: UserController.mapPartnerRow(partnerRow),
      jobs,
    };
  }

  static async updateDocuments(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const userId = authReq.user.userId;

      console.log('═══════════════════════════════════');
      console.log('📄 UPDATE DOCUMENTS');
      console.log('User ID:', userId);
      console.log('Body:', req.body);
      console.log('═══════════════════════════════════');

      // Extract document URLs (support both naming conventions)
      const photoUrl = req.body.photo_url || req.body.photoUrl;
      const aadhaarUrl = req.body.aadhaar_url || req.body.aadhaarUrl;
      const panUrl = req.body.pan_url || req.body.panUrl;
      const agreementAccepted = req.body.agreement_accepted ?? req.body.agreementAccepted;

      // Build update object
      const updateData: any = {
        updated_at: new Date().toISOString(),
      };

      if (photoUrl) {
        updateData.photo_url = photoUrl;
      }

      if (aadhaarUrl) {
        updateData.aadhaar_url = aadhaarUrl;
      }

      if (panUrl) {
        updateData.pan_url = panUrl;
      }

      if (agreementAccepted !== undefined) {
        updateData.agreement_accepted = agreementAccepted;
        if (agreementAccepted) {
          updateData.agreement_accepted_at = new Date().toISOString();
        }
      }

      console.log('📝 Update data:', updateData);

      // Update user in database
      const { data: updatedUser, error } = await supabaseAdmin
        .from('users')
        .update(updateData)
        .eq('id', userId)
        .is('deleted_at', null)
        .select()
        .single();

      if (error) {
        console.error('❌ Database error:', error);
        ApiResponse.error(res, `Failed to update documents: ${error.message}`, 500);
        return;
      }

      if (!updatedUser) {
        console.error('❌ User not found');
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      console.log('✅ Documents updated successfully');

      // Transform user data with signed URLs
      const transformedUser = await UserController.transformUserWithSignedUrls(updatedUser);

      ApiResponse.success(res, transformedUser, 'Documents updated successfully');
    } catch (error: any) {
      console.error('❌ Update documents error:', error);
      ApiResponse.error(res, `Failed to update documents: ${error.message}`, 500);
    }
  }

// PATCH /api/v1/user/resubmit-verification
static resubmitVerification = async (req: Request, res: Response): Promise<void> => {
  try {
    const authReq = req as AuthRequest;

    if (!authReq.user) {
      ApiResponse.error(res, 'Unauthorized', 401);
      return;
    }

    const userId = authReq.user.userId;

    // Only allow resubmission if currently rejected
    const { data: currentUser, error: fetchError } = await supabase
      .from('users')
      .select('verification_status')
      .eq('id', userId)
      .single();

    if (fetchError || !currentUser) {
      ApiResponse.error(res, 'User not found', 404);
      return;
    }

    if (currentUser.verification_status !== 'rejected') {
      ApiResponse.error(
        res,
        `Cannot resubmit. Current status is '${currentUser.verification_status}'. Only rejected accounts can resubmit.`,
        400
      );
      return;
    }

    const {
      full_name, phone, address, dob, gender,
      aadhaar_url, pan_url, photo_url,
    } = req.body;

    const updateData: Record<string, any> = {
      verification_status: 'pending',    // ← reset rejected → pending
      verification_notes: null,          // ← clear old rejection reason (stored here)
      is_verified: false,                // ← ensure not verified
      verified_by: null,                 // ← clear previous verifier
      verified_at: null,                 // ← clear previous verify timestamp
      updated_at: new Date().toISOString(),
    };

    if (full_name)   updateData.full_name   = full_name;
    if (phone)       updateData.phone       = phone;
    if (address)     updateData.address     = address;
    if (dob)         updateData.dob         = dob;
    if (gender)      updateData.gender      = gender;
    if (aadhaar_url) updateData.aadhaar_url = aadhaar_url;
    if (pan_url)     updateData.pan_url     = pan_url;
    if (photo_url)   updateData.photo_url   = photo_url;

    const { data: updatedUser, error: updateError } = await supabaseAdmin
      .from('users')
      .update(updateData)
      .eq('id', userId)
      .select()
      .single();

    if (updateError) {
      console.error('resubmitVerification DB error:', updateError);
      ApiResponse.error(res, updateError.message, 500);
      return;
    }

    ApiResponse.success(res, updatedUser, 'Verification resubmitted successfully. Pending review.');
  } catch (error: any) {
    console.error('resubmitVerification error:', error);
    ApiResponse.error(res, error.message, 500);
  }
};
  
  // ========================================
  // PROFILE ROUTES
  // ========================================

  static async getProfile(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      console.log('═══════════════════════════════════');
      console.log('📥 GET PROFILE REQUEST');
      console.log('Auth user:', authReq.user);
      console.log('═══════════════════════════════════');

      if (!authReq.user) {
        console.error('❌ No user in request');
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const requestedUserId = (req.query.user_id || req.query.userId) as string | undefined;
      const authenticatedUserId = authReq.user.userId;
      const targetUserId = requestedUserId || authenticatedUserId;

      console.log('🔍 Target user ID:', targetUserId);

      // Authorization check for cross-user access
      if (requestedUserId && requestedUserId !== authenticatedUserId) {
        const { data: authUser, error: authError } = await supabaseAdmin
          .from('users')
          .select('id, auth_uid, phone, registration_type, vibhag_id')
          .eq('id', authenticatedUserId)
          .single();

        if (authError || !authUser) {
          console.error('❌ Auth user lookup failed:', authError);
          ApiResponse.error(res, 'Unauthorized', 401);
          return;
        }

        const { data: targetUser, error: targetError } = await supabaseAdmin
          .from('users')
          .select('vibhag_id, registration_type')
          .eq('id', targetUserId)
          .single();

        if (targetError || !targetUser) {
          console.error('❌ Target user lookup failed:', targetError);

          if (
            ['leader', 'groupLeaderAssistant', 'miniClusterHead'].includes(
              authUser.registration_type,
            )
          ) {
            const {
              rows: visiblePartnerRows,
              error: partnerRowsError,
            } = await UserController.getVisiblePartnerRowsForLeader(authUser);

            if (!partnerRowsError) {
              const partnerRow = UserController.findPartnerRowById(
                visiblePartnerRows,
                targetUserId,
              );

              if (partnerRow) {
                const partnerProfile =
                  await UserController.mapPartnerToVerificationMember(partnerRow);
                ApiResponse.success(
                  res,
                  partnerProfile,
                  'Partner profile fetched successfully',
                );
                return;
              }
            } else {
              console.error('❌ Partner lookup failed:', partnerRowsError);
            }
          }

          ApiResponse.error(res, 'User not found', 404);
          return;
        }

        const isLeader = authUser.registration_type === 'leader';
        const sameVibhag = authUser.vibhag_id && authUser.vibhag_id === targetUser.vibhag_id;

        if (!isLeader && !sameVibhag) {
          console.error('❌ Unauthorized: Different vibhag');
          ApiResponse.error(res, 'Unauthorized: Can only view profiles in your group', 403);
          return;
        }

        if (isLeader && targetUser.vibhag_id !== authUser.vibhag_id) {
          console.error('❌ Unauthorized: Leader different vibhag');
          ApiResponse.error(res, 'Unauthorized: Can only view members in your vibhag', 403);
          return;
        }
      }

      console.log('🔍 Fetching user from database...');
      const { data: user, error } = await supabaseAdmin
        .from('users')
        .select('*')
        .eq('id', targetUserId)
        .is('deleted_at', null)
        .single();

      if (error) {
        console.error('❌ Database error:', error);
        ApiResponse.error(res, `Database error: ${error.message}`, 500);
        return;
      }

      if (!user) {
        console.error('❌ User not found');
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      console.log('✅ User found:', user.full_name);

      // ✅ Vibhag data
      let vibhagData = null;
      if (user.vibhag_id) {
        console.log('🔍 Fetching vibhag data...');
        const { data: vibhag } = await supabaseAdmin
          .from('vibhags')
          .select('id, vibhag_name, district')
          .eq('id', user.vibhag_id)
          .single();

        vibhagData = vibhag;
        console.log('✅ Vibhag data loaded');
      }

      // ✅ Leader data
      let leaderData = null;
      if (user.leader_id) {
        console.log('🔍 Fetching leader data...');
        const { data: leader } = await supabaseAdmin
          .from('users')
          .select('id, full_name, phone, photo_url')
          .eq('id', user.leader_id)
          .single();

        leaderData = leader;
        console.log('✅ Leader data loaded');
      }

      // ✅ Transform user data with signed URLs (with error handling)
      console.log('🔄 Transforming user data...');
      let profileData;
      try {
        profileData = await UserController.transformUserWithSignedUrls(user);
        console.log('✅ User data transformed');
      } catch (transformError: any) {
        console.error('⚠️ Transform error (non-fatal):', transformError.message);
        // Fallback to basic user data if transform fails
        profileData = { ...user };
      }

      // Add vibhag info
      if (vibhagData) {
        profileData.vibhag_name = vibhagData.vibhag_name;
        profileData.vibhag_district = vibhagData.district;
      }

      // Add leader info
      if (leaderData) {
        profileData.leader_name = leaderData.full_name;
        profileData.leader_phone = leaderData.phone;

        try {
          const leaderPhotoPath = UserController.extractStoragePath(leaderData.photo_url);
          const leaderPhotoUrl = await UserController.getSignedUrl(leaderPhotoPath);
          profileData.leader_photo_url = leaderPhotoUrl;
          profileData.leaderPhotoUrl = leaderPhotoUrl;
        } catch (photoError: any) {
          console.error('⚠️ Leader photo URL error (non-fatal):', photoError.message);
          profileData.leader_photo_url = leaderData.photo_url;
          profileData.leaderPhotoUrl = leaderData.photo_url;
        }
      }

      console.log('✅ Profile fetch successful');
      ApiResponse.success(res, profileData, 'Profile fetched successfully');
    } catch (error: any) {
      console.error('❌ Profile fetch error:', error);
      console.error('Error stack:', error.stack);
      ApiResponse.error(res, `Failed to fetch profile: ${error.message}`, 500);
    }
  }

  static async updateProfile(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const {
        full_name,
        fullName,
        address,
        district,
        village,
        email,
        dob,
        date_of_birth,
        gender,
        photo_url,
        photoUrl,
      } = req.body;

      const updateData: any = { updated_at: new Date().toISOString() };

      // Handle both camelCase and snake_case field names
      if (full_name || fullName) {
        updateData.full_name = full_name || fullName;
      }
      if (address !== undefined) {
        updateData.address = address;
      }
      if (district !== undefined) {
        updateData.district = district;
      }
      if (village !== undefined) {
        updateData.village = village;
      }
      if (email !== undefined) {
        updateData.email = email;
      }
      if (dob || date_of_birth) {
        updateData.dob = dob || date_of_birth;
      }
      if (gender !== undefined) {
        updateData.gender = gender;
      }
      if (photo_url || photoUrl) {
        updateData.photo_url = photo_url || photoUrl;
      }

      const { data: updatedUser, error } = await supabaseAdmin
        .from('users')
        .update(updateData)
        .eq('id', authReq.user.userId)
        .select()
        .single();

      if (error) {
        console.error('Database update error:', error);
        ApiResponse.error(res, `Failed to update profile: ${error.message}`, 500);
        return;
      }

      if (!updatedUser) {
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      const profileData = await UserController.transformUserWithSignedUrls(updatedUser);

      ApiResponse.success(res, profileData, 'Profile updated successfully');
    } catch (error: any) {
      console.error('Profile update error:', error);
      ApiResponse.error(res, `Failed to update profile: ${error.message}`, 500);
    }
  }

  static async updateProfilePhoto(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { photo_url, photoUrl } = req.body;
      const imageUrl = photo_url || photoUrl;

      if (!imageUrl) {
        ApiResponse.error(res, 'Photo URL is required', 400);
        return;
      }

      const { data: updatedUser, error } = await supabaseAdmin
        .from('users')
        .update({
          photo_url: imageUrl,
          updated_at: new Date().toISOString(),
        })
        .eq('id', authReq.user.userId)
        .select()
        .single();

      if (error) {
        console.error('Update photo error:', error);
        throw error;
      }

      const photoPath = UserController.extractStoragePath(updatedUser.photo_url);
      const photoSignedUrl = await UserController.getSignedUrl(photoPath);

      const profileData = {
        user_id: updatedUser.id,
        photo_url: photoSignedUrl,
        full_name: updatedUser.full_name,
        registration_type: updatedUser.registration_type,
      };

      ApiResponse.success(res, profileData, 'Profile photo updated successfully');
    } catch (error: any) {
      console.error('Profile photo update error:', error);
      ApiResponse.error(res, `Failed to update profile photo: ${error.message}`, 500);
    }
  }

  static async changePin(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { current_pin, new_pin } = req.body;

      const { data: user, error: fetchError } = await supabaseAdmin
        .from('users')
        .select('pin_hash')
        .eq('id', authReq.user.userId)
        .single();

      if (fetchError || !user) {
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      if (user.pin_hash !== current_pin) {
        ApiResponse.error(res, 'Current PIN is incorrect', 401);
        return;
      }

      const { error: updateError } = await supabaseAdmin
        .from('users')
        .update({
          pin_hash: new_pin,
          updated_at: new Date().toISOString(),
        })
        .eq('id', authReq.user.userId);

      if (updateError) throw updateError;

      ApiResponse.success(res, null, 'PIN changed successfully');
    } catch (error: any) {
      console.error('PIN change error:', error);
      ApiResponse.error(res, `Failed to change PIN: ${error.message}`, 500);
    }
  }

  static async deleteAccount(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { error } = await supabaseAdmin
        .from('users')
        .update({
          deleted_at: new Date().toISOString(),
          is_active: false,
          refresh_token: null,
          refresh_token_expires_at: null,
        })
        .eq('id', authReq.user.userId);

      if (error) throw error;

      ApiResponse.success(res, null, 'Account deleted successfully');
    } catch (error: any) {
      console.error('Account deletion error:', error);
      ApiResponse.error(res, `Failed to delete account: ${error.message}`, 500);
    }
  }

  // ========================================
  // GROUP/VIBHAG ROUTES (NEW) 🆕
  // ========================================

  /**
   * Get user's organization directory
   * GET /api/v1/user/directory
   */
  static async getDirectory(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      // 1. Get current user's org unit and info
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('id, organizational_unit_id, hierarchy_level, vibhag_id, registration_type, district, mini_cluster')
        .eq('id', authReq.user.userId)
        .single();

      if (userError || !user) {
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      // If user has an org unit, fetch its hierarchy
      if (user.organizational_unit_id) {
        // Fetch descendant org units
        const { data: units, error: unitsError } = await supabase
          .rpc('get_descendant_org_units', { parent_unit_id: user.organizational_unit_id });

        // Fetch users in those units
        const { data: users, error: usersError } = await supabase
          .rpc('get_users_in_org_hierarchy', { parent_unit_id: user.organizational_unit_id });

        if (unitsError) console.error('Error fetching org units:', unitsError);
        if (usersError) console.error('Error fetching org users:', usersError);

        // Also get the current unit itself
        const { data: currentUnit } = await supabase
          .from('organizational_units')
          .select('*')
          .eq('id', user.organizational_unit_id)
          .single();

        let allUnits = currentUnit ? [currentUnit, ...(units || [])] : (units || []);

        if (user.registration_type === 'miniClusterHead' && user.district) {
          const { data: districtUnits } = await supabase
            .from('organizational_units')
            .select('*')
            .eq('district', user.district)
            .eq('unit_type', 'vibhag')
            .eq('is_active', true)
            .is('deleted_at', null);

          if (districtUnits) {
            for (const du of districtUnits) {
              if (!allUnits.some((u: any) => u.id === du.id)) {
                allUnits.push(du);
              }
            }
          }
        }
        
        // 🔍 Enrich Units: RPC might miss key fields like head_user_id or district
        const missingFields = allUnits.some((u: any) => u.head_user_id === undefined || !u.district);
        if (missingFields && allUnits.length > 0) {
          const unitIds = allUnits.map((u: any) => u.id);
          const { data: enrichedUnits } = await supabase
            .from('organizational_units')
            .select('id, head_user_id, district, mini_cluster, cluster, zone, division, state, parent_id, unit_code, unit_name, unit_type, hierarchy_level, hierarchy_path')
            .in('id', unitIds);
            
          if (enrichedUnits) {
            for (const unit of allUnits) {
              const eu = enrichedUnits.find((u: any) => u.id === unit.id);
              if (eu) {
                Object.assign(unit, eu);
              }
            }
          }
        }

        const allUnitIds = allUnits.map((unit: any) => unit.id);
        
        const unitHeadIds = allUnits
          .filter((unit: any) => unit.head_user_id)
          .map((unit: any) => unit.head_user_id);

        let orgUsers: any[] = [];
        if (allUnitIds.length > 0 || unitHeadIds.length > 0) {
          let extraUsersQuery = supabase
            .from('users')
            .select('id, full_name, registration_type, hierarchy_level, organizational_unit_id, vibhag_id, photo_url')
            .is('deleted_at', null);
          
          if (allUnitIds.length > 0 && unitHeadIds.length > 0) {
             extraUsersQuery = extraUsersQuery.or(`organizational_unit_id.in.(${allUnitIds.join(',')}),vibhag_id.in.(${allUnitIds.join(',')}),id.in.(${unitHeadIds.join(',')})`);
          } else if (allUnitIds.length > 0) {
             extraUsersQuery = extraUsersQuery.or(`organizational_unit_id.in.(${allUnitIds.join(',')}),vibhag_id.in.(${allUnitIds.join(',')})`);
          } else {
             extraUsersQuery = extraUsersQuery.in('id', unitHeadIds);
          }

          const { data: extraUsers, error: extraUsersError } = await extraUsersQuery;

          if (extraUsersError) {
            console.error('Error fetching org users:', extraUsersError);
          } else {
            orgUsers = extraUsers || [];
          }
        }

        // Also get user's own profile in this directory if not included
        const allUsers = [...(users || [])];

        for (const extraUser of orgUsers) {
          const existingUser = allUsers.find((u: any) => u.id === extraUser.id);
          const matchedUnit = allUnits.find((unit: any) => unit.id === extraUser.organizational_unit_id || unit.id === extraUser.vibhag_id);
          
          if (existingUser) {
            // Update existing user with vibhag_id if missing
            existingUser.vibhag_id = existingUser.vibhag_id ?? extraUser.vibhag_id;
            existingUser.organizational_unit_id = existingUser.organizational_unit_id ?? extraUser.organizational_unit_id ?? extraUser.vibhag_id;
            if (matchedUnit) existingUser.unit_name = matchedUnit.unit_name;
            continue;
          }

          allUsers.push({
            ...extraUser,
            organizational_unit_id: extraUser.organizational_unit_id ?? extraUser.vibhag_id,
            unit_name: matchedUnit?.unit_name,
          });
        }

        const isUserIncluded = allUsers.some((u: any) => u.id === user.id);
        
        // ✅ Broaden for MCH: Include all leaders in their district
        if (user.registration_type === 'miniClusterHead' && user.district) {
          const { data: districtLeaders } = await supabase
            .from('users')
            .select('id, full_name, registration_type, hierarchy_level, organizational_unit_id, vibhag_id, photo_url')
            .eq('registration_type', 'leader')
            .eq('district', user.district)
            .is('deleted_at', null);

          if (districtLeaders) {
            for (const dl of districtLeaders) {
              if (!allUsers.some((u: any) => u.id === dl.id)) {
                allUsers.push({
                  ...dl,
                  organizational_unit_id: dl.organizational_unit_id ?? dl.vibhag_id
                });
              }
            }
          }
        }
        
        if (!isUserIncluded) {
          const { data: me } = await supabase
            .from('users')
            .select('id, full_name, registration_type, hierarchy_level, organizational_unit_id')
            .eq('id', user.id)
            .single();
            
          if (me) {
            allUsers.unshift({
               ...me, 
               unit_name: currentUnit?.unit_name 
            });
          }
        }

        ApiResponse.success(res, {
          units: allUnits,
          users: allUsers
        }, 'Directory fetched successfully');
        return;
      } 
      
      // Fallback for users without an organizational_unit_id (like basic sabhasadh or leaders tracking specific vibhags)
      if (user.vibhag_id) {
        const { data: vibhagUsers, error: vibhagError } = await supabase
          .from('users')
          .select('id, full_name, registration_type, hierarchy_level, vibhag_id')
          .eq('vibhag_id', user.vibhag_id)
          .is('deleted_at', null)
          .order('hierarchy_level', { ascending: false });
          
        if (vibhagError) {
          throw vibhagError;
        }
        
        const { data: currentVibhag } = await supabase
          .from('vibhags')
          .select('id, vibhag_name')
          .eq('id', user.vibhag_id)
          .single();

        const unitList = currentVibhag ? [{
          id: currentVibhag.id,
          unit_name: currentVibhag.vibhag_name,
          unit_type: 'vibhag',
          hierarchy_level: 0
        }] : [];
        
        const userList = (vibhagUsers || []).map(u => ({
          ...u,
          organizational_unit_id: u.vibhag_id,
          unit_name: currentVibhag?.vibhag_name
        }));

        ApiResponse.success(res, {
          units: unitList,
          users: userList
        }, 'Directory fetched successfully from Vibhag');
        return;
      }
      
      // If neither, return empty
      ApiResponse.success(res, { units: [], users: [] }, 'No directory available');
      
    } catch (error: any) {
      console.error('Directory fetch error:', error);
      ApiResponse.error(res, `Failed to fetch directory: ${error.message}`, 500);
    }
  }

  // ========================================

  /**
   * Get user's group information
   * GET /api/v1/user/my-group
   */
  static async getMyGroup(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const userId = authReq.user.userId;

      // Get user with vibhag info
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('id, vibhag_id, leader_id')
        .eq('id', userId)
        .is('deleted_at', null)
        .single();

      if (userError || !user) {
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      if (!user.vibhag_id) {
        ApiResponse.error(res, 'No group assigned', 404);
        return;
      }

      // Get vibhag details
      const { data: vibhag, error: vibhagError } = await supabase
        .from('vibhags')
        .select('id, vibhag_name, description, created_at')
        .eq('id', user.vibhag_id)
        .single();

      if (vibhagError || !vibhag) {
        ApiResponse.error(res, 'Group not found', 404);
        return;
      }

      // Get member count
      const { count: memberCount } = await supabase
        .from('users')
        .select('*', { count: 'exact', head: true })
        .eq('vibhag_id', user.vibhag_id)
        .eq('is_verified', true)
        .is('deleted_at', null);

      // Get leader info
      let leaderData = {
        id: null,
        name: 'Group Leader',
        phone: '',
        photo_url: null,
      };

      if (user.leader_id) {
        const { data: leader } = await supabase
          .from('users')
          .select('id, full_name, phone, photo_url')
          .eq('id', user.leader_id)
          .single();

        if (leader) {
          const leaderPhotoPath = UserController.extractStoragePath(leader.photo_url);
          const leaderPhotoUrl = await UserController.getSignedUrl(leaderPhotoPath);

          leaderData = {
            id: leader.id,
            name: leader.full_name || 'Group Leader',
            phone: leader.phone || '',
            photo_url: leaderPhotoUrl,
          };
        }
      }

      const groupData = {
        id: vibhag.id,
        group_name: vibhag.vibhag_name || 'My Group',
        groupName: vibhag.vibhag_name || 'My Group',
        description: vibhag.description,
        group_leader: leaderData.name,
        groupLeader: leaderData.name,
        leader_id: leaderData.id,
        leaderId: leaderData.id,
        leader_phone: leaderData.phone,
        leaderPhone: leaderData.phone,
        leader_photo_url: leaderData.photo_url,
        leaderPhotoUrl: leaderData.photo_url,
        total_members: memberCount || 0,
        totalMembers: memberCount || 0,
        max_members: 200,
        maxMembers: 200,
        established: vibhag.created_at,
        created_at: vibhag.created_at,
        createdAt: vibhag.created_at,
      };

      ApiResponse.success(res, groupData, 'Group information fetched successfully');
    } catch (error: any) {
      console.error('Get my group error:', error);
      ApiResponse.error(res, `Failed to fetch group information: ${error.message}`, 500);
    }
  }

  /**
   * Get members in user's vibhag
   * GET /api/v1/user/vibhag-members?vibhag_id=xxx
   */
  static async getVibhagMembers(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const userId = authReq.user.userId;
      const { vibhag_id } = req.query;

      // If no vibhag_id provided, get user's vibhag
      let targetVibhagId = vibhag_id as string;

      if (!targetVibhagId) {
        const { data: user, error: userError } = await supabase
          .from('users')
          .select('vibhag_id')
          .eq('id', userId)
          .single();

        if (userError || !user || !user.vibhag_id) {
          ApiResponse.error(res, 'No group assigned', 404);
          return;
        }

        targetVibhagId = user.vibhag_id;
      }

      // Get all members in the vibhag (exclude current user)
      const { data: members, error } = await supabase
        .from('users')
        .select('id, full_name, phone, photo_url, registration_type, created_at')
        .eq('vibhag_id', targetVibhagId)
        .eq('is_verified', true)
        .neq('id', userId)
        .is('deleted_at', null)
        .order('full_name', { ascending: true });

      if (error) {
        console.error('Get members error:', error);
        throw error;
      }

      // Transform members with signed URLs
      const transformedMembers = await Promise.all(
        (members || []).map(async (member) => {
          const photoPath = UserController.extractStoragePath(member.photo_url);
          const photoUrl = await UserController.getSignedUrl(photoPath);

          return {
            id: member.id,
            name: member.full_name,
            phone: member.phone,
            photo_url: photoUrl,
            photoUrl: photoUrl,
            role: member.registration_type,
            joined_date: member.created_at,
            joinedDate: member.created_at,
          };
        })
      );

      ApiResponse.success(res, transformedMembers, 'Members fetched successfully');
    } catch (error: any) {
      console.error('Get vibhag members error:', error);
      ApiResponse.error(res, `Failed to fetch members: ${error.message}`, 500);
    }
  }

  /**
   * Get specific member profile
   * GET /api/v1/user/member/:userId
   */
  static async getMemberProfile(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { userId } = req.params;
      const requestingUserId = authReq.user.userId;

      // Get the member's profile
      const { data: member, error: memberError } = await supabase
        .from('users')
        .select('*')
        .eq('id', userId)
        .is('deleted_at', null)
        .single();

      if (memberError || !member) {
        ApiResponse.error(res, 'Member not found', 404);
        return;
      }

      // Check if requesting user can view this profile (same vibhag or leader)
      const { data: requestingUser, error: authError } = await supabase
        .from('users')
        .select('vibhag_id, registration_type')
        .eq('id', requestingUserId)
        .single();

      if (authError || !requestingUser) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const canView =
        requestingUser.registration_type === 'leader' ||
        requestingUser.vibhag_id === member.vibhag_id;

      if (!canView) {
        ApiResponse.error(res, 'Access denied', 403);
        return;
      }

      // Get vibhag name
      let vibhagName = null;
      if (member.vibhag_id) {
        const { data: vibhag } = await supabase
          .from('vibhags')
          .select('vibhag_name')
          .eq('id', member.vibhag_id)
          .single();

        vibhagName = vibhag?.vibhag_name;
      }

      const memberData = await UserController.transformUserWithSignedUrls(member);
      memberData.vibhag_name = vibhagName;
      memberData.vibhagName = vibhagName;

      ApiResponse.success(res, memberData, 'Member profile fetched successfully');
    } catch (error: any) {
      console.error('Get member profile error:', error);
      ApiResponse.error(res, `Failed to fetch member profile: ${error.message}`, 500);
    }
  }

  // ========================================
  // VERIFICATION ROUTES (LEADER ONLY) 🔒
  // ========================================

  static async getPendingMembers(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;
      const leaderId = authReq.user?.userId;

      if (!leaderId) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 50;
      const offset = (page - 1) * limit;

      const { data: requester, error: requesterError } = await supabase
        .from('users')
        .select('id, full_name, district, village, registration_type, mini_cluster, vibhag_id')
        .eq('id', leaderId)
        .in('registration_type', ['leader', 'groupLeaderAssistant', 'miniClusterHead', 'clusterAdministrativeOfficer', 'zoneOperationsHead', 'founderChairman'])
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (requesterError || !requester) {
        ApiResponse.error(res, 'Unauthorized access to verification', 403);
        return;
      }

      const requestedUserTypeRaw = req.query.user_type as string;
      let requestedUserType = requestedUserTypeRaw || 'sabhasadh';
      if (requestedUserTypeRaw) {
        const rawLower = requestedUserTypeRaw.toLowerCase();
        if (rawLower === 'miniclusterhead') requestedUserType = 'miniClusterHead';
        else if (rawLower === 'clusteradministrativeofficer') requestedUserType = 'clusterAdministrativeOfficer';
        else if (rawLower === 'zoneoperationshead') requestedUserType = 'zoneOperationsHead';
      } else {
        if (requester.registration_type === 'miniClusterHead') requestedUserType = 'leader';
        else if (requester.registration_type === 'clusterAdministrativeOfficer') requestedUserType = 'miniClusterHead';
        else if (requester.registration_type === 'zoneOperationsHead') requestedUserType = 'clusterAdministrativeOfficer';
      }

      let query = supabase
        .from('users')
        .select(
          `
          id,
          full_name,
          phone,
          registration_type,
          district,
          village,
          email,
          dob,
          gender,
          address,
          mini_cluster,
          photo_url,
          aadhaar_url,
          pan_url,
          created_at,
          account_status,
          vibhag_id,
          organizational_unit_id,
          vibhags!users_vibhag_id_fkey(vibhag_name),
          organizational_units!users_organizational_unit_id_fkey(unit_name)
        `,
          { count: 'exact' }
        )
        .eq('verification_status', 'pending')
        .eq('is_verified', false)
        .is('deleted_at', null);

      // Jurisdiction and User Type logic
      if (requester.registration_type === 'founderChairman') {
        // Chairman sees everything, no specific jurisdiction filter
        query = query.eq('registration_type', requestedUserType);
      } else if (requester.registration_type === 'miniClusterHead') {
        // MCH sees leaders in their mini cluster or assigned to them
        query = query.eq('registration_type', requestedUserType);
        
        if (requester.vibhag_id && requester.vibhag_id !== 'null') {
          query = query.or(`vibhag_id.eq.${requester.vibhag_id},superior_id.eq.${requester.id}`);
        } else if (requester.district && requester.mini_cluster) {
          query = query.or(`superior_id.eq.${requester.id},district.eq.${requester.district}`);
        } else {
          query = query.eq('superior_id', requester.id);
        }
      } else if (requester.registration_type === 'clusterAdministrativeOfficer') {
        // Cluster Head sees mini cluster heads in their district
        query = query.eq('registration_type', requestedUserType);
        if (requester.district) {
          query = query.eq('district', requester.district);
        }
      } else if (requester.registration_type === 'zoneOperationsHead') {
        // Zone Head sees cluster heads in their district
        query = query.eq('registration_type', requestedUserType);
        if (requester.district) {
          query = query.eq('district', requester.district);
        }
      } else {
        // Leaders see sabhasadh in their district/village
        query = query
          .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
          .eq('district', requester.district)
          .eq('village', requester.village);
      }

      const {
        data: members,
        error,
        count,
      } = await query
        .order('created_at', { ascending: true })
        .range(offset, offset + limit - 1);

      if (error) throw error;

      const transformedMembers = await Promise.all(
        (members || []).map((member) => UserController.transformUserWithStats(member, requester.registration_type))
      );

      ApiResponse.success(
        res,
        {
          members: transformedMembers,
          pagination: {
            page,
            limit,
            total: count || 0,
            totalPages: Math.ceil((count || 0) / limit),
            hasMore: offset + limit < (count || 0),
          },
        },
        'Pending members fetched successfully'
      );
    } catch (error: any) {
      console.error('Get pending members error:', error);
      ApiResponse.error(res, `Failed to fetch pending members: ${error.message}`, 500);
    }
  }

  static async approveMember(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const leaderId = authReq.user.userId;
      const { member_id, memberId } = req.body;
      const memberIdToApprove = member_id || memberId;

      if (!memberIdToApprove) {
        ApiResponse.error(res, 'Member ID is required', 400);
        return;
      }

      const { data: requester, error: requesterError } = await supabase
        .from('users')
        .select('id, registration_type, district, village, full_name, vibhag_id, mini_cluster')
        .eq('id', leaderId)
        .in('registration_type', ['leader', 'miniClusterHead', 'clusterAdministrativeOfficer', 'zoneOperationsHead'])
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (requesterError || !requester) {
        ApiResponse.error(res, 'Unauthorized to approve members', 403);
        return;
      }

      let memberQuery = supabase
        .from('users')
        .select('*')
        .eq('id', memberIdToApprove)
        .eq('verification_status', 'pending')
        .is('deleted_at', null);

      if (requester.registration_type === 'zoneOperationsHead') {
        memberQuery = memberQuery.eq('registration_type', 'clusterAdministrativeOfficer');
        if (requester.district) {
          memberQuery = memberQuery.eq('district', requester.district);
        }
      } else if (requester.registration_type === 'clusterAdministrativeOfficer') {
        memberQuery = memberQuery.eq('registration_type', 'miniClusterHead');
        if (requester.district) {
          memberQuery = memberQuery.eq('district', requester.district);
        }
      } else if (requester.registration_type === 'miniClusterHead') {
        memberQuery = memberQuery.eq('registration_type', 'leader');

        if (requester.vibhag_id && requester.vibhag_id !== 'null') {
          memberQuery = memberQuery.or(`vibhag_id.eq.${requester.vibhag_id},superior_id.eq.${requester.id}`);
        } else if (requester.district && requester.mini_cluster) {
          memberQuery = memberQuery.or(`superior_id.eq.${requester.id},district.eq.${requester.district}`);
        } else {
          memberQuery = memberQuery.eq('superior_id', requester.id);
        }
      } else {
        memberQuery = memberQuery
          .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
          .eq('district', requester.district)
          .eq('village', requester.village);
      }

      const { data: member, error: memberError } = await memberQuery.single();

      if (memberError || !member) {
        ApiResponse.error(res, 'Member not found or not in your jurisdiction for verification', 404);
        return;
      }

      const { data: updatedMember, error: updateError } = await supabase
        .from('users')
        .update({
          is_verified: true,
          verification_status: 'approved',
          verified_by: leaderId,
          verified_at: new Date().toISOString(),
          verification_notes: `Approved by ${requester.registration_type === 'zoneOperationsHead' ? 'Zone Head' : requester.registration_type === 'clusterAdministrativeOfficer' ? 'Cluster Head' : requester.registration_type === 'miniClusterHead' ? 'Mini Cluster Head' : 'Leader'}: ${requester.full_name}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', memberIdToApprove)
        .select()
        .single();

      if (updateError) {
        console.error('Error updating member:', updateError);
        throw updateError;
      }

      const transformedMember = await UserController.transformUserWithSignedUrls(updatedMember);

      ApiResponse.success(
        res,
        {
          member: transformedMember,
        },
        'Member approved successfully'
      );
    } catch (error: any) {
      console.error('Approve member error:', error);
      ApiResponse.error(res, `Failed to approve member: ${error.message}`, 500);
    }
  }

  static async rejectMember(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const leaderId = authReq.user.userId;
      const { member_id, memberId, reason, rejection_reason, rejectionReason } = req.body;
      const memberIdToReject = member_id || memberId;
      const rejectionReasonText = reason || rejection_reason || rejectionReason;

      if (!memberIdToReject) {
        ApiResponse.error(res, 'Member ID is required', 400);
        return;
      }

      if (!rejectionReasonText || rejectionReasonText.trim().length === 0) {
        ApiResponse.error(res, 'Rejection reason is required', 400);
        return;
      }

      if (rejectionReasonText.trim().length < 10) {
        ApiResponse.error(res, 'Rejection reason must be at least 10 characters', 400);
        return;
      }

      const { data: requester, error: requesterError } = await supabase
        .from('users')
        .select('id, registration_type, district, village, full_name, vibhag_id, mini_cluster')
        .eq('id', leaderId)
        .in('registration_type', ['leader', 'miniClusterHead', 'clusterAdministrativeOfficer', 'zoneOperationsHead'])
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (requesterError || !requester) {
        ApiResponse.error(res, 'Unauthorized to reject members', 403);
        return;
      }

      let memberQuery = supabase
        .from('users')
        .select('*')
        .eq('id', memberIdToReject)
        .eq('verification_status', 'pending')
        .is('deleted_at', null);

      if (requester.registration_type === 'zoneOperationsHead') {
        memberQuery = memberQuery.eq('registration_type', 'clusterAdministrativeOfficer');
        if (requester.district) {
          memberQuery = memberQuery.eq('district', requester.district);
        }
      } else if (requester.registration_type === 'clusterAdministrativeOfficer') {
        memberQuery = memberQuery.eq('registration_type', 'miniClusterHead');
        if (requester.district) {
          memberQuery = memberQuery.eq('district', requester.district);
        }
      } else if (requester.registration_type === 'miniClusterHead') {
        memberQuery = memberQuery.eq('registration_type', 'leader');

        if (requester.vibhag_id && requester.vibhag_id !== 'null') {
          memberQuery = memberQuery.or(`vibhag_id.eq.${requester.vibhag_id},superior_id.eq.${requester.id}`);
        } else if (requester.district && requester.mini_cluster) {
          memberQuery = memberQuery.or(`superior_id.eq.${requester.id},district.eq.${requester.district}`);
        } else {
          memberQuery = memberQuery.eq('superior_id', requester.id);
        }
      } else {
        memberQuery = memberQuery
          .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
          .eq('district', requester.district)
          .eq('village', requester.village);
      }

      const { data: member, error: memberError } = await memberQuery.single();

      if (memberError || !member) {
        ApiResponse.error(res, 'Member not found or not in your jurisdiction', 404);
        return;
      }

      const { data: updatedMember, error: updateError } = await supabase
        .from('users')
        .update({
          is_verified: false,
          verification_status: 'rejected',
          verified_by: leaderId,
          verified_at: new Date().toISOString(),
          verification_notes: `Rejected by ${requester.registration_type === 'zoneOperationsHead' ? 'Zone Head' : requester.registration_type === 'clusterAdministrativeOfficer' ? 'Cluster Head' : requester.registration_type === 'miniClusterHead' ? 'Mini Cluster Head' : 'Leader'}: ${requester.full_name}\nReason: ${rejectionReasonText.trim()}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', memberIdToReject)
        .select()
        .single();

      if (updateError) {
        console.error('Error updating member:', updateError);
        throw updateError;
      }

      const transformedMember = await UserController.transformUserWithSignedUrls(updatedMember);

      ApiResponse.success(
        res,
        {
          member: transformedMember,
        },
        'Member rejected successfully'
      );
    } catch (error: any) {
      console.error('Reject member error:', error);
      ApiResponse.error(res, `Failed to reject member: ${error.message}`, 500);
    }
  }

  static async updateMemberStatus(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const leaderId = authReq.user.userId;
      const memberId = req.params.id;
      const { status, reason } = req.body;

      if (!memberId || !status) {
        ApiResponse.error(res, 'Member ID and status are required', 400);
        return;
      }

      const validStatuses = ['ACTIVE', 'SUSPENDED', 'BANNED'];
      if (!validStatuses.includes(status.toUpperCase())) {
        ApiResponse.error(res, 'Invalid status', 400);
        return;
      }

      const { data: leader, error: leaderError } = await supabase
        .from('users')
        .select('registration_type, district, village, full_name')
        .eq('id', leaderId)
        .eq('registration_type', 'leader')
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (leaderError || !leader) {
        ApiResponse.error(res, 'Only Leaders can update member status', 403);
        return;
      }

      const { data: member, error: memberError } = await supabase
        .from('users')
        .select('*')
        .eq('id', memberId)
        .in('registration_type', ['sabhasadh', 'secretary', 'treasurer', 'groupLeaderAssistant'])
        .eq('district', leader.district)
        .eq('village', leader.village)
        .is('deleted_at', null)
        .single();

      if (memberError || !member) {
        ApiResponse.error(res, 'Member not found or not in your jurisdiction', 404);
        return;
      }

      const isActive = status.toUpperCase() === 'ACTIVE';

      const updateData: any = {
        is_active: isActive,
        account_status: status.toUpperCase(),
        updated_at: new Date().toISOString(),
      };

      if (reason) {
        let currentNotes = member.verification_notes || '';
        if (currentNotes) currentNotes += '\n\n';
        const action = status.toUpperCase() === 'ACTIVE' ? 'Reactivated' : status.toUpperCase() === 'SUSPENDED' ? 'Suspended' : 'Banned';
        updateData.verification_notes = currentNotes + `${action} by Leader: ${leader.full_name}\nReason: ${reason}\nDate: ${new Date().toISOString()}`;
      }

      const { data: updatedMember, error: updateError } = await supabase
        .from('users')
        .update(updateData)
        .eq('id', memberId)
        .select()
        .single();

      if (updateError) {
        console.error('Error updating member status:', updateError);
        throw updateError;
      }

      const transformedMember = await UserController.transformUserWithSignedUrls(updatedMember);

      ApiResponse.success(
        res,
        { member: transformedMember },
        `Member status updated to ${status.toUpperCase()} successfully`
      );
    } catch (error: any) {
      console.error('Update member status error:', error);
      ApiResponse.error(res, `Failed to update member status: ${error.message}`, 500);
    }
  }

  static async getVerificationStats(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const leaderId = authReq.user.userId;

      const { data: requester, error: requesterError } = await supabase
        .from('users')
        .select('id, full_name, district, village, registration_type, mini_cluster, vibhag_id')
        .eq('id', leaderId)
        .in('registration_type', ['leader', 'groupLeaderAssistant', 'miniClusterHead', 'clusterAdministrativeOfficer', 'zoneOperationsHead', 'founderChairman'])
        .is('deleted_at', null)
        .single();

      if (requesterError || !requester) {
        ApiResponse.error(res, 'Unauthorized access to statistics', 403);
        return;
      }

      const requestedUserTypeRaw = req.query.user_type as string;
      let requestedUserType = requestedUserTypeRaw || 'sabhasadh';
      if (requestedUserTypeRaw) {
        const rawLower = requestedUserTypeRaw.toLowerCase();
        if (rawLower === 'miniclusterhead') requestedUserType = 'miniClusterHead';
        else if (rawLower === 'clusteradministrativeofficer') requestedUserType = 'clusterAdministrativeOfficer';
        else if (rawLower === 'zoneoperationshead') requestedUserType = 'zoneOperationsHead';
      } else {
        if (requester.registration_type === 'miniClusterHead') requestedUserType = 'leader';
        else if (requester.registration_type === 'clusterAdministrativeOfficer') requestedUserType = 'miniClusterHead';
        else if (requester.registration_type === 'zoneOperationsHead') requestedUserType = 'clusterAdministrativeOfficer';
      }

      let baseQuery = supabase
        .from('users')
        .select('*', { count: 'exact', head: true })
        .is('deleted_at', null);

      if (requester.registration_type === 'founderChairman') {
        baseQuery = baseQuery.eq('registration_type', requestedUserType);
      } else if (requester.registration_type === 'miniClusterHead') {
        // MCH sees leaders in their district or assigned to them explicitly
        baseQuery = baseQuery.eq('registration_type', requestedUserType);
        const filterStr = `superior_id.eq.${requester.id},district.eq.${requester.district}`;
        console.log(`[DEBUG] getVerificationStats - MCH: ${requester.full_name}, district: ${requester.district}, filter: ${filterStr}`);
        baseQuery = baseQuery.or(filterStr);
      } else if (requester.registration_type === 'clusterAdministrativeOfficer') {
        baseQuery = baseQuery.eq('registration_type', requestedUserType);
        if (requester.district) {
          baseQuery = baseQuery.eq('district', requester.district);
        }
      } else if (requester.registration_type === 'zoneOperationsHead') {
        baseQuery = baseQuery.eq('registration_type', requestedUserType);
        if (requester.district) {
          baseQuery = baseQuery.eq('district', requester.district);
        }
      } else {
        baseQuery = baseQuery
          .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
          .eq('district', requester.district)
          .eq('village', requester.village);
      }

      const { count: pending } = await baseQuery.eq('verification_status', 'pending');
      const { count: approved } = await baseQuery.eq('verification_status', 'approved');
      const { count: rejected } = await baseQuery.eq('verification_status', 'rejected');

      ApiResponse.success(
        res,
        {
          pending: pending || 0,
          approved: approved || 0,
          rejected: rejected || 0,
          total: (pending || 0) + (approved || 0) + (rejected || 0),
          jurisdiction: requester.registration_type === 'miniClusterHead' 
            ? { vibhag_id: requester.vibhag_id } 
            : ['clusterAdministrativeOfficer', 'zoneOperationsHead'].includes(requester.registration_type)
            ? { district: requester.district }
            : { district: requester.district, village: requester.village },
        },
        'Statistics fetched successfully'
      );
    } catch (error: any) {
      console.error('Get stats error:', error);
      ApiResponse.error(res, `Failed to fetch statistics: ${error.message}`, 500);
    }
  }

  static async getVerifiedMembers(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;
      const leaderId = authReq.user?.userId;

      if (!leaderId) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 50;
      const offset = (page - 1) * limit;

      const { data: requester, error: requesterError } = await supabase
        .from('users')
        .select('id, full_name, district, village, registration_type, mini_cluster, vibhag_id')
        .eq('id', leaderId)
        .in('registration_type', ['leader', 'groupLeaderAssistant', 'miniClusterHead', 'clusterAdministrativeOfficer', 'zoneOperationsHead', 'founderChairman' ])
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (requesterError || !requester) {
        ApiResponse.error(res, 'Unauthorized access to verification', 403);
        return;
      }

      const requestedUserTypeRaw = req.query.user_type as string;
      let requestedUserType = requestedUserTypeRaw || 'sabhasadh';
      if (requestedUserTypeRaw) {
        const rawLower = requestedUserTypeRaw.toLowerCase();
        if (rawLower === 'miniclusterhead') requestedUserType = 'miniClusterHead';
        else if (rawLower === 'clusteradministrativeofficer') requestedUserType = 'clusterAdministrativeOfficer';
        else if (rawLower === 'zoneoperationshead') requestedUserType = 'zoneOperationsHead';
      } else {
        if (requester.registration_type === 'miniClusterHead') requestedUserType = 'leader';
        else if (requester.registration_type === 'clusterAdministrativeOfficer') requestedUserType = 'miniClusterHead';
        else if (requester.registration_type === 'zoneOperationsHead') requestedUserType = 'clusterAdministrativeOfficer';
      }

      if (requestedUserType === 'worker') {
        const { rows, error: partnerError } =
          await UserController.getVisiblePartnerRowsForLeader(requester);

        if (partnerError) {
          ApiResponse.error(
            res,
            `Failed to fetch verified workers: ${partnerError.message}`,
            500,
          );
          return;
        }

        const activeWorkerRows = rows.filter((row) => {
          const isDeleted =
            row.is_deleted === true ||
            Boolean(row.deleted_at) ||
            String(row.status || '').trim().toLowerCase() === 'deleted';
          if (isDeleted) return false;

          const partnerType = (
            UserController.firstString(row, [
              'partner_type',
              'registration_type',
              'user_type',
              'type',
            ]) || ''
          ).toLowerCase();
          if (partnerType && !partnerType.includes('worker')) return false;

          const status = (
            UserController.firstString(row, [
              'verification_status',
              'account_status',
              'status',
              'partner_status',
            ]) || ''
          ).toLowerCase();

          return ['approved', 'verified', 'active'].some((value) =>
            status.includes(value),
          );
        });

        const transformedWorkers = await Promise.all(
          activeWorkerRows.map(async (row) => {
            const worker = await UserController.mapPartnerToVerificationMember(row);
            return {
              ...worker,
              district: requester.district || worker.district,
              vibhag_id: requester.vibhag_id || worker.vibhag_id,
              vibhag_name: requester.village || worker.vibhag_name,
              village: requester.village || worker.village,
            };
          }),
        );
        transformedWorkers.sort(
          (left, right) =>
            new Date(right.verified_at).getTime() -
            new Date(left.verified_at).getTime(),
        );

        const total = transformedWorkers.length;
        const pagedWorkers = transformedWorkers.slice(offset, offset + limit);

        ApiResponse.success(
          res,
          {
            members: pagedWorkers,
            count: pagedWorkers.length,
            pagination: {
              page,
              limit,
              total,
              totalPages: Math.ceil(total / limit),
              hasMore: offset + limit < total,
            },
          },
          'Verified workers fetched successfully'
        );
        return;
      }

      let query = supabase
        .from('users')
        .select(
          `
          id,
          full_name,
          phone,
          registration_type,
          district,
          village,
          email,
          dob,
          gender,
          address,
          mini_cluster,
          photo_url,
          aadhaar_url,
          pan_url,
          verified_at,
          verified_by,
          account_status,
          vibhag_id,
          organizational_unit_id,
          vibhags!users_vibhag_id_fkey(vibhag_name),
          organizational_units!users_organizational_unit_id_fkey(unit_name)
        `,
          { count: 'exact' }
        )
        .eq('verification_status', 'approved')
        .eq('is_verified', true)
        .is('deleted_at', null);

      if (requester.registration_type === 'founderChairman') {
        query = query.eq('registration_type', requestedUserType);
      } else if (requester.registration_type === 'miniClusterHead') {
        // MCH sees leaders in their mini cluster or assigned to them
        query = query.eq('registration_type', requestedUserType);
        
        if (requester.vibhag_id && requester.vibhag_id !== 'null') {
          query = query.or(`vibhag_id.eq.${requester.vibhag_id},superior_id.eq.${requester.id}`);
        } else if (requester.district && requester.mini_cluster) {
          query = query.or(`superior_id.eq.${requester.id},district.eq.${requester.district}`);
        } else {
          query = query.eq('superior_id', requester.id);
        }
      } else if (requester.registration_type === 'clusterAdministrativeOfficer') {
        query = query.eq('registration_type', requestedUserType);
        if (requester.district) {
          query = query.eq('district', requester.district);
        }
      } else if (requester.registration_type === 'zoneOperationsHead') {
        query = query.eq('registration_type', requestedUserType);
        if (requester.district) {
          query = query.eq('district', requester.district);
        }
      } else {
        query = query
          .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
          .eq('district', requester.district)
          .eq('village', requester.village);
      }
      const {
        data: members,
        error,
        count,
      } = await query
        .order('verified_at', { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw error;

      const transformedMembers = await Promise.all(
        (members || []).map((member) => UserController.transformUserWithStats(member, requester.registration_type))
      );

      ApiResponse.success(
        res,
        {
          members: transformedMembers,
          pagination: {
            page,
            limit,
            total: count || 0,
            totalPages: Math.ceil((count || 0) / limit),
            hasMore: offset + limit < (count || 0),
          },
        },
        'Verified members fetched successfully'
      );
    } catch (error: any) {
      console.error('Get verified members error:', error);
      ApiResponse.error(res, `Failed to fetch verified members: ${error.message}`, 500);
    }
  }

  static async getRejectedMembers(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const leaderId = authReq.user.userId;

      const { data: requester, error: requesterError } = await supabase
        .from('users')
        .select('id, full_name, district, village, registration_type, mini_cluster, vibhag_id')
        .eq('id', leaderId)
        .in('registration_type', ['leader', 'groupLeaderAssistant', 'miniClusterHead', 'clusterAdministrativeOfficer', 'zoneOperationsHead', 'founderChairman'])
        .is('deleted_at', null)
        .single();

      if (requesterError || !requester) {
        ApiResponse.error(res, 'Unauthorized access to rejected members', 403);
        return;
      }

      const requestedUserTypeRaw = req.query.user_type as string;
      let requestedUserType = requestedUserTypeRaw || 'sabhasadh';
      if (requestedUserTypeRaw) {
        const rawLower = requestedUserTypeRaw.toLowerCase();
        if (rawLower === 'miniclusterhead') requestedUserType = 'miniClusterHead';
        else if (rawLower === 'clusteradministrativeofficer') requestedUserType = 'clusterAdministrativeOfficer';
        else if (rawLower === 'zoneoperationshead') requestedUserType = 'zoneOperationsHead';
      } else {
        if (requester.registration_type === 'miniClusterHead') requestedUserType = 'leader';
        else if (requester.registration_type === 'clusterAdministrativeOfficer') requestedUserType = 'miniClusterHead';
        else if (requester.registration_type === 'zoneOperationsHead') requestedUserType = 'clusterAdministrativeOfficer';
      }

      let query = supabase
        .from('users')
        .select('*, vibhags!users_vibhag_id_fkey (vibhag_name), organizational_units!users_organizational_unit_id_fkey(unit_name)')
        .eq('verification_status', 'rejected')
        .is('deleted_at', null);

      if (requester.registration_type === 'founderChairman') {
        query = query.eq('registration_type', requestedUserType);
      } else if (requester.registration_type === 'miniClusterHead') {
        // MCH sees leaders in their mini cluster or assigned to them
        query = query.eq('registration_type', requestedUserType);
        
        const filterStr = `superior_id.eq.${requester.id},district.eq.${requester.district}`;
        console.log(`[DEBUG] getRejectedMembers - MCH: ${requester.full_name}, district: ${requester.district}, filter: ${filterStr}`);
        query = query.or(filterStr);
      } else if (requester.registration_type === 'clusterAdministrativeOfficer') {
        query = query.eq('registration_type', requestedUserType);
        if (requester.district) {
          query = query.eq('district', requester.district);
        }
      } else if (requester.registration_type === 'zoneOperationsHead') {
        query = query.eq('registration_type', requestedUserType);
        if (requester.district) {
          query = query.eq('district', requester.district);
        }
      } else {
        query = query
          .in('registration_type', ['sabhasadh', 'secretary', 'treasurer'])
          .eq('district', requester.district)
          .eq('village', requester.village);
      }
      const { data: members, error } = await query.order('verified_at', { ascending: false });

      if (error) throw error;

      const transformedMembers = await Promise.all(
        (members || []).map((member) => UserController.transformUserWithStats(member, requester.registration_type))
      );

      ApiResponse.success(
        res,
        {
          members: transformedMembers,
          count: transformedMembers.length,
        },
        'Rejected members fetched successfully'
      );
    } catch (error: any) {
      console.error('Get rejected members error:', error);
      ApiResponse.error(res, `Failed to fetch rejected members: ${error.message}`, 500);
    }
  }

  /**
   * Get Quick Stats for Sabhasadh Dashboard
   * GET /api/v1/user/sabhasadh-stats
   */
  static async getSabhasadhStats(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const userId = authReq.user.userId;

      // 1. Get user to find vibhag_id
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('vibhag_id')
        .eq('id', userId)
        .single();

      if (userError || !user) {
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      // 2. Daily Time-Tracking Attendance Stats (Current Month)
      const now = new Date();
      // Format as YYYY-MM-DD precisely using UTC boundaries to avoid timezone shift
      const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().split('T')[0];
      
      const { data: attendanceData } = await supabase
        .from('attendance_records')
        .select('status')
        .eq('user_id', userId)
        .gte('attendance_date', startOfMonth);

      const totalAttendance = attendanceData?.length || 0;
      const presentDays = attendanceData?.filter(a => a.status === 'present').length || 0;
      const attendancePercentage = totalAttendance > 0 ? Math.round((presentDays / totalAttendance) * 100) : 0;
      
      const attendanceStat = {
        title: `${presentDays}/${totalAttendance} Attendance`,
        subtitle: 'This month',
        value: totalAttendance > 0 ? `${attendancePercentage}%` : '-',
        trend: attendancePercentage >= 80 ? 'up' : 'down'
      };

      // 3. Next Meeting
      let nextMeetingStat = {
        title: 'Next Meeting',
        subtitle: 'No upcoming meetings',
        value: '-'
      };

      if (user.vibhag_id) {
        const today = new Date().toISOString().split('T')[0];
        const { data: upcomingMeetings } = await supabase
          .from('meetings')
          .select('title, scheduled_date, start_time')
          .eq('vibhag_id', user.vibhag_id)
          .in('status', ['upcoming'])
          .gte('scheduled_date', today)
          .order('scheduled_date', { ascending: true })
          .limit(1);

        if (upcomingMeetings && upcomingMeetings.length > 0) {
          const meeting = upcomingMeetings[0];
          const meetingDate = new Date(meeting.scheduled_date);
          const daysDiff = Math.ceil((meetingDate.getTime() - new Date(today).getTime()) / (1000 * 3600 * 24));
          
          nextMeetingStat = {
            title: 'Next Meeting',
            subtitle: new Date(meeting.scheduled_date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
            value: daysDiff === 0 ? 'Today' : `${daysDiff} Days`
          };
        }
      }

      // 4. Active Tasks (Pending Grievances + Enquiries)
      const { count: pendingGrievances } = await supabase
        .from('grievances')
        .select('*', { count: 'exact', head: true })
        .eq('submitted_by', userId)
        .in('status', ['pending', 'investigating']);

      const { count: pendingEnquiries } = await supabase
        .from('business_enquiries')
        .select('*', { count: 'exact', head: true })
        .eq('submitted_by', userId)
        .in('status', ['pending', 'contacted']);

      const totalTasks = (pendingGrievances || 0) + (pendingEnquiries || 0);
      const activeTasksStat = {
        title: `${totalTasks} Active Tasks`,
        subtitle: 'Pending completion',
        value: totalTasks > 0 ? 'Action Needed' : 'All Clear'
      };

      // 5. Referrals / Members in Vibhag
      let membersStat = {
        title: '0 Referrals',
        subtitle: 'Active members',
        value: '-'
      };

      if (user.vibhag_id) {
        const { count: activeMembers } = await supabase
          .from('users')
          .select('*', { count: 'exact', head: true })
          .eq('vibhag_id', user.vibhag_id)
          .eq('is_active', true)
          .eq('is_verified', true);
          
        membersStat = {
          title: `${Math.max(0, (activeMembers || 1) - 1)} Peers`,
          subtitle: 'Active members in group',
          value: 'View'
        };
      }

      ApiResponse.success(res, {
        attendance: attendanceStat,
        nextMeeting: nextMeetingStat,
        activeTasks: activeTasksStat,
        members: membersStat
      }, 'Sabhasadh stats fetched successfully');
    } catch (error: any) {
      console.error('Get Sabhasadh stats error:', error);
      ApiResponse.error(res, `Failed to fetch stats: ${error.message}`, 500);
    }
  }

  // ========================================
  // CHAIRMAN VERIFICATION ROUTES 👑
  // ========================================

  static async getLeaderPartners(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;
      const leaderId = authReq.user?.userId;
      const page = Math.max(parseInt(String(req.query.page || '1'), 10) || 1, 1);
      const limit = Math.min(
        Math.max(parseInt(String(req.query.limit || '20'), 10) || 20, 1),
        50,
      );
      const search = String(req.query.search || req.query.q || '')
        .trim()
        .toLowerCase();
      const category = String(req.query.category || '').trim().toLowerCase();
      const sortByRaw = String(req.query.sortBy || 'updated').trim().toLowerCase();
      const sortOrder = String(req.query.sortOrder || 'desc').trim().toLowerCase() === 'asc'
        ? 'asc'
        : 'desc';
      const sortBy = ['jobs', 'category', 'rating', 'name', 'updated'].includes(sortByRaw)
        ? sortByRaw
        : 'updated';

      if (!leaderId) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const { data: leader, error: leaderError } = await supabaseAdmin
        .from('users')
        .select(`
          id,
          auth_uid,
          phone,
          full_name,
          vibhag_id,
          registration_type,
          vibhags!users_vibhag_id_fkey(vibhag_name)
        `)
        .eq('id', leaderId)
        .single();

      if (leaderError || !leader) {
        ApiResponse.error(res, 'Leader not found', 404);
        return;
      }

      const { data: partnerRows, error: partnerError } = await partnerSupabaseAdmin
        .schema(UserController.partnerSchema)
        .from(UserController.partnerTable)
        .select('*');

      if (partnerError) {
        ApiResponse.error(
          res,
          `Failed to fetch partners from ${UserController.partnerSchema}.${UserController.partnerTable}: ${partnerError.message}`,
          500,
        );
        return;
      }

      const rows = ((partnerRows as Record<string, any>[] | null) || []).map(
        (row) => ({ ...row }),
      );
      const statsRows = await UserController.getPartnerStatsRows();
      const professionNameById = await UserController.getProfessionNameById();
      const rowsWithStats = UserController.mergePartnerStatsIntoRows(rows, statsRows);
      const rowsWithDetails = UserController.mergeProfessionsIntoRows(
        rowsWithStats,
        professionNameById,
      );

      const hasLeaderKeys = UserController.partnerRowsContainLeaderKeys(rowsWithDetails);
      const filteredRows = hasLeaderKeys
        ? rowsWithDetails.filter((row) =>
            UserController.partnerMatchesLeader(row, {
              id: leader.id,
              auth_uid: leader.auth_uid,
              phone: leader.phone,
              vibhag_id: leader.vibhag_id,
            }),
          )
        : rowsWithDetails;

      let partners: any[] = await Promise.all(
        filteredRows.map(async (row) => {
          const mapped = UserController.mapPartnerRow(row);
          return await (UserController as any).transformPartnerWithSignedUrls(mapped);
        })
      );

      if (search) {
        partners = partners.filter((partner: any) => {
          const haystack = [
            partner.title,
            partner.subtitle,
            partner.location,
            partner.phone || '',
            partner.email || '',
            partner.categoryLabel,
          ]
              .join(' ')
              .toLowerCase();
          return haystack.includes(search);
        });
      }

      if (category) {
        partners = partners.filter(
          (partner: any) => (partner.categoryLabel || '').trim().toLowerCase() == category,
        );
      }

      partners.sort((a: any, b: any) => {
        const direction = sortOrder === 'asc' ? 1 : -1;
        switch (sortBy) {
          case 'jobs':
            return (a.jobsValue - b.jobsValue) * direction;
          case 'rating':
            return (
              (a.ratingValue > b.ratingValue
                ? 1
                : a.ratingValue < b.ratingValue
                    ? -1
                    : 0) * direction
            );
          case 'category':
            return (
              a.categoryLabel.toLowerCase().localeCompare(
                b.categoryLabel.toLowerCase(),
              ) * direction
            );
          case 'name':
            return a.title.toLowerCase().localeCompare(b.title.toLowerCase()) * direction;
          case 'updated':
          default:
            const left = new Date(a.lastActivity).getTime();
            const right = new Date(b.lastActivity).getTime();
            return (left - right) * direction;
        }
      });

      const categoryCounts = new Map<string, number>();
      let activePartners = 0;
      let verifiedPartners = 0;
      let totalRevenue = 0;
      let totalJobs = 0;

      for (const partner of partners) {
        categoryCounts.set(
          partner.categoryLabel,
          (categoryCounts.get(partner.categoryLabel) || 0) + 1,
        );
        if (partner.statusTone === 'active') activePartners += 1;
        if (partner.isVerified) verifiedPartners += 1;
        totalRevenue += partner.revenueValue;
        totalJobs += partner.jobsValue;
      }

      const categoryBreakdown = Array.from(categoryCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([label, count]) => ({ label, count }));
      const availableCategories = Array.from(
        new Set(
          partners
            .map((partner) => partner.categoryLabel.trim())
            .filter((value) => value.length > 0),
        ),
      ).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
      const totalPartners = partners.length;
      const totalPages = Math.max(Math.ceil(totalPartners / limit), 1);
      const safePage = Math.min(page, totalPages);
      const startIndex = (safePage - 1) * limit;
      const pagedPartners = partners.slice(startIndex, startIndex + limit);
      const vibhagRelation = Array.isArray(leader.vibhags)
        ? leader.vibhags[0]
        : leader.vibhags;

      ApiResponse.success(
        res,
        {
          leader: {
            id: leader.id,
            authUid: leader.auth_uid,
            phone: leader.phone,
            fullName: leader.full_name,
            vibhagId: leader.vibhag_id,
            vibhagName: vibhagRelation?.vibhag_name || null,
            registrationType: leader.registration_type,
          },
          stats: {
            totalPartners,
            activePartners,
            verifiedPartners,
            totalRevenue,
            totalJobs,
            categoryBreakdown,
            availableCategories,
          },
          partners: pagedPartners,
          meta: {
            isFiltered: hasLeaderKeys,
            filterLabel: hasLeaderKeys
              ? 'Filtered using leader mapping fields from the partner source.'
              : 'No leader mapping column found in partner source. Showing all partners.',
            sourceSchema: UserController.partnerSchema,
            sourceTable: UserController.partnerTable,
            page: safePage,
            limit,
            totalPages,
            totalPartners,
            hasNextPage: safePage < totalPages,
            hasPreviousPage: safePage > 1,
            search,
            category: category || null,
            sortBy,
            sortOrder,
          },
        },
        'Leader partners fetched successfully',
      );
    } catch (error: any) {
      console.error('Get leader partners error:', error);
      ApiResponse.error(
        res,
        `Failed to fetch leader partners: ${error.message}`,
        500,
      );
    }
  }

  static async getLeaderPartnerJobs(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;
      const leaderId = authReq.user?.userId;
      const partnerId = String(req.params.partnerId || '').trim();

      if (!leaderId) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      if (!partnerId) {
        ApiResponse.error(res, 'Partner ID is required', 400);
        return;
      }

      const { error, partner, jobs } = await UserController.getPartnerJobsForLeader(
        leaderId,
        partnerId,
      );

      if (error) {
        const statusCode = error.message === 'Partner not found' ? 404 : 500;
        ApiResponse.error(res, `Failed to fetch partner jobs: ${error.message}`, statusCode);
        return;
      }

      if (!partner) {
        ApiResponse.error(res, 'Partner not found', 404);
        return;
      }

      ApiResponse.success(
        res,
        {
          partner,
          jobs: jobs || [],
          totalJobs: jobs?.length || 0,
        },
        'Partner jobs fetched successfully',
      );
    } catch (error: any) {
      console.error('Get leader partner jobs error:', error);
      ApiResponse.error(
        res,
        `Failed to fetch partner jobs: ${error.message}`,
        500,
      );
    }
  }

  static async getLeaderPartnerJobDetail(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;
      const leaderId = authReq.user?.userId;
      const partnerId = String(req.params.partnerId || '').trim();
      const jobId = String(req.params.jobId || '').trim().toLowerCase();

      if (!leaderId) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      if (!partnerId || !jobId) {
        ApiResponse.error(res, 'Partner ID and Job ID are required', 400);
        return;
      }

      const { error, partner, jobs } = await UserController.getPartnerJobsForLeader(
        leaderId,
        partnerId,
      );

      if (error) {
        const statusCode = error.message === 'Partner not found' ? 404 : 500;
        ApiResponse.error(res, `Failed to fetch job detail: ${error.message}`, statusCode);
        return;
      }

      const job = (jobs || []).find(
        (item: any) => String(item.id || '').trim().toLowerCase() === jobId,
      );

      if (!job) {
        ApiResponse.error(res, 'Job not found', 404);
        return;
      }

      ApiResponse.success(
        res,
        {
          partner,
          job,
        },
        'Partner job detail fetched successfully',
      );
    } catch (error: any) {
      console.error('Get leader partner job detail error:', error);
      ApiResponse.error(
        res,
        `Failed to fetch job detail: ${error.message}`,
        500,
      );
    }
  }

  /**
   * Get all pending leaders (Chairman only)
   * GET /api/v1/user/verification/pending-leaders
   */
  static async getPendingLeaders(req: Request, res: Response): Promise<void> {
    try {
      console.log('👑 [Chairman] Fetching pending leaders...');
      
      const { data: leaders, error, count } = await supabaseAdmin  // ← CHANGE THIS
        .from('users')
        .select(`
          id,
          full_name,
          phone,
          registration_type,
          hierarchy_level,
          district,
          village,
          photo_url,
          aadhaar_url,
          pan_url,
          created_at,
          verification_status,
          is_active,
          vibhag_id
        `, { count: 'exact' })
        .eq('registration_type', 'leader')
        .eq('verification_status', 'pending')
        .is('deleted_at', null)
        .order('created_at', { ascending: true });

      if (error) {
        console.error('❌ Supabase error in getPendingLeaders:', error);
        throw error;
      }

      console.log(`📊 Found ${leaders?.length || 0} pending leaders (Total count: ${count})`);
      if (leaders && leaders.length > 0) {
        console.log('📝 Sample leader:', leaders[0].full_name, 'Status:', leaders[0].verification_status);
      }

      const transformedLeaders = await Promise.all(
        (leaders || []).map((leader) => UserController.transformUserWithSignedUrls(leader))
      );

      ApiResponse.success(res, transformedLeaders, 'Pending leaders fetched successfully');
    } catch (error: any) {
      console.error('❌ Get pending leaders error:', error);
      ApiResponse.error(res, `Failed to fetch pending leaders: ${error.message}`, 500);
    }
  }

  /**
   * Approve or reject a leader candidate (Chairman only)
   * POST /api/v1/user/verification/verify-leader
   */
 static async verifyLeader(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;
      const chairmanId = authReq.user?.userId;

      const { leader_id, leaderId, status, reason } = req.body;
      const targetLeaderId = leader_id || leaderId;
      const newStatus = status?.toLowerCase();

      if (!targetLeaderId || !['approved', 'rejected'].includes(newStatus)) {
        ApiResponse.error(res, 'Leader ID and valid status (approved/rejected) are required', 400);
        return;
      }

      // 1. Get Chairman's name
      const { data: chairman } = await supabaseAdmin
        .from('users')
        .select('full_name')
        .eq('id', chairmanId)
        .single();

      // 2. Update User record
      const isApproved = newStatus === 'approved';
      const { data: updatedUser, error: userError } = await supabaseAdmin
        .from('users')
        .update({
          is_verified: isApproved,
          verification_status: newStatus,
          verified_by: chairmanId,
          verified_at: new Date().toISOString(),
          verification_notes: `${isApproved ? 'Approved' : 'Rejected'} by Chairman: ${chairman?.full_name || 'Chairman'}${reason ? '\nReason: ' + reason : ''}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', targetLeaderId)
        .select()
        .single();

      if (userError) throw userError;

      // 3. Update associated Vibhag
      await supabaseAdmin
        .from('vibhags')
        .update({
          verification_status: isApproved ? 'approved' : 'rejected',
          updated_at: new Date().toISOString(),
        })
        .eq('leader_id', targetLeaderId);

      const transformedUser = await UserController.transformUserWithSignedUrls(updatedUser);
      ApiResponse.success(res, transformedUser, `Leader ${newStatus} successfully`);
    } catch (error: any) {
      console.error('Verify leader error:', error);
      ApiResponse.error(res, `Failed to verify leader: ${error.message}`, 500);
    }
  }

}
