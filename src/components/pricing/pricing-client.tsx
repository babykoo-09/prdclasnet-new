'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Loader2, Mail, MessageSquare, ShieldCheck, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import {
  PLAN_CATALOG,
  PURCHASABLE_PLANS,
  type PlanTier,
} from '@/lib/billing/plans';

interface PricingClientProps {
  initialStatus: {
    authenticated: boolean;
    plan: PlanTier;
    used: number;
    limit: number;
  };
}

export function PricingClient({ initialStatus }: PricingClientProps) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [processingPlan, setProcessingPlan] = useState<PlanTier | null>(null);
  const [lastCheckoutUrl, setLastCheckoutUrl] = useState<string | null>(null);

  const handleSelectPlan = async (planId: PlanTier) => {
    if (!status.authenticated) {
      toast.info('Silakan masuk atau buat akun terlebih dahulu untuk mengaktifkan paket.');
      router.push('/register');
      return;
    }

    setProcessingPlan(planId);
    setLastCheckoutUrl(null);
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          planId,
          activateImmediately: true,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Gagal memproses checkout paket.');
        return;
      }

      if (data.requiresExternalCheckout && data.checkoutUrl) {
        setLastCheckoutUrl(data.checkoutUrl);
        toast.success('Tautan checkout pembayaran siap dibuka.');
        return;
      }

      const nextPlan = (data.plan || planId) as PlanTier;
      setStatus((prev) => ({
        ...prev,
        plan: nextPlan,
        limit: PLAN_CATALOG[nextPlan].maxProjects,
      }));
      toast.success(data.message || `Paket ${PLAN_CATALOG[nextPlan].name} aktif!`);
      router.refresh();
    } catch {
      toast.error('Gagal terhubung ke layanan checkout.');
    } finally {
      setProcessingPlan(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-16">
      <div className="mb-10 text-center max-w-2xl mx-auto">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red mb-3">
          Lisensi &amp; Kuota
        </p>
        <h1 className="font-display text-[38px] sm:text-[52px] leading-[1.08] tracking-[-0.03em] text-deep_space_blue text-balance mb-4">
          Pilih kapasitas penyusunan PRD tim Anda
        </h1>
        <p className="text-base sm:text-xl text-steel_blue-200 leading-[1.65]">
          Pembayaran sekali di muka tanpa langganan berulang yang rumit.
        </p>
      </div>

      {status.authenticated && (
        <div className="mb-10 border-2 border-deep_space_blue border-l-4 border-l-brick_red bg-papaya_whip-700 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs space-y-0.5">
            <p className="font-bold uppercase tracking-[0.08em] text-brick_red">
              Status Lisensi Saat Ini
            </p>
            <p className="text-sm font-bold text-deep_space_blue">
              {PLAN_CATALOG[status.plan].name} · Kuota terpakai {status.used}/{status.limit} PRD
            </p>
          </div>
          <Link
            href="/projects"
            className="inline-flex items-center justify-center rounded-none border-2 border-deep_space_blue bg-deep_space_blue px-4 py-2 text-xs font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red transition-colors"
          >
            Kembali ke Workspace
          </Link>
        </div>
      )}

      {lastCheckoutUrl && (
        <div className="mb-8 border-2 border-deep_space_blue bg-papaya_whip-800 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="text-xs text-deep_space_blue">
            <p className="font-bold uppercase tracking-[0.06em]">Sesi Checkout Eksternal Dibuat</p>
            <p className="mt-1">Klik tautan di sebelah kanan untuk menyelesaikan pembayaran terverifikasi.</p>
          </div>
          <a
            href={lastCheckoutUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-none border-2 border-brick_red bg-brick_red px-4 py-2 text-xs font-bold uppercase tracking-[0.06em] text-papaya_whip-900"
          >
            Lanjutkan Pembayaran
          </a>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {PURCHASABLE_PLANS.map((tier) => {
          const isCurrentPlan = status.authenticated && status.plan === tier.id;
          const isBusy = processingPlan === tier.id;

          return (
            <div
              key={tier.id}
              className={`rounded-none p-7 flex flex-col justify-between transition-colors ${
                tier.highlighted
                  ? 'border-2 border-deep_space_blue border-t-4 border-t-brick_red bg-deep_space_blue text-papaya_whip-900'
                  : 'border-2 border-steel_blue-800 bg-papaya_whip-800 text-deep_space_blue hover:border-deep_space_blue'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em]">
                    {tier.name}
                  </h2>
                  {tier.highlighted && (
                    <span className="border-2 border-brick_red bg-brick_red px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-papaya_whip-900">
                      Populer
                    </span>
                  )}
                </div>
                <p
                  className={`text-xs mb-6 leading-[1.5] ${
                    tier.highlighted ? 'text-steel_blue-800' : 'text-steel_blue-200'
                  }`}
                >
                  {tier.audience}
                </p>

                <div
                  className={`flex items-baseline gap-2 mb-6 pb-6 border-b-2 ${
                    tier.highlighted ? 'border-deep_space_blue-400' : 'border-steel_blue-800'
                  }`}
                >
                  <span className="font-display text-4xl tabular-nums">{tier.priceLabel}</span>
                  <span
                    className={`text-xs font-bold uppercase tracking-[0.04em] ${
                      tier.highlighted ? 'text-steel_blue-700' : 'text-steel_blue-200'
                    }`}
                  >
                    / {tier.cadence}
                  </span>
                </div>

                <ul className="space-y-3 text-sm mb-8 leading-[1.6]">
                  {tier.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <Check
                        className={`h-4 w-4 shrink-0 mt-0.5 ${
                          tier.highlighted ? 'text-papaya_whip-400' : 'text-brick_red'
                        }`}
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isBusy || isCurrentPlan}
                onClick={() => handleSelectPlan(tier.id)}
                className={`w-full inline-flex items-center justify-center gap-2 rounded-none border-2 px-6 py-2.5 text-sm font-bold uppercase tracking-[0.06em] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  tier.highlighted
                    ? 'border-brick_red bg-brick_red text-papaya_whip-900 hover:border-molten_lava hover:bg-molten_lava'
                    : 'border-deep_space_blue bg-transparent text-deep_space_blue hover:bg-deep_space_blue hover:text-papaya_whip-900'
                }`}
              >
                {isBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Memproses...
                  </>
                ) : isCurrentPlan ? (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    Paket Aktif
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    {status.authenticated ? `Aktifkan ${tier.name}` : `Mulai ${tier.name}`}
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>

      <div className="mt-14 rounded-none border-2 border-deep_space_blue border-l-4 border-l-brick_red bg-papaya_whip-700 p-8 max-w-2xl mx-auto">
        <h3 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue mb-2">
          Informasi Aktivasi &amp; Konfirmasi Tim
        </h3>
        <p className="text-sm text-steel_blue-200 leading-[1.6] mb-6">
          Selain aktivasi instan dan webhook pembayaran otomatis, Anda juga dapat menghubungi tim kami untuk invoice perusahaan atau aktivasi paket tim secara langsung.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <a
            href="mailto:arif.susilo@gmail.com"
            className="flex items-center justify-center gap-2 rounded-none border-2 border-deep_space_blue bg-papaya_whip-900 px-5 py-2.5 text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue hover:bg-deep_space_blue hover:text-papaya_whip-900 transition-colors"
          >
            <Mail className="h-4 w-4" />
            Konfirmasi via Email
          </a>
          <a
            href="https://wa.me/6281328128315"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 rounded-none border-2 border-deep_space_blue bg-deep_space_blue px-5 py-2.5 text-xs font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red active:border-molten_lava active:bg-molten_lava transition-colors"
          >
            <MessageSquare className="h-4 w-4" />
            Hubungi via WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}
