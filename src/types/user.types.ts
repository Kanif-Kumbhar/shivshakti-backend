//which table is required more so we can maintain the underlying as this is done

export enum RegistrationType {
  // ⚫ VILLAGE/GROUP LEVEL (Level 0) - YOUR OLD ROLES (UNCHANGED)
  LEADER = 'leader',
  LEADERASSISTANT = 'groupLeaderAssistant',  // DB canonical value
  SABHASADH = 'sabhasadh',
  // NOTE: secretary, treasurer, adhyaksha are POST-ELECTION ROLE UPGRADES for a sabhasadh
  // They share the same account — no separate registration.
  SECRETARY = 'secretary',
  TREASURER = 'treasurer',

  // 🟣 MINI CLUSTER LEVEL (Level 1) - NEW
  MINI_CLUSTER_HEAD = 'miniClusterHead',
  HR_MINI_CLUSTER = 'hrMiniCluster',
  TELECALLER_LADIES = 'telecallerLadies',
  ACCOUNTANT_MINI_CLUSTER = 'accountantMiniCluster',
  MEDIA_REPRESENTATIVE = 'mediaRepresentative',
  TELECALLER_SHIFT = 'telecallerShift',
  SHIFT_SUPERVISOR_MINI_CLUSTER = 'shiftSupervisorMiniCluster',
  OFFICE_BOY_MINI_CLUSTER = 'officeBoyMiniCluster',

  // 🔵 CLUSTER LEVEL (Level 2) - NEW
  CLUSTER_ADMINISTRATIVE_OFFICER = 'clusterAdministrativeOfficer',
  FINANCE_OPERATIONS_CONTROLLER = 'financeOperationsController',
  CLUSTER_LAWYER = 'clusterLawyer',
  CLUSTER_MARKETING_OFFICER = 'clusterMarketingOfficer',
  OFFICE_ASSISTANT_CLUSTER = 'officeAssistantCluster',

  // 🟢 ZONE LEVEL (Level 3) - NEW
  ZONE_OPERATIONS_HEAD = 'zoneOperationsHead',
  ACCOUNTING_CSR_ASSISTANT = 'accountingCSRAssistant',
  SERVICE_TRACKING_COORDINATOR = 'serviceTrackingCoordinator',
  OFFICE_ASSISTANT_ZONE = 'officeAssistantZone',

  // 🟡 DIVISIONAL LEVEL (Level 4) - NEW
  DIVISIONAL_OPERATIONS_HEAD = 'divisionalOperationsHead',
  DIVISIONAL_AUDIT_OFFICER = 'divisionalAuditOfficer',
  DETECTIVE_INQUIRY_OFFICER = 'detectiveInquiryOfficer',
  OFFICE_ASSISTANT_DIVISIONAL = 'officeAssistantDivisional',

  // 🟠 STATE LEVEL (Level 5) - NEW
  STATE_ADMINISTRATIVE_OFFICER = 'stateAdministrativeOfficer',
  STATE_OPERATIONS_MONITORING_OFFICER = 'stateOperationsMonitoringOfficer',
  STATE_PROJECT_COORDINATOR = 'stateProjectCoordinator',
  STATE_TRAINING_OFFICER = 'stateTrainingOfficer',
  OFFICE_ASSISTANT_STATE = 'officeAssistantState',

