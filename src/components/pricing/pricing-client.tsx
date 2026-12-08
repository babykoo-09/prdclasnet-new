'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileCheck2,
  Loader2,
  Mail,
  MessageSquare,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  PLAN_CATALOG,
  PURCHASABLE_PLANS,
  TRANSFER_BANKS,
  TRANSFER_BANK_LIST,
  formatIdr,
  type BankCode,
  type PlanTier,
} from '@/lib/billing/plans';
import type { StoredCheckoutSession } from '@/lib/persistence/local-db';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface PricingClientProps {
  initialStatus: {
    authenticated: boolean;
    plan: PlanTier;
    used: number;
    limit: number;
  };
  initialSessions?: StoredCheckoutSession[];
}

const PLAN_ORDER: Record<PlanTier, number> = {
  free: 0,
  lite: 1,
  standard: 2,
  corporate: 3,
};

const STATUS_LABELS: Record<StoredCheckoutSession['status'], string> = {
  pending: 'Menunggu Transfer',
  awaiting_verification: 'Menunggu Verifikasi',
  paid: 'Lunas / Aktif',
  failed: 'Gagal',
  cancelled: 'Dibatalkan',
};

export function PricingClient({ initialStatus, initialSessions = [] }: PricingClientProps) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [sessions, setSessions] = useState<StoredCheckoutSession[]>(initialSessions);

  // Modal & Transaction State
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<PlanTier | null>(null);
  const [selectedBank, setSelectedBank] = useState<BankCode>('BCA');
  const [activeSession, setActiveSession] = useState<StoredCheckoutSession | null>(null);
  const [modalStep, setModalStep] = useState<'bank' | 'instruction' | 'confirm' | 'success'>('bank');

  // Confirmation Form State
  const [senderBank, setSenderBank] = useState('BCA');
  const [senderName, setSenderName] = useState('');
  const [transferReference, setTransferReference] = useState('');
  const [transferDate, setTransferDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');

  // Loading States
  const [submitting, setSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [lastCheckoutUrl, setLastCheckoutUrl] = useState<string | null>(null);

  const upsertSessionInList = (updated: StoredCheckoutSession) => {
    setSessions((prev) => {
      const idx = prev.findIndex((s) => s.id === updated.id);
      if (idx === -1) return [updated, ...prev].slice(0, 10);
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  };

  const handleCopy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      toast.success(`${label} disalin ke clipboard`);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      toast.error('Gagal menyalin teks.');
    }
  };

  const handleStartUpgrade = (planId: PlanTier) => {
    if (!status.authenticated) {
      toast.info('Silakan masuk atau buat akun terlebih dahulu untuk mengupgrade paket.');
      router.push('/register');
      return;
    }

    // Check if user already has an open pending/awaiting_verification session for this plan
    const existingOpen = sessions.find(
      (s) =>
        s.plan_id === planId &&
        (s.status === 'pending' || s.status === 'awaiting_verification')
    );

    if (existingOpen) {
      openExistingSession(existingOpen);
      return;
    }

    setSelectedPlan(planId);
    setSelectedBank('BCA');
    setActiveSession(null);
    setSenderBank('BCA');
    setSenderName('');
    setTransferReference('');
    setTransferDate(new Date().toISOString().slice(0, 10));
    setNotes('');
    setModalStep('bank');
    setTransferModalOpen(true);
  };

  const openExistingSession = (session: StoredCheckoutSession) => {
    setSelectedPlan(session.plan_id);
    setSelectedBank(session.bank_code || 'BCA');
    setActiveSession(session);
    setSenderBank(session.sender_bank || session.bank_code || 'BCA');
    setSenderName(session.sender_name || '');
    setTransferReference(session.transfer_reference || '');
    setTransferDate(session.transfer_date || new Date().toISOString().slice(0, 10));
    setNotes(session.notes || '');
    if (session.status === 'paid') {
      setModalStep('success');
    } else if (session.status === 'awaiting_verification') {
      setModalStep('confirm');
    } else {
      setModalStep('instruction');
    }
    setTransferModalOpen(true);
  };

  const handleCreateTransferInvoice = async () => {
    if (!selectedPlan) return;
    setSubmitting(true);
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
          planId: selectedPlan,
          paymentMethod: 'bank_transfer',
          bankCode: selectedBank,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.session) {
        toast.error(data.error || 'Gagal membuat instruksi transfer.');
        return;
      }

      if (data.requiresExternalCheckout && data.checkoutUrl) {
        setLastCheckoutUrl(data.checkoutUrl);
        setTransferModalOpen(false);
        toast.success('Tautan checkout pembayaran siap dibuka.');
        return;
      }

      const created = data.session as StoredCheckoutSession;
      setActiveSession(created);
      upsertSessionInList(created);
      setModalStep('instruction');
      toast.success(data.message || 'Invoice transfer berhasil dibuat.');
    } catch {
      toast.error('Gagal terhubung ke layanan transaksi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmTransferProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/billing/transfer/confirm', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          sessionId: activeSession.id,
          senderBank,
          senderName,
          transferReference,
          transferDate,
          notes,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.session) {
        toast.error(data.error || 'Gagal menyimpan konfirmasi transfer.');
        return;
      }

      const updated = data.session as StoredCheckoutSession;
      setActiveSession(updated);
      upsertSessionInList(updated);
      toast.success(data.message || 'Konfirmasi bukti transfer diterima.');
    } catch {
      toast.error('Gagal mengirim konfirmasi transfer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyAndActivate = async (targetSession?: StoredCheckoutSession) => {
    const target = targetSession || activeSession;
    if (!target) return;

    setSubmitting(true);
    try {
      const res = await fetch('/api/billing/transfer/verify', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          sessionId: target.id,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.session) {
        toast.error(data.error || 'Gagal memverifikasi pembayaran transfer.');
        return;
      }

      const updated = data.session as StoredCheckoutSession;
      const nextPlan = (data.plan || updated.plan_id) as PlanTier;
      setActiveSession(updated);
      upsertSessionInList(updated);
      setStatus((prev) => ({
        ...prev,
        plan: nextPlan,
        limit: PLAN_CATALOG[nextPlan].maxProjects,
      }));
      setModalStep('success');
      toast.success(data.message || `Paket ${PLAN_CATALOG[nextPlan].name} aktif!`);
      router.refresh();
    } catch {
      toast.error('Gagal memverifikasi transaksi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelTransaction = async (targetSession: StoredCheckoutSession) => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/billing/transfer/cancel', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ sessionId: targetSession.id }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.session) {
        toast.error(data.error || 'Gagal membatalkan transaksi.');
        return;
      }

      const updated = data.session as StoredCheckoutSession;
      upsertSessionInList(updated);
      if (activeSession?.id === updated.id) {
        setActiveSession(null);
        setTransferModalOpen(false);
      }
      toast.success('Transaksi transfer dibatalkan.');
    } catch {
      toast.error('Gagal membatalkan transaksi.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeBankInfo =
    TRANSFER_BANKS[activeSession?.bank_code || selectedBank] || TRANSFER_BANKS.BCA;

  return (
    <div className="mx-auto max-w-5xl px-6 py-16">
      <div className="mb-10 text-center max-w-2xl mx-auto">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red mb-3">
          Lisensi &amp; Kuota · Pembayaran Transfer Bank
        </p>
        <h1 className="font-display text-[38px] sm:text-[52px] leading-[1.08] tracking-[-0.03em] text-deep_space_blue text-balance mb-4">
          Pilih kapasitas penyusunan PRD tim Anda
        </h1>
        <p className="text-base sm:text-xl text-steel_blue-200 leading-[1.65]">
          Pembayaran sekali di muka melalui transfer bank (BCA, Mandiri, BRI, BNI) dengan verifikasi kode unik.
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
          const isLowerOrEqualPlan =
            status.authenticated && PLAN_ORDER[status.plan] >= PLAN_ORDER[tier.id];
          const openTx = sessions.find(
            (s) =>
              s.plan_id === tier.id &&
              (s.status === 'pending' || s.status === 'awaiting_verification')
          );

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
                  className={`mb-6 pb-6 border-b-2 space-y-1 ${
                    tier.highlighted ? 'border-deep_space_blue-400' : 'border-steel_blue-800'
                  }`}
                >
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-3xl sm:text-4xl tabular-nums">
                      {tier.priceIdrLabel}
                    </span>
                    <span
                      className={`text-xs font-bold uppercase tracking-[0.04em] ${
                        tier.highlighted ? 'text-steel_blue-700' : 'text-steel_blue-200'
                      }`}
                    >
                      / {tier.cadence}
                    </span>
                  </div>
                  <p
                    className={`font-mono text-xs tabular-nums ${
                      tier.highlighted ? 'text-steel_blue-800' : 'text-steel_blue-300'
                    }`}
                  >
                    Setara {tier.priceLabel} USD · Transfer Bank Lokal
                  </p>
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
                disabled={isLowerOrEqualPlan && !openTx}
                onClick={() => handleStartUpgrade(tier.id)}
                className={`w-full inline-flex items-center justify-center gap-2 rounded-none border-2 px-5 py-2.5 text-xs sm:text-sm font-bold uppercase tracking-[0.06em] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  tier.highlighted
                    ? 'border-brick_red bg-brick_red text-papaya_whip-900 hover:border-molten_lava hover:bg-molten_lava'
                    : 'border-deep_space_blue bg-transparent text-deep_space_blue hover:bg-deep_space_blue hover:text-papaya_whip-900'
                }`}
              >
                {isCurrentPlan ? (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    Paket Aktif
                  </>
                ) : isLowerOrEqualPlan ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Sudah Tercakup
                  </>
                ) : openTx ? (
                  <>
                    <ReceiptText className="h-4 w-4" />
                    Lanjutkan Transfer ({openTx.invoice_code})
                  </>
                ) : (
                  <>
                    <Building2 className="h-4 w-4" />
                    {status.authenticated ? 'Upgrade via Transfer' : `Mulai ${tier.name}`}
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>

      {/* Transaction History */}
      {status.authenticated && sessions.length > 0 && (
        <div className="mt-14 border-2 border-deep_space_blue bg-papaya_whip-800 p-6 sm:p-7">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 mb-5 border-b-2 border-deep_space_blue">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red">
                Riwayat Pembayaran
              </p>
              <h3 className="font-display text-2xl text-deep_space_blue">
                Transaksi Transfer Upgrade
              </h3>
            </div>
            <span className="font-mono text-xs text-steel_blue-200 tabular-nums">
              {sessions.length} transaksi tercatat
            </span>
          </div>

          <div className="space-y-3">
            {sessions.map((tx) => {
              const planInfo = PLAN_CATALOG[tx.plan_id] || PLAN_CATALOG.standard;
              const isActionable = tx.status === 'pending' || tx.status === 'awaiting_verification';

              return (
                <div
                  key={tx.id}
                  className="border-2 border-steel_blue-800 bg-papaya_whip-900 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-deep_space_blue">
                        {tx.invoice_code || tx.id}
                      </span>
                      <span
                        className={`border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${
                          tx.status === 'paid'
                            ? 'border-deep_space_blue bg-deep_space_blue text-papaya_whip-900'
                            : tx.status === 'awaiting_verification'
                              ? 'border-brick_red bg-brick_red text-papaya_whip-900'
                              : tx.status === 'cancelled' || tx.status === 'failed'
                                ? 'border-steel_blue-600 bg-papaya_whip-700 text-steel_blue-300'
                                : 'border-deep_space_blue bg-papaya_whip-700 text-deep_space_blue'
                        }`}
                      >
                        {STATUS_LABELS[tx.status] || tx.status}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-deep_space_blue">
                      {planInfo.name} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatIdr(tx.total_transfer_idr || planInfo.priceIdr)}
                      </span>{' '}
                      ({tx.bank_code || 'Transfer Bank'})
                    </p>
                    <p className="text-xs text-steel_blue-200">
                      Dibuat {new Date(tx.created_at).toLocaleString('id-ID')}
                      {tx.sender_name ? ` · Pengirim: ${tx.sender_name} (${tx.sender_bank})` : ''}
                      {tx.transfer_reference ? ` · Ref: ${tx.transfer_reference}` : ''}
                    </p>
                  </div>

                  {isActionable && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openExistingSession(tx)}
                        className="inline-flex items-center gap-1.5 border-2 border-deep_space_blue bg-deep_space_blue px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:bg-brick_red hover:border-brick_red transition-colors cursor-pointer"
                      >
                        {tx.status === 'pending' ? 'Lihat Rekening / Konfirmasi' : 'Tinjau & Verifikasi'}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleCancelTransaction(tx)}
                        className="inline-flex items-center gap-1 border-2 border-steel_blue-700 bg-papaya_whip-900 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.06em] text-steel_blue-200 hover:border-brick_red hover:text-brick_red transition-colors cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Batalkan
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-14 rounded-none border-2 border-deep_space_blue border-l-4 border-l-brick_red bg-papaya_whip-700 p-8 max-w-2xl mx-auto">
        <h3 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue mb-2">
          Informasi Aktivasi &amp; Konfirmasi Tim
        </h3>
        <p className="text-sm text-steel_blue-200 leading-[1.6] mb-6">
          Butuh invoice faktur perusahaan atau aktivasi paket tim sekaligus? Hubungi tim kami melalui kanal di bawah setelah membuat transaksi transfer.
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

      {/* Bank Transfer Transaction Dialog */}
      <Dialog open={transferModalOpen} onOpenChange={setTransferModalOpen}>
        <DialogContent className="sm:max-w-[560px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red">
              Transaksi Upgrade Paket · Transfer Bank
            </p>
            <DialogTitle>
              {selectedPlan ? PLAN_CATALOG[selectedPlan].name : 'Upgrade Paket'}
            </DialogTitle>
            <DialogDescription>
              {modalStep === 'bank' && 'Pilih bank tujuan transfer untuk menerbitkan nomor invoice & kode nominal unik.'}
              {modalStep === 'instruction' && 'Lakukan transfer tepat sesuai nominal unik, lalu kirim konfirmasi bukti transfer.'}
              {modalStep === 'confirm' && 'Isi detail pengirim transfer lalu klik verifikasi untuk mengaktifkan paket Anda.'}
              {modalStep === 'success' && 'Pembayaran terverifikasi dan kapasitas akun Anda telah diperbarui.'}
            </DialogDescription>
          </DialogHeader>

          {/* Step Indicator */}
          <div className="grid grid-cols-4 gap-1 border-2 border-deep_space_blue bg-papaya_whip-700 p-1 text-[10px] font-bold uppercase tracking-[0.06em]">
            {[
              { id: 'bank', label: '1. Bank' },
              { id: 'instruction', label: '2. Transfer' },
              { id: 'confirm', label: '3. Konfirmasi' },
              { id: 'success', label: '4. Aktif' },
            ].map((stepItem) => {
              const active = modalStep === stepItem.id;
              return (
                <div
                  key={stepItem.id}
                  className={`px-2 py-1.5 text-center ${
                    active
                      ? 'bg-deep_space_blue text-papaya_whip-900'
                      : 'text-steel_blue-200'
                  }`}
                >
                  {stepItem.label}
                </div>
              );
            })}
          </div>

          {/* STEP 1: Select Destination Bank */}
          {modalStep === 'bank' && selectedPlan && (
            <div className="space-y-4 pt-2">
              <div className="border-2 border-deep_space_blue bg-papaya_whip-700 p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.06em] text-steel_blue-200">
                    Total Paket
                  </p>
                  <p className="font-display text-2xl text-deep_space_blue tabular-nums">
                    {PLAN_CATALOG[selectedPlan].priceIdrLabel}
                  </p>
                </div>
                <div className="text-right text-xs text-steel_blue-200">
                  <p className="font-bold text-deep_space_blue">
                    Kuota {PLAN_CATALOG[selectedPlan].maxProjects} PRD
                  </p>
                  <p>+ kode unik 3 digit</p>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Pilih Bank Tujuan Transfer</Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {TRANSFER_BANK_LIST.map((bank) => {
                    const isSelected = selectedBank === bank.code;
                    return (
                      <button
                        key={bank.code}
                        type="button"
                        onClick={() => setSelectedBank(bank.code)}
                        className={`text-left border-2 p-3 transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-deep_space_blue border-l-4 border-l-brick_red bg-papaya_whip-900'
                            : 'border-steel_blue-800 bg-papaya_whip-700 hover:border-deep_space_blue'
                        }`}
                      >
                        <p className="font-bold text-xs uppercase tracking-[0.06em] text-deep_space_blue">
                          {bank.code}
                        </p>
                        <p className="text-xs text-steel_blue-200 mt-0.5 truncate">
                          {bank.bankName}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferModalOpen(false)}
                  className="border-2 border-deep_space_blue bg-papaya_whip-900 px-4 py-2 text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCreateTransferInvoice}
                  className="inline-flex items-center gap-2 border-2 border-deep_space_blue bg-deep_space_blue px-5 py-2 text-xs font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Membuat Invoice...
                    </>
                  ) : (
                    <>
                      Buat Instruksi Transfer
                      <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Transfer Instructions & Unique Nominal */}
          {modalStep === 'instruction' && activeSession && (
            <div className="space-y-4 pt-2">
              <div className="border-2 border-deep_space_blue border-t-4 border-t-brick_red bg-papaya_whip-900 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-deep_space_blue">
                    {activeSession.invoice_code}
                  </span>
                  <span className="inline-flex items-center gap-1 border border-deep_space_blue bg-papaya_whip-700 px-2 py-0.5 text-[10px] font-bold uppercase">
                    <Clock className="h-3 w-3 text-brick_red" />
                    {STATUS_LABELS[activeSession.status]}
                  </span>
                </div>

                <div className="border-t-2 border-steel_blue-800 pt-3 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-steel_blue-200">
                    Rekening Tujuan · {activeSession.bank_name || activeBankInfo.bankName}
                  </p>
                  <div className="flex items-center justify-between gap-2 bg-papaya_whip-700 border-2 border-steel_blue-800 px-3 py-2">
                    <div>
                      <p className="font-mono text-base font-bold text-deep_space_blue tracking-wide">
                        {activeSession.destination_account || activeBankInfo.accountNumber}
                      </p>
                      <p className="text-xs text-steel_blue-200">
                        a.n. {activeSession.destination_holder || activeBankInfo.accountHolder}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          'Nomor Rekening',
                          (activeSession.destination_account || activeBankInfo.accountNumber).replace(/\s+/g, '')
                        )
                      }
                      className="inline-flex items-center gap-1 border-2 border-deep_space_blue bg-papaya_whip-900 px-2.5 py-1 text-[11px] font-bold uppercase text-deep_space_blue hover:bg-deep_space_blue hover:text-papaya_whip-900 cursor-pointer"
                    >
                      <Copy className="h-3 w-3" />
                      {copiedField === 'Nomor Rekening' ? 'Tersalin' : 'Salin'}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-steel_blue-200">
                    Total Nominal Transfer (Termasuk Kode Unik {activeSession.unique_code || 0})
                  </p>
                  <div className="flex items-center justify-between gap-2 bg-deep_space_blue text-papaya_whip-900 px-3.5 py-2.5">
                    <span className="font-mono text-xl font-bold tabular-nums">
                      {formatIdr(activeSession.total_transfer_idr || 0)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          'Nominal Transfer',
                          String(activeSession.total_transfer_idr || 0)
                        )
                      }
                      className="inline-flex items-center gap-1 border-2 border-papaya_whip-900 px-2.5 py-1 text-[11px] font-bold uppercase hover:bg-brick_red hover:border-brick_red cursor-pointer"
                    >
                      <Copy className="h-3 w-3" />
                      {copiedField === 'Nominal Transfer' ? 'Tersalin' : 'Salin Nominal'}
                    </button>
                  </div>
                  <p className="text-[11px] text-brick_red font-medium">
                    Pastikan transfer tepat hingga 3 digit terakhir untuk mempercepat verifikasi pembayaran.
                  </p>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleCancelTransaction(activeSession)}
                  className="border-2 border-steel_blue-700 bg-papaya_whip-900 px-4 py-2 text-xs font-bold uppercase tracking-[0.06em] text-steel_blue-200 hover:border-brick_red hover:text-brick_red cursor-pointer"
                >
                  Batalkan
                </button>
                <button
                  type="button"
                  onClick={() => setModalStep('confirm')}
                  className="inline-flex items-center justify-center gap-2 border-2 border-brick_red bg-brick_red px-5 py-2 text-xs font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:bg-molten_lava hover:border-molten_lava cursor-pointer"
                >
                  Saya Sudah Transfer · Isi Konfirmasi
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Submit Transfer Confirmation & Verify */}
          {modalStep === 'confirm' && activeSession && (
            <div className="space-y-4 pt-2">
              {activeSession.status === 'awaiting_verification' ? (
                <div className="space-y-4">
                  <div className="border-2 border-deep_space_blue border-l-4 border-l-brick_red bg-papaya_whip-700 p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold uppercase tracking-[0.08em] text-brick_red">
                        Bukti Transfer Tercatat
                      </span>
                      <span className="font-mono font-bold text-deep_space_blue">
                        {activeSession.invoice_code}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1 text-deep_space_blue">
                      <div>
                        <span className="text-steel_blue-200 block">Bank Pengirim</span>
                        <strong>{activeSession.sender_bank}</strong>
                      </div>
                      <div>
                        <span className="text-steel_blue-200 block">Nama Pengirim</span>
                        <strong>{activeSession.sender_name}</strong>
                      </div>
                      <div>
                        <span className="text-steel_blue-200 block">No. Referensi</span>
                        <strong className="font-mono">{activeSession.transfer_reference}</strong>
                      </div>
                      <div>
                        <span className="text-steel_blue-200 block">Nominal Transfer</span>
                        <strong className="font-mono">
                          {formatIdr(activeSession.total_transfer_idr || 0)}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setModalStep('instruction')}
                      className="border-2 border-deep_space_blue bg-papaya_whip-900 px-4 py-2 text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue cursor-pointer"
                    >
                      Lihat Instruksi
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleVerifyAndActivate(activeSession)}
                      className="inline-flex items-center justify-center gap-2 border-2 border-deep_space_blue bg-deep_space_blue px-5 py-2 text-xs font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Memverifikasi...
                        </>
                      ) : (
                        <>
                          <FileCheck2 className="h-3.5 w-3.5" />
                          Verifikasi &amp; Aktifkan Paket
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleConfirmTransferProof} className="space-y-3.5">
                  <div className="border-2 border-steel_blue-800 bg-papaya_whip-700 px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-deep_space_blue">
                      {activeSession.invoice_code}
                    </span>
                    <span className="font-mono font-bold text-brick_red tabular-nums">
                      {formatIdr(activeSession.total_transfer_idr || 0)} → {activeSession.bank_code}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="sender-bank">Bank / E-Wallet Pengirim</Label>
                      <Input
                        id="sender-bank"
                        value={senderBank}
                        onChange={(e) => setSenderBank(e.target.value)}
                        placeholder="Contoh: BCA, Mandiri, BSI"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="transfer-date">Tanggal Transfer</Label>
                      <Input
                        id="transfer-date"
                        type="date"
                        value={transferDate}
                        onChange={(e) => setTransferDate(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="sender-name">Nama Pemilik Rekening Pengirim</Label>
                    <Input
                      id="sender-name"
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                      placeholder="Sesuai nama di bukti transfer"
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="transfer-ref">Nomor Referensi / Berita Transfer</Label>
                    <Input
                      id="transfer-ref"
                      value={transferReference}
                      onChange={(e) => setTransferReference(e.target.value)}
                      placeholder={`Contoh: TRF-${activeSession.invoice_code || '2026'}`}
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="transfer-notes">Catatan Tambahan (Opsional)</Label>
                    <Textarea
                      id="transfer-notes"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Catatan waktu atau detail mutasi bila diperlukan..."
                      rows={2}
                    />
                  </div>

                  <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setModalStep('instruction')}
                      className="border-2 border-deep_space_blue bg-papaya_whip-900 px-4 py-2 text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue cursor-pointer"
                    >
                      Kembali ke Rekening
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center justify-center gap-2 border-2 border-deep_space_blue bg-deep_space_blue px-5 py-2 text-xs font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Mengirim...
                        </>
                      ) : (
                        <>
                          Kirim Konfirmasi Transfer
                          <ArrowRight className="h-3.5 w-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* STEP 4: Activated Success */}
          {modalStep === 'success' && activeSession && (
            <div className="space-y-4 pt-2">
              <div className="border-2 border-deep_space_blue border-t-4 border-t-brick_red bg-papaya_whip-900 p-5 space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-deep_space_blue">
                  <Sparkles className="h-4 w-4 text-brick_red" />
                  Upgrade {PLAN_CATALOG[activeSession.plan_id].name} Berhasil Diaktifkan
                </div>
                <p className="text-xs text-steel_blue-200 leading-[1.6]">
                  Transaksi <strong className="font-mono text-deep_space_blue">{activeSession.invoice_code}</strong> senilai{' '}
                  <strong className="font-mono text-deep_space_blue">
                    {formatIdr(activeSession.total_transfer_idr || 0)}
                  </strong>{' '}
                  telah diverifikasi. Kuota proyek PRD Anda sekarang adalah{' '}
                  <strong>{PLAN_CATALOG[activeSession.plan_id].maxProjects} dokumen aktif</strong>.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTransferModalOpen(false)}
                  className="border-2 border-deep_space_blue bg-papaya_whip-900 px-4 py-2 text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue cursor-pointer"
                >
                  Tutup
                </button>
                <Link
                  href="/projects"
                  className="inline-flex items-center justify-center gap-2 border-2 border-brick_red bg-brick_red px-5 py-2 text-xs font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:bg-molten_lava hover:border-molten_lava"
                >
                  Buka Workspace PRD
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
