'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { LogOut, Settings, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  AccountSettingsDialog,
  type AccountSummaryUser,
} from './account-settings-dialog';
import { PLAN_CATALOG } from '@/lib/billing/plans';

export function DashboardHeaderControls({ user }: { user: AccountSummaryUser }) {
  const router = useRouter();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [initialTab, setInitialTab] = useState<'profile' | 'upgrade' | 'security'>('profile');
  const [loggingOut, setLoggingOut] = useState(false);

  const openTab = (tab: 'profile' | 'upgrade' | 'security') => {
    setInitialTab(tab);
    setSettingsOpen(true);
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      toast.success('Anda telah keluar dari workspace.');
      router.replace('/login');
    } catch {
      toast.error('Gagal memproses keluar.');
      setLoggingOut(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-2.5 min-w-0">
        {user.isTemporary ? (
          <button
            type="button"
            onClick={() => openTab('upgrade')}
            className="hidden md:inline-flex items-center gap-1.5 border-2 border-brick_red bg-brick_red px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-papaya_whip-900 hover:bg-molten_lava transition-colors cursor-pointer shrink-0"
            title="Klik untuk mengubah akun sementara menjadi akun permanen"
          >
            <UserCheck className="h-3 w-3" />
            Simpan Akun
          </button>
        ) : (
          <Link
            href="/pricing"
            className="hidden md:inline-flex items-center border-2 border-steel_blue-500/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-papaya_whip-400 hover:border-papaya_whip-900 transition-colors shrink-0"
          >
            {PLAN_CATALOG[user.plan].name}
          </Link>
        )}

        <span className="hidden sm:inline font-mono text-xs text-steel_blue-800 truncate max-w-[200px]">
          {user.email}
        </span>

        <button
          type="button"
          onClick={() => openTab('profile')}
          className="inline-flex items-center gap-1.5 rounded-none border-2 border-steel_blue-500/70 bg-transparent px-3 py-1.5 text-xs font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-papaya_whip-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          aria-label="Pengaturan Akun"
        >
          <Settings className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Akun</span>
        </button>

        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="inline-flex items-center gap-1.5 rounded-none border-2 border-steel_blue-500/70 bg-transparent px-3 py-1.5 text-xs font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red active:border-molten_lava active:bg-molten_lava transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40"
        >
          <LogOut className="h-3.5 w-3.5" />
          Keluar
        </button>
      </div>

      <AccountSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        user={user}
        initialTab={initialTab}
      />
    </>
  );
}
