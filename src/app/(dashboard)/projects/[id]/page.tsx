import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { ProjectEditorContainer } from '@/components/editor/project-editor-container';
import { getCurrentUser } from '@/lib/auth/current-user';
import { previewStore } from '@/lib/supabase/preview-store';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function ProjectEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }

  const { id } = await params;

  let isOwned = false;
  if (user.mode === 'local') {
    isOwned = Boolean(previewStore.getProject(id, user.id));
  } else {
    const supabase = await createClient();
    const { data: ownedProject } = await supabase
      .from('projects')
      .select('id')
      .eq('id', id)
      .eq('owner_id', user.id)
      .is('deleted_at', null)
      .maybeSingle();
    isOwned = Boolean(ownedProject);
  }

  if (!isOwned) {
    return (
      <div className="mx-auto max-w-xl py-16 px-4">
        <div className="rounded-none p-8 text-center bg-papaya_whip-800 border-2 border-deep_space_blue border-t-4 border-t-brick_red">
          <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue">
            Proyek tidak ditemukan
          </h2>
          <p className="text-sm text-steel_blue-200 mt-2 leading-[1.6]">
            Proyek ini tidak tersedia atau tidak dimiliki oleh akun Anda saat ini.
          </p>
          <Link
            href="/projects?view=list"
            className="mt-5 inline-flex items-center gap-2 rounded-none border-2 border-deep_space_blue bg-deep_space_blue px-6 py-2.5 text-xs font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Proyek Saya
          </Link>
        </div>
      </div>
    );
  }

  return <ProjectEditorContainer projectId={id} />;
}
