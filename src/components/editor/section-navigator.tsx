'use client';

import { useEditorStore } from '@/lib/stores/editor-store';
import { useSections } from '@/lib/queries/useSections';
import { useProject } from '@/lib/queries/useProject';
import type { SectionRecord } from '@/lib/api';
import { Check, Lock, Edit3, FileText, Printer } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SectionNavigatorProps {
  projectId: string;
}

const SECTIONS = [
  { number: '1', title: 'Executive Summary' },
  { number: '2', title: 'Goals & Scope' },
  { number: '3', title: 'Target Users' },
  { number: '4', title: 'Functional Requirements' },
  { number: '5', title: 'UX & User Flows' },
  { number: '6', title: 'AI/ML Requirements' },
  { number: '7', title: 'Non-Functional Requirements' },
  { number: '8', title: 'Technical Architecture' },
  { number: '9', title: 'Release Strategy' },
  { number: '10', title: 'Risks & Open Questions' },
  { number: '11', title: 'Appendix' },
];

export function SectionNavigator({ projectId }: SectionNavigatorProps) {
  const { activeSectionNumber, setActiveSection } = useEditorStore();
  const { data: project } = useProject(projectId);
  const { data: sections = [] } = useSections(projectId);

  const hasContent = (num: string) => {
    const sec = sections.find((s: SectionRecord) => s.section_number === num);
    return sec && sec.content_markdown && sec.content_markdown.length > 50;
  };

  const completedCount = sections.filter(
    (s: SectionRecord) => s.content_markdown && s.content_markdown.length > 50
  ).length;
  const totalCount = project?.has_ai_features ? 11 : 10;

  return (
    <div className="flex flex-col h-full bg-papaya_whip-700">
      <div className="px-4 py-3 border-b-2 border-deep_space_blue flex items-center justify-between bg-papaya_whip-600">
        <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-deep_space_blue">
          Daftar Isi
        </span>
        <span className="font-mono text-xs font-bold text-deep_space_blue tabular-nums">
          {completedCount}/{totalCount}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-steel_blue-800">
        {SECTIONS.map((sec) => {
          const isAiSection = sec.number === '6';
          const isLocked = isAiSection && project && !project.has_ai_features;
          const isActive = activeSectionNumber === sec.number;
          const drafted = hasContent(sec.number);

          return (
            <button
              key={sec.number}
              type="button"
              disabled={isLocked}
              onClick={() => !isLocked && setActiveSection(sec.number)}
              title={
                isLocked
                  ? 'Bab AI/ML dinonaktifkan untuk proyek non-AI'
                  : `${sec.number}. ${sec.title}`
              }
              className={cn(
                'w-full text-left flex items-center justify-between px-4 py-3 text-xs transition-colors cursor-pointer rounded-none',
                isActive
                  ? 'bg-deep_space_blue text-papaya_whip-900 font-bold border-l-4 border-l-brick_red'
                  : isLocked
                    ? 'text-steel_blue-500 bg-papaya_whip-700 cursor-not-allowed opacity-50'
                    : 'text-deep_space_blue font-medium hover:bg-papaya_whip'
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {isLocked ? (
                  <Lock className="w-3.5 h-3.5 text-steel_blue-500 shrink-0" />
                ) : isActive ? (
                  <Edit3 className="w-3.5 h-3.5 text-papaya_whip-400 shrink-0" />
                ) : (
                  <FileText className="w-3.5 h-3.5 text-steel_blue-300 shrink-0" />
                )}
                <span className="truncate">
                  <span className="font-mono tabular-nums mr-1.5 opacity-75">
                    {sec.number.padStart(2, '0')}.
                  </span>
                  {sec.title}
                </span>
              </div>

              {!isLocked && drafted && (
                <Check
                  className={cn(
                    'w-3.5 h-3.5 shrink-0 ml-1.5',
                    isActive ? 'text-papaya_whip-400' : 'text-steel_blue'
                  )}
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="p-3 border-t-2 border-deep_space_blue bg-papaya_whip-600">
        <button
          type="button"
          onClick={() => setTimeout(() => window.print(), 100)}
          className="w-full flex items-center justify-center gap-2 rounded-none py-2 px-3 bg-papaya_whip-900 border-2 border-deep_space_blue text-deep_space_blue text-xs font-bold uppercase tracking-[0.06em] hover:bg-deep_space_blue hover:text-papaya_whip-900 transition-colors cursor-pointer"
        >
          <Printer className="h-3.5 w-3.5" />
          Export ke PDF
        </button>
      </div>
    </div>
  );
}
