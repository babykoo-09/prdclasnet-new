import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { previewStore } from '@/lib/supabase/preview-store';
import { getCurrentUser } from '@/lib/auth/current-user';
import { verifyMutationOrigin } from '@/lib/auth/local-auth';
import { canCreateProjectForPlan, PLAN_CATALOG } from '@/lib/billing/plans';
import { z } from 'zod';

const CreateProjectSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  domain: z.enum([
    'mobile_app', 'web_saas', 'ai_ml_product', 'iot_device',
    'internal_tool', 'marketplace', 'fintech', 'healthcare', 'other'
  ]),
  has_ai_features: z.boolean().default(false),
});

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!isSupabaseConfigured) {
      previewStore.seedStarterProjectsForUser(user.id);
      return NextResponse.json(previewStore.listProjects(user.id));
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .eq('owner_id', user.id)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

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
    const parsed = CreateProjectSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured) {
      previewStore.seedStarterProjectsForUser(user.id);
      const existingCount = previewStore.listProjects(user.id).length;
      const quota = canCreateProjectForPlan({
        currentProjectCount: existingCount,
        plan: user.plan,
        isTemporary: user.isTemporary,
      });

      if (!quota.allowed) {
        return NextResponse.json(
          {
            error: `Kuota dokumen PRD penuh (${existingCount}/${quota.limit} pada ${PLAN_CATALOG[user.plan].name}). Upgrade paket Anda di /pricing untuk membuat lebih banyak PRD.`,
            code: 'QUOTA_EXCEEDED',
            quota: { used: existingCount, limit: quota.limit, plan: user.plan },
          },
          { status: 403 }
        );
      }

      const project = previewStore.createProject(parsed.data, user.id);
      return NextResponse.json(project, { status: 201 });
    }

    const supabase = await createClient();
    const { count: existingCount } = await supabase
      .from('projects')
      .select('id', { count: 'exact', head: true })
      .eq('owner_id', user.id)
      .is('deleted_at', null);

    const used = existingCount || 0;
    const quota = canCreateProjectForPlan({
      currentProjectCount: used,
      plan: user.plan,
      isTemporary: user.isTemporary,
    });

    if (!quota.allowed) {
      return NextResponse.json(
        {
          error: `Kuota dokumen PRD penuh (${used}/${quota.limit} pada ${PLAN_CATALOG[user.plan].name}). Upgrade paket Anda di /pricing untuk menambah kapasitas.`,
          code: 'QUOTA_EXCEEDED',
          quota: { used, limit: quota.limit, plan: user.plan },
        },
        { status: 403 }
      );
    }

    const { data: project, error: projectError } = await supabase
      .from('projects')
      .insert({
        owner_id: user.id,
        name: parsed.data.name,
        description: parsed.data.description,
        domain: parsed.data.domain,
        has_ai_features: parsed.data.has_ai_features,
      })
      .select()
      .single();

    if (projectError) {
      return NextResponse.json({ error: projectError.message }, { status: 500 });
    }

    const { error: prdError } = await supabase
      .from('prd_documents')
      .insert({
        project_id: project.id,
        title: parsed.data.name,
        outline: [],
      });

    if (prdError) {
      return NextResponse.json({ error: prdError.message }, { status: 500 });
    }

    return NextResponse.json(project, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
