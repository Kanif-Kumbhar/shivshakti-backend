import { Request } from 'express';
import { RegistrationType } from './user.types';

export interface ISendOTPRequest {
  phone: string;
}

export interface ISendEmailLoginLinkRequest {
  email: string;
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

export interface IEmailPasswordLoginRequest {
  email: string;
  password: string;
}

export interface IEmailPasswordRegisterRequest {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  registrationType: RegistrationType;
  district?: string;
  village?: string;
}

export interface IAuthResponse {
  success: boolean;
  user: {
    id: string;
    phone?: string;
    email?: string;
    fullName: string;
    registrationType: RegistrationType;
    isVerified: boolean;
  };
  accessToken: string;
  refreshToken: string;
  authProvider: 'phone' | 'email';
}

export interface IJWTPayload {
  userId: string;
  phone?: string;
  email?: string;
  role?: string;
}

export interface IRefreshTokenPayload {
  userId: string;
}

export interface AuthRequest extends Request {
  user?: IJWTPayload;
}