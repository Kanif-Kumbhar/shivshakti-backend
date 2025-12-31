import dotenv from 'dotenv';
dotenv.config();

import { logger } from './utils/logger.util';
import { JWTUtil } from './utils/jwt.util';
import { Validators } from './utils/validators.util';
import { validateEnv } from './config/constants';

console.log('\n🔍 Testing Utilities...\n');

// Test Logger
logger.info('Testing logger INFO');
logger.warn('Testing logger WARN');
logger.error('Testing logger ERROR');
logger.debug('Testing logger DEBUG');

// Test JWT
console.log('\n--- Testing JWT ---');
const testToken = JWTUtil.generateAccessToken('test-user-id', '+919876543210');
console.log('✅ Access token generated:', testToken.substring(0, 30) + '...');

const testRefresh = JWTUtil.generateRefreshToken('test-user-id');
console.log('✅ Refresh token generated:', testRefresh.substring(0, 30) + '...');

try {
  const decoded = JWTUtil.verifyAccessToken(testToken);
  console.log('✅ Token verified:', decoded);
} catch (error) {
  console.log('❌ Token verification failed');
}

// Test Validators
console.log('\n--- Testing Validators ---');
console.log('✅ Valid phone (+919876543210):', Validators.isValidPhone('+919876543210'));
console.log('❌ Invalid phone (123):', Validators.isValidPhone('123'));
console.log('✅ Valid email (test@example.com):', Validators.isValidEmail('test@example.com'));
console.log('❌ Invalid email (invalid):', Validators.isValidEmail('invalid'));
console.log('✅ Sanitized phone:', Validators.sanitizePhone('9876543210'));

// Test Environment Validation
console.log('\n--- Testing Environment Validation ---');
try {
  validateEnv();
  console.log('✅ All environment variables validated');
} catch (error: any) {
  console.log('❌ Environment validation failed:', error.message);
}

console.log('\n✅ Utility tests complete!\n');