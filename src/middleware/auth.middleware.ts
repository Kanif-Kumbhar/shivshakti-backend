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
    role?: string; // ✅ Add role to user object
  };
}

export class AuthMiddleware {
  /**
   * Authenticate user using JWT token
   */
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

  /**
   * Check if user has required role(s)
   * Usage: AuthMiddleware.requireRole('leader')
   * Usage: AuthMiddleware.requireRole('leader', 'secretary')
   */
  static requireRole(...allowedRoles: string[]) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const authReq = req as AuthRequest;

        if (!authReq.user) {
          console.log('❌ No user in request');
          ApiResponse.error(res, 'Unauthorized', 401);
          return;
        }

        console.log('🔍 Checking role for user:', authReq.user.userId);

        // Fetch user role from database
        const { data: user, error } = await supabase
          .from('users')
          .select('registration_type, is_active, deleted_at')
          .eq('id', authReq.user.userId)
          .single();

        if (error || !user) {
          console.log('❌ User not found in database');
          ApiResponse.error(res, 'User not found', 404);
          return;
        }

        // Check if user is active
        if (!user.is_active) {
          console.log('❌ User account is not active');
          ApiResponse.error(res, 'Account is not active', 403);
          return;
        }

        // Check if user is deleted
        if (user.deleted_at) {
          console.log('❌ User account is deleted');
          ApiResponse.error(res, 'Account has been deleted', 403);
          return;
        }

        const userRole = user.registration_type?.toLowerCase();

        // Normalize allowed roles to lowercase
        const normalizedAllowedRoles = allowedRoles.map((role) => role.toLowerCase());

        // Check if user has required role
        if (!normalizedAllowedRoles.includes(userRole)) {
          console.log(
            `❌ Access denied: User role '${userRole}' not in allowed roles [${allowedRoles.join(', ')}]`
          );
          ApiResponse.error(
            res,
            `Access denied. This endpoint requires: ${allowedRoles.join(' or ')} role`,
            403
          );
          return;
        }

        // ✅ Add role to request object for later use in controllers
        authReq.user.role = userRole;

        console.log(`✅ Role check passed: ${userRole}`);
        next();
      } catch (error: any) {
        console.error('❌ Role verification error:', error);
        ApiResponse.error(res, 'Failed to verify role', 500);
      }
    };
  }

  /**
   * Legacy method - kept for backward compatibility
   * @deprecated Use requireRole() instead
   */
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