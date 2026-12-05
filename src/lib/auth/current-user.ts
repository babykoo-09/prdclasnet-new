import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import {
  getLocalUserById,
  SESSION_COOKIE_NAME,
  verifySessionToken,
  type SessionUser,
} from './local-auth';
import { normalizePlanTier } from '@/lib/billing/plans';

export interface AuthenticatedUser extends SessionUser {
  mode: 'supabase' | 'local';
}

export async function getCurrentUser(
  request?: NextRequest
): Promise<AuthenticatedUser | null> {
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return null;

    let plan = normalizePlanTier(
      (user.user_metadata?.plan as string | undefined) || 'free'
    );

    try {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role, full_name')
        .eq('id', user.id)
        .maybeSingle();

      if (profile?.role && typeof profile.role === 'string' && profile.role.startsWith('plan:')) {
        plan = normalizePlanTier(profile.role.slice(5));
      }
    } catch {
      // ignore optional profile lookup errors
    }

    return {
      id: user.id,
      email: user.email || 'pengguna@clasnet.app',
      name:
        (user.user_metadata?.full_name as string | undefined) ||
        user.email?.split('@')[0] ||
        'Pengguna',
      isTemporary: Boolean(user.is_anonymous),
      plan,
      mode: 'supabase',
    };
  }

  let token: string | undefined;
  if (request) {
    token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  } else {
    const cookieStore = await cookies();
    token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  }

  const verified = verifySessionToken(token);
  if (!verified) return null;

  const liveRecord = getLocalUserById(verified.id);
  const effectiveUser = liveRecord || verified;

  return {
    ...effectiveUser,
    mode: 'local',
  };
}
