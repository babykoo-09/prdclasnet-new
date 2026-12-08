import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { previewStore, type PreviewCritique } from '@/lib/supabase/preview-store';
import { getCurrentUser } from '@/lib/auth/current-user';
import { verifyMutationOrigin } from '@/lib/auth/local-auth';
import { stripHtmlAndMarkdown } from '@/lib/prd/chapters';

const ApplyFixSchema = z.object({
  issueId: z.string().trim().min(1).optional(),
  applyAll: z.boolean().optional(),
});

const SECTION_TITLES: Record<string, string> = {
  '1': 'Executive Summary',
  '2': 'Goals & Scope',
  '3': 'Target Users',
  '4': 'Functional Requirements',
  '5': 'UX & User Flows',
  '6': 'AI/ML Requirements',
  '7': 'Non-Functional Requirements',
  '8': 'Technical Architecture',
  '9': 'Release Strategy',
  '10': 'Risks & Open Questions',
  '11': 'Appendix',
};

function mergeFixContent(existingContent: string | undefined, fixHtml: string, hasSuggestedHtml: boolean): string {
  const existingTrimmed = existingContent?.trim() || '';
  if (!existingTrimmed) {
    return fixHtml;
  }
  const existingPlainLen = stripHtmlAndMarkdown(existingTrimmed).length;
  const fixPlainLen = stripHtmlAndMarkdown(fixHtml).length;

  // Replace only if the existing section is empty/stub or the suggested patch is a full-length rewrite
  if (!hasSuggestedHtml || (existingPlainLen > 200 && fixPlainLen < existingPlainLen * 0.75)) {
    return `${existingTrimmed}\n<hr />\n${fixHtml}`;
  }
  return fixHtml;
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

    const { id: critiqueId } = await params;
    const body = await request.json();
    const parsed = ApplyFixSchema.safeParse(body);
    if (!parsed.success || (!parsed.data.issueId && !parsed.data.applyAll)) {
      return NextResponse.json(
        { error: 'Sertakan issueId atau applyAll: true.' },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured) {
      const found = previewStore.findCritiqueForUser(critiqueId, user.id);
      if (!found) {
        return NextResponse.json({ error: 'Critique tidak ditemukan' }, { status: 404 });
      }

      const targetIssues = parsed.data.applyAll
        ? found.critique.issues.filter((i) => !i.fixed)
        : found.critique.issues.filter((i) => i.id === parsed.data.issueId);

      if (targetIssues.length === 0) {
        return NextResponse.json({
          critique: found.critique,
          updatedSections: [],
          message: 'Tidak ada temuan tersisa untuk diperbaiki.',
        });
      }

      const updatedSections: Array<{ sectionNumber: string; content: string }> = [];

      for (const issue of targetIssues) {
        const secNum = issue.sectionNumber || '1';
        const secTitle = SECTION_TITLES[secNum] || `Bab ${secNum}`;
        const existing = previewStore.getSection(found.project.id, secNum, user.id);
        const fixHtml =
          issue.suggestedContentHtml ||
          `<h2>Perbaikan: ${issue.title}</h2><p>${issue.recommendation}</p>`;

        const nextContent = mergeFixContent(
          existing?.content_markdown,
          fixHtml,
          Boolean(issue.suggestedContentHtml)
        );

        const saved = previewStore.upsertSection(
          found.project.id,
          secNum,
          {
            title: secTitle,
            content_markdown: nextContent,
            status: 'draft',
          },
          user.id,
          {
            source: 'auto_fix',
            summary: `Auto-Fix: ${issue.title}`,
          }
        );

        if (saved) {
          updatedSections.push({
            sectionNumber: secNum,
            content: saved.content_markdown,
          });
        }
      }

      const updatedCritique = previewStore.markCritiqueIssuesFixed(
        critiqueId,
        targetIssues.map((i) => i.id),
        user.id
      );

      return NextResponse.json({
        critique: updatedCritique,
        updatedSections,
        message: `${targetIssues.length} perbaikan otomatis berhasil diterapkan ke dokumen PRD.`,
      });
    }

    // Supabase mode: locate project owned by user whose metadata.critiques contains critiqueId
    const supabase = await createClient();
    const { data: userProjects, error: projError } = await supabase
      .from('projects')
      .select('id, metadata, prd_documents(id)')
      .eq('owner_id', user.id)
      .is('deleted_at', null);

    if (projError || !userProjects) {
      return NextResponse.json({ error: 'Gagal memuat proyek' }, { status: 500 });
    }

    let matchedProject: {
      id: string;
      prdId: string;
      metadata: Record<string, unknown>;
      critiques: PreviewCritique[];
      critiqueIndex: number;
    } | null = null;

    for (const proj of userProjects) {
      const metadata = (proj.metadata as Record<string, unknown>) || {};
      const critiques = Array.isArray(metadata.critiques)
        ? (metadata.critiques as PreviewCritique[])
        : [];
      const idx = critiques.findIndex((c) => c.id === critiqueId);
      if (idx !== -1) {
        const prdDocs = Array.isArray(proj.prd_documents)
          ? proj.prd_documents
          : proj.prd_documents
            ? [proj.prd_documents]
            : [];
        matchedProject = {
          id: proj.id as string,
          prdId: (prdDocs[0]?.id as string) || (proj.id as string),
          metadata,
          critiques,
          critiqueIndex: idx,
        };
        break;
      }
    }

    if (!matchedProject) {
      return NextResponse.json({ error: 'Critique tidak ditemukan' }, { status: 404 });
    }

    const critique = matchedProject.critiques[matchedProject.critiqueIndex];
    const targetIssues = parsed.data.applyAll
      ? critique.issues.filter((i) => !i.fixed)
      : critique.issues.filter((i) => i.id === parsed.data.issueId);

    const updatedSections: Array<{ sectionNumber: string; content: string }> = [];

    for (const issue of targetIssues) {
      const secNum = issue.sectionNumber || '1';
      const secTitle = SECTION_TITLES[secNum] || `Bab ${secNum}`;
      const fixHtml =
        issue.suggestedContentHtml ||
        `<h2>Perbaikan: ${issue.title}</h2><p>${issue.recommendation}</p>`;

      const { data: existingRow } = await supabase
        .from('prd_sections')
        .select('content_markdown')
        .eq('prd_id', matchedProject.prdId)
        .eq('section_number', secNum)
        .maybeSingle();

      const nextContent = mergeFixContent(
        existingRow?.content_markdown as string | undefined,
        fixHtml,
        Boolean(issue.suggestedContentHtml)
      );

      await supabase.from('prd_sections').upsert(
        {
          prd_id: matchedProject.prdId,
          section_number: secNum,
          title: secTitle,
          content_markdown: nextContent,
          status: 'draft',
          last_edited_at: new Date().toISOString(),
        },
        { onConflict: 'prd_id,section_number' }
      );

      updatedSections.push({ sectionNumber: secNum, content: nextContent });
    }

    const now = new Date().toISOString();
    const targetSet = new Set(targetIssues.map((i) => i.id));
    const updatedIssues = critique.issues.map((iss) =>
      targetSet.has(iss.id) ? { ...iss, fixed: true, fixedAt: now } : iss
    );
    const fixedCount = updatedIssues.filter((i) => i.fixed).length;
    const updatedCritique: PreviewCritique = {
      ...critique,
      issues: updatedIssues,
      overall_score:
        updatedIssues.length > 0
          ? Math.min(98, Math.max(critique.overall_score, Math.round(62 + (fixedCount / updatedIssues.length) * 34)))
          : critique.overall_score,
    };

    const nextCritiques = [...matchedProject.critiques];
    nextCritiques[matchedProject.critiqueIndex] = updatedCritique;

    await supabase
      .from('projects')
      .update({
        metadata: {
          ...matchedProject.metadata,
          critiques: nextCritiques,
        },
      })
      .eq('id', matchedProject.id)
      .eq('owner_id', user.id);

    return NextResponse.json({
      critique: updatedCritique,
      updatedSections,
      message: `${targetIssues.length} perbaikan otomatis berhasil diterapkan ke dokumen PRD.`,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
