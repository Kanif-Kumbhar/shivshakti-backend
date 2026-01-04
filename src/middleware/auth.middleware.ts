import { Request, Response, NextFunction } from 'express';
import { JWTUtil } from '../utils/jwt.util';
import { ApiResponse } from '../utils/apiResponse.util';
import { supabase } from '../config/supabase.config';
import { RegistrationType } from '../types/user.types';

// Extend Request interface inline
interface AuthRequest extends Request {
  user?: {
    userId: string;
    phone: string;
  };
}

export class AuthMiddleware {
  static async authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const authHeader = req.headers.authorization;
      const token = authHeader?.split(' ')[1];

      console.log('🔐 Auth check for:', req.method, req.path);
      console.log('🔑 Token present:', !!token);

      if (!token) {
        console.log('❌ No token provided');
        ApiResponse.error(res, 'Access token required', 401);
        return;
      }

      const decoded = JWTUtil.verifyAccessToken(token);
      console.log('✅ Token decoded:', decoded.userId);

      (req as AuthRequest).user = decoded;
      next();
    } catch (error: any) {
      console.error('❌ Auth error:', error.message);
      ApiResponse.error(res, 'Invalid or expired token', 403);
    }
  }

  static checkRole(...allowedRoles: RegistrationType[]) {
      return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const authReq = req as AuthRequest;

        if (!authReq.user) {
          ApiResponse.error(res, 'Unauthorized', 401);
          return;
        }

        const { data: user, error } = await supabase
          .from('users')
          .select('registration_type')
          .eq('id', authReq.user.userId)
          .single();

        if (error || !user || !allowedRoles.includes(user.registration_type as RegistrationType)) {
          ApiResponse.error(res, 'Insufficient permissions', 403);
          return;
        }

        next();
      } catch (error) {
        ApiResponse.error(res, 'Authorization failed', 500);
      }
    };
  }
}