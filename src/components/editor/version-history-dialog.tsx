'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { History, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { api, type SectionVersionRecord } from '@/lib/api';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { MarkdownRenderer } from '@/components/ui/markdown-renderer';

interface VersionHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  sectionNumber: string;
}

const SOURCE_LABELS: Record<SectionVersionRecord['source'], string> = {
  manual: 'Simpan Editor',
  ai_generate: 'Draf AI',
  auto_fix: 'Auto-Fix',
  restore: 'Pemulihan',
};

export function VersionHistoryDialog({
  open,
  onOpenChange,
  projectId,
  sectionNumber,
}: VersionHistoryDialogProps) {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data: versions = [], isLoading } = useQuery({
    queryKey: ['section-versions', projectId, sectionNumber],
    queryFn: () => api.sections.versions(projectId, sectionNumber),
    enabled: open && Boolean(sectionNumber),
  });

  const selectedVersion =
    versions.find((v) => v.id === selectedId) || versions[0] || null;

  const restoreMutation = useMutation({
    mutationFn: (versionId: string) =>
      api.sections.restoreVersion(projectId, sectionNumber, versionId),
    onSuccess: (restoredSection) => {
      queryClient.invalidateQueries({ queryKey: ['section', projectId, sectionNumber] });
      queryClient.invalidateQueries({ queryKey: ['sections', projectId] });
      queryClient.invalidateQueries({ queryKey: ['section-versions', projectId, sectionNumber] });

      window.dispatchEvent(
        new CustomEvent('scroll-to-section', {
          detail: {
            sectionNumber,
            content: restoredSection.content_markdown,
          },
        })
      );

      toast.success(`Versi lama Bab ${sectionNumber} berhasil dipulihkan.`);
      onOpenChange(false);
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Gagal memulihkan versi bab.');
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[88vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="h-5 w-5 text-brick_red" />
            Riwayat Versi · Bab {sectionNumber}
          </DialogTitle>
          <DialogDescription>
            Tinjau snapshot otomatis yang tersimpan setiap kali Anda mengedit, menghasilkan draf AI, atau menerapkan Auto-Fix.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="py-10 text-center text-xs font-bold uppercase tracking-[0.06em] text-steel_blue-200">
            Memuat riwayat versi...
          </div>
        ) : versions.length === 0 ? (
          <div className="border-2 border-steel_blue-800 bg-papaya_whip-700 p-8 text-center text-sm text-steel_blue-200">
            Belum ada snapshot versi tersimpan untuk Bab {sectionNumber}. Snapshot dibuat otomatis saat bab disimpan atau diperbarui.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 min-h-0 flex-1 overflow-hidden">
            <div className="md:col-span-5 border-2 border-deep_space_blue bg-papaya_whip-700 overflow-y-auto max-h-[420px] divide-y-2 divide-steel_blue-800">
              {versions.map((ver, index) => {
                const isSelected = selectedVersion?.id === ver.id;
                return (
                  <button
                    key={ver.id}
                    type="button"
                    onClick={() => setSelectedId(ver.id)}
                    className={`w-full text-left p-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-deep_space_blue text-papaya_whip-900'
                        : 'bg-papaya_whip-900 text-deep_space_blue hover:bg-papaya_whip-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] border ${
                          isSelected
                            ? 'border-brick_red bg-brick_red text-papaya_whip-900'
                            : 'border-deep_space_blue bg-papaya_whip-700 text-deep_space_blue'
                        }`}
                      >
                        {SOURCE_LABELS[ver.source] || ver.source}
                      </span>
                      {index === 0 && (
                        <span className="font-mono text-[10px] uppercase font-bold">
                          Terbaru
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-bold line-clamp-1">{ver.summary}</p>
                    <p className="font-mono text-[10px] opacity-80 mt-0.5">
                      {new Date(ver.created_at).toLocaleString('id-ID')}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="md:col-span-7 flex flex-col border-2 border-deep_space_blue bg-papaya_whip-900 overflow-hidden max-h-[420px]">
              {selectedVersion && (
                <>
                  <div className="border-b-2 border-deep_space_blue bg-papaya_whip-700 px-4 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-deep_space_blue truncate">
                        {selectedVersion.summary}
                      </p>
                      <p className="font-mono text-[10px] text-steel_blue-200">
                        {new Date(selectedVersion.created_at).toLocaleString('id-ID')}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={restoreMutation.isPending}
                      onClick={() => restoreMutation.mutate(selectedVersion.id)}
                      className="cursor-pointer shrink-0 text-[11px]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {restoreMutation.isPending ? 'Memulihkan...' : 'Pulihkan Versi'}
                    </Button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4">
                    <MarkdownRenderer content={selectedVersion.content_markdown} />
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
