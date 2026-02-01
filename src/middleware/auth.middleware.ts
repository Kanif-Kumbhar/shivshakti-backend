import { Request, Response, NextFunction } from 'express';
import { JWTUtil } from '../utils/jwt.util';
import { ApiResponse } from '../utils/apiResponse.util';
import { supabase } from '../config/supabase.config';
import { RegistrationType } from '../types/user.types';

interface AuthRequest extends Request {
  user?: {
    userId: string;
    phone?: string;
    email?: string;
    role?: string;
  };
}

export class AuthMiddleware {
  static async authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const authHeader = req.headers.authorization;
      const token = authHeader?.split(' ')[1];

      if (!token) {
        ApiResponse.error(res, 'Access token required', 401);
        return;
      }

      const decoded = JWTUtil.verifyAccessToken(token);
      (req as AuthRequest).user = decoded;
      next();
    } catch (error: any) {
      ApiResponse.error(res, 'Invalid or expired token', 403);
    }
  }

  static requireRole(...allowedRoles: string[]) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const authReq = req as AuthRequest;

        if (!authReq.user) {
          ApiResponse.error(res, 'Unauthorized', 401);
          return;
        }

        const { data: user, error } = await supabase
          .from('users')
          .select('registration_type, is_active, deleted_at, phone, email')
          .eq('id', authReq.user.userId)
          .single();

        if (error || !user) {
          ApiResponse.error(res, 'User not found', 404);
          return;
        }

        if (!user.is_active) {
          ApiResponse.error(res, 'Account is not active', 403);
          return;
        }

        if (user.deleted_at) {
          ApiResponse.error(res, 'Account has been deleted', 403);
          return;
        }

        const userRole = user.registration_type?.toLowerCase();
        const normalizedAllowedRoles = allowedRoles.map((role) => role.toLowerCase());

        if (!normalizedAllowedRoles.includes(userRole)) {
          ApiResponse.error(
            res,
            `Access denied. This endpoint requires: ${allowedRoles.join(' or ')} role`,
            403
          );
          return;
        }

        authReq.user.role = userRole;
        authReq.user.phone = user.phone;
        authReq.user.email = user.email;
        next();
      } catch (error: any) {
        ApiResponse.error(res, 'Failed to verify role', 500);
      }
    };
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