  // 🟠 KENDRA LEVEL (Level 6) - NEW
  CEO = 'ceo',
  CFO = 'cfo',
  COO = 'coo',
  CMO = 'cmo',
  CTO = 'cto',
  CHRO = 'chro',
  BOARD_OF_DIRECTORS = 'boardOfDirectors',
  MANAGING_DIRECTOR = 'managingDirector',
  EXECUTIVE_DIRECTOR = 'executiveDirector',
  INDEPENDENT_DIRECTOR = 'independentDirector',
  NON_EXECUTIVE_DIRECTOR = 'nonExecutiveDirector',
  COMPANY_SECRETARY = 'companySecretary',
  LEGAL_ADVISOR = 'legalAdvisor',
  VIGILANCE_COMPLIANCE_HEAD = 'vigilanceComplianceHead',
  CENTRAL_COORDINATION_HEAD = 'centralCoordinationHead',
  IT_SECURITY_HEAD = 'itSecurityHead',
  MEMBERSHIP_FRANCHISE_HEAD = 'membershipFranchiseHead',
  GRIEVANCE_REDRESSAL_OFFICER = 'grievanceRedressalOfficer',
  OFFICE_ADMIN_KENDRA = 'officeAdminKendra',
  DIGITAL_REPLY_OPERATOR = 'digitalReplyOperator',
  TELECALLER_KENDRA = 'telecallerKendra',
  SHIFT_SUPERVISOR_KENDRA = 'shiftSupervisorKendra',
  OFFICE_BOY_CENTRAL_OFFICE = 'officeBoyCentralOffice',

  // 🔴 FOUNDER LEVEL (Level 7) - NEW
  FOUNDER_CHAIRMAN = 'founderChairman',
}

// Helper to get hierarchy level from registration type
export const getHierarchyLevel = (type: RegistrationType): number => {
  const levelMap: Record<RegistrationType, number> = {
    // Level 0 - Village/Group (OLD)
    [RegistrationType.LEADER]: 0,
    [RegistrationType.LEADERASSISTANT]: 0,
    [RegistrationType.SABHASADH]: 0,
    [RegistrationType.SECRETARY]: 0,
    [RegistrationType.TREASURER]: 0,

    // Level 1 - Mini Cluster
    [RegistrationType.MINI_CLUSTER_HEAD]: 1,
    [RegistrationType.HR_MINI_CLUSTER]: 1,
    [RegistrationType.TELECALLER_LADIES]: 1,
    [RegistrationType.ACCOUNTANT_MINI_CLUSTER]: 1,
    [RegistrationType.MEDIA_REPRESENTATIVE]: 1,
    [RegistrationType.TELECALLER_SHIFT]: 1,
    [RegistrationType.SHIFT_SUPERVISOR_MINI_CLUSTER]: 1,
    [RegistrationType.OFFICE_BOY_MINI_CLUSTER]: 1,

    // Level 2 - Cluster
    [RegistrationType.CLUSTER_ADMINISTRATIVE_OFFICER]: 2,
    [RegistrationType.FINANCE_OPERATIONS_CONTROLLER]: 2,
    [RegistrationType.CLUSTER_LAWYER]: 2,
    [RegistrationType.CLUSTER_MARKETING_OFFICER]: 2,
    [RegistrationType.OFFICE_ASSISTANT_CLUSTER]: 2,

    // Level 3 - Zone
    [RegistrationType.ZONE_OPERATIONS_HEAD]: 3,
    [RegistrationType.ACCOUNTING_CSR_ASSISTANT]: 3,
    [RegistrationType.SERVICE_TRACKING_COORDINATOR]: 3,
    [RegistrationType.OFFICE_ASSISTANT_ZONE]: 3,

    // Level 4 - Division
    [RegistrationType.DIVISIONAL_OPERATIONS_HEAD]: 4,
    [RegistrationType.DIVISIONAL_AUDIT_OFFICER]: 4,
    [RegistrationType.DETECTIVE_INQUIRY_OFFICER]: 4,
    [RegistrationType.OFFICE_ASSISTANT_DIVISIONAL]: 4,

    // Level 5 - State
    [RegistrationType.STATE_ADMINISTRATIVE_OFFICER]: 5,
    [RegistrationType.STATE_OPERATIONS_MONITORING_OFFICER]: 5,
    [RegistrationType.STATE_PROJECT_COORDINATOR]: 5,
    [RegistrationType.STATE_TRAINING_OFFICER]: 5,
    [RegistrationType.OFFICE_ASSISTANT_STATE]: 5,

    // Level 6 - Kendra
    [RegistrationType.CEO]: 6,
    [RegistrationType.CFO]: 6,
    [RegistrationType.COO]: 6,
    [RegistrationType.CMO]: 6,
    [RegistrationType.CTO]: 6,
    [RegistrationType.CHRO]: 6,
    [RegistrationType.BOARD_OF_DIRECTORS]: 6,
    [RegistrationType.MANAGING_DIRECTOR]: 6,
    [RegistrationType.EXECUTIVE_DIRECTOR]: 6,
    [RegistrationType.INDEPENDENT_DIRECTOR]: 6,
    [RegistrationType.NON_EXECUTIVE_DIRECTOR]: 6,
    [RegistrationType.COMPANY_SECRETARY]: 6,
    [RegistrationType.LEGAL_ADVISOR]: 6,
    [RegistrationType.VIGILANCE_COMPLIANCE_HEAD]: 6,
    [RegistrationType.CENTRAL_COORDINATION_HEAD]: 6,
    [RegistrationType.IT_SECURITY_HEAD]: 6,
    [RegistrationType.MEMBERSHIP_FRANCHISE_HEAD]: 6,
    [RegistrationType.GRIEVANCE_REDRESSAL_OFFICER]: 6,
    [RegistrationType.OFFICE_ADMIN_KENDRA]: 6,
    [RegistrationType.DIGITAL_REPLY_OPERATOR]: 6,
    [RegistrationType.TELECALLER_KENDRA]: 6,
    [RegistrationType.SHIFT_SUPERVISOR_KENDRA]: 6,
    [RegistrationType.OFFICE_BOY_CENTRAL_OFFICE]: 6,

    // Level 7 - Founder
    [RegistrationType.FOUNDER_CHAIRMAN]: 7,
  };

  return levelMap[type] ?? 0;
};

