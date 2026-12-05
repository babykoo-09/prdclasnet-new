import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  attachSessionCookie,
  upgradeTemporaryLocalUser,
  verifyMutationOrigin,
} from '@/lib/auth/local-auth';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';

const UpgradeAccountSchema = z.object({
  name: z.string().trim().min(1, 'Nama wajib diisi').max(120),
  email: z.string().trim().email('Format email tidak valid'),
  password: z.string().min(6, 'Kata sandi minimal 6 karakter').max(128),
});

export async function POST(request: NextRequest) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }

  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!user.isTemporary) {
      return NextResponse.json({ error: 'Akun ini sudah berstatus permanen.' }, { status: 400 });
    }

    const body = await request.json();
    const parsed = UpgradeAccountSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Data konversi akun tidak valid.' },
        { status: 400 }
      );
    }

    if (isSupabaseConfigured) {
      const supabase = await createClient();
      const { data, error } = await supabase.auth.updateUser({
        email: parsed.data.email,
        password: parsed.data.password,
        data: { full_name: parsed.data.name },
      });

      if (error || !data.user) {
        return NextResponse.json(
          { error: error?.message || 'Gagal mengonversi akun tamu.' },
          { status: 400 }
        );
      }

      await supabase
        .from('profiles')
        .upsert({ id: data.user.id, full_name: parsed.data.name });

      return NextResponse.json({
        user: {
          id: data.user.id,
          email: data.user.email || parsed.data.email,
          name: parsed.data.name,
          isTemporary: false,
          plan: user.plan,
        },
        message: 'Akun sementara berhasil ditingkatkan menjadi akun permanen tanpa kehilangan proyek Anda.',
      });
    }

    const result = upgradeTemporaryLocalUser({
      userId: user.id,
      name: parsed.data.name,
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (result.error || !result.user) {
      return NextResponse.json(
        { error: result.error || 'Gagal mengonversi akun sementara.' },
        { status: result.status || 400 }
      );
    }

    const response = NextResponse.json({
      user: result.user,
      message: 'Akun sementara berhasil ditingkatkan menjadi akun permanen. Semua proyek Anda tetap aman.',
    });
    attachSessionCookie(response, request, result.user);
    return response;
  } catch {
    return NextResponse.json({ error: 'Gagal memproses konversi akun.' }, { status: 500 });
  }
}
