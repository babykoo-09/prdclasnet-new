import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getCurrentUser } from '@/lib/auth/current-user';
import { previewStore } from '@/lib/supabase/preview-store';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ success: false, context: 'auth', error: 'Unauthorized' }, { status: 401 });
    }

    if (!isSupabaseConfigured) {
      previewStore.seedStarterProjectsForUser(user.id);
      const projects = previewStore.listProjects(user.id);
      return NextResponse.json({
        success: true,
        mode: 'local',
        projectsCount: projects.length,
        user: { id: user.id, email: user.email, isTemporary: user.isTemporary },
      });
    }

    const supabase = await createClient();
    const { data: projects, error } = await supabase
      .from('projects')
      .select('id, name, updated_at')
      .eq('owner_id', user.id)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false });

    return NextResponse.json({
      success: !error,
      mode: 'supabase',
      projects,
      error: error?.message || null,
      user: { id: user.id, email: user.email },
    });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Internal server error';
    return NextResponse.json({ success: false, context: 'exception', message }, { status: 500 });
  }
}
