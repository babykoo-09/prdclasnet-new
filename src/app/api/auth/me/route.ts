import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/current-user';
import { previewStore } from '@/lib/supabase/preview-store';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import { canCreateProjectForPlan, PLAN_CATALOG } from '@/lib/billing/plans';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const user = await getCurrentUser(request);
  if (!user) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }

  let projectCount = 0;
  if (!isSupabaseConfigured) {
    previewStore.seedStarterProjectsForUser(user.id);
    projectCount = previewStore.listProjects(user.id).length;
  } else {
    try {
      const supabase = await createClient();
      const { count } = await supabase
        .from('projects')
        .select('id', { count: 'exact', head: true })
        .eq('owner_id', user.id)
        .is('deleted_at', null);
      projectCount = count || 0;
    } catch {
      projectCount = 0;
    }
  }

  const quota = canCreateProjectForPlan({
    currentProjectCount: projectCount,
    plan: user.plan,
    isTemporary: user.isTemporary,
  });

  return NextResponse.json({
    authenticated: true,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      isTemporary: user.isTemporary,
      plan: user.plan,
      planName: PLAN_CATALOG[user.plan].name,
      mode: user.mode,
    },
    quota: {
      used: projectCount,
      limit: quota.limit,
      remaining: quota.remaining,
      allowed: quota.allowed,
    },
  });
}
