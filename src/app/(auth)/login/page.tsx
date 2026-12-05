'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Copy,
  Check,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Zap,
  GitBranch,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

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

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [tempLoading, setTempLoading] = useState(false);
  const [tempCredentials, setTempCredentials] = useState<{ email: string; password: string } | null>(null);
  const [copiedField, setCopiedField] = useState<'email' | 'password' | null>(null);
  const [error, setError] = useState('');

  // Forgot / Reset Password Modal
  const [resetOpen, setResetOpen] = useState(false);
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetMessage, setResetMessage] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const router = useRouter();
  const supabase = createClient();

  const navigateToWorkspace = async (redirectTarget: unknown) => {
    const safeTarget = getSafeRedirectPath(redirectTarget);
    const meRes = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });

    if (!meRes.ok) {
      setError('Sesi autentikasi gagal disimpan oleh browser. Pastikan cookie diizinkan lalu coba masuk lagi.');
      return false;
    }

    router.replace(safeTarget);
    return true;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Email atau kata sandi tidak valid.');
        setLoading(false);
        return;
      }

      toast.success('Berhasil masuk ke workspace');
      const ok = await navigateToWorkspace(data.redirectTo);
      if (!ok) {
        setLoading(false);
      }
    } catch {
      setError('Gagal terhubung ke server autentikasi.');
      setLoading(false);
    }
  };

  const handleTemporaryAccount = async (autoSignIn: boolean) => {
    setTempLoading(true);
    setError('');

    try {
      const res = await fetch('/api/auth/temp-account', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ autoSignIn }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal membuat akun sementara.');
        setTempLoading(false);
        return;
      }

      if (data.temporaryCredentials) {
        setTempCredentials(data.temporaryCredentials);
        setEmail(data.temporaryCredentials.email);
        setPassword(data.temporaryCredentials.password);
      }

      if (autoSignIn) {
        toast.success(`Masuk sebagai akun sementara (${data.user?.email || 'Tamu'})`);
        const ok = await navigateToWorkspace(data.redirectTo);
        if (!ok) {
          setTempLoading(false);
        }
        return;
      }

      toast.success('Akun sementara berhasil dibuat dan diisikan ke form.');
    } catch {
      setError('Gagal membuat akun sementara.');
    } finally {
      setTempLoading(false);
    }
  };

  const handleCopy = async (value: string, field: 'email' | 'password') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      toast.error('Tidak dapat menyalin ke clipboard.');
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

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetBusy(true);
    setResetError('');
    setResetMessage('');
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ email: resetEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResetError(data.error || 'Gagal meminta reset kata sandi.');
        return;
      }

      if (data.mode === 'local' && data.resetToken) {
        setResetToken(data.resetToken);
        setResetMessage(data.message || 'Token reset siap digunakan.');
        setResetStep('confirm');
      } else {
        setResetMessage(data.message || 'Silakan periksa email Anda untuk tautan reset.');
      }
    } catch {
      setResetError('Gagal menghubungi server reset kata sandi.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetBusy(true);
    setResetError('');
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ token: resetToken, newPassword: resetNewPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResetError(data.error || 'Gagal mengatur ulang kata sandi.');
        return;
      }

      toast.success('Kata sandi berhasil diperbarui. Silakan masuk.');
      setEmail(resetEmail);
      setPassword('');
      setResetOpen(false);
      setResetStep('request');
      setResetToken('');
      setResetNewPassword('');
      setResetMessage('');
    } catch {
      setResetError('Gagal menghubungi server reset kata sandi.');
    } finally {
      setResetBusy(false);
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
              Masuk ke Workspace
            </h1>
            <p className="text-sm text-steel_blue-200 mt-2 leading-[1.6]">
              Masuk dengan akun Anda atau gunakan akun sementara untuk langsung membuka editor PRD.
            </p>
          </div>

          {/* Temporary Account Quick Access Card */}
          <div className="mb-6 rounded-none border-2 border-deep_space_blue border-l-4 border-l-brick_red bg-papaya_whip-900 p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <KeyRound className="h-4 w-4 text-brick_red shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red">
                  Akun Sementara Workspace
                </p>
                <p className="text-xs text-steel_blue-200 mt-1 leading-[1.6]">
                  Ingin langsung mencoba? Buat akun sementara berisi proyek contoh dan dapat ditingkatkan kapan saja.
                </p>
              </div>
            </div>

            {tempCredentials && (
              <div className="border-2 border-steel_blue-700 bg-papaya_whip-700 p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold uppercase tracking-[0.06em] text-steel_blue-200">Email:</span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <code className="font-mono font-bold text-deep_space_blue truncate">
                      {tempCredentials.email}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(tempCredentials.email, 'email')}
                      className="p-1 border border-steel_blue-700 bg-papaya_whip-900 text-deep_space_blue hover:border-deep_space_blue cursor-pointer"
                      aria-label="Salin email sementara"
                    >
                      {copiedField === 'email' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold uppercase tracking-[0.06em] text-steel_blue-200">Sandi:</span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <code className="font-mono font-bold text-deep_space_blue truncate">
                      {tempCredentials.password}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(tempCredentials.password, 'password')}
                      className="p-1 border border-steel_blue-700 bg-papaya_whip-900 text-deep_space_blue hover:border-deep_space_blue cursor-pointer"
                      aria-label="Salin kata sandi sementara"
                    >
                      {copiedField === 'password' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={tempLoading || loading}
                onClick={() => handleTemporaryAccount(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-none border-2 border-deep_space_blue bg-deep_space_blue px-3 py-2 text-[11px] font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red active:border-molten_lava active:bg-molten_lava disabled:opacity-35 transition-colors cursor-pointer"
              >
                <Zap className="h-3.5 w-3.5" />
                {tempLoading ? 'Menyiapkan...' : 'Masuk Instan'}
              </button>
              <button
                type="button"
                disabled={tempLoading || loading}
                onClick={() => handleTemporaryAccount(false)}
                className="inline-flex items-center justify-center gap-1.5 rounded-none border-2 border-deep_space_blue bg-transparent px-3 py-2 text-[11px] font-bold uppercase tracking-[0.06em] text-deep_space_blue hover:bg-deep_space_blue hover:text-papaya_whip-900 disabled:opacity-35 transition-colors cursor-pointer"
              >
                Buat Kredensial
              </button>
            </div>
          </div>

          {hasSupabaseEnv ? (
            <>
              <button
                type="button"
                onClick={handleGithubLogin}
                className="w-full flex items-center justify-center gap-2.5 rounded-none border-2 border-deep_space_blue bg-papaya_whip-900 px-6 py-2.5 text-sm font-bold uppercase tracking-[0.06em] text-deep_space_blue hover:bg-deep_space_blue hover:text-papaya_whip-900 transition-colors cursor-pointer"
              >
                <GitBranch className="w-4 h-4" />
                Masuk dengan GitHub
              </button>

              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t-2 border-steel_blue-800" />
                </div>
                <div className="relative flex justify-center text-[11px] font-bold uppercase tracking-[0.12em]">
                  <span className="bg-papaya_whip-800 px-3 text-steel_blue-300">atau masuk dengan email</span>
                </div>
              </div>
            </>
          ) : (
            <div className="mb-5 rounded-none border-2 border-steel_blue-800 bg-papaya_whip-700 px-3 py-2 text-[11px] text-steel_blue-200 flex items-center gap-2">
              <GitBranch className="h-3.5 w-3.5 text-steel_blue-300 shrink-0" />
              <span>GitHub OAuth aktif otomatis saat kredensial Supabase terpasang; saat ini menggunakan penyimpanan lokal persisten.</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="login-email"
                className="block text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue"
              >
                Alamat Email
              </label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-11 w-full rounded-none border-2 border-steel_blue-700 bg-papaya_whip-900 px-3.5 py-2 text-sm text-deep_space_blue placeholder:text-steel_blue-500 focus:border-deep_space_blue focus:outline-none focus:shadow-[0_0_0_2px_#fffcf6,0_0_0_4px_#003049]"
                placeholder="nama@perusahaan.com"
                required
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue"
                >
                  Kata Sandi
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setResetEmail(email);
                    setResetError('');
                    setResetMessage('');
                    setResetStep('request');
                    setResetOpen(true);
                  }}
                  className="text-[11px] font-bold uppercase tracking-[0.04em] text-brick_red underline underline-offset-4 hover:text-molten_lava cursor-pointer"
                >
                  Lupa Kata Sandi?
                </button>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 w-full rounded-none border-2 border-steel_blue-700 bg-papaya_whip-900 px-3.5 py-2 pr-10 text-sm text-deep_space_blue placeholder:text-steel_blue-500 focus:border-deep_space_blue focus:outline-none focus:shadow-[0_0_0_2px_#fffcf6,0_0_0_4px_#003049]"
                  placeholder="Masukkan kata sandi"
                  required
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

            {error && (
              <div className="rounded-none border-2 border-brick_red bg-brick_red-900/40 px-3.5 py-2.5 text-xs font-bold text-molten_lava">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || tempLoading}
              className="w-full rounded-none border-2 border-deep_space_blue bg-deep_space_blue px-6 py-2.5 text-sm font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red active:border-molten_lava active:bg-molten_lava disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {loading ? 'Memverifikasi...' : 'Masuk ke Penyusun PRD'}
            </button>
          </form>

          <p className="mt-6 pt-5 border-t-2 border-steel_blue-800 text-center text-sm text-steel_blue-200">
            Belum memiliki akun?{' '}
            <Link
              href="/register"
              className="font-bold uppercase text-xs tracking-[0.04em] text-brick_red underline underline-offset-4 hover:text-molten_lava"
            >
              Daftar Sekarang
            </Link>
          </p>
        </div>
      </div>

      {/* Reset Password Dialog */}
      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset Kata Sandi</DialogTitle>
            <DialogDescription>
              {resetStep === 'request'
                ? 'Masukkan email terdaftar untuk menerima token atau tautan pemulihan kata sandi.'
                : 'Masukkan token verifikasi dan kata sandi baru akun Anda.'}
            </DialogDescription>
          </DialogHeader>

          {resetStep === 'request' ? (
            <form onSubmit={handleRequestReset} className="space-y-4 py-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="reset-email"
                  className="block text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue"
                >
                  Alamat Email Akun
                </label>
                <input
                  id="reset-email"
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  className="h-11 w-full rounded-none border-2 border-steel_blue-700 bg-papaya_whip-900 px-3.5 py-2 text-sm text-deep_space_blue focus:border-deep_space_blue focus:outline-none"
                  placeholder="nama@perusahaan.com"
                  required
                />
              </div>

              {resetError && (
                <div className="border-2 border-brick_red bg-brick_red-900/40 px-3 py-2 text-xs font-bold text-molten_lava">
                  {resetError}
                </div>
              )}

              {resetMessage && (
                <div className="border-2 border-deep_space_blue bg-papaya_whip-700 px-3 py-2 text-xs text-deep_space_blue">
                  {resetMessage}
                </div>
              )}

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setResetOpen(false)} disabled={resetBusy}>
                  Batal
                </Button>
                <Button type="submit" disabled={resetBusy}>
                  {resetBusy ? 'Memproses...' : 'Kirim Permintaan Reset'}
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <form onSubmit={handleConfirmReset} className="space-y-4 py-2">
              {resetMessage && (
                <div className="border-2 border-deep_space_blue bg-papaya_whip-700 px-3 py-2 text-xs text-deep_space_blue">
                  {resetMessage}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="reset-token"
                  className="block text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue"
                >
                  Token Reset
                </label>
                <input
                  id="reset-token"
                  type="text"
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  className="h-11 w-full rounded-none border-2 border-steel_blue-700 bg-papaya_whip-900 px-3.5 py-2 font-mono text-xs text-deep_space_blue focus:border-deep_space_blue focus:outline-none"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reset-new-password"
                  className="block text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue"
                >
                  Kata Sandi Baru
                </label>
                <input
                  id="reset-new-password"
                  type="password"
                  value={resetNewPassword}
                  onChange={(e) => setResetNewPassword(e.target.value)}
                  className="h-11 w-full rounded-none border-2 border-steel_blue-700 bg-papaya_whip-900 px-3.5 py-2 text-sm text-deep_space_blue focus:border-deep_space_blue focus:outline-none"
                  placeholder="Minimal 6 karakter"
                  minLength={6}
                  required
                />
              </div>

              {resetError && (
                <div className="border-2 border-brick_red bg-brick_red-900/40 px-3 py-2 text-xs font-bold text-molten_lava">
                  {resetError}
                </div>
              )}

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setResetStep('request')} disabled={resetBusy}>
                  Kembali
                </Button>
                <Button type="submit" disabled={resetBusy}>
                  {resetBusy ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
