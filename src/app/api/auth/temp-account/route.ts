import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import {
  attachSessionCookie,
  createTemporaryLocalUser,
  verifyMutationOrigin,
} from '@/lib/auth/local-auth';
import { previewStore } from '@/lib/supabase/preview-store';

export async function POST(request: NextRequest) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }

  try {
    let autoSignIn = true;
    try {
      const body = await request.json();
      if (body && typeof body.autoSignIn === 'boolean') {
        autoSignIn = body.autoSignIn;
      }
    } catch {
      // Empty body defaults to autoSignIn = true
    }

    if (isSupabaseConfigured) {
      const supabase = await createClient();
      const { data, error } = await supabase.auth.signInAnonymously();
      if (error || !data.user) {
        return NextResponse.json(
          {
            error:
              error?.message ||
              'Akun tamu anonim belum diaktifkan pada proyek Supabase Anda. Silakan daftar dengan email atau aktifkan Anonymous Sign-Ins.',
          },
          { status: 400 }
        );
      }

      return NextResponse.json({
        user: {
          id: data.user.id,
          email: data.user.email || 'Tamu Workspace',
          isTemporary: true,
        },
        signedIn: true,
        redirectTo: '/projects',
      });
    }

    const { user, temporaryPassword } = createTemporaryLocalUser();
    previewStore.seedStarterProjectsForUser(user.id);
    const projects = previewStore.listProjects(user.id);
    const redirectTo = projects.length > 0 ? `/projects/${projects[0].id}` : '/projects';

    const response = NextResponse.json(
      {
        user,
        temporaryCredentials: {
          email: user.email,
          password: temporaryPassword,
        },
        signedIn: autoSignIn,
        redirectTo: autoSignIn ? redirectTo : undefined,
      },
      { status: 201 }
    );

    if (autoSignIn) {
      attachSessionCookie(response, request, user);
    }

    return response;
  } catch {
    return NextResponse.json({ error: 'Gagal membuat akun sementara.' }, { status: 500 });
  }
}
