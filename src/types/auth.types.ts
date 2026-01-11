import { Request } from 'express';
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
  role?: string;
}

export interface IRefreshTokenPayload {
  userId: string;
}

// Reusable AuthRequest for all controllers
export interface AuthRequest extends Request {
  user?: IJWTPayload;
}
