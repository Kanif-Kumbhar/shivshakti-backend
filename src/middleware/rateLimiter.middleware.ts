import rateLimit from 'express-rate-limit';
import { CONFIG } from '../config/constants';

// General API rate limiter
export const apiLimiter = rateLimit({
  windowMs: CONFIG.RATE_LIMIT_WINDOW_MS,
  max: CONFIG.NODE_ENV === 'development' ? 200 : CONFIG.RATE_LIMIT_MAX_REQUESTS, // ✅ Fixed condition
  message: {
    success: false,
    error: 'Too many requests from this IP, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
});

// Authentication endpoints rate limiter (more lenient for development)
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: CONFIG.NODE_ENV === 'development' ? 100 : 20, // ✅ 100 in dev, 20 in prod
  message: {
    success: false,
    error: 'Too many authentication attempts, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // Don't count successful requests
  skipFailedRequests: false,
});

// Strict rate limiter for sensitive operations (PIN reset, recovery, etc.)
export const strictLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: CONFIG.NODE_ENV === 'development' ? 50 : 10, // ✅ 50 in dev, 10 in prod
  message: {
    success: false,
    error: 'Too many attempts for this sensitive operation. Please try again after an hour.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
});

// OTP rate limiter (prevent OTP spam)
export const otpLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: CONFIG.NODE_ENV === 'development' ? 20 : 5, // ✅ 20 in dev, 5 in prod
  message: {
    success: false,
    error: 'Too many OTP requests. Please wait 5 minutes before requesting again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
});

// Login rate limiter (prevent brute force)
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: CONFIG.NODE_ENV === 'development' ? 50 : 10, // ✅ 50 in dev, 10 in prod
  message: {
    success: false,
    error: 'Too many login attempts. Please try again after 15 minutes.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // Don't count successful logins
  skipFailedRequests: false,
});

// Registration rate limiter
export const registrationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: CONFIG.NODE_ENV === 'development' ? 20 : 5, // ✅ 20 in dev, 5 in prod
  message: {
    success: false,
    error: 'Too many registration attempts. Please try again after an hour.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
});