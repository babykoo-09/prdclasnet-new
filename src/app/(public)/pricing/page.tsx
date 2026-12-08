import { getCurrentUser } from '@/lib/auth/current-user';
import { canCreateProjectForPlan, PLAN_CATALOG } from '@/lib/billing/plans';
import { listCheckoutSessionsForUser } from '@/lib/billing/checkout-service';
import type { StoredCheckoutSession } from '@/lib/persistence/local-db';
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
        initialSessions={[]}
      />
    );
  }

  let used = 0;
  let sessions: StoredCheckoutSession[] = [];

  if (!isSupabaseConfigured) {
    used = previewStore.listProjects(user.id).length;
    sessions = listCheckoutSessionsForUser(user.id).slice(0, 10);
  } else {
    const supabase = await createClient();
    const [{ count }, { data: authData }] = await Promise.all([
      supabase
        .from('projects')
        .select('id', { count: 'exact', head: true })
        .eq('owner_id', user.id)
        .is('deleted_at', null),
      supabase.auth.getUser(),
    ]);
    used = count || 0;
    const rawSessions = authData.user?.user_metadata?.billing_sessions;
    sessions = Array.isArray(rawSessions)
      ? (rawSessions as StoredCheckoutSession[]).slice(0, 10)
      : [];
  }

  const quota = canCreateProjectForPlan({
    currentProjectCount: used,
    plan: user.plan,
  });

  return (
    <PricingClient
      initialStatus={{
        authenticated: true,
        plan: user.plan,
        used,
        limit: quota.limit,
      }}
      initialSessions={sessions}
    />
  );
}
