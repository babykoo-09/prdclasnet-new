import { NextRequest, NextResponse } from 'next/server';
import { OrchestrateInputSchema } from '@/lib/schemas/orchestrate.schema';
import { OrchestrateService } from '@/lib/api-services/orchestrate-service';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { previewStore } from '@/lib/supabase/preview-store';
import { getCurrentUser } from '@/lib/auth/current-user';
import { verifyMutationOrigin } from '@/lib/auth/local-auth';

export async function POST(request: NextRequest) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = OrchestrateInputSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured) {
      previewStore.seedStarterProjectsForUser(user.id);
      if (!previewStore.getProject(parsed.data.projectId, user.id)) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      }
    } else {
      const supabase = await createClient();
      const { data: ownedProject } = await supabase
        .from('projects')
        .select('id')
        .eq('id', parsed.data.projectId)
        .eq('owner_id', user.id)
        .is('deleted_at', null)
        .maybeSingle();

      if (!ownedProject) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      }
    }

    const service = new OrchestrateService();
    const response = await service.orchestrate(parsed.data, user.id);

    return NextResponse.json(response);
  } catch (error: unknown) {
    console.error('Orchestrate API error:', error);
    return NextResponse.json(
      {
        error: 'Internal server error',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
