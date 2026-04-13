import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const customerSupabaseUrl = process.env.CUSTOMER_SUPABASE_URL!;
const customerSupabaseSecretKey = process.env.CUSTOMER_SUPABASE_SECRET_KEY!;
const partnerSupabaseUrl = process.env.PARTNER_SUPABASE_URL!;
const partnerSupabaseSecretKey = process.env.PARTNER_SUPABASE_SECRET_KEY!;

const adminClientOptions = {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
};

export const supabase: SupabaseClient = createClient(supabaseUrl, supabaseServiceKey);

export const supabaseAdmin: SupabaseClient = createClient(
  supabaseUrl,
  supabaseServiceKey,
  adminClientOptions,
);

export const customerSupabaseAdmin: SupabaseClient = createClient(
  customerSupabaseUrl,
  customerSupabaseSecretKey,
  adminClientOptions,
);

export const partnerSupabaseAdmin: SupabaseClient = createClient(
  partnerSupabaseUrl,
  partnerSupabaseSecretKey,
  adminClientOptions,
);

console.log('✅ Supabase client initialized successfully');
export default supabase;
