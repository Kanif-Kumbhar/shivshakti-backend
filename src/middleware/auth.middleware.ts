import { Request, Response, NextFunction } from 'express';
import { JWTUtil } from '../utils/jwt.util';
import { ApiResponse } from '../utils/apiResponse.util';
import { UserService } from '../services/user.service';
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

      if (!token) {
        ApiResponse.error(res, 'Access token required', 401);
        return;
      }

      const decoded = JWTUtil.verifyAccessToken(token);
      (req as AuthRequest).user = decoded;
      next();
    } catch (error) {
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

        const user = await UserService.findById(authReq.user.userId);

        if (!user || !allowedRoles.includes(user.registrationType)) {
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
