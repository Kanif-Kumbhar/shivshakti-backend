export enum RegistrationType {
  LEADER = 'leader',
  SABHASADH = 'sabhasadh',
}

export interface IUser {
  id: string;
  firebaseUid: string;
  phone: string;
  registrationType: RegistrationType;
  pinHash?: string;
  district?: string;
  village?: string;
  fullName: string;
  address?: string;
  email?: string;
  aadhaarUrl?: string;
  panUrl?: string;
  photoUrl?: string;
  isVerified: boolean;
  verifiedBy?: string;
  verifiedAt?: Date;
  agreementAccepted: boolean;
  agreementAcceptedAt?: Date;
  encryptedRecoveryKey?: string;
  recoveryKeySalt?: string;
  leaderPhone?: string;
  leaderUserId?: string;
  isActive: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date;
}

export interface IUserCreateInput {
  firebaseUid: string;
  phone: string;
  registrationType: RegistrationType;
  pinHash?: string;
  district?: string;
  village?: string;
  fullName: string;
  address?: string;
  email?: string;
  aadhaarUrl?: string;
  panUrl?: string;
  photoUrl?: string;
  agreementAccepted?: boolean;
  encryptedRecoveryKey?: string;
  recoveryKeySalt?: string;
  leaderPhone?: string;
  leaderUserId?: string;
}

export interface IUserResponse {
  id: string;
  phone: string;
  fullName: string;
  registrationType: RegistrationType;
  isVerified: boolean;
  district?: string;
  village?: string;
  email?: string;
}

export interface IUserUpdateInput {
  fullName?: string;
  address?: string;
  district?: string;
  village?: string;
  email?: string;
  photoUrl?: string;
}

export interface IUserLoginInput {
  phone: string;
  pinHash: string;
}

export interface IAuthTokenPayload {
  userId: string;
  phone: string;
  registrationType: RegistrationType;
}

export interface ITokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}