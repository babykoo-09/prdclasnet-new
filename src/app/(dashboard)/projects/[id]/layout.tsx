'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ChevronDown,
  Copy,
  Download,
  FileCode2,
  FileText,
  PanelLeft,
  PanelRight,
  Plus,
  Printer,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useEditorStore } from '@/lib/stores/editor-store';
import { useProject } from '@/lib/queries/useProject';
import { useSections } from '@/lib/queries/useSections';
import { SectionNavigator } from '@/components/editor/section-navigator';
import { ChatPanel } from '@/components/ai-sidebar/chat-panel';
import { PrintView } from '@/components/projects/print-view';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  buildPrdDocxBlob,
  buildPrdJsonDocument,
  buildPrdMarkdownDocument,
  slugifyFilename,
  triggerFileDownload,
} from '@/lib/export/prd-export';
import { cn } from '@/lib/utils';

export default function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = React.use(params);
  const { isAiSidebarOpen, isSectionNavOpen, toggleAiSidebar } = useEditorStore();
  const { data: project, isLoading: projectLoading, isError: projectError } = useProject(id);
  const { data: sections = [] } = useSections(id);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);

  const toggleSectionNav = () => {
    useEditorStore.setState((s) => ({ isSectionNavOpen: !s.isSectionNavOpen }));
  };

  if (projectError || (!projectLoading && !project)) {
    return (
      <div className="flex-1 overflow-y-auto bg-papaya_whip-900 px-4 py-8">
        <div className="mx-auto max-w-4xl">{children}</div>
      </div>
    );
  }

  const handleExportMarkdown = () => {
    if (!project) return;
    const md = buildPrdMarkdownDocument(project, sections);
    triggerFileDownload(md, `${slugifyFilename(project.name)}.md`, 'text/markdown;charset=utf-8');
    toast.success('File Markdown (.md) berhasil diunduh.');
  };

  const handleExportJsonDownload = () => {
    if (!project) return;
    const payload = buildPrdJsonDocument(project, sections);
    triggerFileDownload(
      JSON.stringify(payload, null, 2),
      `${slugifyFilename(project.name)}.json`,
      'application/json;charset=utf-8'
    );
    toast.success('File JSON terstruktur (.json) berhasil diunduh.');
  };

  const handleCopyJson = async () => {
    if (!project) return;
    try {
      const payload = buildPrdJsonDocument(project, sections);
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      toast.success('JSON 11 bab PRD disalin ke clipboard.');
    } catch {
      toast.error('Tidak dapat menyalin JSON ke clipboard.');
    }
  };

  const handleExportDocx = async () => {
    if (!project || exportingDocx) return;
    setExportingDocx(true);
    try {
      const blob = await buildPrdDocxBlob(project, sections);
      triggerFileDownload(blob, `${slugifyFilename(project.name)}.docx`);
      toast.success('Dokumen Word (.docx) berhasil diunduh.');
    } catch {
      toast.error('Gagal mengekspor dokumen .docx.');
    } finally {
      setExportingDocx(false);
    }
  };

  return (
    <>
      <PrintView projectId={id} />

      <div className="flex h-full w-full flex-col overflow-hidden no-print">
        {/* Workspace Sub-Toolbar */}
        <div className="h-12 shrink-0 border-b-2 border-deep_space_blue bg-papaya_whip-700 px-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/projects?view=list"
              className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.06em] text-steel_blue-200 hover:text-deep_space_blue transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Daftar Proyek
            </Link>
            <span className="font-mono text-steel_blue-300" aria-hidden="true">/</span>
            <span className="text-[10px] font-bold uppercase tracking-[0.1em] border-2 border-brick_red bg-brick_red px-2 py-0.5 text-papaya_whip-900 hidden sm:inline shrink-0">
              Workspace Penyusun PRD
            </span>
            <span className="text-xs font-bold uppercase tracking-[0.04em] text-deep_space_blue truncate">
              {project?.name || 'Memuat proyek...'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/projects?new=1"
              className="hidden md:inline-flex items-center gap-1 rounded-none border-2 border-steel_blue-700 bg-papaya_whip-900 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.06em] text-deep_space_blue hover:border-deep_space_blue transition-colors whitespace-nowrap"
              title="Buat proyek PRD baru"
            >
              <Plus className="h-3.5 w-3.5" />
              Proyek Baru
            </Link>

            {/* Desktop panel toggles */}
            <button
              type="button"
              onClick={toggleSectionNav}
              className={cn(
                'hidden lg:inline-flex items-center gap-1.5 rounded-none border-2 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.06em] transition-colors cursor-pointer whitespace-nowrap',
                isSectionNavOpen
                  ? 'border-deep_space_blue bg-deep_space_blue text-papaya_whip-900'
                  : 'border-steel_blue-700 bg-papaya_whip-900 text-steel_blue-200 hover:border-deep_space_blue hover:text-deep_space_blue'
              )}
              title="Tampilkan atau sembunyikan Daftar Isi"
            >
              <PanelLeft className="h-3.5 w-3.5" />
              Daftar Isi
            </button>

            <button
              type="button"
              onClick={toggleAiSidebar}
              className={cn(
                'hidden lg:inline-flex items-center gap-1.5 rounded-none border-2 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.06em] transition-colors cursor-pointer whitespace-nowrap',
                isAiSidebarOpen
                  ? 'border-deep_space_blue bg-deep_space_blue text-papaya_whip-900'
                  : 'border-steel_blue-700 bg-papaya_whip-900 text-steel_blue-200 hover:border-deep_space_blue hover:text-deep_space_blue'
              )}
              title="Tampilkan atau sembunyikan Asisten AI"
            >
              <PanelRight className="h-3.5 w-3.5" />
              Asisten AI
            </button>

            {/* Mobile drawer triggers */}
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="inline-flex lg:hidden items-center gap-1.5 rounded-none border-2 border-deep_space_blue bg-papaya_whip-900 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.06em] text-deep_space_blue"
            >
              <PanelLeft className="h-3.5 w-3.5" />
              Bab
            </button>

            <button
              type="button"
              onClick={() => setMobileChatOpen(true)}
              className="inline-flex lg:hidden items-center gap-1.5 rounded-none border-2 border-deep_space_blue bg-deep_space_blue px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.06em] text-papaya_whip-900"
            >
              <PanelRight className="h-3.5 w-3.5" />
              AI
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger className="inline-flex items-center gap-1.5 rounded-none border-2 border-deep_space_blue bg-deep_space_blue px-3 py-1 text-[11px] font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red transition-colors cursor-pointer whitespace-nowrap">
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Ekspor</span>
                <ChevronDown className="h-3 w-3" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onClick={() => window.print()}>
                  <Printer className="h-4 w-4" />
                  Cetak / Export PDF
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleExportMarkdown}>
                  <FileText className="h-4 w-4" />
                  Unduh Markdown (.md)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleExportDocx} disabled={exportingDocx}>
                  <FileText className="h-4 w-4" />
                  {exportingDocx ? 'Membuat DOCX...' : 'Unduh Word (.docx)'}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleExportJsonDownload}>
                  <FileCode2 className="h-4 w-4" />
                  Unduh JSON (.json)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleCopyJson}>
                  <Copy className="h-4 w-4" />
                  Salin JSON ke Clipboard
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* 3-Pane Desktop Workspace */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {isSectionNavOpen && (
            <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r-2 border-deep_space_blue bg-papaya_whip-700 overflow-hidden">
              <SectionNavigator projectId={id} />
            </aside>
          )}

          <div className="flex-1 min-w-0 overflow-y-auto bg-papaya_whip-900">
            <div className="mx-auto max-w-4xl px-4 sm:px-8 py-6 sm:py-8">
              {children}
            </div>
          </div>

          {isAiSidebarOpen && (
            <aside className="hidden lg:flex w-[390px] shrink-0 flex-col border-l-2 border-deep_space_blue bg-papaya_whip-700 overflow-hidden">
              <ChatPanel projectId={id} />
            </aside>
          )}
        </div>
      </div>

      {/* Mobile Drawer: Section Navigator */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden no-print">
          <div
            className="fixed inset-0 bg-deep_space_blue-100/55"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r-2 border-deep_space_blue bg-papaya_whip-700">
            <div className="flex items-center justify-between border-b-2 border-deep_space_blue px-4 py-3">
              <span className="font-display text-sm uppercase tracking-[-0.01em] text-deep_space_blue">Daftar Isi PRD</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1 text-steel_blue-200 hover:text-deep_space_blue"
                aria-label="Tutup daftar isi"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden" onClick={() => setMobileNavOpen(false)}>
              <SectionNavigator projectId={id} />
            </div>
          </div>
        </div>
      )}

      {/* Mobile Drawer: AI Chat Panel */}
      {mobileChatOpen && (
        <div className="fixed inset-0 z-50 flex justify-end lg:hidden no-print">
          <div
            className="fixed inset-0 bg-deep_space_blue-100/55"
            onClick={() => setMobileChatOpen(false)}
          />
          <div className="relative z-10 flex w-full max-w-md flex-col border-l-2 border-deep_space_blue bg-papaya_whip-900">
            <div className="flex items-center justify-between border-b-2 border-deep_space_blue px-4 py-3">
              <span className="font-display text-sm uppercase tracking-[-0.01em] text-deep_space_blue">
                Asisten Penyusun PRD
              </span>
              <button
                type="button"
                onClick={() => setMobileChatOpen(false)}
                className="p-1 text-steel_blue-200 hover:text-deep_space_blue"
                aria-label="Tutup asisten AI"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              <ChatPanel projectId={id} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
