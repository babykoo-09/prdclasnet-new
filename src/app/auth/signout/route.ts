import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { clearSessionCookie, getRequestOrigin, verifyMutationOrigin } from '@/lib/auth/local-auth';
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const origin = getRequestOrigin(request);
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }

  const response = NextResponse.redirect(`${origin}/login`, {
    status: 303,
  });
  clearSessionCookie(response, request);
  return response;
}
