
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const url = process.env.PARTNER_SUPABASE_URL;
const key = process.env.PARTNER_SUPABASE_SECRET_KEY;

console.log('🔍 Checking Partner Storage...');
console.log('URL:', url);

const client = createClient(url, key);

client.storage.listBuckets()
  .then(({ data, error }) => {
    if (error) {
      console.error('❌ Error:', error.message);
      process.exit(1);
    }
    console.log('✅ Buckets:', data.map(b => b.name));
    process.exit(0);
  })
  .catch(err => {
    console.error('❌ Fatal:', err);
    process.exit(1);
  });
