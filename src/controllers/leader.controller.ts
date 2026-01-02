import { Request, Response } from 'express';
import { ApiResponse } from '../utils/apiResponse.util';
import { UserService } from '../services/user.service';

// Extend Request interface inline
interface AuthRequest extends Request {
  user?: {
    userId: string;
    phone: string;
  };
}

export class LeaderController {
  static async getProfile(req: Request, res: Response): Promise<void> {
    try {
      const authReq = req as AuthRequest;

      if (!authReq.user) {
        ApiResponse.error(res, 'Unauthorized', 401);
        return;
      }

      const user = await UserService.findById(authReq.user.userId);

      if (!user) {
        ApiResponse.error(res, 'User not found', 404);
        return;
      }

      ApiResponse.success(res, UserService.toUserResponse(user));
    } catch (error) {
      ApiResponse.error(res, 'Failed to fetch profile', 500);
    }
  }

  static async updateProfile(req: Request, res: Response): Promise<void> {
    try {
      // TODO: Implement profile update logic
      ApiResponse.success(res, null, 'Profile update coming soon');
    } catch (error) {
      ApiResponse.error(res, 'Failed to update profile', 500);
    }
  }
}
