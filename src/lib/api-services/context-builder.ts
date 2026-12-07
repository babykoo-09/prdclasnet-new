import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { previewStore } from '@/lib/supabase/preview-store';

export interface OutlineNode {
  section: string;
  title: string;
  subsections: string[];
}

export interface ProjectContext {
  project: {
    id: string;
    owner_id?: string;
    name: string;
    description: string | null;
    domain: string;
    has_ai_features: boolean;
    metadata: Record<string, unknown>;
  };
  prd: {
    id: string;
    title: string;
    outline: OutlineNode[];
    status: string;
    settings: Record<string, unknown>;
  } | null;
  sections: Array<{
    section_number: string;
    title: string;
    summary: string | null;
    status: string;
    content_preview: string;
    content_markdown: string;
  }>;
  recentMessages: Array<{
    role: 'user' | 'assistant';
    content: string;
  }>;
}

interface SupabaseSectionRow {
  section_number: string;
  title: string;
  summary: string | null;
  status: string;
  content_markdown: string | null;
}

interface SupabaseMessageRow {
  role: string;
  content: string;
  created_at: string;
}

interface SupabaseConversationRow {
  id: string;
  conversation_messages?: SupabaseMessageRow[] | SupabaseMessageRow | null;
}

interface SupabasePrdRow {
  id: string;
  title: string;
  outline: OutlineNode[] | null;
  status: string;
  settings: Record<string, unknown> | null;
  prd_sections?: SupabaseSectionRow[] | SupabaseSectionRow | null;
}

export async function buildProjectContext(
  projectId: string,
  userId: string
): Promise<ProjectContext> {
  if (!userId) {
    throw new Error('Unauthorized');
  }

  if (!isSupabaseConfigured) {
    const project = previewStore.getProject(projectId, userId);

    if (!project) {
      throw new Error(`Project ${projectId} not found`);
    }

    const rawSections = previewStore.listSections(projectId, userId) || [];
    const rawMessages = previewStore.listMessages(projectId, userId) || [];

    return {
      project: {
        id: project.id,
        owner_id: project.owner_id,
        name: project.name,
        description: project.description,
        domain: project.domain,
        has_ai_features: project.has_ai_features,
        metadata: { description: project.description || '' },
      },
      prd: {
        id: `prd-${project.id}`,
        title: project.name,
        outline: project.outline || [],
        status: project.status || 'draft',
        settings: {},
      },
      sections: rawSections
        .sort((a, b) => (parseInt(a.section_number, 10) || 0) - (parseInt(b.section_number, 10) || 0))
        .map((s) => {
          const cleanText = s.content_markdown
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          return {
            section_number: s.section_number,
            title: s.title,
            summary: null,
            status: s.status,
            content_preview: cleanText.slice(0, 1200),
            content_markdown: s.content_markdown,
          };
        }),
      recentMessages: rawMessages.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      })),
    };
  }

  const supabase = await createClient();

  const query = supabase
    .from('projects')
    .select(`
      id,
      owner_id,
      name,
      description,
      domain,
      has_ai_features,
      metadata,
      prd_documents (
        id,
        title,
        outline,
        status,
        settings,
        prd_sections (
          section_number,
          title,
          summary,
          status,
          content_markdown
        )
      ),
      conversations (
        id,
        conversation_messages (
          role,
          content,
          created_at
        )
      )
    `)
    .eq('id', projectId)
    .eq('owner_id', userId)
    .is('deleted_at', null);

  const { data: contextData, error } = await query.maybeSingle();

  if (error || !contextData) {
    throw new Error(`Project ${projectId} not found`);
  }

  const prdArray: SupabasePrdRow[] = Array.isArray(contextData.prd_documents)
    ? (contextData.prd_documents as SupabasePrdRow[])
    : contextData.prd_documents
      ? [contextData.prd_documents as SupabasePrdRow]
      : [];

  const prd = prdArray[0] || null;

  const prdSectionsArray: SupabaseSectionRow[] = Array.isArray(prd?.prd_sections)
    ? prd.prd_sections
    : prd?.prd_sections
      ? [prd.prd_sections]
      : [];

  const sections = prdSectionsArray
    .sort((a, b) => (parseInt(a.section_number, 10) || 0) - (parseInt(b.section_number, 10) || 0))
    .map((s) => {
      const cleanText = (s.content_markdown || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return {
        section_number: s.section_number,
        title: s.title,
        summary: s.summary,
        status: s.status,
        content_preview: cleanText.substring(0, 1200),
        content_markdown: s.content_markdown || '',
      };
    });

  const convArray: SupabaseConversationRow[] = Array.isArray(contextData.conversations)
    ? (contextData.conversations as SupabaseConversationRow[])
    : contextData.conversations
      ? [contextData.conversations as SupabaseConversationRow]
      : [];

  const conversation = convArray.find((c) => {
    if (!c.conversation_messages) return false;
    return Array.isArray(c.conversation_messages) ? c.conversation_messages.length > 0 : true;
  });

  const msgArray: SupabaseMessageRow[] = Array.isArray(conversation?.conversation_messages)
    ? conversation.conversation_messages
    : conversation?.conversation_messages
      ? [conversation.conversation_messages]
      : [];

  const recentMessages = msgArray
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    .slice(-10)
    .map((m) => ({
      role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
      content: m.content,
    }));

  return {
    project: {
      id: contextData.id as string,
      owner_id: contextData.owner_id as string | undefined,
      name: contextData.name as string,
      description: (contextData.description as string | null) ?? null,
      domain: contextData.domain as string,
      has_ai_features: Boolean(contextData.has_ai_features),
      metadata: (contextData.metadata as Record<string, unknown>) || {},
    },
    prd: prd
      ? {
          id: prd.id,
          title: prd.title,
          outline: Array.isArray(prd.outline) ? prd.outline : [],
          status: prd.status,
          settings: prd.settings || {},
        }
      : null,
    sections,
    recentMessages,
  };
}

export function formatContextForPrompt(context: ProjectContext): string {
  const parts: string[] = [];

  parts.push(`<project_info>
Name: ${context.project.name}
Description: ${context.project.description || '-'}
Domain: ${context.project.domain}
Has AI Features: ${context.project.has_ai_features}
</project_info>`);

  if (context.prd?.outline?.length) {
    parts.push(`<prd_outline>
${JSON.stringify(context.prd.outline, null, 2)}
</prd_outline>`);
  }

  if (context.sections.length > 0) {
    const sectionsText = context.sections
      .map(
        (s) =>
          `- Section ${s.section_number} (${s.status}): ${s.title}\n  ${
            s.content_preview || s.summary || '[Belum ada ringkasan]'
          }`
      )
      .join('\n');
    parts.push(`<sections_summary>
${sectionsText}
</sections_summary>`);
  }

  if (context.recentMessages.length > 0) {
    const messagesText = context.recentMessages
      .map((m) => `[${m.role.toUpperCase()}]: ${m.content}`)
      .join('\n');
    parts.push(`<conversation_history>
${messagesText}
</conversation_history>`);
  }

  return parts.join('\n\n');
}
