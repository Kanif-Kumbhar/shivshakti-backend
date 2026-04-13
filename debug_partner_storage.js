
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const url = process.env.PARTNER_SUPABASE_URL;
const key = process.env.PARTNER_SUPABASE_SECRET_KEY;

async function checkStorageTables() {
  const client = createClient(url, key);
  
  console.log('🔍 Querying Storage metadata from database...');
  
  try {
    // Try to query storage schemas if permissions allow
    const { data: buckets, error: bucketError } = await client
      .from('buckets')
      .select('*')
      .schema('storage');
    
    if (bucketError) {
      console.error('❌ Error querying storage.buckets:', bucketError.message);
    } else {
      console.log('✅ Found Buckets in DB:', buckets.map(b => b.name));
    }

    const { data: objects, error: objectError } = await client
      .from('objects')
      .select('name, bucket_id')
      .limit(5)
      .schema('storage');

    if (objectError) {
      console.error('❌ Error querying storage.objects:', objectError.message);
    } else {
      console.log('✅ Sample Objects in DB:', objects);
    }
  } catch (err) {
    console.error('❌ Fatal error:', err);
  }
}

checkStorageTables();
