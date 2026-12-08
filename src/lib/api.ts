const BASE_URL = '/api';

export interface ProjectRecord {
  id: string;
  owner_id?: string;
  name: string;
  description: string | null;
  domain: string;
  has_ai_features: boolean;
  status: string;
  created_at: string;
  updated_at: string;
  prd_documents?: { id?: string; prd_sections: [{ count: number }] }[];
}

export interface SectionRecord {
  id?: string;
  prd_id?: string;
  section_number: string;
  title?: string;
  content_markdown: string;
  status?: string;
  updated_at?: string;
}

export interface SectionVersionRecord {
  id: string;
  project_id: string;
  section_number: string;
  title: string;
  content_markdown: string;
  source: 'manual' | 'ai_generate' | 'auto_fix' | 'restore';
  summary: string;
  created_at: string;
}

export interface ClarificationQuestion {
  id: string;
  question: string;
  type: 'multiple_choice' | 'short_text';
  options: string[] | null;
}

export interface OutlineSectionItem {
  section: string;
  title: string;
  subsections: string[];
}

export interface CritiqueIssueItem {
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

export interface CritiqueRecord {
  id: string;
  project_id: string;
  prd_id: string;
  overall_score: number;
  summary: string;
  provider: string;
  model: string;
  issues: CritiqueIssueItem[];
  created_at: string;
}

export interface OrchestratorPayload {
  questions?: ClarificationQuestion[];
  outline?: OutlineSectionItem[];
  section_number?: string;
  section_title?: string;
  content_markdown?: string;
  critique_id?: string;
  overall_score?: number;
  issues?: CritiqueIssueItem[];
}

export interface MessageRecord {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  action_type?: string | null;
  payload?: OrchestratorPayload | null;
  created_at: string;
}

export interface OrchestrateRequestInput {
  projectId: string;
  userMessage: string;
  action?: 'ASK_CLARIFICATION' | 'GENERATE_OUTLINE' | 'GENERATE_SECTION' | 'CRITIQUE_AND_REFINE';
  sectionNumber?: string;
  answers?: Record<string, string>;
  conversationId?: string;
}

export interface OrchestrateApiResponse {
  action: 'ASK_CLARIFICATION' | 'GENERATE_OUTLINE' | 'GENERATE_SECTION' | 'CRITIQUE_AND_REFINE';
  status: 'success' | 'needs_more_info';
  message_to_user: string;
  meta?: {
    provider: string;
    model: string;
    mode: 'llm' | 'fallback';
    inputTokens: number;
    outputTokens: number;
  };
  payload: OrchestratorPayload;
}

export interface ApplyFixResponse {
  critique: CritiqueRecord;
  updatedSections: Array<{ sectionNumber: string; content: string }>;
  message: string;
}

export interface RewriteSectionsRequest {
  sectionNumber?: string;
  sectionNumbers?: string[];
  mode?: 'missing' | 'rewrite' | 'audit_and_rewrite';
  instruction?: string;
}

export interface RewriteSectionsResponse {
  updatedSections: Array<{
    sectionNumber: string;
    title: string;
    content_markdown: string;
  }>;
  rewrittenCount: number;
  provider: string;
  model: string;
  mode: 'llm' | 'fallback';
  message: string;
}

export interface UpdateProjectInput {
  name?: string;
  description?: string | null;
  domain?: string;
  has_ai_features?: boolean;
}

async function fetchAPI<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    credentials: 'same-origin',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...options?.headers,
    },
  });

  if (!res.ok) {
    const error = (await res.json().catch(() => ({ error: 'Unknown error' }))) as {
      error?: string;
      message?: string;
    };
    throw new Error(error.error || error.message || 'API request failed');
  }

  return res.json() as Promise<T>;
}

export const api = {
  projects: {
    list: () => fetchAPI<ProjectRecord[]>('/projects'),
    create: (data: {
      name: string;
      description?: string;
      domain: string;
      has_ai_features: boolean;
    }) =>
      fetchAPI<ProjectRecord>('/projects', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    get: (id: string) => fetchAPI<ProjectRecord>(`/projects/${id}`),
    update: (id: string, data: UpdateProjectInput) =>
      fetchAPI<ProjectRecord>(`/projects/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    delete: (id: string) =>
      fetchAPI<{ success: boolean }>(`/projects/${id}`, {
        method: 'DELETE',
      }),
    messages: (id: string) => fetchAPI<MessageRecord[]>(`/projects/${id}/messages`),
  },

  sections: {
    list: (projectId: string) => fetchAPI<SectionRecord[]>(`/projects/${projectId}/sections`),
    get: (projectId: string, sectionNumber: string) =>
      fetchAPI<SectionRecord>(`/projects/${projectId}/sections/${sectionNumber}`),
    update: (
      projectId: string,
      sectionNumber: string,
      data: {
        content_markdown?: string;
        title?: string;
        status?: 'draft' | 'in_review' | 'approved' | 'empty';
        source?: 'manual' | 'ai_generate' | 'auto_fix' | 'restore';
        summary?: string;
      }
    ) =>
      fetchAPI<SectionRecord>(`/projects/${projectId}/sections/${sectionNumber}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    versions: (projectId: string, sectionNumber: string) =>
      fetchAPI<SectionVersionRecord[]>(
        `/projects/${projectId}/sections/${sectionNumber}/versions`
      ),
    restoreVersion: (projectId: string, sectionNumber: string, versionId: string) =>
      fetchAPI<SectionRecord>(
        `/projects/${projectId}/sections/${sectionNumber}/versions`,
        {
          method: 'POST',
          body: JSON.stringify({ versionId }),
        }
      ),
  },

  orchestrate: (data: OrchestrateRequestInput) =>
    fetchAPI<OrchestrateApiResponse>('/orchestrate', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  critiques: {
    run: (prdOrProjectId: string, sectionNumber?: string) =>
      fetchAPI<CritiqueRecord>(`/prd/${prdOrProjectId}/critique`, {
        method: 'POST',
        body: JSON.stringify(sectionNumber ? { sectionNumber } : {}),
      }),
    list: (prdOrProjectId: string) =>
      fetchAPI<CritiqueRecord[]>(`/prd/${prdOrProjectId}/critique`),
    applyFix: (critiqueId: string, issueId: string) =>
      fetchAPI<ApplyFixResponse>(`/critique/${critiqueId}/apply-fix`, {
        method: 'POST',
        body: JSON.stringify({ issueId }),
      }),
    applyAll: (critiqueId: string) =>
      fetchAPI<ApplyFixResponse>(`/critique/${critiqueId}/apply-fix`, {
        method: 'POST',
        body: JSON.stringify({ applyAll: true }),
      }),
    rewriteSections: (prdOrProjectId: string, payload: RewriteSectionsRequest) =>
      fetchAPI<RewriteSectionsResponse>(`/prd/${prdOrProjectId}/rewrite-section`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  },
};
