'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, ShieldCheck, Sparkles, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { api, type CritiqueRecord } from '@/lib/api';
import { useEditorStore } from '@/lib/stores/editor-store';
import { Button } from '@/components/ui/button';

interface CritiquePanelProps {
  projectId: string;
}

export function CritiquePanel({ projectId }: CritiquePanelProps) {
  const queryClient = useQueryClient();
  const { activeSectionNumber, setActiveSection } = useEditorStore();

  const { data: critiques = [], isLoading } = useQuery({
    queryKey: ['critiques', projectId],
    queryFn: () => api.critiques.list(projectId),
  });

  const latestCritique: CritiqueRecord | undefined = critiques[0];

  const runMutation = useMutation({
    mutationFn: () => api.critiques.run(projectId),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['critiques', projectId] });
      toast.success(`Audit PRD selesai · Skor kesiapan ${created.overall_score}/100`);
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Gagal menjalankan audit PRD.');
    },
  });

  const applyMutation = useMutation({
    mutationFn: ({ critiqueId, issueId, applyAll }: { critiqueId: string; issueId?: string; applyAll?: boolean }) =>
      applyAll
        ? api.critiques.applyAll(critiqueId)
        : api.critiques.applyFix(critiqueId, issueId || ''),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['critiques', projectId] });
      queryClient.invalidateQueries({ queryKey: ['sections', projectId] });

      res.updatedSections?.forEach((sec) => {
        queryClient.invalidateQueries({ queryKey: ['section', projectId, sec.sectionNumber] });
        queryClient.invalidateQueries({ queryKey: ['section-versions', projectId, sec.sectionNumber] });
        if (sec.sectionNumber === activeSectionNumber || res.updatedSections.length === 1) {
          setActiveSection(sec.sectionNumber);
          window.dispatchEvent(
            new CustomEvent('scroll-to-section', {
              detail: { sectionNumber: sec.sectionNumber, content: sec.content },
            })
          );
        }
      });

      toast.success(res.message || 'Perbaikan otomatis berhasil diterapkan.');
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Gagal menerapkan auto-fix.');
    },
  });

  const unfixedCount = latestCritique?.issues.filter((i) => !i.fixed).length || 0;

  return (
    <div className="flex flex-col h-full bg-papaya_whip-700">
      <div className="p-4 border-b-2 border-deep_space_blue bg-papaya_whip-900 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red">
              Quality &amp; Risk Gate
            </p>
            <h4 className="font-display text-sm text-deep_space_blue">
              Audit Kelengkapan &amp; Auto-Fix
            </h4>
          </div>
          {latestCritique && (
            <div className="border-2 border-deep_space_blue bg-deep_space_blue px-2.5 py-1 text-center shrink-0">
              <span className="font-mono text-sm font-bold text-papaya_whip-900 tabular-nums">
                {latestCritique.overall_score}/100
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <Button
            type="button"
            onClick={() => runMutation.mutate()}
            disabled={runMutation.isPending}
            className="flex-1 cursor-pointer text-xs"
          >
            {runMutation.isPending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Menganalisis...
              </>
            ) : (
              <>
                <ShieldCheck className="h-3.5 w-3.5" />
                {latestCritique ? 'Audit Ulang PRD' : 'Jalankan Audit PRD'}
              </>
            )}
          </Button>

          {latestCritique && unfixedCount > 0 && (
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                applyMutation.mutate({ critiqueId: latestCritique.id, applyAll: true })
              }
              disabled={applyMutation.isPending}
              className="cursor-pointer text-xs"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Fix Semua ({unfixedCount})
            </Button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {isLoading ? (
          <div className="space-y-3">
            <div className="h-20 border-2 border-steel_blue-800 bg-papaya_whip-900 animate-pulse" />
            <div className="h-24 border-2 border-steel_blue-800 bg-papaya_whip-900 animate-pulse" />
          </div>
        ) : !latestCritique ? (
          <div className="border-2 border-deep_space_blue border-t-4 border-t-brick_red bg-papaya_whip-900 p-5 space-y-2">
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-deep_space_blue">
              Belum Ada Hasil Audit
            </p>
            <p className="text-xs text-steel_blue-200 leading-[1.6]">
              Klik <strong>Jalankan Audit PRD</strong> untuk memeriksa celah metrik, skenario BDD, keamanan, dan kesiapan arsitektur di seluruh bab.
            </p>
          </div>
        ) : (
          <>
            <div className="border-2 border-steel_blue-800 bg-papaya_whip-900 p-3 text-xs text-deep_space_blue leading-[1.6]">
              <p className="font-bold uppercase text-[10px] tracking-[0.1em] text-steel_blue-200 mb-1">
                Ringkasan · {latestCritique.provider} ({latestCritique.model})
              </p>
              <p>{latestCritique.summary}</p>
            </div>

            {latestCritique.issues.map((issue) => (
              <div
                key={issue.id}
                className={`border-2 bg-papaya_whip-900 p-3.5 space-y-2 ${
                  issue.fixed
                    ? 'border-steel_blue-700 opacity-80'
                    : issue.severity === 'critical'
                      ? 'border-deep_space_blue border-l-4 border-l-brick_red'
                      : 'border-deep_space_blue'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] border ${
                        issue.severity === 'critical'
                          ? 'border-brick_red bg-brick_red text-papaya_whip-900'
                          : issue.severity === 'major'
                            ? 'border-deep_space_blue bg-deep_space_blue text-papaya_whip-900'
                            : 'border-steel_blue-700 bg-papaya_whip-700 text-deep_space_blue'
                      }`}
                    >
                      {issue.severity}
                    </span>
                    <span className="font-mono text-[10px] font-bold uppercase text-steel_blue-200">
                      Bab {issue.sectionNumber}
                    </span>
                  </div>

                  {issue.fixed && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.06em] text-steel_blue">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Diterapkan
                    </span>
                  )}
                </div>

                <h5 className="font-bold text-xs text-deep_space_blue leading-snug">
                  {issue.title}
                </h5>
                <p className="text-xs text-steel_blue-200 leading-[1.5]">
                  {issue.description}
                </p>
                <p className="text-[11px] bg-papaya_whip-700 border border-steel_blue-800 p-2 text-deep_space_blue leading-[1.5]">
                  <strong>Saran:</strong> {issue.recommendation}
                </p>

                {!issue.fixed && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={applyMutation.isPending}
                    onClick={() =>
                      applyMutation.mutate({
                        critiqueId: latestCritique.id,
                        issueId: issue.id,
                      })
                    }
                    className="w-full cursor-pointer text-[11px]"
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    Terapkan Auto-Fix ke Bab {issue.sectionNumber}
                  </Button>
                )}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
