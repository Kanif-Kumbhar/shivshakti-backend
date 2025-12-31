import dotenv from 'dotenv';
dotenv.config();

import { FirebaseService } from './services/firebase.service';
import { RecoveryKeyService } from './services/recovery-key.service';

async function testServices() {
  console.log('\n🔍 Testing Services...\n');

  // Test Firebase Service with test credentials
  console.log('--- Testing Firebase Service ---');
  try {
    const testUid = await FirebaseService.verifyIdToken('test_id_token', '+919999999999');
    console.log('✅ Firebase test token verified:', testUid);
  } catch (error: any) {
    console.log('❌ Firebase test failed:', error.message);
  }

  // Test Recovery Key Service
  console.log('\n--- Testing Recovery Key Service ---');
  const testUserId = 'test-user-123';
  const testRecoveryKey = 'ABC-DEF-GHI-JKL';

  try {
    // Encrypt
    const { encrypted, salt } = RecoveryKeyService.encryptRecoveryKey(testRecoveryKey, testUserId);
    console.log('✅ Recovery key encrypted');
    console.log('   Encrypted:', encrypted.substring(0, 30) + '...');
    console.log('   Salt:', salt);

    // Decrypt
    const decrypted = RecoveryKeyService.decryptRecoveryKey(encrypted, salt, testUserId);
    console.log('✅ Recovery key decrypted:', decrypted);

    if (decrypted === testRecoveryKey) {
      console.log('✅ Encryption/Decryption successful!');
    } else {
      console.log('❌ Decryption mismatch!');
    }
  } catch (error: any) {
    console.log('❌ Recovery key test failed:', error.message);
  }

  console.log('\n✅ Service tests complete!\n');
}

testServices();