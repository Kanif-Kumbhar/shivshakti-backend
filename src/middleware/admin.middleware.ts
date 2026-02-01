import { Request, Response, NextFunction } from 'express';
import { supabase } from '../config/supabase.config';

export class AdminMiddleware {
  // Validate super admin secret key
  static async validateSuperAdminKey(req: Request, res: Response, next: NextFunction) {
    try {
      const { secret_key } = req.body;
      const { 'x-admin-secret': headerSecret } = req.headers;

      const providedSecret = secret_key || headerSecret;

      if (!providedSecret) {
        return res.status(401).json({
          success: false,
          error: 'Admin secret key required',
        });
      }

      if (providedSecret !== process.env.SUPER_ADMIN_SECRET_KEY) {
        console.warn('Invalid admin secret attempt from IP:', req.ip);
        return res.status(403).json({
          success: false,
          error: 'Invalid admin credentials',
        });
      }

      next();
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Authentication failed',
      });
    }
  }

  // Ensure only one chairman exists
  static async checkChairmanLimit(req: Request, res: Response, next: NextFunction) {
    try {
      const { data: existingChairman } = await supabase
        .from('users')
        .select('id, full_name')
        .eq('registration_type', 'founderChairman')
        .is('deleted_at', null)
        .single();

      if (existingChairman) {
        return res.status(400).json({
          success: false,
          error: 'Chairman account already exists',
          chairman: {
            id: existingChairman.id,
            name: existingChairman.full_name,
          },
        });
      }

      next();
    } catch (error) {
      next();
    }
  }

  // Rate limiting for admin endpoints
  static rateLimit() {
    const attempts = new Map<string, { count: number; resetTime: number }>();

    return (req: Request, res: Response, next: NextFunction) => {
      const ip = req.ip || 'unknown';
      const now = Date.now();
      const windowMs = 15 * 60 * 1000; // 15 minutes
      const maxAttempts = 5;

      const record = attempts.get(ip);

      if (record && now < record.resetTime) {
        if (record.count >= maxAttempts) {
          return res.status(429).json({
            success: false,
            error: 'Too many attempts. Try again later.',
          });
        }
        record.count++;
      } else {
        attempts.set(ip, { count: 1, resetTime: now + windowMs });
      }

      next();
    };
  }
}