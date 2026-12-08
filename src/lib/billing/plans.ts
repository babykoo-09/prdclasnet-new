export type PlanTier = 'free' | 'lite' | 'standard' | 'corporate';
export type BankCode = 'BCA' | 'MANDIRI' | 'BRI' | 'BNI';

export interface BankAccountInfo {
  code: BankCode;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  branch: string;
}

export const TRANSFER_BANKS: Record<BankCode, BankAccountInfo> = {
  BCA: {
    code: 'BCA',
    bankName: 'Bank Central Asia (BCA)',
    accountNumber: '8830 4192 0018',
    accountHolder: 'PT Clasnet Digital Indonesia',
    branch: 'KCU Jakarta Sudirman',
  },
  MANDIRI: {
    code: 'MANDIRI',
    bankName: 'Bank Mandiri',
    accountNumber: '124 00 9821 4450',
    accountHolder: 'PT Clasnet Digital Indonesia',
    branch: 'KC Jakarta Gatot Subroto',
  },
  BRI: {
    code: 'BRI',
    bankName: 'Bank Rakyat Indonesia (BRI)',
    accountNumber: '0341 01 004829 30 7',
    accountHolder: 'PT Clasnet Digital Indonesia',
    branch: 'KC Jakarta Veteran',
  },
  BNI: {
    code: 'BNI',
    bankName: 'Bank Negara Indonesia (BNI)',
    accountNumber: '0918 4472 10',
    accountHolder: 'PT Clasnet Digital Indonesia',
    branch: 'KC Senayan',
  },
};

export const TRANSFER_BANK_LIST: BankAccountInfo[] = Object.values(TRANSFER_BANKS);

export function formatIdr(amount: number): string {
  return `Rp ${Math.max(0, Math.round(amount)).toLocaleString('id-ID')}`;
}

export interface PlanDefinition {
  id: PlanTier;
  name: string;
  audience: string;
  priceUsd: number;
  priceLabel: string;
  priceIdr: number;
  priceIdrLabel: string;
  cadence: string;
  maxProjects: number;
  highlighted: boolean;
  features: string[];
}

export const PLAN_CATALOG: Record<PlanTier, PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Gratis / Starter',
    audience: 'Untuk mencoba penyusunan PRD awal',
    priceUsd: 0,
    priceLabel: '$0',
    priceIdr: 0,
    priceIdrLabel: 'Rp 0',
    cadence: 'gratis',
    maxProjects: 2,
    highlighted: false,
    features: [
      'Kuota hingga 2 dokumen PRD aktif',
      'Orkestrator AI & pertanyaan klarifikasi',
      'Editor rich-text dengan auto-save',
      'Ekspor PDF & Markdown',
    ],
  },
  lite: {
    id: 'lite',
    name: 'Paket Lite',
    audience: 'Untuk eksplorasi ide & proyek pribadi',
    priceUsd: 2,
    priceLabel: '$2',
    priceIdr: 32000,
    priceIdrLabel: 'Rp 32.000',
    cadence: 'sekali bayar',
    maxProjects: 3,
    highlighted: false,
    features: [
      'Kuota hingga 3 dokumen PRD aktif',
      'Orkestrator AI & pertanyaan klarifikasi',
      'Editor rich-text dengan auto-save & riwayat versi',
      'Ekspor PDF, Markdown, DOCX, dan JSON',
    ],
  },
  standard: {
    id: 'standard',
    name: 'Paket Standard',
    audience: 'Untuk Product Manager & startup tahap awal',
    priceUsd: 10,
    priceLabel: '$10',
    priceIdr: 160000,
    priceIdrLabel: 'Rp 160.000',
    cadence: 'sekali bayar',
    maxProjects: 12,
    highlighted: true,
    features: [
      'Kuota hingga 12 dokumen PRD aktif',
      'Semua fitur Paket Lite',
      'Audit kelayakan & Critique Auto-Fix otomatis',
      'Bab spesifikasi AI/ML terstruktur',
    ],
  },
  corporate: {
    id: 'corporate',
    name: 'Paket Corporate',
    audience: 'Untuk agensi produk & tim engineering',
    priceUsd: 50,
    priceLabel: '$50',
    priceIdr: 800000,
    priceIdrLabel: 'Rp 800.000',
    cadence: 'sekali bayar',
    maxProjects: 100,
    highlighted: false,
    features: [
      'Kuota hingga 100 dokumen PRD aktif',
      'Semua fitur Paket Standard',
      'Kompilasi kriteria BDD lengkap & ekspor multi-format',
      'Dukungan aktivasi prioritas',
    ],
  },
};

export const PURCHASABLE_PLANS: PlanDefinition[] = [
  PLAN_CATALOG.lite,
  PLAN_CATALOG.standard,
  PLAN_CATALOG.corporate,
];

export function normalizePlanTier(plan?: string | null): PlanTier {
  if (!plan) return 'free';
  const normalized = plan.trim().toLowerCase();
  if (normalized === 'lite' || normalized === 'standard' || normalized === 'corporate') {
    return normalized;
  }
  return 'free';
}

export function getPlanQuotaLimit(plan: PlanTier): number {
  return PLAN_CATALOG[plan].maxProjects;
}

export function canCreateProjectForPlan(input: {
  currentProjectCount: number;
  plan: PlanTier;
}): {
  allowed: boolean;
  limit: number;
  remaining: number;
  plan: PlanTier;
} {
  const limit = getPlanQuotaLimit(input.plan);
  const remaining = Math.max(0, limit - input.currentProjectCount);
  return {
    allowed: input.currentProjectCount < limit,
    limit,
    remaining,
    plan: input.plan,
  };
}
