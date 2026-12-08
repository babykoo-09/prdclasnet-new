import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { BankCode, PlanTier } from '@/lib/billing/plans';

export interface StoredLocalUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  isTemporary: boolean;
  plan: PlanTier;
  createdAt: string;
  updatedAt?: string;
}

export interface StoredPasswordReset {
  tokenHash: string;
  userId: string;
  email: string;
  expiresAt: string;
  usedAt?: string | null;
}

export interface StoredProject {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  domain: string;
  has_ai_features: boolean;
  status: string;
  outline?: Array<{ section: string; title: string; subsections: string[] }>;
  created_at: string;
  updated_at: string;
  prd_documents?: { id?: string; prd_sections: [{ count: number }] }[];
}

export interface StoredSection {
  id: string;
  prd_id: string;
  section_number: string;
  title: string;
  content_markdown: string;
  status: string;
  updated_at: string;
}

export interface StoredSectionVersion {
  id: string;
  project_id: string;
  section_number: string;
  title: string;
  content_markdown: string;
  source: 'manual' | 'ai_generate' | 'auto_fix' | 'restore';
  summary: string;
  created_at: string;
}

export interface StoredMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  action_type?: string | null;
  payload?: unknown;
  created_at: string;
}

export interface CritiqueIssue {
  id: string;
  sectionNumber: string;
  severity: 'critical' | 'major' | 'minor';
  category: 'completeness' | 'consistency' | 'testability' | 'risk' | 'clarity';
  title: string;
  description: string;
  recommendation: string;
  suggestedContentHtml?: string;
  fixed: boolean;
  fixedAt?: string | null;
}

export interface StoredCritique {
  id: string;
  project_id: string;
  prd_id: string;
  overall_score: number;
  summary: string;
  provider: string;
  model: string;
  issues: CritiqueIssue[];
  created_at: string;
}

export interface StoredAIGeneration {
  id: string;
  project_id: string;
  prd_id?: string;
  provider: string;
  model: string;
  prompt_type: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  latency_ms: number;
  status: 'success' | 'error' | 'timeout';
  error_message?: string;
  created_at: string;
}

export interface StoredCheckoutSession {
  id: string;
  invoice_code?: string;
  user_id: string;
  plan_id: PlanTier;
  amount_usd: number;
  amount_idr?: number;
  unique_code?: number;
  total_transfer_idr?: number;
  payment_method?: 'bank_transfer' | 'external_gateway';
  bank_code?: BankCode;
  bank_name?: string;
  destination_account?: string;
  destination_holder?: string;
  status: 'pending' | 'awaiting_verification' | 'paid' | 'failed' | 'cancelled';
  checkout_url: string;
  provider: string;
  sender_bank?: string | null;
  sender_name?: string | null;
  transfer_reference?: string | null;
  transfer_date?: string | null;
  notes?: string | null;
  submitted_at?: string | null;
  expires_at?: string | null;
  created_at: string;
  paid_at?: string | null;
}

export interface LocalDatabaseState {
  version: number;
  sessionSecret: string;
  users: StoredLocalUser[];
  passwordResets: StoredPasswordReset[];
  projects: StoredProject[];
  sections: Record<string, Record<string, StoredSection>>;
  sectionVersions: Record<string, StoredSectionVersion[]>;
  messages: Record<string, StoredMessage[]>;
  critiques: Record<string, StoredCritique[]>;
  aiGenerations: StoredAIGeneration[];
  checkoutSessions: StoredCheckoutSession[];
  seededUsers: string[];
}

function getDefaultBaseDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), '.local-data');
}

function resolveDbPaths(): { dir: string; file: string } {
  const customDir = process.env.CLASNET_LOCAL_DB_DIR?.trim();
  const baseDir = customDir
    ? path.resolve(/*turbopackIgnore: true*/ customDir)
    : getDefaultBaseDir();
  const resolvedFile = path.resolve(/*turbopackIgnore: true*/ baseDir, 'clasnet-db.json');
  const confinedPrefix = baseDir.endsWith(path.sep) ? baseDir : `${baseDir}${path.sep}`;

  if (!resolvedFile.startsWith(confinedPrefix)) {
    throw new Error('Invalid local database directory path');
  }

  return { dir: baseDir, file: resolvedFile };
}

