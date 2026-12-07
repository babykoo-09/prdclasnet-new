'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEditorStore } from '@/lib/stores/editor-store';
import { api, type SectionRecord } from '@/lib/api';
import { MarkdownRenderer } from '../ui/markdown-renderer';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Check, Loader2, ArrowRight, PlusCircle } from 'lucide-react';
import { toast } from 'sonner';

interface SectionPreviewProps {
  sectionNumber: string;
  title: string;
  content: string;
  projectId: string;
  onGenerateNext?: (currentSec: string) => void;
}

export function SectionPreview({
  sectionNumber,
  title,
  content,
  projectId,
  onGenerateNext,
}: SectionPreviewProps) {
  const queryClient = useQueryClient();
  const { setActiveSection } = useEditorStore();
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);

  const insertToEditor = useMutation({
    mutationFn: async (mode: 'replace' | 'append') => {
      let finalContent = content;
      if (mode === 'append') {
        const existing = await api.sections.get(projectId, sectionNumber).catch(() => null);
        const existingBody = existing?.content_markdown?.trim() || '';
        if (existingBody.length > 0) {
          finalContent = `${existingBody}\n\n---\n\n${content}`;
        }
      }

      return api.sections.update(projectId, sectionNumber, {
        content_markdown: finalContent,
        title,
        status: 'draft',
        source: 'ai_generate',
        summary:
          mode === 'append'
            ? `Disisipkan dari draf AI Bab ${sectionNumber}`
            : `Diterapkan (timpa) dari draf AI Bab ${sectionNumber}`,
      });
    },
    onSuccess: (updatedSection, mode) => {
      queryClient.invalidateQueries({ queryKey: ['sections', projectId] });
      queryClient.invalidateQueries({ queryKey: ['section', projectId, sectionNumber] });
      queryClient.invalidateQueries({ queryKey: ['section-versions', projectId, sectionNumber] });

      setActiveSection(sectionNumber);

      window.dispatchEvent(
        new CustomEvent('scroll-to-section', {
          detail: {
            sectionNumber,
            content: updatedSection.content_markdown || content,
          },
        })
      );

      setConfirmReplaceOpen(false);
      toast.success(
        mode === 'append'
          ? `Draf Bab ${sectionNumber} disisipkan ke bagian bawah editor`
          : `Bab ${sectionNumber} (${title}) berhasil diterapkan ke editor`
      );
    },
    onError: (err: Error) => {
      toast.error(`Gagal memasukkan bab ke editor: ${err.message}`);
    },
  });

  const handleReplaceClick = async () => {
    const cachedSections = queryClient.getQueryData<SectionRecord[]>(['sections', projectId]);
    let existing = cachedSections?.find((s) => s.section_number === sectionNumber);
    if (!existing) {
      existing = await api.sections.get(projectId, sectionNumber).catch(() => undefined);
    }

    const existingLen = existing?.content_markdown?.trim().length || 0;
    if (existingLen > 40) {
      setConfirmReplaceOpen(true);
      return;
    }
    insertToEditor.mutate('replace');
  };

  return (
    <>
      <div className="rounded-none bg-papaya_whip-900 border-2 border-deep_space_blue border-t-4 border-t-brick_red overflow-hidden mt-2">
        <div className="bg-papaya_whip-700 px-4 py-3 border-b-2 border-deep_space_blue flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red tabular-nums">
              Bab {sectionNumber}
            </p>
            <h4 className="font-display text-xs sm:text-sm text-deep_space_blue truncate">{title}</h4>
          </div>
          <span className="border-2 border-deep_space_blue bg-papaya_whip-900 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-deep_space_blue shrink-0">
            Siap diterapkan
          </span>
        </div>

        <div className="max-h-64 overflow-y-auto p-4 border-b-2 border-steel_blue-800 bg-papaya_whip-900">
          <MarkdownRenderer content={content} />
        </div>

        <div className="p-3 space-y-2 bg-papaya_whip-700">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Button
              type="button"
              onClick={handleReplaceClick}
              disabled={insertToEditor.isPending}
              className="flex items-center justify-center gap-1.5 cursor-pointer text-xs"
            >
              {insertToEditor.isPending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Menerapkan...
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Timpa Bab
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => insertToEditor.mutate('append')}
              disabled={insertToEditor.isPending}
              className="flex items-center justify-center gap-1.5 cursor-pointer text-xs"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              Sisipkan di Bawah
            </Button>
          </div>

          {onGenerateNext && parseInt(sectionNumber, 10) < 11 && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => onGenerateNext(sectionNumber)}
              className="w-full flex items-center justify-center gap-1.5 cursor-pointer text-xs"
            >
              Lanjut Bab Berikutnya
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      </div>

      <AlertDialog open={confirmReplaceOpen} onOpenChange={setConfirmReplaceOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Timpa Konten Bab {sectionNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              Bab {sectionNumber} saat ini sudah memiliki isi. Memilih <strong>Timpa Bab</strong> akan mengganti teks di editor (versi sebelumnya tetap tersimpan otomatis di Riwayat Versi), atau pilih <strong>Sisipkan di Bawah</strong> untuk menambahkannya di bawah draf lama.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={insertToEditor.isPending}>Batal</AlertDialogCancel>
            <Button
              type="button"
              variant="outline"
              disabled={insertToEditor.isPending}
              onClick={() => insertToEditor.mutate('append')}
            >
              Sisipkan di Bawah
            </Button>
            <AlertDialogAction
              disabled={insertToEditor.isPending}
              onClick={() => insertToEditor.mutate('replace')}
            >
              Ya, Timpa Bab
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