// Check if role is village level
export const isVillageLevel = (type: RegistrationType): boolean => {
  return getHierarchyLevel(type) === 0;
};

// Check if role requires hierarchical location
export const requiresHierarchicalLocation = (type: RegistrationType): boolean => {
  return getHierarchyLevel(type) > 0;
};

// =====================================================
// Updated IUser interface (backward compatible)
// =====================================================

export interface IUser {
  id: string;
  authUid: string;
  phone: string;
  registrationType: RegistrationType;
  pinHash?: string;

  // OLD location fields (for village-level roles)
  district?: string;
  village?: string;

  // NEW hierarchical location fields (for higher-level roles)
  state?: string;
  division?: string;
  zone?: string;
  cluster?: string;
  miniCluster?: string;

  // Hierarchy
  hierarchyLevel?: number; // 0-7, auto-calculated

  // Personal info
  fullName: string;
  address?: string;
  email?: string;
  dob?: Date;
  gender?: 'male' | 'female';

  // Documents
  aadhaarUrl?: string;
  panUrl?: string;
  photoUrl?: string;

  // Verification
  isVerified: boolean;
  verificationStatus?: 'pending' | 'approved' | 'rejected';
  verifiedBy?: string;
  verifiedAt?: Date;
  verificationNotes?: string;

  // Agreement
  agreementAccepted: boolean;
  agreementAcceptedAt?: Date;

  // Security
  encryptedRecoveryKey?: string;
  recoveryKeySalt?: string;

  // Relationships
  leaderPhone?: string; // OLD: for sabhasadh
  leaderUserId?: string; // OLD: leader_id for sabhasadh
  leaderId?: string; // OLD: same as leaderUserId (for compatibility)
  superiorId?: string; // NEW: for hierarchical roles
  vibhagId?: string; // Existing

  // Status
  isActive: boolean;
  lastLoginAt?: Date;

  // Timestamps
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date;
}

// =====================================================
// Updated IUserCreateInput (backward compatible)
// =====================================================

export interface IUserCreateInput {
  authUid: string;
  phone: string;
  registrationType: RegistrationType;
  pinHash?: string;

  // OLD location fields (for village-level: leader, sabhasadh, secretary, treasurer)
  district?: string;
  village?: string;