function createEmptyState(): LocalDatabaseState {
  return {
    version: 1,
    sessionSecret: crypto.randomBytes(32).toString('hex'),
    users: [],
    passwordResets: [],
    projects: [],
    sections: {},
    sectionVersions: {},
    messages: {},
    critiques: {},
    aiGenerations: [],
    checkoutSessions: [],
    seededUsers: [],
  };
}

function sanitizeState(raw: Partial<LocalDatabaseState> | null | undefined): LocalDatabaseState {
  const empty = createEmptyState();
  if (!raw || typeof raw !== 'object') {
    return empty;
  }

  return {
    version: typeof raw.version === 'number' ? raw.version : 1,
    sessionSecret:
      typeof raw.sessionSecret === 'string' && raw.sessionSecret.length >= 32
        ? raw.sessionSecret
        : empty.sessionSecret,
    users: Array.isArray(raw.users) ? raw.users : [],
    passwordResets: Array.isArray(raw.passwordResets) ? raw.passwordResets : [],
    projects: Array.isArray(raw.projects) ? raw.projects : [],
    sections: raw.sections && typeof raw.sections === 'object' ? raw.sections : {},
    sectionVersions:
      raw.sectionVersions && typeof raw.sectionVersions === 'object' ? raw.sectionVersions : {},
    messages: raw.messages && typeof raw.messages === 'object' ? raw.messages : {},
    critiques: raw.critiques && typeof raw.critiques === 'object' ? raw.critiques : {},
    aiGenerations: Array.isArray(raw.aiGenerations) ? raw.aiGenerations : [],
    checkoutSessions: Array.isArray(raw.checkoutSessions) ? raw.checkoutSessions : [],
    seededUsers: Array.isArray(raw.seededUsers) ? raw.seededUsers : [],
  };
}

const globalDb = globalThis as unknown as {
  __clasnetDbCache?: {
    file: string;
    state: LocalDatabaseState;
    mtimeMs: number;
  };
};

function writeStateToDisk(file: string, dir: string, state: LocalDatabaseState): number {
  fs.mkdirSync(dir, { recursive: true });
  const tempFile = path.resolve(dir, `.clasnet-db-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.tmp`);
  fs.writeFileSync(tempFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tempFile, file);
  return fs.statSync(file).mtimeMs;
}

export function readLocalDb(): LocalDatabaseState {
  const { dir, file } = resolveDbPaths();

  try {
    if (fs.existsSync(file)) {
      const stat = fs.statSync(file);
      if (
        globalDb.__clasnetDbCache &&
        globalDb.__clasnetDbCache.file === file &&
        globalDb.__clasnetDbCache.mtimeMs === stat.mtimeMs
      ) {
        return globalDb.__clasnetDbCache.state;
      }

      const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<LocalDatabaseState>;
      const state = sanitizeState(raw);
      globalDb.__clasnetDbCache = { file, state, mtimeMs: stat.mtimeMs };
      return state;
    }
  } catch (err) {
    console.warn('[local-db] Failed to read state, initializing fresh store:', err);
  }

  const fresh = createEmptyState();
  const mtimeMs = writeStateToDisk(file, dir, fresh);
  globalDb.__clasnetDbCache = { file, state: fresh, mtimeMs };
  return fresh;
}

export function mutateLocalDb<T>(mutator: (state: LocalDatabaseState) => T): T {
  const { dir, file } = resolveDbPaths();
  const state = readLocalDb();
  const result = mutator(state);
  const mtimeMs = writeStateToDisk(file, dir, state);
  globalDb.__clasnetDbCache = { file, state, mtimeMs };
  return result;
}

export function resetLocalDbCacheForTests(): void {
  globalDb.__clasnetDbCache = undefined;
}
