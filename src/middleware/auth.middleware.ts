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
  private static async resolveUserIdentity(
    userIdOrAuthUid: string,
    phone?: string,
    email?: string,
  ) {
    let result = await supabase
      .from('users')
      .select('id, auth_uid, registration_type, is_active, deleted_at, phone, email, hierarchy_level')
      .eq('id', userIdOrAuthUid)
      .single();

    if (!result.error && result.data) {
      return result.data;
    }

    result = await supabase
      .from('users')
      .select('id, auth_uid, registration_type, is_active, deleted_at, phone, email, hierarchy_level')
      .eq('auth_uid', userIdOrAuthUid)
      .single();

    if (!result.error && result.data) {
      return result.data;
    }

    if (phone) {
      result = await supabase
        .from('users')
        .select('id, auth_uid, registration_type, is_active, deleted_at, phone, email, hierarchy_level')
        .eq('phone', phone)
        .single();

      if (!result.error && result.data) {
        return result.data;
      }
    }

    if (email) {
      result = await supabase
        .from('users')
        .select('id, auth_uid, registration_type, is_active, deleted_at, phone, email, hierarchy_level')
        .eq('email', email)
        .single();

      if (!result.error && result.data) {
        return result.data;
      }
    }

    return null;
  }

  // =====================================================
  // AUTHENTICATE - Verify JWT token
  // =====================================================
  static async authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const authHeader = req.headers.authorization;
      const token = authHeader?.split(' ')[1];

      if (!token) {
        ApiResponse.error(res, 'Access token required', 401);
        return;
      }

      const decoded = JWTUtil.verifyAccessToken(token);
      const resolvedUser = await AuthMiddleware.resolveUserIdentity(
        decoded.userId,
        decoded.phone,
        decoded.email,
      );

      if (!resolvedUser) {
        console.error(`❌ [AuthMiddleware.authenticate] User not found in DB. JWT userId: ${decoded.userId}`);
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      (req as AuthRequest).user = {
        ...decoded,
        userId: resolvedUser.id,
        phone: resolvedUser.phone ?? decoded.phone,
        email: resolvedUser.email ?? decoded.email,
        role: resolvedUser.registration_type?.toLowerCase(),
      };
      next();
    } catch (error: any) {
      ApiResponse.error(res, 'Invalid or expired token', 403);
    }
  }

  // =====================================================
  // REQUIRE ROLE - Check if user has required role
  // =====================================================
  static requireRole(...allowedRoles: string[]) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const authReq = req as AuthRequest;

        if (!authReq.user) {
          ApiResponse.error(res, 'Unauthorized', 401);
          return;
        }

        const user = await AuthMiddleware.resolveUserIdentity(authReq.user.userId);

        if (!user) {
          console.error(`❌ [AuthMiddleware.requireRole] User not found in DB. JWT userId: ${authReq.user.userId}`);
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

        console.log(`[AuthMiddleware] User: ${authReq.user.userId}, Role: ${userRole}, Allowed: ${normalizedAllowedRoles.join(', ')}`);

        if (!normalizedAllowedRoles.includes(userRole)) {
          console.warn(`[AuthMiddleware] Access Denied: User role '${userRole}' not in [${normalizedAllowedRoles.join(', ')}]`);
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

  // =====================================================
  // CHECK ROLE - Verify user has specific registration type
  // =====================================================
  static checkRole(...allowedRoles: RegistrationType[]) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const authReq = req as AuthRequest;

        if (!authReq.user) {
          ApiResponse.error(res, 'Unauthorized', 401);
          return;
        }

        const user = await AuthMiddleware.resolveUserIdentity(authReq.user.userId);

        if (!user || !allowedRoles.includes(user.registration_type as RegistrationType)) {
          ApiResponse.error(res, 'Insufficient permissions', 403);
          return;
        }

        next();
      } catch (error) {
        ApiResponse.error(res, 'Authorization failed', 500);
      }
    };
  }

  // =====================================================
  // CHECK HIERARCHY LEVEL - Verify user's hierarchy
  // =====================================================
  static checkHierarchyLevel(minLevel: number) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const authReq = req as AuthRequest;

        if (!authReq.user) {
          ApiResponse.error(res, 'Unauthorized', 401);
          return;
        }

        const user = await AuthMiddleware.resolveUserIdentity(authReq.user.userId);

        if (!user) {
          console.error(`❌ [AuthMiddleware.checkHierarchyLevel] User not found in DB. JWT userId: ${authReq.user.userId}`);
          ApiResponse.error(res, 'User not found', 404);
          return;
        }

        if (!user.is_active) {
          ApiResponse.error(res, 'Account is not active', 403);
          return;
        }

        if (user.hierarchy_level < minLevel) {
          ApiResponse.error(
            res,
            `Access denied. This endpoint requires hierarchy level ${minLevel} or above. Your level: ${user.hierarchy_level}`,
            403
          );
          return;
        }

        next();
      } catch (error) {
        ApiResponse.error(res, 'Authorization failed', 500);
      }
    };
  }

  // =====================================================
  // CAN CREATE USER - Check if user can invite a role
  // =====================================================
  static canCreateUser() {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const authReq = req as AuthRequest;
        const { registration_type } = req.body;

        if (!authReq.user) {
          ApiResponse.error(res, 'Unauthorized', 401);
          return;
        }

        if (!registration_type) {
          ApiResponse.error(res, 'Registration type is required', 400);
          return;
        }

        const superior = await AuthMiddleware.resolveUserIdentity(authReq.user.userId);

        if (!superior) {
          ApiResponse.error(res, 'Superior user not found', 404);
          return;
        }

        // Get target role's hierarchy level via DB function
        const { data: targetLevel } = await supabase.rpc('calculate_hierarchy_level', {
          reg_type: registration_type,
        });

        // Designated Head roles that can invite same-level users (but not another of their own role)
        const HEAD_ROLES = [
          'founderChairman',
          'ceo', 'cto', 'cfo', 'coo', 'chro', 'cmo',
          'stateAdministrativeOfficer',
          'divisionalOperationsHead',
          'zoneOperationsHead',
          'clusterAdministrativeOfficer',
          'miniClusterHead',
        ];
        const isHead = HEAD_ROLES.includes(superior.registration_type);

        // Rule 1: Any user can invite exactly 1 level below them
        if ((targetLevel ?? 0) === superior.hierarchy_level - 1) {
          return next();
        }

        // Rule 2: Head roles can invite same-level roles, but NOT another of their exact role type
        if (
          isHead &&
          (targetLevel ?? 0) === superior.hierarchy_level &&
          registration_type !== superior.registration_type
        ) {
          return next();
        }

        ApiResponse.error(
          res,
          `You can only invite users 1 level below you, or same-level roles if you are a Head (except another ${superior.registration_type}).`,
          403
        );
      } catch (error) {
        ApiResponse.error(res, 'Authorization failed', 500);
      }
    };
  }
}
