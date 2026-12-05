import { createBrowserClient } from '@supabase/ssr';
import { isSupabaseConfigured } from './config';

export function createClient() {
  if (!isSupabaseConfigured) {
    return {
      auth: {
        getUser: async () => ({ data: { user: null }, error: null }),
        signInWithPassword: async () => ({
          data: { user: null, session: null },
          error: { message: 'Kredensial Supabase belum dikonfigurasi di .env.local. Gunakan Mode Pratinjau atau tambahkan NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY.' },
        }),
        signUp: async () => ({
          data: { user: null, session: null },
          error: { message: 'Kredensial Supabase belum dikonfigurasi di .env.local.' },
        }),
        signInWithOAuth: async () => ({
          data: { provider: 'github', url: null },
          error: { message: 'Supabase belum dikonfigurasi.' },
        }),
        signOut: async () => ({ error: null }),
      },
    } as unknown as ReturnType<typeof createBrowserClient>;
  }

  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
