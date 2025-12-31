export enum RegistrationType {
  LEADER = 'leader',
  SABHASADH = 'sabhasadh',
}

export interface IUser {
  id: string;
  firebaseUid: string;
  phone: string;
  registrationType: RegistrationType;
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
  district?: string;
  village?: string;
  fullName: string;
  address?: string;
  email?: string;
  aadhaarUrl?: string;
  panUrl?: string;
  photoUrl?: string;
  agreementAccepted?: boolean;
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