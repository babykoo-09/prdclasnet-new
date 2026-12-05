import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { previewStore, type PreviewSectionVersion } from '@/lib/supabase/preview-store';
import { getCurrentUser } from '@/lib/auth/current-user';
import { verifyMutationOrigin } from '@/lib/auth/local-auth';
import { z } from 'zod';

const UpdateSectionSchema = z.object({
  content_markdown: z.string().max(200000).optional(),
  title: z.string().trim().min(1).max(300).optional(),
  status: z.enum(['draft', 'in_review', 'approved', 'empty']).optional(),
  source: z.enum(['manual', 'ai_generate', 'auto_fix', 'restore']).optional(),
  summary: z.string().trim().max(240).optional(),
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
      if (!previewStore.getProject(id, user.id)) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      }
      const sec = previewStore.getSection(id, section, user.id);
      if (!sec) return NextResponse.json({ content_markdown: '' });
      return NextResponse.json(sec);
    }

    const supabase = await createClient();
    const { data: ownedProject } = await supabase
      .from('projects')
      .select('id')
      .eq('id', id)
      .eq('owner_id', user.id)
      .is('deleted_at', null)
      .maybeSingle();

    if (!ownedProject) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const { data: prd, error: prdError } = await supabase
      .from('prd_documents')
      .select('id')
      .eq('project_id', id)
      .single();

    if (prdError || !prd) {
      return NextResponse.json({ error: 'PRD Document not found' }, { status: 404 });
    }

    const { data: sectionData, error } = await supabase
      .from('prd_sections')
      .select('*')
      .eq('prd_id', prd.id)
      .eq('section_number', section)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (!sectionData) {
      return NextResponse.json({ section_number: section, content_markdown: '' });
    }

    return NextResponse.json(sectionData);
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function PATCH(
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
    const rawBody = await request.json();
    const parsedSection = UpdateSectionSchema.safeParse(rawBody);

    if (!parsedSection.success) {
      return NextResponse.json({ error: 'Invalid section payload' }, { status: 400 });
    }

    const { content_markdown, title, status, source, summary } = parsedSection.data;

    if (!isSupabaseConfigured) {
      const updated = previewStore.upsertSection(
        id,
        section,
        { content_markdown, title, status },
        user.id,
        {
          source: source || 'manual',
          summary: summary || 'Simpan perubahan bab',
        }
      );
      if (!updated) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      }
      return NextResponse.json(updated);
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

    const { data: prd, error: prdError } = await supabase
      .from('prd_documents')
      .select('id')
      .eq('project_id', id)
      .single();

    if (prdError || !prd) {
      return NextResponse.json({ error: 'PRD Document not found' }, { status: 404 });
    }

    const updatePayload: {
      prd_id: string;
      section_number: string;
      title: string;
      content_markdown?: string;
      status?: string;
      last_edited_at: string;
    } = {
      prd_id: prd.id as string,
      section_number: section,
      title: title || `Section ${section}`,
      last_edited_at: new Date().toISOString(),
    };

    if (content_markdown !== undefined) updatePayload.content_markdown = content_markdown;
    if (status !== undefined) updatePayload.status = status;

    const { data: sectionData, error } = await supabase
      .from('prd_sections')
      .upsert(updatePayload, { onConflict: 'prd_id,section_number' })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (content_markdown && content_markdown.trim().length > 0) {
      const metadata = (ownedProject.metadata as Record<string, unknown>) || {};
      const versionsBySection =
        (metadata.sectionVersions as Record<string, PreviewSectionVersion[]>) || {};
      const list = Array.isArray(versionsBySection[section])
        ? versionsBySection[section]
        : [];
      const latest = list[0];
      if (!latest || latest.content_markdown !== content_markdown) {
        const snapshot: PreviewSectionVersion = {
          id: `ver-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          project_id: id,
          section_number: section,
          title: updatePayload.title,
          content_markdown,
          source: source || 'manual',
          summary: summary || 'Simpan perubahan bab',
          created_at: new Date().toISOString(),
        };
        const nextVersionsBySection = {
          ...versionsBySection,
          [section]: [snapshot, ...list].slice(0, 20),
        };
        await supabase
          .from('projects')
          .update({
            metadata: {
              ...metadata,
              sectionVersions: nextVersionsBySection,
            },
          })
          .eq('id', id)
          .eq('owner_id', user.id);
      }
    }

    return NextResponse.json(sectionData);
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
