import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { previewStore, type PreviewCritique } from '@/lib/supabase/preview-store';
import { getCurrentUser } from '@/lib/auth/current-user';
import { verifyMutationOrigin } from '@/lib/auth/local-auth';
import { buildProjectContext } from '@/lib/api-services/context-builder';
import { OrchestrateService } from '@/lib/api-services/orchestrate-service';
import { trackAIGeneration } from '@/lib/utils/cost-tracker';

const RunCritiqueSchema = z.object({
  sectionNumber: z.string().trim().max(20).optional(),
});

async function resolveProjectIdForSupabase(
  idOrPrdId: string,
  userId: string
): Promise<{ projectId: string; prdId: string; metadata: Record<string, unknown> } | null> {
  const supabase = await createClient();

  const { data: byProject } = await supabase
    .from('projects')
    .select('id, metadata, prd_documents(id)')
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
      metadata: (byProject.metadata as Record<string, unknown>) || {},
    };
  }

  const { data: prdRow } = await supabase
    .from('prd_documents')
    .select('id, project_id, projects!inner(id, owner_id, metadata, deleted_at)')
    .eq('id', idOrPrdId)
    .maybeSingle();

  if (!prdRow) return null;
  const proj = Array.isArray(prdRow.projects) ? prdRow.projects[0] : prdRow.projects;
  if (!proj || proj.owner_id !== userId || proj.deleted_at) return null;

  return {
    projectId: proj.id as string,
    prdId: prdRow.id as string,
    metadata: (proj.metadata as Record<string, unknown>) || {},
  };
}

function resolveLocalProjectId(idOrPrdId: string, userId: string): string | null {
  previewStore.seedStarterProjectsForUser(userId);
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

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    if (!isSupabaseConfigured) {
      const projectId = resolveLocalProjectId(id, user.id);
      if (!projectId) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      }
      const critiques = previewStore.listCritiques(projectId, user.id) || [];
      return NextResponse.json(critiques);
    }

    const resolved = await resolveProjectIdForSupabase(id, user.id);
    if (!resolved) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const rawCritiques = resolved.metadata.critiques;
    const critiques = Array.isArray(rawCritiques) ? (rawCritiques as PreviewCritique[]) : [];
    return NextResponse.json(critiques);
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const startTime = Date.now();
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
    const parsed = RunCritiqueSchema.safeParse(bodyObj);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
    }

    if (!isSupabaseConfigured) {
      const projectId = resolveLocalProjectId(id, user.id);
      if (!projectId) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      }

      const context = await buildProjectContext(projectId, user.id);
      const service = new OrchestrateService();
      const result = await service.runCritiqueAnalysis(context, parsed.data.sectionNumber);

      const created = previewStore.addCritique(projectId, user.id, {
        overall_score: result.overallScore,
        summary: result.summary,
        provider: result.provider,
        model: result.model,
        issues: result.issues,
      });

      await trackAIGeneration({
        projectId,
        prdId: context.prd?.id,
        provider: result.provider,
        model: result.model,
        promptType: 'critique',
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        latencyMs: Date.now() - startTime,
        status: 'success',
      });

      return NextResponse.json(created, { status: 201 });
    }

    const resolved = await resolveProjectIdForSupabase(id, user.id);
    if (!resolved) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const context = await buildProjectContext(resolved.projectId, user.id);
    const service = new OrchestrateService();
    const result = await service.runCritiqueAnalysis(context, parsed.data.sectionNumber);

    const created: PreviewCritique = {
      id: `crt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      project_id: resolved.projectId,
      prd_id: resolved.prdId,
      overall_score: result.overallScore,
      summary: result.summary,
      provider: result.provider,
      model: result.model,
      issues: result.issues,
      created_at: new Date().toISOString(),
    };

    const existing = Array.isArray(resolved.metadata.critiques)
      ? (resolved.metadata.critiques as PreviewCritique[])
      : [];
    const nextMetadata = {
      ...resolved.metadata,
      critiques: [created, ...existing].slice(0, 15),
    };

    const supabase = await createClient();
    await supabase
      .from('projects')
      .update({ metadata: nextMetadata })
      .eq('id', resolved.projectId)
      .eq('owner_id', user.id);

    await trackAIGeneration({
      projectId: resolved.projectId,
      prdId: resolved.prdId,
      provider: result.provider,
      model: result.model,
      promptType: 'critique',
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      latencyMs: Date.now() - startTime,
      status: 'success',
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
