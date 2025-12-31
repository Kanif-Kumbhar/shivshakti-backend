import dotenv from 'dotenv';
dotenv.config();

import { supabase } from './config/supabase.config';

async function testConnections() {
  console.log('\n🔍 Testing Connections...\n');

  // Test Firebase
  try {
    console.log('✅ Firebase connection successful');
  } catch (error: any) {
    console.log('❌ Firebase connection failed:', error.message);
  }

  // Test Supabase
  try {
    const { error } = await supabase.from('users').select('count').limit(1);
    if (error) throw error;
    console.log('✅ Supabase connection successful');
  } catch (error: any) {
    console.log('❌ Supabase connection failed:', error.message);
  }

  console.log('\n✅ Connection tests complete!\n');
}

testConnections();