import jwt, { SignOptions } from 'jsonwebtoken';
import { IJWTPayload, IRefreshTokenPayload } from '../types/auth.types';

export class JWTUtil {
  // Generate access token - accepts userId and phone
  static generateAccessToken(userId: string, phone: string): string {
    const payload: IJWTPayload = { userId, phone };
    const secret = process.env.JWT_SECRET as string;
    const options: SignOptions = {
      expiresIn: (process.env.JWT_EXPIRES_IN || '24h') as string,
    };

    if (!secret) {
      throw new Error('JWT_SECRET is not defined in environment variables');
    }

    return jwt.sign(payload, secret, options);
  }

  // Generate refresh token - accepts only userId
  static generateRefreshToken(userId: string): string {
    const payload: IRefreshTokenPayload = { userId };
    const secret = (process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET) as string;
    const options: SignOptions = {
      expiresIn: (process.env.JWT_REFRESH_EXPIRES_IN || '30d') as string,
    };

    if (!secret) {
      throw new Error('JWT_REFRESH_SECRET is not defined in environment variables');
    }

    return jwt.sign(payload, secret, options);
  }

  // Verify access token
  static verifyAccessToken(token: string): IJWTPayload {
    try {
      const secret = process.env.JWT_SECRET as string;
      if (!secret) {
        throw new Error('JWT_SECRET is not defined in environment variables');
      }
      return jwt.verify(token, secret) as IJWTPayload;
    } catch (error) {
      throw new Error('Invalid or expired access token');
    }
  }

  // Verify refresh token
  static verifyRefreshToken(token: string): IRefreshTokenPayload {
    try {
      const secret = (process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET) as string;
      if (!secret) {
        throw new Error('JWT_REFRESH_SECRET is not defined in environment variables');
      }
      return jwt.verify(token, secret) as IRefreshTokenPayload;
    } catch (error) {
      throw new Error('Invalid or expired refresh token');
    }
  }
}