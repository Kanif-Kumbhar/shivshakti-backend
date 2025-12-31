import { RegistrationType } from './user.types';

export interface ISendOTPRequest {
  phone: string;
}

export interface IVerifyOTPRequest {
  phone: string;
  idToken: string;
  userData?: {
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
  };
}

export interface IAuthResponse {
  success: boolean;
  user: {
    id: string;
    phone: string;
    fullName: string;
    registrationType: RegistrationType;
    isVerified: boolean;
  };
  accessToken: string;
  refreshToken: string;
}

export interface IJWTPayload {
  userId: string;
  phone: string;
}

export interface IRefreshTokenPayload {
  userId: string;
}