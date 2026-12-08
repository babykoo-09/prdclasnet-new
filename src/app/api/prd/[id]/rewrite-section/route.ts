import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { previewStore, type PreviewCritique } from '@/lib/supabase/preview-store';
import { getCurrentUser } from '@/lib/auth/current-user';
import { verifyMutationOrigin } from '@/lib/auth/local-auth';
import {
  OrchestrateService,
  getExpectedChapterNumbers,
} from '@/lib/api-services/orchestrate-service';

const RewriteSectionSchema = z.object({
  sectionNumber: z
    .string()
    .trim()
    .regex(/^(?:[1-9]|10|11)$/)
    .optional(),
  sectionNumbers: z
    .array(z.string().trim().regex(/^(?:[1-9]|10|11)$/))
    .min(1)
    .max(11)
    .optional(),
  mode: z.enum(['missing', 'rewrite', 'audit_and_rewrite']).default('rewrite'),
  instruction: z.string().trim().max(1500).optional(),
});

async function resolveProjectForSupabase(
  idOrPrdId: string,
  userId: string
): Promise<{
  projectId: string;
  prdId: string;
  hasAiFeatures: boolean;
  metadata: Record<string, unknown>;
} | null> {
  const supabase = await createClient();

  const { data: byProject } = await supabase
    .from('projects')
    .select('id, has_ai_features, metadata, prd_documents(id)')
    .eq('id', idOrPrdId)
    .eq('owner_id', userId)
    .is('deleted_at', null)
    .maybeSingle();

  if (byProject) {
    const prdDocs = Array.isArray(byProject.prd_documents)
      ? byProject.prd_documents
      : byProject.prd_documents
        ? [byProject.prd_documents]
        : [];
    return {
      projectId: byProject.id as string,
      prdId: (prdDocs[0]?.id as string) || (byProject.id as string),
      hasAiFeatures: Boolean(byProject.has_ai_features),
      metadata: (byProject.metadata as Record<string, unknown>) || {},
    };
  }

  const { data: prdRow } = await supabase
    .from('prd_documents')
    .select('id, project_id, projects!inner(id, owner_id, has_ai_features, metadata, deleted_at)')
    .eq('id', idOrPrdId)
    .maybeSingle();

  if (!prdRow) return null;
  const proj = Array.isArray(prdRow.projects) ? prdRow.projects[0] : prdRow.projects;
  if (!proj || proj.owner_id !== userId || proj.deleted_at) return null;

  return {
    projectId: proj.id as string,
    prdId: prdRow.id as string,
    hasAiFeatures: Boolean(proj.has_ai_features),
    metadata: (proj.metadata as Record<string, unknown>) || {},
  };
}

function resolveLocalProjectId(idOrPrdId: string, userId: string): string | null {
  if (previewStore.getProject(idOrPrdId, userId)) {
    return idOrPrdId;
  }
  if (idOrPrdId.startsWith('prd-')) {
    const candidate = idOrPrdId.slice(4);
    if (previewStore.getProject(candidate, userId)) {
      return candidate;
    }
  }
  return null;
}

