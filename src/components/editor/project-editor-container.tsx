'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, History, Pencil } from 'lucide-react';
import { useEditorStore } from '@/lib/stores/editor-store';
import { useProject } from '@/lib/queries/useProject';
import { useSection } from '@/lib/queries/useSection';
import { PrdEditor } from './prd-editor';
import { EditProjectDialog } from './edit-project-dialog';
import { VersionHistoryDialog } from './version-history-dialog';
import { Skeleton } from '@/components/ui/skeleton';

interface ProjectEditorContainerProps {
  projectId: string;
}

const DOMAIN_LABELS: Record<string, string> = {
  mobile_app: 'Aplikasi Mobile',
  web_saas: 'Web SaaS',
  ai_ml_product: 'Produk AI / ML',
  iot_device: 'Perangkat IoT',
  internal_tool: 'Internal Tool',
  marketplace: 'Marketplace',
  fintech: 'Fintech',
  healthcare: 'Kesehatan',
  other: 'Lainnya',
};

export function ProjectEditorContainer({ projectId }: ProjectEditorContainerProps) {
  const { activeSectionNumber, setActiveSection } = useEditorStore();
  const { data: project, isLoading: projectLoading } = useProject(projectId);
  const searchParams = useSearchParams();
  const [editMetaOpen, setEditMetaOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    if (!activeSectionNumber) {
      setActiveSection('1');
    }
  }, [activeSectionNumber, setActiveSection]);

  useEffect(() => {
    if (project && searchParams.get('print') === 'true') {
      const timer = setTimeout(() => {
        window.print();
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [project, searchParams]);

  const { data: sectionData, isLoading: sectionLoading } = useSection(
    projectId,
    activeSectionNumber
  );

  if (projectLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-[520px] w-full mt-6" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="rounded-none p-8 text-center bg-papaya_whip-800 border-2 border-deep_space_blue border-t-4 border-t-brick_red">
        <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue">Proyek tidak ditemukan</h2>
        <p className="text-sm text-steel_blue-200 mt-2 leading-[1.6]">
          Periksa kembali tautan proyek atau kembali ke daftar proyek Anda.
        </p>
        <Link
          href="/projects?view=list"
          className="mt-5 inline-flex items-center gap-2 rounded-none border-2 border-deep_space_blue bg-deep_space_blue px-6 py-2.5 text-xs font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Daftar Proyek
        </Link>
      </div>
    );
  }

  const effectiveSectionNumber =
    !project.has_ai_features && activeSectionNumber === '6'
      ? '1'
      : activeSectionNumber || '1';

  const defaultContent = `
# ${effectiveSectionNumber}. ${getSectionTitle(effectiveSectionNumber)}

*Belum ada draf untuk bab ini.*
*Anda dapat menulis langsung di sini atau meminta asisten AI di panel kanan menyusun draf bab ini.*
  `;

  const initialContent = sectionData?.content_markdown || defaultContent;
  const totalChapters = project.has_ai_features ? 11 : 10;

  return (
    <div className="w-full">
      <div className="mb-6 border-b-2 border-deep_space_blue pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-steel_blue-200">
            <span>{DOMAIN_LABELS[project.domain] || project.domain}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums font-mono">{totalChapters} Bab PRD</span>
            {project.has_ai_features && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-brick_red">Spesifikasi AI/ML</span>
              </>
            )}
          </div>
          <h1 className="font-display text-[28px] sm:text-[38px] leading-[1.1] tracking-[-0.02em] text-deep_space_blue">
            {project.name}
          </h1>
          {project.description && (
            <p className="text-xs sm:text-sm text-steel_blue-200 mt-1.5 leading-[1.6] max-w-2xl">
              {project.description}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setEditMetaOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-none border-2 border-deep_space_blue bg-papaya_whip-800 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.06em] text-deep_space_blue hover:bg-deep_space_blue hover:text-papaya_whip-900 transition-colors cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit Metadata
          </button>

          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-none border-2 border-deep_space_blue bg-papaya_whip-800 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.06em] text-deep_space_blue hover:bg-deep_space_blue hover:text-papaya_whip-900 transition-colors cursor-pointer"
          >
            <History className="h-3.5 w-3.5" />
            Riwayat Versi
          </button>
        </div>
      </div>

      {sectionLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-[460px] w-full" />
        </div>
      ) : (
        <PrdEditor
          projectId={projectId}
          sectionNumber={effectiveSectionNumber}
          sectionTitle={getSectionTitle(effectiveSectionNumber)}
          initialContent={initialContent}
        />
      )}

      <EditProjectDialog
        open={editMetaOpen}
        onOpenChange={setEditMetaOpen}
        project={project}
      />

      <VersionHistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        projectId={projectId}
        sectionNumber={effectiveSectionNumber}
      />
    </div>
  );
}

function getSectionTitle(sectionNumber: string): string {
  const titles: Record<string, string> = {
    '1': 'Executive Summary',
    '2': 'Goals & Scope',
    '3': 'Target Users',
    '4': 'Functional Requirements',
    '5': 'UX & User Flows',
    '6': 'AI/ML Requirements',
    '7': 'Non-Functional Requirements',
    '8': 'Technical Architecture',
    '9': 'Release Strategy',
    '10': 'Risks & Open Questions',
    '11': 'Appendix',
  };
  return titles[sectionNumber] || `Section ${sectionNumber}`;
}
