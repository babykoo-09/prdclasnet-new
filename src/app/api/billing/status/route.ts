import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/current-user';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { previewStore } from '@/lib/supabase/preview-store';
import { createClient } from '@/lib/supabase/server';
import { canCreateProjectForPlan, PLAN_CATALOG } from '@/lib/billing/plans';
import { listCheckoutSessionsForUser } from '@/lib/billing/checkout-service';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const user = await getCurrentUser(request);
  if (!user) {
    return NextResponse.json({ authenticated: false, plan: 'free' }, { status: 401 });
  }

  let used = 0;
  if (!isSupabaseConfigured) {
    previewStore.seedStarterProjectsForUser(user.id);
    used = previewStore.listProjects(user.id).length;
  } else {
    const supabase = await createClient();
    const { count } = await supabase
      .from('projects')
      .select('id', { count: 'exact', head: true })
      .eq('owner_id', user.id)
      .is('deleted_at', null);
    used = count || 0;
  }

  const quota = canCreateProjectForPlan({
    currentProjectCount: used,
    plan: user.plan,
    isTemporary: user.isTemporary,
  });

  return NextResponse.json({
    authenticated: true,
    plan: user.plan,
    planName: PLAN_CATALOG[user.plan].name,
    quota: {
      used,
      limit: quota.limit,
      remaining: quota.remaining,
    },
    sessions: !isSupabaseConfigured ? listCheckoutSessionsForUser(user.id).slice(0, 10) : [],
  });
}
