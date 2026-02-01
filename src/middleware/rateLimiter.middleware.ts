import rateLimit from 'express-rate-limit';
import { CONFIG } from '../config/constants';

export const apiLimiter = rateLimit({
  windowMs: CONFIG.RATE_LIMIT_WINDOW_MS,
  max: CONFIG.NODE_ENV === 'development' ? 200 : CONFIG.RATE_LIMIT_MAX_REQUESTS,
  message: {
    success: false,
    error: 'Too many requests from this IP, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: CONFIG.NODE_ENV === 'development' ? 100 : 20,
  message: {
    success: false,
    error: 'Too many authentication attempts, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skipFailedRequests: false,
});

export const strictLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: CONFIG.NODE_ENV === 'development' ? 50 : 10,
  message: {
    success: false,
    error: 'Too many attempts for this sensitive operation. Please try again after an hour.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
});

export const otpLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: CONFIG.NODE_ENV === 'development' ? 20 : 5,
  message: {
    success: false,
    error: 'Too many OTP requests. Please wait 5 minutes before requesting again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
});

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: CONFIG.NODE_ENV === 'development' ? 50 : 10,
  message: {
    success: false,
    error: 'Too many login attempts. Please try again after 15 minutes.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skipFailedRequests: false,
});

export const registrationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: CONFIG.NODE_ENV === 'development' ? 20 : 5,
  message: {
    success: false,
    error: 'Too many registration attempts. Please try again after an hour.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
});

export const emailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: CONFIG.NODE_ENV === 'development' ? 10 : 5,
  message: {
    success: false,
    error: 'Too many email login attempts. Please try again after 15 minutes.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
});