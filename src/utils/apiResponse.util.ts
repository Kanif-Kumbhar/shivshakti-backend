import { Response } from 'express';

export class ApiResponse {
  static success<T>(res: Response, data: T, message = 'Success', statusCode = 200): Response {
    return res.status(statusCode).json({
      success: true,
      message,
      data,
    });
  }

  static error(res: Response, message = 'Error', statusCode = 500, errors?: unknown): Response {
    const response: {
      success: boolean;
      message: string;
      errors?: unknown;
    } = {
      success: false,
      message,
    };

    if (errors !== undefined) {
      response.errors = errors;
    }

    return res.status(statusCode).json(response);
  }

  static validationError(res: Response, errors: unknown): Response {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors,
    });
  }
}