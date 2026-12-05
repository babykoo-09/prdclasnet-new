import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import {
  attachSessionCookie,
  authenticateLocalUser,
  verifyMutationOrigin,
} from '@/lib/auth/local-auth';
import { previewStore } from '@/lib/supabase/preview-store';

const LoginSchema = z.object({
  email: z.string().trim().email('Format email tidak valid'),
  password: z.string().min(1, 'Kata sandi wajib diisi').max(128),
});

export async function POST(request: NextRequest) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = LoginSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Email atau kata sandi tidak valid.';
      return NextResponse.json({ error: firstIssue }, { status: 400 });
    }

    if (isSupabaseConfigured) {
      const supabase = await createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (error || !data.user) {
        return NextResponse.json(
          { error: error?.message || 'Email atau kata sandi tidak valid.' },
          { status: 401 }
        );
      }

      const { data: firstProject } = await supabase
        .from('projects')
        .select('id')
        .eq('owner_id', data.user.id)
        .is('deleted_at', null)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      return NextResponse.json({
        user: {
          id: data.user.id,
          email: data.user.email,
        },
        redirectTo: firstProject?.id ? `/projects/${firstProject.id}` : '/projects',
      });
    }

    const result = authenticateLocalUser(parsed.data);
    if (result.error || !result.user) {
      return NextResponse.json(
        { error: result.error || 'Email atau kata sandi tidak valid.' },
        { status: 401 }
      );
    }

    previewStore.seedStarterProjectsForUser(result.user.id);
    const projects = previewStore.listProjects(result.user.id);
    const redirectTo = projects.length > 0 ? `/projects/${projects[0].id}` : '/projects';

    const response = NextResponse.json({
      user: result.user,
      redirectTo,
    });
    attachSessionCookie(response, request, result.user);
    return response;
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan saat memproses login.' }, { status: 500 });
  }
}