  // NEW hierarchical location fields (for higher-level roles)
  state?: string;
  division?: string;
  zone?: string;
  cluster?: string;
  miniCluster?: string;

  // Personal info
  fullName: string;
  address?: string;
  email?: string;
  dob?: Date;
  gender?: 'male' | 'female';

  // Documents
  aadhaarUrl?: string;
  panUrl?: string;
  photoUrl?: string;

  // Agreement
  agreementAccepted?: boolean;

  // Security
  encryptedRecoveryKey?: string;
  recoveryKeySalt?: string;

  // Relationships
  leaderPhone?: string; // OLD: for sabhasadh
  leaderUserId?: string; // OLD: for sabhasadh
  superiorId?: string; // NEW: for hierarchical roles
  vibhagId?: string;
}

// =====================================================
// Updated IUserResponse (backward compatible)
// =====================================================

export interface IUserResponse {
  id: string;
  phone: string;
  fullName: string;
  registrationType: RegistrationType;
  isVerified: boolean;

  // OLD location fields
  district?: string;
  village?: string;

  // NEW hierarchical location fields
  state?: string;
  division?: string;
  zone?: string;
  cluster?: string;
  miniCluster?: string;

  // Hierarchy
  hierarchyLevel?: number;

  // Other fields
  email?: string;
  photoUrl?: string;
  vibhagId?: string;
  leaderId?: string;
  superiorId?: string;
}

// =====================================================
// Updated IUserUpdateInput (backward compatible)
// =====================================================

export interface IUserUpdateInput {
  fullName?: string;
  address?: string;

  // OLD location fields
  district?: string;
  village?: string;

  // NEW hierarchical location fields
  state?: string;
  division?: string;
  zone?: string;
  cluster?: string;
  miniCluster?: string;

  // Other fields
  email?: string;
  photoUrl?: string;
  dob?: Date;
  gender?: 'male' | 'female';
}

// =====================================================
// IUserLoginInput (UNCHANGED)
// =====================================================

export interface IUserLoginInput {
  phone: string;
  pinHash: string;
}

// =====================================================
// Updated IAuthTokenPayload (with hierarchy info)
// =====================================================

export interface IAuthTokenPayload {
  userId: string;
  phone: string;
  registrationType: RegistrationType;
  hierarchyLevel: number; // NEW: for access control
  isVerified: boolean; // NEW: useful for auth
}

// =====================================================
// ITokenResponse (UNCHANGED)
// =====================================================

export interface ITokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

// =====================================================
// NEW: Registration Validation Types
// =====================================================

export interface IRegistrationValidation {
  canRegister: boolean;
  reason?: string;
  requiredFields: string[];
}

// Helper: Get required location fields for a role
export const getRequiredLocationFields = (type: RegistrationType): string[] => {
  const level = getHierarchyLevel(type);

  if (level === 0) {
    // Village level: requires district, village
    return ['district', 'village'];
  }

  const fields: string[] = [];

  if (level >= 5) fields.push('state');
  if (level >= 4) fields.push('division');
  if (level >= 3) fields.push('zone');
  if (level >= 2) fields.push('cluster');
  if (level >= 1) fields.push('miniCluster');

  return fields;
};

// Helper: Validate if user can register a specific role
export const canRegisterRole = (
  currentUserLevel: number,
  targetRoleLevel: number,
  isFounder: boolean = false
): boolean => {
  if (isFounder) return true;
  return targetRoleLevel < currentUserLevel;
};

// =====================================================
// NEW: Public Registration Types (Only 3 roles)
// =====================================================

// =====================================================
// Self-registration allowed roles (no invitation needed)
// secretary/treasurer/adhyaksha are post-election upgrades — excluded
// =====================================================

export const PUBLIC_REGISTRATION_ROLES: RegistrationType[] = [
  RegistrationType.LEADER,
  RegistrationType.LEADERASSISTANT,
  RegistrationType.SABHASADH,
];

export const isPublicRegistrationRole = (type: RegistrationType): boolean => {
  return PUBLIC_REGISTRATION_ROLES.includes(type);
};
