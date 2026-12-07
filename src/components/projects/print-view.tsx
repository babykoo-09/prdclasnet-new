'use client';

import { useSections } from '@/lib/queries/useSections';
import { useProject } from '@/lib/queries/useProject';
import type { SectionRecord } from '@/lib/api';
import { MarkdownRenderer } from '../ui/markdown-renderer';
import { format } from 'date-fns';
import { id } from 'date-fns/locale';
import { FileText } from 'lucide-react';

interface PrintViewProps {
  projectId: string;
}

export function PrintView({ projectId }: PrintViewProps) {
  const { data: project } = useProject(projectId);
  const { data: sections = [] } = useSections(projectId);

  const validSections = sections
    .filter((s: SectionRecord) => (project?.has_ai_features ? true : s.section_number !== '6'))
    .filter((s: SectionRecord) => s.content_markdown && s.content_markdown.trim().length > 5)
    .sort((a: SectionRecord, b: SectionRecord) => {
      const numA = parseInt(a.section_number.split('.')[0], 10) || 0;
      const numB = parseInt(b.section_number.split('.')[0], 10) || 0;
      return numA - numB;
    });

  if (!project) return null;

  const printedAt = format(new Date(), 'dd MMMM yyyy HH:mm', { locale: id });

  return (
    <div className="hidden print:block print-container bg-white text-deep_space_blue">
      {/* Repeating Fixed Footer sitting inside the reserved 20mm tfoot zone */}
      <div className="print-fixed-footer text-center border-t-2 border-deep_space_blue pt-2 bg-white">
        <p className="font-bold uppercase tracking-[0.08em] text-[10px] text-deep_space_blue leading-tight">
          Dokumen Spesifikasi Produk · Clasnet PRD
        </p>
        <p className="font-mono text-[9px] text-steel_blue-200 mt-0.5 leading-tight">
          {project.name} · Dicetak pada {printedAt}
        </p>
      </div>

      {/* Print Table Shell guarantees repeating footer margin reservation on every page */}
      <table className="print-layout-table w-full border-collapse">
        <thead>
          <tr>
            <td>
              <div className="print-header-space" />
            </td>
          </tr>
        </thead>

        <tfoot>
          <tr>
            <td>
              <div className="print-footer-space" />
            </td>
          </tr>
        </tfoot>

        <tbody>
          <tr>
            <td>
              {/* Cover Page */}
              <section className="print-cover-page flex flex-col justify-center items-center text-center px-8">
                <div className="w-14 h-14 rounded-none border-2 border-deep_space_blue bg-deep_space_blue flex items-center justify-center mb-7 text-papaya_whip-900">
                  <FileText className="w-7 h-7" />
                </div>
                <h1 className="font-display text-4xl leading-[1.1] tracking-[-0.02em] text-deep_space_blue mb-3">
                  Product Requirements Document
                </h1>
                <h2 className="text-2xl text-brick_red font-bold mb-5">
                  {project.name}
                </h2>
                <div className="w-16 h-1 bg-brick_red mb-5 mx-auto rounded-none" />
                {project.description && (
                  <p className="text-steel_blue-200 max-w-md mx-auto mb-10 text-sm leading-[1.6]">
                    {project.description}
                  </p>
                )}
                <div className="text-left bg-papaya_whip-800 p-6 rounded-none border-2 border-deep_space_blue border-t-4 border-t-brick_red max-w-sm w-full">
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-deep_space_blue mb-3">
                    Informasi Dokumen
                  </p>
                  <div className="space-y-2 text-sm text-deep_space_blue">
                    <div className="flex justify-between border-b border-steel_blue-800 pb-1.5">
                      <span className="font-medium text-steel_blue-200">Status</span>
                      <span className="font-bold uppercase text-xs text-deep_space_blue">Draft Aktif</span>
                    </div>
                    <div className="flex justify-between border-b border-steel_blue-800 pb-1.5">
                      <span className="font-medium text-steel_blue-200">Dibuat</span>
                      <span className="font-mono text-xs">
                        {format(new Date(project.created_at), 'dd MMM yyyy', { locale: id })}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-medium text-steel_blue-200">Total Bab</span>
                      <span className="font-mono font-bold tabular-nums">{validSections.length} Bab</span>
                    </div>
                  </div>
                </div>
              </section>

              {/* Document Content */}
              <div className="w-full px-1">
                {validSections.map((sec: SectionRecord, index: number) => (
                  <section
                    key={sec.id || sec.section_number}
                    className={index > 0 ? 'page-break-before' : ''}
                  >
                    <MarkdownRenderer
                      content={sec.content_markdown}
                      className="print-prose max-w-none"
                    />
                  </section>
                ))}

                {validSections.length === 0 && (
                  <div className="text-center text-steel_blue-200 italic mt-16">
                    Belum ada bab yang terisi untuk dicetak.
                  </div>
                )}
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