function buildFindingsMap(critiques: PreviewCritique[]): Record<string, string[]> {
  const latest = critiques[0];
  if (!latest) return {};
  const map: Record<string, string[]> = {};
  for (const issue of latest.issues) {
    if (issue.fixed) continue;
    const sec = issue.sectionNumber || '1';
    if (!map[sec]) map[sec] = [];
    map[sec].push(`${issue.title}: ${issue.recommendation}`);
  }
  return map;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    let bodyObj: unknown = {};
    try {
      bodyObj = await request.json();
    } catch {
      bodyObj = {};
    }

    const parsed = RewriteSectionSchema.safeParse(bodyObj);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Parameter tulis ulang bab PRD tidak valid.' },
        { status: 400 }
      );
    }

    const requestedNumbers = parsed.data.sectionNumbers
      ? parsed.data.sectionNumbers
      : parsed.data.sectionNumber
        ? [parsed.data.sectionNumber]
        : undefined;

    const service = new OrchestrateService();

    if (!isSupabaseConfigured) {
      const projectId = resolveLocalProjectId(id, user.id);
      if (!projectId) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      }
      const project = previewStore.getProject(projectId, user.id);
      if (!project) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      }

      const expectedChapters = getExpectedChapterNumbers(project.has_ai_features);
      const validRequested = requestedNumbers?.filter((n) => expectedChapters.includes(n));
      if (requestedNumbers && (!validRequested || validRequested.length === 0)) {
        return NextResponse.json(
          { error: 'Bab yang dipilih tidak aktif untuk konfigurasi proyek ini.' },
          { status: 400 }
        );
      }

      const critiques = previewStore.listCritiques(projectId, user.id) || [];
      const auditFindingsBySection = buildFindingsMap(critiques);

      const result = await service.rewriteSectionsFromAudit({
        projectId,
        userId: user.id,
        sectionNumbers: validRequested,
        mode: parsed.data.mode,
        instruction: parsed.data.instruction,
        auditFindingsBySection,
      });

      const rewrittenSet = new Set(result.updatedSections.map((s) => s.sectionNumber));
      const latestCritique = critiques[0];
      if (latestCritique && rewrittenSet.size > 0) {
        const issueIdsToMark = latestCritique.issues
          .filter((iss) => !iss.fixed && rewrittenSet.has(iss.sectionNumber))
          .map((iss) => iss.id);
        if (issueIdsToMark.length > 0) {
          previewStore.markCritiqueIssuesFixed(latestCritique.id, issueIdsToMark, user.id);
        }
      }

      return NextResponse.json({
        updatedSections: result.updatedSections,
        rewrittenCount: result.updatedSections.length,
        provider: result.provider,
        model: result.model,
        mode: result.mode,
        message:
          result.updatedSections.length === 0
            ? 'Semua bab wajib pada PRD sudah terisi lengkap.'
            : `${result.updatedSections.length} bab PRD berhasil disusun dan disimpan.`,
      });
    }

    const resolved = await resolveProjectForSupabase(id, user.id);
    if (!resolved) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const expectedChapters = getExpectedChapterNumbers(resolved.hasAiFeatures);
    const validRequested = requestedNumbers?.filter((n) => expectedChapters.includes(n));
    if (requestedNumbers && (!validRequested || validRequested.length === 0)) {
      return NextResponse.json(
        { error: 'Bab yang dipilih tidak aktif untuk konfigurasi proyek ini.' },
        { status: 400 }
      );
    }

    const critiques = Array.isArray(resolved.metadata.critiques)
      ? (resolved.metadata.critiques as PreviewCritique[])
      : [];
    const auditFindingsBySection = buildFindingsMap(critiques);

    const result = await service.rewriteSectionsFromAudit({
      projectId: resolved.projectId,
      userId: user.id,
      sectionNumbers: validRequested,
      mode: parsed.data.mode,
      instruction: parsed.data.instruction,
      auditFindingsBySection,
    });

    const rewrittenSet = new Set(result.updatedSections.map((s) => s.sectionNumber));
    const latestCritique = critiques[0];
    if (latestCritique && rewrittenSet.size > 0) {
      const now = new Date().toISOString();
      const updatedIssues = latestCritique.issues.map((iss) =>
        !iss.fixed && rewrittenSet.has(iss.sectionNumber)
          ? { ...iss, fixed: true, fixedAt: now }
          : iss
      );
      const fixedCount = updatedIssues.filter((i) => i.fixed).length;
      const updatedCritiques = [...critiques];
      updatedCritiques[0] = {
        ...latestCritique,
        issues: updatedIssues,
        overall_score:
          updatedIssues.length > 0
            ? Math.min(
                98,
                Math.max(
                  latestCritique.overall_score,
                  Math.round(62 + (fixedCount / updatedIssues.length) * 34)
                )
              )
            : latestCritique.overall_score,
      };

      const supabase = await createClient();
      await supabase
        .from('projects')
        .update({
          metadata: {
            ...resolved.metadata,
            critiques: updatedCritiques,
          },
        })
        .eq('id', resolved.projectId)
        .eq('owner_id', user.id);
    }

    return NextResponse.json({
      updatedSections: result.updatedSections,
      rewrittenCount: result.updatedSections.length,
      provider: result.provider,
      model: result.model,
      mode: result.mode,
      message:
        result.updatedSections.length === 0
          ? 'Semua bab wajib pada PRD sudah terisi lengkap.'
          : `${result.updatedSections.length} bab PRD berhasil disusun dan disimpan.`,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
