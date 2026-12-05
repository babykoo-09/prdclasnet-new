import { getCurrentUser } from '@/lib/auth/current-user';
import { canCreateProjectForPlan, PLAN_CATALOG } from '@/lib/billing/plans';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { previewStore } from '@/lib/supabase/preview-store';
import { createClient } from '@/lib/supabase/server';
import { PricingClient } from '@/components/pricing/pricing-client';

export const dynamic = 'force-dynamic';

export default async function PricingPage() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <PricingClient
        initialStatus={{
          authenticated: false,
          plan: 'free',
          used: 0,
          limit: PLAN_CATALOG.free.maxProjects,
        }}
      />
    );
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

  return (
    <PricingClient
      initialStatus={{
        authenticated: true,
        plan: user.plan,
        used,
        limit: quota.limit,
      }}
    />
  );
}
