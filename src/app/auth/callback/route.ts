import { createClient } from '@/lib/supabase/server';
import { getRequestOrigin } from '@/lib/auth/local-auth';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const origin = getRequestOrigin(request);

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    
    if (error) {
      console.error('Auth callback error:', error);
      return NextResponse.redirect(`${origin}/login?error=auth_failed`);
    }
  }

  // Setelah sukses login/register, arahkan ke dashboard
  return NextResponse.redirect(`${origin}/projects`);
}
