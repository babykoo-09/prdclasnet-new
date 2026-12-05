import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  attachSessionCookie,
  updateLocalUserProfile,
  verifyMutationOrigin,
} from '@/lib/auth/local-auth';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';

const ProfileUpdateSchema = z.object({
  name: z.string().trim().min(1, 'Nama profil wajib diisi').max(120),
});

export async function PATCH(request: NextRequest) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }

  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = ProfileUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Nama profil tidak valid.' },
        { status: 400 }
      );
    }

    if (isSupabaseConfigured) {
      const supabase = await createClient();
      const { error } = await supabase.auth.updateUser({
        data: { full_name: parsed.data.name },
      });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      await supabase
        .from('profiles')
        .upsert({ id: user.id, full_name: parsed.data.name });

      return NextResponse.json({
        user: { ...user, name: parsed.data.name },
        message: 'Nama profil berhasil diperbarui.',
      });
    }

    const updated = updateLocalUserProfile({
      userId: user.id,
      name: parsed.data.name,
    });
    if (updated.error || !updated.user) {
      return NextResponse.json(
        { error: updated.error || 'Gagal memperbarui profil.' },
        { status: updated.status || 400 }
      );
    }

    const response = NextResponse.json({
      user: updated.user,
      message: 'Nama profil berhasil diperbarui.',
    });
    attachSessionCookie(response, request, updated.user);
    return response;
  } catch {
    return NextResponse.json({ error: 'Gagal memperbarui profil.' }, { status: 500 });
  }
}
