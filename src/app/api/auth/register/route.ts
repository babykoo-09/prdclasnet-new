import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import {
  attachSessionCookie,
  registerLocalUser,
  verifyMutationOrigin,
} from '@/lib/auth/local-auth';
import { previewStore } from '@/lib/supabase/preview-store';

const RegisterSchema = z.object({
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().email('Format email tidak valid'),
  password: z.string().min(6, 'Kata sandi minimal 6 karakter').max(128),
});

export async function POST(request: NextRequest) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = RegisterSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Data pendaftaran tidak valid.';
      return NextResponse.json({ error: firstIssue }, { status: 400 });
    }

    if (isSupabaseConfigured) {
      const supabase = await createClient();
      const { data, error } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: {
          data: parsed.data.name ? { full_name: parsed.data.name, plan: 'free' } : { plan: 'free' },
          emailRedirectTo: `${new URL(request.url).origin}/auth/callback`,
        },
      });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }

      const needsEmailVerification = !data.session;
      return NextResponse.json(
        {
          user: data.user ? { id: data.user.id, email: data.user.email } : null,
          requiresVerification: needsEmailVerification,
          redirectTo: needsEmailVerification ? undefined : '/projects',
          message: needsEmailVerification
            ? 'Pendaftaran berhasil! Silakan periksa email Anda untuk tautan verifikasi.'
            : 'Pendaftaran berhasil! Selamat datang di workspace.',
        },
        { status: 201 }
      );
    }

    const result = registerLocalUser(parsed.data);
    if (result.error || !result.user) {
      return NextResponse.json(
        { error: result.error || 'Gagal mendaftarkan akun.' },
        { status: result.status || 400 }
      );
    }

    previewStore.seedStarterProjectsForUser(result.user.id);
    const projects = previewStore.listProjects(result.user.id);
    const redirectTo = projects.length > 0 ? `/projects/${projects[0].id}` : '/projects';

    const response = NextResponse.json(
      {
        user: result.user,
        requiresVerification: false,
        redirectTo,
        message: 'Akun berhasil dibuat. Mengarahkan ke workspace...',
      },
      { status: 201 }
    );
    attachSessionCookie(response, request, result.user);
    return response;
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan saat memproses pendaftaran.' }, { status: 500 });
  }
}
