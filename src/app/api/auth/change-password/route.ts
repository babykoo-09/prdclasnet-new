import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  changeLocalUserPassword,
  verifyMutationOrigin,
} from '@/lib/auth/local-auth';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';

const ChangePasswordSchema = z.object({
  currentPassword: z.string().max(128).optional().default(''),
  newPassword: z.string().min(6, 'Kata sandi baru minimal 6 karakter').max(128),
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

    const body = await request.json();
    const parsed = ChangePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Kata sandi tidak valid.' },
        { status: 400 }
      );
    }

    if (isSupabaseConfigured) {
      const supabase = await createClient();
      const { error } = await supabase.auth.updateUser({
        password: parsed.data.newPassword,
      });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json({
        success: true,
        message: 'Kata sandi berhasil diperbarui.',
      });
    }

    const result = changeLocalUserPassword({
      userId: user.id,
      currentPassword: parsed.data.currentPassword,
      newPassword: parsed.data.newPassword,
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 400 });
    }

    return NextResponse.json({
      success: true,
      message: 'Kata sandi berhasil diperbarui.',
    });
  } catch {
    return NextResponse.json({ error: 'Gagal mengganti kata sandi.' }, { status: 500 });
  }
}
