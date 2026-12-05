import { createClient } from '@/lib/supabase/server';
import { previewStore } from '@/lib/supabase/preview-store';
import { getCurrentUser } from '@/lib/auth/current-user';
import { ProjectsDashboard } from '@/components/projects-dashboard';
import { redirect } from 'next/navigation';
import { canCreateProjectForPlan, PLAN_CATALOG } from '@/lib/billing/plans';

export const dynamic = 'force-dynamic';

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; new?: string }>;
}) {
  const user = await getCurrentUser();

  if (!user) {
    redirect('/login');
  }

  const resolvedSearchParams = await searchParams;
  const showProjectList = resolvedSearchParams?.view === 'list' || resolvedSearchParams?.new === '1';
  const openCreateModal = resolvedSearchParams?.new === '1';

  if (user.mode === 'local') {
    previewStore.seedStarterProjectsForUser(user.id);
    const localProjects = previewStore.listProjects(user.id);

    if (!showProjectList && localProjects.length > 0) {
      redirect(`/projects/${localProjects[0].id}`);
    }

    const quota = canCreateProjectForPlan({
      currentProjectCount: localProjects.length,
      plan: user.plan,
      isTemporary: user.isTemporary,
    });

    return (
      <ProjectsDashboard
        initialProjects={localProjects}
        isTemporaryAccount={user.isTemporary}
        userEmail={user.email}
        userName={user.name}
        planName={PLAN_CATALOG[user.plan].name}
        quotaLimit={quota.limit}
        openCreateOnMount={openCreateModal}
      />
    );
  }

  const supabase = await createClient();
  const { data: projects, error } = await supabase
    .from('projects')
    .select(`
      *,
      prd_documents (
        prd_sections (count)
      )
    `)
    .eq('owner_id', user.id)
    .is('deleted_at', null)
    .order('updated_at', { ascending: false });

  if (error) {
    console.error('Failed to load projects:', JSON.stringify(error, null, 2), error);
  }

  const projectList = projects || [];
  if (!showProjectList && projectList.length > 0) {
    redirect(`/projects/${projectList[0].id}`);
  }

  const quota = canCreateProjectForPlan({
    currentProjectCount: projectList.length,
    plan: user.plan,
    isTemporary: user.isTemporary,
  });

  return (
    <ProjectsDashboard
      initialProjects={projectList}
      isTemporaryAccount={user.isTemporary}
      userEmail={user.email}
      userName={user.name}
      planName={PLAN_CATALOG[user.plan].name}
      quotaLimit={quota.limit}
      openCreateOnMount={openCreateModal}
    />
  );
}
