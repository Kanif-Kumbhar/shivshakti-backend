import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger.util';
import { ApiResponse } from '../utils/apiResponse.util';

export class ErrorHandler {
  static handle(err: Error, req: Request, res: Response, _next: NextFunction): void {
    logger.error('Unhandled error', {
      error: err.message,
      stack: err.stack,
      path: req.path,
      method: req.method,
    });

    ApiResponse.error(res, 'Internal server error', 500);
  }

  static notFound(_req: Request, res: Response): void {
    ApiResponse.error(res, 'Resource not found', 404);
  }
}
