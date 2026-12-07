'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, FileText, GitBranch } from 'lucide-react';

const hasSupabaseEnv = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

function getSafeRedirectPath(target: unknown): string {
  if (typeof target === 'string' && target.startsWith('/') && !target.startsWith('//')) {
    return target;
  }
  return '/projects';
}

export default function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();
  const queryClient = useQueryClient();
  const supabase = createClient();

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password.length < 6) {
      setError('Kata sandi minimal harus 6 karakter.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ name, email, password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal mendaftarkan akun.');
        setLoading(false);
        return;
      }

      if (data.requiresVerification) {
        setVerificationSent(true);
        toast.success(data.message || 'Silakan periksa email Anda untuk verifikasi.');
        setLoading(false);
        return;
      }

      const meRes = await fetch('/api/auth/me', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });

      if (!meRes.ok) {
        setError('Akun dibuat, namun sesi browser tidak tersimpan. Silakan coba masuk lewat halaman Login.');
        setLoading(false);
        return;
      }

      queryClient.clear();
      toast.success(data.message || 'Akun berhasil dibuat!');
      router.replace(getSafeRedirectPath(data.redirectTo));
      router.refresh();
    } catch {
      setError('Gagal terhubung ke server pendaftaran.');
      setLoading(false);
    }
  };

  const handleGithubLogin = async () => {
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'github',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (oauthError) {
      setError(oauthError.message);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center bg-papaya_whip-900 px-4 py-12 text-deep_space_blue">
      <div className="mx-auto w-full max-w-md">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-steel_blue-200 hover:text-deep_space_blue transition-colors mb-8"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Beranda
        </Link>

        <div className="rounded-none border-2 border-deep_space_blue border-t-4 border-t-brick_red bg-papaya_whip-800 p-8">
          <div className="mb-7">
            <div className="flex items-center gap-2.5 mb-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-none border-2 border-deep_space_blue bg-deep_space_blue text-papaya_whip-900">
                <FileText className="h-4 w-4" />
              </span>
              <span className="font-display text-base uppercase tracking-[-0.01em] text-deep_space_blue">
                Clasnet PRD
              </span>
            </div>
            <h1 className="font-display text-[32px] leading-[1.1] tracking-[-0.02em] text-deep_space_blue">
              Buat Akun Baru
            </h1>
            <p className="text-sm text-steel_blue-200 mt-2 leading-[1.6]">
              Daftarkan akun untuk menyimpan, menyunting, dan mengekspor dokumen PRD proyek Anda.
            </p>
          </div>

          {verificationSent ? (
            <div className="space-y-5">
              <div className="rounded-none border-2 border-deep_space_blue border-l-4 border-l-brick_red bg-papaya_whip-900 p-5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue">
                  <CheckCircle2 className="h-4 w-4 text-brick_red shrink-0" />
                  Verifikasi Email Terkirim
                </div>
                <p className="text-sm text-steel_blue-200 leading-[1.6]">
                  Kami telah mengirimkan tautan konfirmasi ke <strong className="text-deep_space_blue">{email}</strong>. Klik tautan tersebut lalu masuk ke workspace.
                </p>
              </div>
              <Link
                href="/login"
                className="w-full inline-flex items-center justify-center rounded-none border-2 border-deep_space_blue bg-deep_space_blue px-6 py-2.5 text-sm font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red transition-colors"
              >
                Lanjut ke Halaman Masuk
              </Link>
            </div>
          ) : (
            <>
              {hasSupabaseEnv ? (
                <>
                  <button
                    type="button"
                    onClick={handleGithubLogin}
                    className="w-full flex items-center justify-center gap-2.5 rounded-none border-2 border-deep_space_blue bg-papaya_whip-900 px-6 py-2.5 text-sm font-bold uppercase tracking-[0.06em] text-deep_space_blue hover:bg-deep_space_blue hover:text-papaya_whip-900 transition-colors cursor-pointer"
                  >
                    <GitBranch className="w-4 h-4" />
                    Daftar dengan GitHub
                  </button>

                  <div className="relative my-6">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t-2 border-steel_blue-800" />
                    </div>
                    <div className="relative flex justify-center text-[11px] font-bold uppercase tracking-[0.12em]">
                      <span className="bg-papaya_whip-800 px-3 text-steel_blue-300">atau daftar dengan email</span>
                    </div>
                  </div>
                </>
              ) : (
                <div className="mb-5 rounded-none border-2 border-steel_blue-800 bg-papaya_whip-700 px-3 py-2 text-[11px] text-steel_blue-200 flex items-center gap-2">
                  <GitBranch className="h-3.5 w-3.5 text-steel_blue-300 shrink-0" />
                  <span>GitHub OAuth aktif otomatis saat kredensial Supabase terpasang; saat ini pendaftaran langsung membuka workspace lokal persisten.</span>
                </div>
              )}

              <form onSubmit={handleRegister} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="register-name"
                    className="block text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue"
                  >
                    Nama Lengkap
                  </label>
                  <input
                    id="register-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-11 w-full rounded-none border-2 border-steel_blue-700 bg-papaya_whip-900 px-3.5 py-2 text-sm text-deep_space_blue placeholder:text-steel_blue-500 focus:border-deep_space_blue focus:outline-none focus:shadow-[0_0_0_2px_#fffcf6,0_0_0_4px_#003049]"
                    placeholder="Contoh: Budi Santoso"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="register-email"
                    className="block text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue"
                  >
                    Alamat Email
                  </label>
                  <input
                    id="register-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="h-11 w-full rounded-none border-2 border-steel_blue-700 bg-papaya_whip-900 px-3.5 py-2 text-sm text-deep_space_blue placeholder:text-steel_blue-500 focus:border-deep_space_blue focus:outline-none focus:shadow-[0_0_0_2px_#fffcf6,0_0_0_4px_#003049]"
                    placeholder="nama@perusahaan.com"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="register-password"
                    className="block text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue"
                  >
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <input
                      id="register-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-11 w-full rounded-none border-2 border-steel_blue-700 bg-papaya_whip-900 px-3.5 py-2 pr-10 text-sm text-deep_space_blue placeholder:text-steel_blue-500 focus:border-deep_space_blue focus:outline-none focus:shadow-[0_0_0_2px_#fffcf6,0_0_0_4px_#003049]"
                      placeholder="Minimal 6 karakter"
                      required
                      minLength={6}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-steel_blue-300 hover:text-deep_space_blue cursor-pointer"
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="register-confirm-password"
                    className="block text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue"
                  >
                    Konfirmasi Kata Sandi
                  </label>
                  <input
                    id="register-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="h-11 w-full rounded-none border-2 border-steel_blue-700 bg-papaya_whip-900 px-3.5 py-2 text-sm text-deep_space_blue placeholder:text-steel_blue-500 focus:border-deep_space_blue focus:outline-none focus:shadow-[0_0_0_2px_#fffcf6,0_0_0_4px_#003049]"
                    placeholder="Ulangi kata sandi"
                    required
                    minLength={6}
                  />
                  <p className="text-xs text-steel_blue-200 mt-1">Gunakan minimal 6 karakter.</p>
                </div>

                {error && (
                  <div className="rounded-none border-2 border-brick_red bg-brick_red-900/40 px-3.5 py-2.5 text-xs font-bold text-molten_lava">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-none border-2 border-deep_space_blue bg-deep_space_blue px-6 py-2.5 text-sm font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red active:border-molten_lava active:bg-molten_lava disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  {loading ? 'Mendaftarkan...' : 'Buat Akun & Masuk Workspace'}
                </button>
              </form>
            </>
          )}

          <p className="mt-6 pt-5 border-t-2 border-steel_blue-800 text-center text-sm text-steel_blue-200">
            Sudah punya akun?{' '}
            <Link
              href="/login"
              className="font-bold uppercase text-xs tracking-[0.04em] text-brick_red underline underline-offset-4 hover:text-molten_lava"
            >
              Masuk di sini
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
