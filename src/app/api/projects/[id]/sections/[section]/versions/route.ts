import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { previewStore, type PreviewSectionVersion } from '@/lib/supabase/preview-store';
import { getCurrentUser } from '@/lib/auth/current-user';
import { verifyMutationOrigin } from '@/lib/auth/local-auth';

const RestoreVersionSchema = z.object({
  versionId: z.string().trim().min(1, 'versionId wajib diisi'),
});

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; section: string }> }
) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id, section } = await params;

    if (!isSupabaseConfigured) {
      previewStore.seedStarterProjectsForUser(user.id);
      const versions = previewStore.listSectionVersions(id, section, user.id);
      if (versions === null) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      }
      return NextResponse.json(versions);
    }

    const supabase = await createClient();
    const { data: ownedProject } = await supabase
      .from('projects')
      .select('id, metadata')
      .eq('id', id)
      .eq('owner_id', user.id)
      .is('deleted_at', null)
      .maybeSingle();

    if (!ownedProject) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const metadata = (ownedProject.metadata as Record<string, unknown>) || {};
    const versionsBySection =
      (metadata.sectionVersions as Record<string, PreviewSectionVersion[]>) || {};
    const versions = Array.isArray(versionsBySection[section])
      ? versionsBySection[section]
      : [];

    return NextResponse.json(versions);
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; section: string }> }
) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id, section } = await params;
    const body = await request.json();
    const parsed = RestoreVersionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'versionId tidak valid' }, { status: 400 });
    }

    if (!isSupabaseConfigured) {
      const restored = previewStore.restoreSectionVersion(
        id,
        section,
        parsed.data.versionId,
        user.id
      );
      if (!restored) {
        return NextResponse.json({ error: 'Versi tidak ditemukan' }, { status: 404 });
      }
      return NextResponse.json(restored);
    }

    const supabase = await createClient();
    const { data: ownedProject } = await supabase
      .from('projects')
      .select('id, metadata, prd_documents(id)')
      .eq('id', id)
      .eq('owner_id', user.id)
      .is('deleted_at', null)
      .maybeSingle();

    if (!ownedProject) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const metadata = (ownedProject.metadata as Record<string, unknown>) || {};
    const versionsBySection =
      (metadata.sectionVersions as Record<string, PreviewSectionVersion[]>) || {};
    const list = Array.isArray(versionsBySection[section]) ? versionsBySection[section] : [];
    const targetVersion = list.find((v) => v.id === parsed.data.versionId);

    if (!targetVersion) {
      return NextResponse.json({ error: 'Versi tidak ditemukan' }, { status: 404 });
    }

    const prdDocs = Array.isArray(ownedProject.prd_documents)
      ? ownedProject.prd_documents
      : ownedProject.prd_documents
        ? [ownedProject.prd_documents]
        : [];
    const prdId = prdDocs[0]?.id as string | undefined;
    if (!prdId) {
      return NextResponse.json({ error: 'PRD Document not found' }, { status: 404 });
    }

    const { data: restoredSection, error } = await supabase
      .from('prd_sections')
      .upsert(
        {
          prd_id: prdId,
          section_number: section,
          title: targetVersion.title,
          content_markdown: targetVersion.content_markdown,
          status: 'draft',
          last_edited_at: new Date().toISOString(),
        },
        { onConflict: 'prd_id,section_number' }
      )
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const restoreSnapshot: PreviewSectionVersion = {
      id: `ver-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      project_id: id,
      section_number: section,
      title: targetVersion.title,
      content_markdown: targetVersion.content_markdown,
      source: 'restore',
      summary: `Dipulihkan dari versi ${new Date(targetVersion.created_at).toLocaleString('id-ID')}`,
      created_at: new Date().toISOString(),
    };

    await supabase
      .from('projects')
      .update({
        metadata: {
          ...metadata,
          sectionVersions: {
            ...versionsBySection,
            [section]: [restoreSnapshot, ...list].slice(0, 20),
          },
        },
      })
      .eq('id', id)
      .eq('owner_id', user.id);

    return NextResponse.json(restoredSection);
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
