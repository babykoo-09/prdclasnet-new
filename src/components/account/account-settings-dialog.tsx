'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ShieldAlert, Sparkles, Trash2, UserCheck, KeyRound, GitBranch } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PLAN_CATALOG, type PlanTier } from '@/lib/billing/plans';

export interface AccountSummaryUser {
  id: string;
  email: string;
  name: string;
  isTemporary: boolean;
  plan: PlanTier;
  mode: 'supabase' | 'local';
}

interface AccountSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: AccountSummaryUser;
  initialTab?: 'profile' | 'upgrade' | 'security';
}

export function AccountSettingsDialog({
  open,
  onOpenChange,
  user,
  initialTab = 'profile',
}: AccountSettingsDialogProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'profile' | 'upgrade' | 'security'>(initialTab);
  const [name, setName] = useState(user.name);
  const [savingProfile, setSavingProfile] = useState(false);

  // Upgrade temp account state
  const [upgradeName, setUpgradeName] = useState(user.isTemporary ? '' : user.name);
  const [upgradeEmail, setUpgradeEmail] = useState('');
  const [upgradePassword, setUpgradePassword] = useState('');
  const [upgrading, setUpgrading] = useState(false);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  // Delete account state
  const [confirmDeleteText, setConfirmDeleteText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setName(user.name);
      setActiveTab(initialTab);
    }
    onOpenChange(nextOpen);
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ name }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Gagal memperbarui nama profil.');
        return;
      }
      toast.success('Nama profil berhasil diperbarui.');
      router.refresh();
    } catch {
      toast.error('Gagal terhubung ke server.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpgradeAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpgrading(true);
    try {
      const res = await fetch('/api/auth/upgrade-account', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          name: upgradeName,
          email: upgradeEmail,
          password: upgradePassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Gagal mengonversi akun sementara.');
        return;
      }
      toast.success(data.message || 'Akun berhasil menjadi akun permanen!');
      onOpenChange(false);
      router.refresh();
    } catch {
      toast.error('Gagal terhubung ke server.');
    } finally {
      setUpgrading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingPassword(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Gagal mengganti kata sandi.');
        return;
      }
      toast.success('Kata sandi berhasil diperbarui.');
      setCurrentPassword('');
      setNewPassword('');
    } catch {
      toast.error('Gagal terhubung ke server.');
    } finally {
      setChangingPassword(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (confirmDeleteText.trim().toUpperCase() !== 'HAPUS') {
      toast.error('Ketik HAPUS untuk mengonfirmasi penghapusan akun.');
      return;
    }

    setDeletingAccount(true);
    try {
      const res = await fetch('/api/auth/account', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Gagal menghapus akun.');
        return;
      }
      toast.success('Akun dan seluruh data proyek telah dihapus.');
      onOpenChange(false);
      router.replace('/login');
    } catch {
      toast.error('Gagal terhubung ke server.');
    } finally {
      setDeletingAccount(false);
    }
  };

  const planInfo = PLAN_CATALOG[user.plan];

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pengaturan Akun &amp; Lisensi</DialogTitle>
          <DialogDescription>
            Kelola profil workspace, keamanan akun, atau tingkatkan paket Anda.
          </DialogDescription>
        </DialogHeader>

        {/* Tab Strip */}
        <div className="flex flex-wrap gap-1.5 border-b-2 border-steel_blue-800 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`rounded-none border-2 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.06em] cursor-pointer ${
              activeTab === 'profile'
                ? 'border-deep_space_blue bg-deep_space_blue text-papaya_whip-900'
                : 'border-steel_blue-700 bg-transparent text-deep_space_blue hover:border-deep_space_blue'
            }`}
          >
            Profil &amp; Paket
          </button>
          {user.isTemporary && (
            <button
              type="button"
              onClick={() => setActiveTab('upgrade')}
              className={`rounded-none border-2 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.06em] cursor-pointer ${
                activeTab === 'upgrade'
                  ? 'border-brick_red bg-brick_red text-papaya_whip-900'
                  : 'border-brick_red bg-transparent text-brick_red hover:bg-brick_red hover:text-papaya_whip-900'
              }`}
            >
              Simpan Akun Permanen
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`rounded-none border-2 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.06em] cursor-pointer ${
              activeTab === 'security'
                ? 'border-deep_space_blue bg-deep_space_blue text-papaya_whip-900'
                : 'border-steel_blue-700 bg-transparent text-deep_space_blue hover:border-deep_space_blue'
            }`}
          >
            Keamanan &amp; Hapus
          </button>
        </div>

        {activeTab === 'profile' && (
          <div className="space-y-5">
            <div className="border-2 border-deep_space_blue bg-papaya_whip-700 p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-brick_red">
                  Paket Aktif
                </p>
                <p className="font-display text-lg text-deep_space_blue">
                  {planInfo.name}
                </p>
                <p className="text-xs text-steel_blue-200 font-mono">
                  Kuota maks: {planInfo.maxProjects} dokumen PRD
                </p>
              </div>
              <Link
                href="/pricing"
                onClick={() => onOpenChange(false)}
                className="inline-flex items-center gap-1.5 rounded-none border-2 border-deep_space_blue bg-deep_space_blue px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Upgrade Paket
              </Link>
            </div>

            <form onSubmit={handleUpdateProfile} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="acc-name">Nama Tampilan</Label>
                <Input
                  id="acc-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="acc-email">Email Workspace</Label>
                <Input id="acc-email" value={user.email} disabled />
              </div>

              <div className="border-2 border-steel_blue-800 bg-papaya_whip-800 px-3 py-2 text-xs text-steel_blue-200 flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-deep_space_blue shrink-0" />
                <span>
                  Status GitHub OAuth:{' '}
                  <strong className="text-deep_space_blue">
                    {user.mode === 'supabase' ? 'Terhubung dengan Supabase Auth' : 'Menunggu konfigurasi Supabase'}
                  </strong>
                </span>
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={savingProfile}>
                  {savingProfile ? 'Menyimpan...' : 'Simpan Profil'}
                </Button>
              </div>
            </form>
          </div>
        )}

        {activeTab === 'upgrade' && user.isTemporary && (
          <form onSubmit={handleUpgradeAccount} className="space-y-4">
            <div className="border-2 border-deep_space_blue border-l-4 border-l-brick_red bg-papaya_whip-700 p-3.5 text-xs text-deep_space_blue flex items-start gap-2.5">
              <UserCheck className="h-4 w-4 text-brick_red shrink-0 mt-0.5" />
              <p className="leading-[1.6]">
                Konversikan akun sementara Anda menjadi akun permanen. Seluruh proyek, 11 bab PRD, riwayat chat, dan versi tetap tersimpan aman.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="upg-name">Nama Lengkap</Label>
              <Input
                id="upg-name"
                value={upgradeName}
                onChange={(e) => setUpgradeName(e.target.value)}
                placeholder="Nama Anda"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="upg-email">Email Permanen</Label>
              <Input
                id="upg-email"
                type="email"
                value={upgradeEmail}
                onChange={(e) => setUpgradeEmail(e.target.value)}
                placeholder="nama@perusahaan.com"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="upg-pass">Kata Sandi Baru</Label>
              <Input
                id="upg-pass"
                type="password"
                minLength={6}
                value={upgradePassword}
                onChange={(e) => setUpgradePassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                required
              />
            </div>

            <div className="flex justify-end pt-2">
              <Button type="submit" disabled={upgrading}>
                {upgrading ? 'Mengonversi...' : 'Simpan Jadi Akun Permanen'}
              </Button>
            </div>
          </form>
        )}

        {activeTab === 'security' && (
          <div className="space-y-6">
            <form onSubmit={handleChangePassword} className="space-y-3 border-b-2 border-steel_blue-800 pb-5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue">
                <KeyRound className="h-4 w-4 text-brick_red" />
                Ganti Kata Sandi
              </div>
              {!user.isTemporary && (
                <div className="space-y-1.5">
                  <Label htmlFor="cur-pass">Kata Sandi Saat Ini</Label>
                  <Input
                    id="cur-pass"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="new-pass">Kata Sandi Baru</Label>
                <Input
                  id="new-pass"
                  type="password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  required
                />
              </div>
              <div className="flex justify-end">
                <Button type="submit" disabled={changingPassword}>
                  {changingPassword ? 'Memperbarui...' : 'Perbarui Kata Sandi'}
                </Button>
              </div>
            </form>

            <div className="border-2 border-brick_red bg-brick_red-900/20 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em] text-molten_lava">
                <ShieldAlert className="h-4 w-4" />
                Hapus Akun Permanen
              </div>
              <p className="text-xs text-deep_space_blue leading-[1.6]">
                Tindakan ini menghapus akun beserta seluruh dokumen PRD dan riwayat percakapan. Ketik{' '}
                <code className="font-mono font-bold">HAPUS</code> untuk melanjutkan.
              </p>
              <Input
                value={confirmDeleteText}
                onChange={(e) => setConfirmDeleteText(e.target.value)}
                placeholder="Ketik HAPUS"
              />
              <Button
                type="button"
                variant="destructive"
                onClick={handleDeleteAccount}
                disabled={deletingAccount || confirmDeleteText.trim().toUpperCase() !== 'HAPUS'}
                className="w-full"
              >
                <Trash2 className="h-4 w-4" />
                {deletingAccount ? 'Menghapus Akun...' : 'Hapus Akun Sekarang'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
