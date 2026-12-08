'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FilePlus2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, type CritiqueRecord } from '@/lib/api';
import { useEditorStore } from '@/lib/stores/editor-store';
import { useProject } from '@/lib/queries/useProject';
import { useSections } from '@/lib/queries/useSections';
import {
  SECTION_TITLES,
  getExpectedChapterNumbers,
  isSectionContentMissingOrStub,
  isSectionContentShort,
} from '@/lib/prd/chapters';
import { Button } from '@/components/ui/button';

interface CritiquePanelProps {
  projectId: string;
}

export function CritiquePanel({ projectId }: CritiquePanelProps) {
  const queryClient = useQueryClient();
  const { activeSectionNumber, setActiveSection } = useEditorStore();

  const [auditTarget, setAuditTarget] = useState<string>('all');
  const [showChapterMatrix, setShowChapterMatrix] = useState<boolean>(true);
  const [rewriteTargetSection, setRewriteTargetSection] = useState<string | null>(null);
  const [rewriteInstruction, setRewriteInstruction] = useState<string>('');

  const { data: project } = useProject(projectId);
  const { data: sections = [] } = useSections(projectId);

  const { data: critiques = [], isLoading } = useQuery({
    queryKey: ['critiques', projectId],
    queryFn: () => api.critiques.list(projectId),
  });

  const latestCritique: CritiqueRecord | undefined = critiques[0];

  const expectedChapters = useMemo(
    () => getExpectedChapterNumbers(project?.has_ai_features ?? true),
    [project?.has_ai_features]
  );

  const chapterStates = useMemo(() => {
    const byNum = new Map(sections.map((s) => [s.section_number, s]));
    const unfixedBySection = new Map<string, number>();

    if (latestCritique) {
      for (const issue of latestCritique.issues) {
        if (!issue.fixed) {
          const sec = issue.sectionNumber || '1';
          unfixedBySection.set(sec, (unfixedBySection.get(sec) || 0) + 1);
        }
      }
    }

    return expectedChapters.map((num) => {
      const sec = byNum.get(num);
      const isMissing = isSectionContentMissingOrStub(sec?.content_markdown);
      const isShort = !isMissing && isSectionContentShort(sec?.content_markdown);
      return {
        number: num,
        title: SECTION_TITLES[num] || `Bab ${num}`,
        status: isMissing ? ('missing' as const) : isShort ? ('short' as const) : ('complete' as const),
        unfixedIssues: unfixedBySection.get(num) || 0,
      };
    });
  }, [expectedChapters, sections, latestCritique]);

  const missingChapters = useMemo(
    () => chapterStates.filter((c) => c.status === 'missing'),
    [chapterStates]
  );

  const syncUpdatedSections = (
    updatedSections: Array<{ sectionNumber: string; content: string }>
  ) => {
    queryClient.invalidateQueries({ queryKey: ['critiques', projectId] });
    queryClient.invalidateQueries({ queryKey: ['sections', projectId] });
    queryClient.invalidateQueries({ queryKey: ['project', projectId] });

    updatedSections.forEach((sec, index) => {
      queryClient.invalidateQueries({ queryKey: ['section', projectId, sec.sectionNumber] });
      queryClient.invalidateQueries({
        queryKey: ['section-versions', projectId, sec.sectionNumber],
      });

      const shouldFocus =
        sec.sectionNumber === activeSectionNumber ||
        (index === 0 && !updatedSections.some((u) => u.sectionNumber === activeSectionNumber));

      if (shouldFocus) {
        setActiveSection(sec.sectionNumber);
        window.dispatchEvent(
          new CustomEvent('scroll-to-section', {
            detail: { sectionNumber: sec.sectionNumber, content: sec.content },
          })
        );
      }
    });
  };

  const runMutation = useMutation({
    mutationFn: (targetSection?: string) =>
      api.critiques.run(projectId, targetSection && targetSection !== 'all' ? targetSection : undefined),
    onSuccess: (created, targetSection) => {
      queryClient.invalidateQueries({ queryKey: ['critiques', projectId] });
      const scopeLabel =
        targetSection && targetSection !== 'all' ? `Bab ${targetSection}` : 'Seluruh Bab';
      toast.success(`Audit ${scopeLabel} selesai · Skor kesiapan ${created.overall_score}/100`);
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Gagal menjalankan audit PRD.');
    },
  });

  const applyMutation = useMutation({
    mutationFn: ({
      critiqueId,
      issueId,
      applyAll,
    }: {
      critiqueId: string;
      issueId?: string;
      applyAll?: boolean;
    }) =>
      applyAll
        ? api.critiques.applyAll(critiqueId)
        : api.critiques.applyFix(critiqueId, issueId || ''),
    onSuccess: (res) => {
      syncUpdatedSections(res.updatedSections || []);
      toast.success(res.message || 'Perbaikan otomatis berhasil diterapkan.');
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Gagal menerapkan auto-fix.');
    },
  });

  const rewriteMutation = useMutation({
    mutationFn: (payload: {
      sectionNumbers?: string[];
      mode: 'missing' | 'rewrite' | 'audit_and_rewrite';
      instruction?: string;
    }) => api.critiques.rewriteSections(projectId, payload),
    onSuccess: (res) => {
      const normalized = res.updatedSections.map((s) => ({
        sectionNumber: s.sectionNumber,
        content: s.content_markdown,
      }));
      syncUpdatedSections(normalized);
      setRewriteTargetSection(null);
      setRewriteInstruction('');
      toast.success(res.message || `${res.rewrittenCount} bab PRD berhasil ditulis ulang.`);
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Gagal menulis ulang bab PRD.');
    },
  });

  const unfixedCount = latestCritique?.issues.filter((i) => !i.fixed).length || 0;
  const isBusy = runMutation.isPending || applyMutation.isPending || rewriteMutation.isPending;

  return (
    <div className="flex flex-col h-full bg-papaya_whip-700">
      {/* Header & Controls */}
      <div className="p-4 border-b-2 border-deep_space_blue bg-papaya_whip-900 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red">
              Quality &amp; Completeness Gate
            </p>
            <h4 className="font-display text-sm text-deep_space_blue">
              Audit Kelengkapan &amp; Tulis Ulang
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

        {/* Audit Target Selector + Run Button */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <label htmlFor="audit-target-select" className="sr-only">
              Target Audit PRD
            </label>
            <select
              id="audit-target-select"
              value={auditTarget}
              onChange={(e) => setAuditTarget(e.target.value)}
              disabled={isBusy}
              className="flex-1 rounded-none border-2 border-deep_space_blue bg-papaya_whip-700 px-2.5 py-1.5 text-xs font-medium text-deep_space_blue focus:outline-none"
            >
              <option value="all">Audit Semua Bab ({expectedChapters.length} Bab)</option>
              {chapterStates.map((ch) => (
                <option key={ch.number} value={ch.number}>
                  Bab {ch.number}: {ch.title} {ch.status === 'missing' ? '(Terlewat)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <Button
              type="button"
              onClick={() => runMutation.mutate(auditTarget)}
              disabled={isBusy}
              className="flex-1 cursor-pointer text-xs rounded-none"
            >
              {runMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Mengaudit...
                </>
              ) : (
                <>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {auditTarget === 'all'
                    ? latestCritique
                      ? 'Audit Ulang Semua Bab'
                      : 'Jalankan Audit PRD'
                    : `Audit Bab ${auditTarget}`}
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
                disabled={isBusy}
                className="cursor-pointer text-xs rounded-none"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Fix Semua ({unfixedCount})
              </Button>
            )}
          </div>
        </div>

        {/* Missing Chapters Alert Bar */}
        {missingChapters.length > 0 && (
          <div className="border-2 border-brick_red bg-papaya_whip-700 p-2.5 space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-brick_red shrink-0 mt-0.5" />
              <div className="text-xs text-deep_space_blue leading-[1.4]">
                <p className="font-bold">
                  {missingChapters.length} Bab Terlewat / Belum Terisi
                </p>
                <p className="text-[11px] text-steel_blue-200 mt-0.5">
                  Bab {missingChapters.map((m) => m.number).join(', ')} belum memiliki spesifikasi lengkap.
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={isBusy}
              onClick={() => rewriteMutation.mutate({ mode: 'missing' })}
              className="w-full cursor-pointer text-[11px] rounded-none bg-brick_red hover:bg-deep_space_blue text-papaya_whip-900"
            >
              {rewriteMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Menyusun Bab Terlewat...
                </>
              ) : (
                <>
                  <FilePlus2 className="h-3.5 w-3.5" />
                  Lengkapi Bab Terlewat ({missingChapters.length})
                </>
              )}
            </Button>
          </div>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {/* Per-Chapter Matrix */}
        <div className="border-2 border-deep_space_blue bg-papaya_whip-900">
          <button
            type="button"
            onClick={() => setShowChapterMatrix((prev) => !prev)}
            className="w-full flex items-center justify-between px-3 py-2 bg-papaya_whip-600 border-b border-steel_blue-800 text-left cursor-pointer"
          >
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-deep_space_blue">
              Kelengkapan Bab ({expectedChapters.length - missingChapters.length}/{expectedChapters.length} Terisi)
            </span>
            {showChapterMatrix ? (
              <ChevronUp className="h-3.5 w-3.5 text-deep_space_blue" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-deep_space_blue" />
            )}
          </button>

          {showChapterMatrix && (
            <div className="divide-y divide-steel_blue-800">
              {chapterStates.map((ch) => (
                <div key={ch.number} className="px-3 py-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSection(ch.number);
                        setAuditTarget(ch.number);
                      }}
                      className="min-w-0 flex-1 text-left cursor-pointer group"
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[10px] font-bold text-deep_space_blue group-hover:text-brick_red">
                          Bab {ch.number}
                        </span>
                        <span
                          className={`px-1 py-0.5 text-[9px] font-bold uppercase tracking-[0.05em] border ${
                            ch.status === 'missing'
                              ? 'border-brick_red bg-brick_red text-papaya_whip-900'
                              : ch.status === 'short'
                                ? 'border-amber-700 bg-amber-100 text-amber-900'
                                : 'border-steel_blue bg-papaya_whip-700 text-steel_blue'
                          }`}
                        >
                          {ch.status === 'missing'
                            ? 'Terlewat'
                            : ch.status === 'short'
                              ? 'Singkat'
                              : 'Terisi'}
                        </span>
                        {ch.unfixedIssues > 0 && (
                          <span className="text-[10px] font-bold text-brick_red">
                            · {ch.unfixedIssues} temuan
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-steel_blue-200 truncate">{ch.title}</p>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setAuditTarget(ch.number);
                          runMutation.mutate(ch.number);
                        }}
                        title={`Audit Bab ${ch.number}`}
                        className="border border-steel_blue-700 bg-papaya_whip-700 px-2 py-1 text-[10px] font-bold uppercase text-deep_space_blue hover:border-deep_space_blue cursor-pointer disabled:opacity-40"
                      >
                        Audit
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          if (ch.status === 'missing') {
                            rewriteMutation.mutate({
                              sectionNumbers: [ch.number],
                              mode: 'rewrite',
                            });
                          } else {
                            setRewriteTargetSection((prev) =>
                              prev === ch.number ? null : ch.number
                            );
                          }
                        }}
                        title={
                          ch.status === 'missing'
                            ? `Tulis Bab ${ch.number} yang terlewat`
                            : `Tulis ulang Bab ${ch.number}`
                        }
                        className={`border px-2 py-1 text-[10px] font-bold uppercase cursor-pointer disabled:opacity-40 ${
                          ch.status === 'missing'
                            ? 'border-brick_red bg-brick_red text-papaya_whip-900 hover:bg-deep_space_blue hover:border-deep_space_blue'
                            : 'border-deep_space_blue bg-deep_space_blue text-papaya_whip-900 hover:bg-brick_red hover:border-brick_red'
                        }`}
                      >
                        {ch.status === 'missing' ? 'Tulis' : 'Tulis Ulang'}
                      </button>
                    </div>
                  </div>

                  {/* Inline Rewrite Instruction Box */}
                  {rewriteTargetSection === ch.number && (
                    <div className="border border-deep_space_blue bg-papaya_whip-700 p-2 space-y-2">
                      <label
                        htmlFor={`rewrite-note-${ch.number}`}
                        className="block text-[10px] font-bold uppercase tracking-[0.06em] text-deep_space_blue"
                      >
                        Arahan Tulis Ulang Bab {ch.number} (Opsional)
                      </label>
                      <textarea
                        id={`rewrite-note-${ch.number}`}
                        rows={2}
                        value={rewriteInstruction}
                        onChange={(e) => setRewriteInstruction(e.target.value)}
                        placeholder={`Contoh: Pertajam skenario BDD atau sesuaikan alur dengan konteks produk...`}
                        className="w-full rounded-none border border-steel_blue-700 bg-papaya_whip-900 p-2 text-xs text-deep_space_blue focus:border-deep_space_blue focus:outline-none"
                      />
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() =>
                            rewriteMutation.mutate({
                              sectionNumbers: [ch.number],
                              mode: 'rewrite',
                              instruction: rewriteInstruction.trim() || undefined,
                            })
                          }
                          className="flex-1 rounded-none text-[11px] cursor-pointer"
                        >
                          {rewriteMutation.isPending ? (
                            <>
                              <Loader2 className="h-3 w-3 animate-spin" />
                              Menulis Ulang...
                            </>
                          ) : (
                            <>
                              <RefreshCw className="h-3 w-3" />
                              Proses Tulis Ulang Bab {ch.number}
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => {
                            setRewriteTargetSection(null);
                            setRewriteInstruction('');
                          }}
                          className="rounded-none text-[11px] cursor-pointer"
                        >
                          Batal
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Audit Results */}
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
              Klik <strong>Jalankan Audit PRD</strong> untuk memeriksa bab yang terlewat, celah metrik, skenario BDD, keamanan, dan kesiapan arsitektur.
            </p>
          </div>
        ) : (
          <>
            <div className="border-2 border-steel_blue-800 bg-papaya_whip-900 p-3 text-xs text-deep_space_blue leading-[1.6]">
              <p className="font-bold uppercase text-[10px] tracking-[0.1em] text-steel_blue-200 mb-1">
                Ringkasan Audit · {latestCritique.provider} ({latestCritique.model})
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
                  <div className="grid grid-cols-1 gap-1.5 pt-1">
                    {issue.suggestedContentHtml && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() =>
                          applyMutation.mutate({
                            critiqueId: latestCritique.id,
                            issueId: issue.id,
                          })
                        }
                        className="w-full cursor-pointer text-[11px] rounded-none"
                      >
                        <Wrench className="h-3.5 w-3.5" />
                        Terapkan Auto-Fix ke Bab {issue.sectionNumber}
                      </Button>
                    )}

                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() =>
                        rewriteMutation.mutate({
                          sectionNumbers: [issue.sectionNumber],
                          mode: 'rewrite',
                        })
                      }
                      className="w-full cursor-pointer text-[11px] rounded-none"
                    >
                      {rewriteMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      Tulis Ulang Bab {issue.sectionNumber} sesuai Audit
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
