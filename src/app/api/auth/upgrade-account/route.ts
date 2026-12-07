import { NextRequest, NextResponse } from 'next/server';
import { verifyMutationOrigin } from '@/lib/auth/local-auth';

export async function POST(request: NextRequest) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }

  return NextResponse.json(
    {
      error:
        'Fitur konversi akun sementara telah dinonaktifkan karena semua pengguna menggunakan akun terdaftar.',
    },
    { status: 410 }
  );
}
