import dotenv from 'dotenv';
dotenv.config();

console.log('🔍 Environment Variables Check:\n');

const requiredVars = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'FIREBASE_PROJECT_ID',
  'FIREBASE_PRIVATE_KEY',
  'FIREBASE_CLIENT_EMAIL',
  'JWT_SECRET',
  'JWT_REFRESH_SECRET',
  'RECOVERY_KEY_SECRET',
];

let allPresent = true;

requiredVars.forEach((varName) => {
  const value = process.env[varName];
  const status = value ? '✅' : '❌';
  const preview = value ? `${value.substring(0, 20)}${value.length > 20 ? '...' : ''}` : 'MISSING';

  console.log(`${status} ${varName}: ${preview}`);

  if (!value) allPresent = false;
});

console.log(
  '\n' + (allPresent ? '✅ All required variables present!' : '❌ Some variables are missing!')
);

process.exit(allPresent ? 0 : 1);