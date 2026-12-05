export type PlanTier = 'free' | 'lite' | 'standard' | 'corporate';

export interface PlanDefinition {
  id: PlanTier;
  name: string;
  audience: string;
  priceUsd: number;
  priceLabel: string;
  cadence: string;
  maxProjects: number;
  highlighted: boolean;
  features: string[];
}

export const TEMP_ACCOUNT_MAX_PROJECTS = 3;

export const PLAN_CATALOG: Record<PlanTier, PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Gratis / Starter',
    audience: 'Untuk mencoba penyusunan PRD awal',
    priceUsd: 0,
    priceLabel: '$0',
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

export function getPlanQuotaLimit(plan: PlanTier, isTemporary = false): number {
  if (isTemporary) {
    return Math.max(TEMP_ACCOUNT_MAX_PROJECTS, PLAN_CATALOG[plan].maxProjects);
  }
  return PLAN_CATALOG[plan].maxProjects;
}

export function canCreateProjectForPlan(input: {
  currentProjectCount: number;
  plan: PlanTier;
  isTemporary?: boolean;
}): {
  allowed: boolean;
  limit: number;
  remaining: number;
  plan: PlanTier;
} {
  const limit = getPlanQuotaLimit(input.plan, Boolean(input.isTemporary));
  const remaining = Math.max(0, limit - input.currentProjectCount);
  return {
    allowed: input.currentProjectCount < limit,
    limit,
    remaining,
    plan: input.plan,
  };
}
