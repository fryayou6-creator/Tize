import { createClient, type SupabaseClient } from '@supabase/supabase-js';

interface ImportMetaWithEnv {
  env?: Record<string, string | undefined>;
}

function readSupabaseConfig(): { url: string; anonKey: string } {
  let viteUrl: string | undefined;
  let viteAnonKey: string | undefined;

  try {
    const meta = import.meta as unknown as ImportMetaWithEnv;
    viteUrl = meta.env?.VITE_SUPABASE_URL;
    viteAnonKey = meta.env?.VITE_SUPABASE_ANON_KEY;
  } catch {
    // import.meta.env unavailable in Next.js server/webpack context
  }

  const url = (
    viteUrl ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  ).trim();

  const anonKey = (
    viteAnonKey ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  return { url, anonKey };
}

const config = readSupabaseConfig();

export const supabaseUrl = config.url;
export const supabaseAnonKey = config.anonKey;

export const SUPABASE_MISSING_CONFIG_MSG =
  'Sèvè Supabase poko konfigire (VITE_SUPABASE_URL oswa VITE_SUPABASE_ANON_KEY manke). Ou ka kontinye jwe nan Mòd Gratis oswa kont Bot Enbatab.';

export const isSupabaseConfigured = Boolean(config.url && config.anonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(config.url, config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;
