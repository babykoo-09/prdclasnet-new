import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  clearSessionCookie,
  deleteLocalUserAccount,
  verifyMutationOrigin,
} from '@/lib/auth/local-auth';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';

export async function DELETE(request: NextRequest) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }

  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (isSupabaseConfigured) {
      const supabase = await createClient();
      await supabase
        .from('projects')
        .update({ deleted_at: new Date().toISOString() })
        .eq('owner_id', user.id);
      await supabase.from('profiles').delete().eq('id', user.id);
      await supabase.auth.signOut();

      const response = NextResponse.json({
        success: true,
        message: 'Data profil dan proyek dihapus, sesi Anda telah diakhiri.',
      });
      clearSessionCookie(response, request);
      return response;
    }

    deleteLocalUserAccount(user.id);
    const response = NextResponse.json({
      success: true,
      message: 'Akun dan seluruh data proyek lokal telah dihapus permanen.',
    });
    clearSessionCookie(response, request);
    return response;
  } catch {
    return NextResponse.json({ error: 'Gagal menghapus akun.' }, { status: 500 });
  }
}
