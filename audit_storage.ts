
import * as dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config();

const url = process.env.PARTNER_SUPABASE_URL!;
const key = process.env.PARTNER_SUPABASE_SECRET_KEY!;

console.log('🔍 Auditing Partner Storage at:', url);

const client = createClient(url, key);

async function auditStorage() {
  try {
    const { data: buckets, error: bucketError } = await client.storage.listBuckets();
    if (bucketError) {
      console.error('❌ Error listing buckets:', bucketError.message);
      return;
    }

    console.log('✅ Partner Buckets:', buckets.map(b => b.name));

    for (const bucket of buckets) {
      console.log(`\n📂 Listing content for bucket [${bucket.name}]:`);
      const { data: files, error: fileError } = await client.storage
        .from(bucket.name)
        .list('', { limit: 10 });
      
      if (fileError) {
        console.error(`  ❌ Error listing contents of ${bucket.name}:`, fileError.message);
        continue;
      }

      if (!files || files.length === 0) {
        console.log('  (Empty)');
      } else {
        files.forEach(f => {
          console.log(`  - ${f.name} (${f.id ? 'File' : 'Folder'})`);
        });
      }
    }
  } catch (err) {
    console.error('❌ Fatal error:', err);
  }
}

auditStorage();
