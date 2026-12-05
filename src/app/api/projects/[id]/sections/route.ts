import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { previewStore } from '@/lib/supabase/preview-store';
import { getCurrentUser } from '@/lib/auth/current-user';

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
      previewStore.seedStarterProjectsForUser(user.id);
      const sections = previewStore.listSections(id, user.id);
      if (sections === null) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      }
      return NextResponse.json(sections);
    }

    const supabase = await createClient();

    // Verify ownership in Supabase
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

    const { data: sections, error } = await supabase
      .from('prd_sections')
      .select('*')
      .eq('prd_id', prd.id)
      .order('section_number', { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(sections);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
