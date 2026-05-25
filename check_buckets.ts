
import { partnerSupabaseAdmin } from './src/config/supabase.config';

async function listBuckets() {
  try {
    const { data, error } = await partnerSupabaseAdmin.storage.listBuckets();
    if (error) {
      console.error('❌ Error listing buckets:', error.message);
      return;
    }
    console.log('✅ Partner Buckets:', data.map(b => b.name));
  } catch (err) {
    console.error('❌ Fatal error:', err);
  }
}

listBuckets();
