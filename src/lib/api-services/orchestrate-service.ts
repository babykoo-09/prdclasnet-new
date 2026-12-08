import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { previewStore } from '@/lib/supabase/preview-store';
import type { CritiqueIssue } from '@/lib/persistence/local-db';
import {
  buildProjectContext,
  formatContextForPrompt,
  type OutlineNode,
  type ProjectContext,
} from './context-builder';
import {
  estimateTokenCount,
  isFallbackEligibleLLMError,
  orchestratorLLM,
  sectionLLM,
} from './llm-client';
import { ORCHESTRATOR_PROMPT } from '@/lib/prompts/orchestrator';
import { getSectionSystemPrompt } from '@/lib/prompts/sections/all-sections';
import type {
  OrchestrateInput,
  OrchestratorResponse,
} from '@/lib/schemas/orchestrate.schema';
import { trackAIGeneration } from '@/lib/utils/cost-tracker';

type OrchestratorAction =
  | 'ASK_CLARIFICATION'
  | 'GENERATE_OUTLINE'
  | 'GENERATE_SECTION'
  | 'CRITIQUE_AND_REFINE';

interface ParsedLLMJson {
  action?: OrchestratorAction;
  status?: 'success' | 'needs_more_info';
  message_to_user?: string;
  payload?: {
    questions?: Array<{
      id: string;
      question: string;
      type: 'multiple_choice' | 'short_text';
      options: string[] | null;
    }>;
    outline?: OutlineNode[];
    section_number?: string;
    section_title?: string;
    content_markdown?: string;
  };
}

interface ParsedCritiqueJson {
  overall_score?: number;
  summary?: string;
  issues?: Array<{
    sectionNumber?: string;
    severity?: 'critical' | 'major' | 'minor';
    category?: 'completeness' | 'consistency' | 'testability' | 'risk' | 'clarity';
    title?: string;
    description?: string;
    recommendation?: string;
    suggestedContentHtml?: string;
  }>;
}

export const SECTION_TITLES: Record<string, string> = {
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

export function getExpectedChapterNumbers(hasAiFeatures: boolean): string[] {
  const chapters = ['1', '2', '3', '4', '5'];
  if (hasAiFeatures) chapters.push('6');
  chapters.push('7', '8', '9', '10', '11');
  return chapters;
}

export function stripHtmlAndMarkdown(content?: string | null): string {
  if (!content) return '';
  return content
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_`>|~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isSectionContentMissingOrStub(content?: string | null): boolean {
  const plain = stripHtmlAndMarkdown(content);
  if (plain.length < 80) return true;
  if (/belum ada draf untuk bab ini/i.test(plain)) return true;
  return false;
}

export interface RewriteSectionsResult {
  updatedSections: Array<{
    sectionNumber: string;
    title: string;
    content_markdown: string;
  }>;
  provider: string;
  model: string;
  mode: 'llm' | 'fallback';
  totalInputTokens: number;
  totalOutputTokens: number;
}

export interface CritiqueRunOutput {
  overallScore: number;
  summary: string;
  provider: string;
  model: string;
  mode: 'llm' | 'fallback';
  inputTokens: number;
  outputTokens: number;
  issues: CritiqueIssue[];
}

export class OrchestrateService {
  async orchestrate(
    input: OrchestrateInput,
    userId: string
  ): Promise<OrchestratorResponse> {
    const startTime = Date.now();
    let activeProvider = 'local-fallback';
    let activeModel = 'clasnet-prd-rule-engine-v1';

    if (!userId) {
      throw new Error('Unauthorized');
    }

    try {
      const context = await buildProjectContext(input.projectId, userId);
      const action = input.action || this.determineAction(context, input.userMessage);

      let response: OrchestratorResponse;
      let inputTokens = 0;
      let outputTokens = 0;
      let mode: 'llm' | 'fallback' = 'fallback';

      try {
        switch (action) {
          case 'ASK_CLARIFICATION': {
            const res = await this.handleOrchestratorPhase(
              context,
              input,
              'ASK_CLARIFICATION',
              userId
            );
            response = res.response;
            activeProvider = res.provider;
            activeModel = res.model;
            inputTokens = res.inputTokens;
            outputTokens = res.outputTokens;
            mode = 'llm';
            break;
          }
          case 'GENERATE_OUTLINE': {
            const res = await this.handleOrchestratorPhase(
              context,
              input,
              'GENERATE_OUTLINE',
              userId
            );
            response = res.response;
            activeProvider = res.provider;
            activeModel = res.model;
            inputTokens = res.inputTokens;
            outputTokens = res.outputTokens;
            mode = 'llm';
            break;
          }
          case 'GENERATE_SECTION': {
            const res = await this.handleGenerateSection(context, input, userId);
            response = res.response;
            activeProvider = res.provider;
            activeModel = res.model;
            inputTokens = res.inputTokens;
            outputTokens = res.outputTokens;
            mode = 'llm';
            break;
          }
          case 'CRITIQUE_AND_REFINE': {
            const critique = await this.runCritiqueAnalysis(context, input.sectionNumber);
            activeProvider = critique.provider;
            activeModel = critique.model;
            inputTokens = critique.inputTokens;
            outputTokens = critique.outputTokens;
            mode = critique.mode;
            response = {
              action: 'CRITIQUE_AND_REFINE',
              status: 'success',
              message_to_user: `Tinjauan PRD selesai dengan skor kesiapan ${critique.overallScore}/100 (${critique.issues.length} temuan). Buka tab Critique & Fix untuk menerapkan perbaikan otomatis.`,
              payload: {
                overall_score: critique.overallScore,
                issues: critique.issues,
                content_markdown: this.formatCritiqueSummaryMarkdown(critique),
              },
            };
            break;
          }
        }
      } catch (err: unknown) {
        if (isFallbackEligibleLLMError(err)) {
          const fallback = await this.buildFallbackResponse(action, context, input, userId);
          response = fallback.response;
          activeProvider = 'local-fallback';
          activeModel = 'clasnet-prd-rule-engine-v1';
          inputTokens = fallback.inputTokens;
          outputTokens = fallback.outputTokens;
          mode = 'fallback';
        } else {
          throw err;
        }
      }

      response.meta = {
        provider: activeProvider,
        model: activeModel,
        mode,
        inputTokens,
        outputTokens,
      };

      await this.saveConversationMessage(input, response, userId);

      await trackAIGeneration({
        projectId: input.projectId,
        prdId: context.prd?.id,
        provider: activeProvider,
        model: activeModel,
        promptType: action.toLowerCase(),
        inputTokens,
        outputTokens,
        latencyMs: Date.now() - startTime,
        status: 'success',
      });

      return response;
    } catch (error: unknown) {
      console.error('Orchestrate error:', error);
      const fallbackMeta = orchestratorLLM.getResolvedMetadata();
      await trackAIGeneration({
        projectId: input.projectId,
        provider: fallbackMeta.provider,
        model: fallbackMeta.model,
        promptType: (input.action || 'orchestrator').toLowerCase(),
        inputTokens: 0,
        outputTokens: 0,
        latencyMs: Date.now() - startTime,
        status: 'error',
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  async runCritiqueAnalysis(
    context: ProjectContext,
    targetSectionNumber?: string
  ): Promise<CritiqueRunOutput> {
    const startContext = formatContextForPrompt(context);
    const expectedChapters = getExpectedChapterNumbers(context.project.has_ai_features);
    const byNumber = new Map(context.sections.map((s) => [s.section_number, s]));

    const chaptersToCheck = targetSectionNumber
      ? expectedChapters.filter((n) => n === targetSectionNumber)
      : expectedChapters;

    const chapterStatusLines = chaptersToCheck
      .map((num) => {
        const sec = byNumber.get(num);
        const title = SECTION_TITLES[num] || `Bab ${num}`;
        const plain = stripHtmlAndMarkdown(sec?.content_markdown);
        if (isSectionContentMissingOrStub(sec?.content_markdown)) {
          return `- Bab ${num} (${title}): TERLEWAT / KOSONG (${plain.length} karakter)`;
        }
        if (plain.length < 250) {
          return `- Bab ${num} (${title}): SINGKAT / PERLU PENDALAMAN (${plain.length} karakter)`;
        }
        return `- Bab ${num} (${title}): TERISI (${plain.length} karakter)`;
      })
      .join('\n');

    const fullSectionsText = context.sections
      .filter((s) => !targetSectionNumber || s.section_number === targetSectionNumber)
      .map((s) => `### Bab ${s.section_number}: ${s.title}\n${s.content_markdown}`)
      .join('\n\n');

    const missingNumbers = chaptersToCheck.filter((num) =>
      isSectionContentMissingOrStub(byNumber.get(num)?.content_markdown)
    );

    const critiqueSystemPrompt = `Anda adalah Principal Product Manager & Technical Reviewer senior.
Tugas Anda adalah meninjau dokumen PRD dan mengembalikan JSON murni (tanpa code block markdown) berisi:
{
  "overall_score": number (0-100),
  "summary": "ringkasan eksekutif temuan termasuk bab yang terlewat",
  "issues": [
    {
      "sectionNumber": "1" | "2" | ... | "11",
      "severity": "critical" | "major" | "minor",
      "category": "completeness" | "consistency" | "testability" | "risk" | "clarity",
      "title": "judul singkat temuan",
      "description": "penjelasan masalah, bab terlewat, atau celah spesifikasi",
      "recommendation": "saran perbaikan konkret",
      "suggestedContentHtml": "HTML rapi siap dimasukkan ke TipTap (h1/h2/p/ul/li/table) yang melengkapi atau menulis ulang bab tersebut"
    }
  ]
}
WAJIB periksa status seluruh bab pada <chapter_completeness_status>. Setiap bab berstatus TERLEWAT / KOSONG wajib dilaporkan sebagai temuan completeness! Berikan maksimal 8 temuan paling berdampak dalam bahasa Indonesia.`;

    const critiqueUserPrompt = `${startContext}\n\n<chapter_completeness_status>\n${chapterStatusLines}\n</chapter_completeness_status>\n\n<sections_full>\n${fullSectionsText || '(Belum ada isi bab PRD)'}\n</sections_full>\n\nAnalisis kelengkapan seluruh bab (termasuk bab yang terlewat), konsistensi ruang lingkup, metrik terukur, skenario BDD (Given/When/Then), risiko, dan kesesuaian fitur AI.`;

    try {
      const llmRes = await orchestratorLLM.generateWithUsage(
        critiqueSystemPrompt,
        critiqueUserPrompt
      );
      const parsed = this.extractCritiqueJson(llmRes.text);
      if (parsed && Array.isArray(parsed.issues) && parsed.issues.length > 0) {
        const issues: CritiqueIssue[] = parsed.issues.slice(0, 8).map((item, idx) => ({
          id: `iss-${Date.now()}-${idx + 1}`,
          sectionNumber: item.sectionNumber || targetSectionNumber || '1',
          severity: item.severity || 'major',
          category: item.category || 'completeness',
          title: item.title || `Perbaikan Bab ${item.sectionNumber || '1'}`,
          description: item.description || 'Bagian ini memerlukan pendalaman spesifikasi.',
          recommendation: item.recommendation || 'Tambahkan kriteria terukur dan skenario uji.',
          suggestedContentHtml: item.suggestedContentHtml,
          fixed: false,
          fixedAt: null,
        }));

        // Ensure every skipped/missing chapter is explicitly surfaced in issues
        const flaggedSections = new Set(issues.map((i) => i.sectionNumber));
        for (const missingNum of missingNumbers) {
          if (!flaggedSections.has(missingNum) && issues.length < 11) {
            const title = SECTION_TITLES[missingNum] || `Bab ${missingNum}`;
            issues.push({
              id: `iss-missing-${missingNum}-${Date.now()}`,
              sectionNumber: missingNum,
              severity: missingNum === '2' || missingNum === '4' || missingNum === '8' ? 'critical' : 'major',
              category: 'completeness',
              title: `Bab ${missingNum} (${title}) Terlewat / Belum Diisi`,
              description: `Bab ${missingNum} (${title}) untuk ${context.project.name} belum memiliki draf spesifikasi yang memadai.`,
              recommendation: `Gunakan tombol "Tulis Ulang / Lengkapi Bab ${missingNum}" untuk menyusun bab ini otomatis berdasarkan konteks PRD.`,
              fixed: false,
              fixedAt: null,
            });
          }
        }

        const missingPenalty = missingNumbers.length * 6;
        const computedScore = Math.max(
          15,
          Math.min(98, Math.round((parsed.overall_score ?? 72) - (missingNumbers.length > 0 ? Math.min(25, missingPenalty) : 0)))
        );

        return {
          overallScore: computedScore,
          summary:
            parsed.summary ||
            `Ditemukan ${issues.length} area peningkatan kualitas (${missingNumbers.length} bab terlewat) pada dokumen ${context.project.name}.`,
          provider: llmRes.provider,
          model: llmRes.model,
          mode: 'llm',
          inputTokens: llmRes.inputTokens,
          outputTokens: llmRes.outputTokens,
          issues,
        };
      }
    } catch (err: unknown) {
      if (isFallbackEligibleLLMError(err)) {
        return this.buildDeterministicCritique(context, targetSectionNumber, critiqueUserPrompt);
      }
      throw err;
    }

    return this.buildDeterministicCritique(context, targetSectionNumber, critiqueUserPrompt);
  }

  async rewriteSectionsFromAudit(input: {
    projectId: string;
    userId: string;
    sectionNumbers?: string[];
    mode?: 'missing' | 'rewrite' | 'audit_and_rewrite';
    instruction?: string;
    auditFindingsBySection?: Record<string, string[]>;
  }): Promise<RewriteSectionsResult> {
    const startContext = await buildProjectContext(input.projectId, input.userId);
    const expected = getExpectedChapterNumbers(startContext.project.has_ai_features);
    const byNumber = new Map(startContext.sections.map((s) => [s.section_number, s]));

    let targetNumbers: string[];
    if (input.sectionNumbers && input.sectionNumbers.length > 0) {
      targetNumbers = Array.from(
        new Set(input.sectionNumbers.filter((n) => expected.includes(n)))
      );
    } else if (input.mode === 'missing') {
      targetNumbers = expected.filter((num) =>
        isSectionContentMissingOrStub(byNumber.get(num)?.content_markdown)
      );
    } else {
      targetNumbers = expected;
    }

    const updatedSections: RewriteSectionsResult['updatedSections'] = [];
    let activeProvider = 'local-fallback';
    let activeModel = 'clasnet-prd-rule-engine-v1';
    let resolvedMode: 'llm' | 'fallback' = 'fallback';
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let llmUnavailable = false;

    for (const sectionNumber of targetNumbers) {
      const freshContext = await buildProjectContext(input.projectId, input.userId);
      const sectionTitle = this.getSectionTitle(sectionNumber);
      const existing = freshContext.sections.find((s) => s.section_number === sectionNumber);
      const isMissing = isSectionContentMissingOrStub(existing?.content_markdown);
      const findings = input.auditFindingsBySection?.[sectionNumber] || [];

      const actionDirective = isMissing
        ? `Bab ${sectionNumber} (${sectionTitle}) sebelumnya TERLEWAT/KOSONG. Susun isi lengkap Bab ${sectionNumber} dari awal sesuai standar PRD profesional agar menyatu konsisten dengan bab lain.`
        : `Tulis ulang dan sempurnakan Bab ${sectionNumber} (${sectionTitle}) agar lebih terukur, jelas, dan menutupi seluruh temuan audit tanpa menghilangkan informasi produk yang sudah benar.`;

      const auditContextBlock =
        findings.length > 0
          ? `\n\n<audit_findings_to_fix>\n${findings.map((f, i) => `${i + 1}. ${f}`).join('\n')}\n</audit_findings_to_fix>`
          : '';

      const customInstructionBlock = input.instruction?.trim()
        ? `\n\n<user_direction>\n${input.instruction.trim()}\n</user_direction>`
        : '';

      const existingDraftBlock =
        !isMissing && existing?.content_markdown
          ? `\n\n<existing_section_draft>\n${existing.content_markdown}\n</existing_section_draft>`
          : '';

      const systemPrompt = getSectionSystemPrompt(
        sectionNumber,
        freshContext.project.has_ai_features
      );

      const userPrompt = `${formatContextForPrompt(freshContext)}

<section_to_rewrite>
Bab ${sectionNumber}: ${sectionTitle}
</section_to_rewrite>${existingDraftBlock}${auditContextBlock}${customInstructionBlock}

${actionDirective}
Tuliskan dokumen lengkap Bab ${sectionNumber} (${sectionTitle}) khusus untuk produk "${freshContext.project.name}" (domain: ${freshContext.project.domain}) dalam format Markdown murni sesuai struktur wajib pada System Prompt. Jangan menuliskan catatan meta atau bagian "Langkah Selanjutnya".`;

      const startTime = Date.now();
      let contentMarkdown = '';
      let itemInputTokens = 0;
      let itemOutputTokens = 0;

      if (!llmUnavailable) {
        try {
          const llmRes = await sectionLLM.generateWithUsage(systemPrompt, userPrompt);
          activeProvider = llmRes.provider;
          activeModel = llmRes.model;
          resolvedMode = 'llm';
          itemInputTokens = llmRes.inputTokens;
          itemOutputTokens = llmRes.outputTokens;

          const parsed = this.extractJSON(llmRes.text);
          contentMarkdown = parsed.payload?.content_markdown || llmRes.text;
          contentMarkdown = this.cleanConversationalFiller(contentMarkdown);
        } catch (err: unknown) {
          if (isFallbackEligibleLLMError(err)) {
            llmUnavailable = true;
          } else {
            throw err;
          }
        }
      }

      if (isSectionContentMissingOrStub(contentMarkdown)) {
        const projectDesc =
          freshContext.project.description ||
          'Aplikasi digital terstruktur untuk menyelesaikan kebutuhan pengguna inti.';
        contentMarkdown = this.buildContextualFallbackSection(
          sectionNumber,
          sectionTitle,
          freshContext.project.name,
          projectDesc,
          freshContext.project.domain,
          freshContext.project.has_ai_features,
          input.instruction || ''
        );
        activeProvider = 'local-fallback';
        activeModel = 'clasnet-prd-rule-engine-v1';
        resolvedMode = 'fallback';
        itemInputTokens = estimateTokenCount(userPrompt);
        itemOutputTokens = estimateTokenCount(contentMarkdown);
      }

      totalInputTokens += itemInputTokens;
      totalOutputTokens += itemOutputTokens;

      await this.saveSection(
        freshContext,
        sectionNumber,
        contentMarkdown,
        input.userId,
        isMissing
          ? `Lengkapi bab terlewat (Bab ${sectionNumber}) via Audit`
          : `Tulis ulang Bab ${sectionNumber} via Audit PRD`
      );

      await trackAIGeneration({
        projectId: input.projectId,
        prdId: freshContext.prd?.id,
        provider: activeProvider,
        model: activeModel,
        promptType: isMissing ? 'audit_fill_missing' : 'audit_rewrite',
        inputTokens: itemInputTokens,
        outputTokens: itemOutputTokens,
        latencyMs: Date.now() - startTime,
        status: 'success',
      });

      updatedSections.push({
        sectionNumber,
        title: sectionTitle,
        content_markdown: contentMarkdown,
      });
    }

    return {
      updatedSections,
      provider: activeProvider,
      model: activeModel,
      mode: resolvedMode,
      totalInputTokens,
      totalOutputTokens,
    };
  }

  private buildDeterministicCritique(
    context: ProjectContext,
    targetSectionNumber: string | undefined,
    promptForTokenEstimate: string
  ): CritiqueRunOutput {
    const projectName = context.project.name;
    const projectDesc =
      context.project.description ||
      'Aplikasi digital terstruktur untuk menyelesaikan kebutuhan pengguna inti.';
    const byNumber = new Map(context.sections.map((s) => [s.section_number, s]));
    const expectedChapters = getExpectedChapterNumbers(context.project.has_ai_features);
    const chaptersToAudit = targetSectionNumber
      ? expectedChapters.filter((n) => n === targetSectionNumber)
      : expectedChapters;

    const issues: CritiqueIssue[] = [];

    for (const num of chaptersToAudit) {
      const sec = byNumber.get(num);
      const secText = sec?.content_markdown || '';
      const secTitle = SECTION_TITLES[num] || `Bab ${num}`;
      const missingOrStub = isSectionContentMissingOrStub(secText);

      if (missingOrStub) {
        const fullDraft = this.buildContextualFallbackSection(
          num,
          secTitle,
          projectName,
          projectDesc,
          context.project.domain,
          context.project.has_ai_features,
          ''
        );
        issues.push({
          id: `iss-missing-${num}-${Date.now()}`,
          sectionNumber: num,
          severity: num === '1' || num === '2' || num === '4' || num === '8' ? 'critical' : 'major',
          category: 'completeness',
          title: `Bab ${num} (${secTitle}) Terlewat / Belum Diisi`,
          description: `Bab ${num} (${secTitle}) untuk ${projectName} belum memiliki konten yang memadai sehingga alur spesifikasi PRD belum utuh.`,
          recommendation: `Lengkapi Bab ${num} (${secTitle}) dengan standar struktur PRD atau gunakan tombol "Tulis Ulang Bab ${num}" di panel Audit.`,
          suggestedContentHtml: fullDraft,
          fixed: false,
          fixedAt: null,
        });
        continue;
      }

      if (num === '2' && !/\d/.test(secText)) {
        issues.push({
          id: `iss-sec2-metrics-${Date.now()}`,
          sectionNumber: '2',
          severity: 'critical',
          category: 'testability',
          title: 'KPI & Batasan Scope Bab 2 Belum Terukur',
          description: `Bab 2 (Goals & Scope) untuk ${projectName} belum mencantumkan metrik angka konkret dan batas tegas Out-of-Scope untuk rilis V1.`,
          recommendation:
            'Tambahkan tabel Success Metrics dengan baseline, target 90 hari, serta daftar Out-of-Scope agar tim engineering tidak mengalami scope creep.',
          suggestedContentHtml: `<h2>Metrik Keberhasilan V1</h2>
<table>
  <thead><tr><th>KPI</th><th>Target 90 Hari</th><th>Instrumen Pengukuran</th></tr></thead>
  <tbody>
    <tr><td>Waktu Penyelesaian Alur Utama</td><td>&lt; 2 menit per tugas</td><td>Telemetri event aplikasi</td></tr>
    <tr><td>Adopsi Pengguna Aktif Mingguan</td><td>&ge; 70% pengguna terundang</td><td>Analitik retensi mingguan</td></tr>
    <tr><td>Tingkat Error Kritis API</td><td>&lt; 0.5% permintaan</td><td>Log server &amp; alert monitoring</td></tr>
  </tbody>
</table>`,
          fixed: false,
          fixedAt: null,
        });
      }

      if (num === '4') {
        const hasBdd = /given/i.test(secText) && /when/i.test(secText) && /then/i.test(secText);
        if (!hasBdd) {
          issues.push({
            id: `iss-sec4-bdd-${Date.now()}`,
            sectionNumber: '4',
            severity: 'critical',
            category: 'testability',
            title: 'Skenario Functional Requirements Belum Memakai Format BDD',
            description: `Bab 4 pada ${projectName} memerlukan kriteria penerimaan Given / When / Then agar QA dan developer memiliki Definition of Done yang objektif.`,
            recommendation:
              'Lengkapi Bab 4 dengan skenario BDD eksplisit mencakup happy path dan skenario validasi gagal.',
            suggestedContentHtml: `<h2>Skenario Penerimaan BDD Tambahan</h2>
<ul>
  <li><strong>Given</strong> pengguna telah terautentikasi dengan hak akses valid pada ${projectName}</li>
  <li><strong>When</strong> pengguna mengirimkan input data utama yang memenuhi skema validasi</li>
  <li><strong>Then</strong> sistem menyimpan perubahan secara persisten dan menampilkan status sukses dalam &lt; 500ms</li>
</ul>
<ul>
  <li><strong>Given</strong> input tidak lengkap atau akses lintas akun terdeteksi</li>
  <li><strong>When</strong> pengguna menekan tombol simpan</li>
  <li><strong>Then</strong> sistem menolak mutasi secara aman (400/404) dan menampilkan pesan koreksi spesifik</li>
</ul>`,
            fixed: false,
            fixedAt: null,
          });
        }
      }

      if (num === '6' && context.project.has_ai_features && !/latensi|p95|fallback|f1/i.test(secText)) {
        issues.push({
          id: `iss-sec6-ai-${Date.now()}`,
          sectionNumber: '6',
          severity: 'major',
          category: 'consistency',
          title: 'Bab 6 Perlu Ambang Latensi & Strategi Fallback AI',
          description: `Proyek ${projectName} mengaktifkan fitur AI/ML, namun Bab 6 belum merinci target latensi P95, akurasi model, dan strategi fallback deterministik.`,
          recommendation:
            'Tambahkan target latensi P95, evaluasi akurasi, dan fallback deterministik saat API AI tidak tersedia.',
          suggestedContentHtml: `<h2>Target Evaluasi Model &amp; Fallback</h2>
<ul>
  <li><strong>Target Akurasi &amp; Kualitas:</strong> F1-Score &ge; 0.88 atau tingkat penerimaan pengguna &ge; 85%.</li>
  <li><strong>Target Latensi P95:</strong> &le; 2.5 detik per permintaan inferensi.</li>
  <li><strong>Human-in-the-Loop &amp; Fallback:</strong> Jika skor kepercayaan &lt; 0.70 atau layanan AI timeout, alihkan otomatis ke validasi aturan terstruktur.</li>
</ul>`,
          fixed: false,
          fixedAt: null,
        });
      }

      if (num === '7' && !/uptime|sla|p95|keamanan|enkripsi|rls/i.test(secText)) {
        issues.push({
          id: `iss-sec7-nfr-${Date.now()}`,
          sectionNumber: '7',
          severity: 'major',
          category: 'risk',
          title: 'Keamanan & Target SLA Bab 7 Perlu Diperjelas',
          description:
            'Bab 7 (Non-Functional Requirements) perlu mencantumkan target SLA uptime, batasan latensi P95, dan kontrol keamanan autentikasi.',
          recommendation:
            'Tambahkan target SLA uptime, kontrol autentikasi cookie/RLS, serta batasan performa API.',
          suggestedContentHtml: `<h2>Target Keamanan &amp; SLA Tambahan</h2>
<ul>
  <li><strong>Keamanan &amp; Isolasi Data:</strong> Kontrol akses berbasis pemilik (<code>owner_id</code>) dengan Row-Level Security dan perlindungan CSRF/origin.</li>
  <li><strong>Ketersediaan &amp; Keandalan:</strong> Target uptime &ge; 99.5% dengan auto-save editor.</li>
  <li><strong>Performa API:</strong> P95 endpoint CRUD &lt; 300ms pada beban normal.</li>
</ul>`,
          fixed: false,
          fixedAt: null,
        });
      }
    }

    const finalIssues = issues.slice(0, 11);
    const populatedCount = expectedChapters.filter(
      (num) => !isSectionContentMissingOrStub(byNumber.get(num)?.content_markdown)
    ).length;
    const expectedCount = expectedChapters.length;
    const baseScore = Math.round((populatedCount / expectedCount) * 78 + 18);
    const penalty = finalIssues.reduce(
      (acc, cur) => acc + (cur.severity === 'critical' ? 8 : cur.severity === 'major' ? 5 : 2),
      0
    );
    const overallScore = Math.max(15, Math.min(96, baseScore - Math.min(penalty, 35)));

    const missingCount = expectedChapters.filter((num) =>
      isSectionContentMissingOrStub(byNumber.get(num)?.content_markdown)
    ).length;

    const outputText = JSON.stringify({ overallScore, issues: finalIssues });
    return {
      overallScore,
      summary:
        finalIssues.length === 0
          ? `Seluruh ${expectedCount} bab PRD ${projectName} terisi lengkap dan memenuhi standar audit kesiapan engineering.`
          : missingCount > 0
            ? `Audit menemukan ${missingCount} bab yang terlewat/belum terisi serta ${finalIssues.length} temuan perbaikan pada ${projectName}. Gunakan tombol Lengkapi Bab Terlewat atau Tulis Ulang per bab.`
            : `Audit menemukan ${finalIssues.length} celah kualitas pada ${projectName}. Terapkan Auto-Fix atau tulis ulang bab terkait.`,
      provider: 'local-fallback',
      model: 'clasnet-prd-rule-engine-v1',
      mode: 'fallback',
      inputTokens: estimateTokenCount(promptForTokenEstimate),
      outputTokens: estimateTokenCount(outputText),
      issues: finalIssues,
    };
  }

  private formatCritiqueSummaryMarkdown(critique: CritiqueRunOutput): string {
    const items = critique.issues
      .map(
        (iss, idx) =>
          `${idx + 1}. **[${iss.severity.toUpperCase()} · Bab ${iss.sectionNumber}] ${iss.title}**\n   - ${iss.description}\n   - *Saran:* ${iss.recommendation}`
      )
      .join('\n\n');
    return `## Hasil Audit PRD (Skor: ${critique.overallScore}/100)\n\n${critique.summary}\n\n${items}`;
  }

  private determineAction(context: ProjectContext, userMessage: string): OrchestratorAction {
    const lower = userMessage.toLowerCase();
    if (lower.includes('review') || lower.includes('critique') || lower.includes('audit')) {
      return 'CRITIQUE_AND_REFINE';
    }

    const hasSections = context.sections.length > 0;
    if (!hasSections && (!context.prd || context.prd.outline.length === 0)) {
      if (context.recentMessages.length < 2) {
        return 'ASK_CLARIFICATION';
      }
      return 'GENERATE_OUTLINE';
    }

    return 'GENERATE_SECTION';
  }

  private async handleOrchestratorPhase(
    context: ProjectContext,
    input: OrchestrateInput,
    requestedAction: 'ASK_CLARIFICATION' | 'GENERATE_OUTLINE',
    userId?: string
  ): Promise<{
    response: OrchestratorResponse;
    provider: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
  }> {
    const phaseDirective =
      requestedAction === 'GENERATE_OUTLINE' || Boolean(input.answers)
        ? 'WAJIB hasilkan action "GENERATE_OUTLINE" dengan daftar 10-11 bab dan sub-bab yang disesuaikan secara spesifik dengan produk di <project_info>.'
        : 'Analisis konteks produk di <project_info>. Jika informasi alur inti atau pengguna masih samar, pilih ASK_CLARIFICATION (3-4 pertanyaan spesifik domain). Jika sudah jelas, langsung hasilkan GENERATE_OUTLINE.';

    const userPrompt = `${formatContextForPrompt(context)}\n\n<user_message>\n${input.userMessage}\n</user_message>\n\n<phase_instruction>\n${phaseDirective}\n</phase_instruction>`;
    const llmRes = await orchestratorLLM.generateWithUsage(ORCHESTRATOR_PROMPT, userPrompt);
    const parsed = this.extractJSON(llmRes.text);

    const actualAction =
      requestedAction === 'GENERATE_OUTLINE' || Boolean(input.answers)
        ? 'GENERATE_OUTLINE'
        : parsed.action === 'ASK_CLARIFICATION' || parsed.action === 'GENERATE_OUTLINE'
          ? parsed.action
          : requestedAction;

    if (actualAction === 'ASK_CLARIFICATION') {
      return {
        provider: llmRes.provider,
        model: llmRes.model,
        inputTokens: llmRes.inputTokens,
        outputTokens: llmRes.outputTokens,
        response: {
          action: 'ASK_CLARIFICATION',
          status: parsed.status || 'needs_more_info',
          message_to_user:
            parsed.message_to_user ||
            'Saya membutuhkan beberapa klarifikasi singkat sebelum merancang struktur PRD.',
          payload: {
            questions: parsed.payload?.questions || [],
          },
        },
      };
    }

    const outline =
      parsed.payload?.outline && parsed.payload.outline.length > 0
        ? parsed.payload.outline
        : this.buildDefaultOutline(context.project.has_ai_features);
    await this.saveOutline(context, outline, userId);

    return {
      provider: llmRes.provider,
      model: llmRes.model,
      inputTokens: llmRes.inputTokens,
      outputTokens: llmRes.outputTokens,
      response: {
        action: 'GENERATE_OUTLINE',
        status: 'success',
        message_to_user:
          parsed.message_to_user ||
          'Berikut rancangan outline PRD terstruktur untuk proyek Anda.',
        payload: { outline },
      },
    };
  }

  private async handleGenerateSection(
    context: ProjectContext,
    input: OrchestrateInput,
    userId?: string
  ): Promise<{
    response: OrchestratorResponse;
    provider: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
  }> {
    const sectionNumber = input.sectionNumber || this.getNextSectionNumber(context);
    const sectionTitle = this.getSectionTitle(sectionNumber);
    const systemPrompt = getSectionSystemPrompt(sectionNumber, context.project.has_ai_features);

    const cleanedUserInstruction = this.isMechanicalNavigationMessage(input.userMessage)
      ? `Susun isi lengkap Bab ${sectionNumber} (${sectionTitle}) untuk produk "${context.project.name}" secara mendalam, terukur, dan konsisten dengan bab sebelumnya.`
      : input.userMessage;

    const userPrompt = `${formatContextForPrompt(context)}

<section_to_generate>
Bab ${sectionNumber}: ${sectionTitle}
</section_to_generate>

<user_instruction>
${cleanedUserInstruction}
</user_instruction>

Tuliskan dokumen lengkap Bab ${sectionNumber} (${sectionTitle}) khusus untuk produk "${context.project.name}" (domain: ${context.project.domain}) dalam format Markdown murni sesuai struktur wajib pada System Prompt. Jangan mengulang kalimat instruksi pengguna dan jangan menuliskan bagian "Langkah Selanjutnya".`;

    const llmRes = await sectionLLM.generateWithUsage(systemPrompt, userPrompt);

    let contentMarkdown = llmRes.text;
    let messageToUser = `Draf Bab ${sectionNumber} (${sectionTitle}) untuk ${context.project.name} selesai disusun.`;

    const parsed = this.extractJSON(llmRes.text);
    if (parsed.payload?.content_markdown) {
      contentMarkdown = parsed.payload.content_markdown;
      if (parsed.message_to_user) {
        messageToUser = parsed.message_to_user;
      }
    }

    contentMarkdown = this.cleanConversationalFiller(contentMarkdown);
    await this.saveSection(context, sectionNumber, contentMarkdown, userId);

    return {
      provider: llmRes.provider,
      model: llmRes.model,
      inputTokens: llmRes.inputTokens,
      outputTokens: llmRes.outputTokens,
      response: {
        action: 'GENERATE_SECTION',
        status: 'success',
        message_to_user: messageToUser,
        payload: {
          section_number: sectionNumber,
          section_title: sectionTitle,
          content_markdown: contentMarkdown,
        },
      },
    };
  }

  private async buildFallbackResponse(
    action: OrchestratorAction,
    context: ProjectContext,
    input: OrchestrateInput,
    userId?: string
  ): Promise<{
    response: OrchestratorResponse;
    inputTokens: number;
    outputTokens: number;
  }> {
    const projectName = context.project.name;
    const projectDesc =
      context.project.description ||
      'Aplikasi digital terstruktur untuk menyelesaikan kebutuhan pengguna inti.';
    const inputEstimate = estimateTokenCount(
      `${formatContextForPrompt(context)}\n${input.userMessage}`
    );

    if (action === 'ASK_CLARIFICATION') {
      const response: OrchestratorResponse = {
        action: 'ASK_CLARIFICATION',
        status: 'needs_more_info',
        message_to_user: `Untuk menyusun PRD ${projectName} yang presisi, bantu jawab 2 pertanyaan singkat berikut:`,
        payload: {
          questions: [
            {
              id: 'target_user',
              question: `Siapa pengguna utama yang paling sering menggunakan ${projectName}?`,
              type: 'short_text',
              options: null,
            },
            {
              id: 'priority_focus',
              question: 'Fokus utama rilis versi pertama (MVP)?',
              type: 'multiple_choice',
              options: [
                'Kecepatan peluncuran MVP',
                'Kelengkapan alur transaksi inti',
                'Otomasi & analitik cerdas',
              ],
            },
          ],
        },
      };
      return {
        response,
        inputTokens: inputEstimate,
        outputTokens: estimateTokenCount(JSON.stringify(response.payload)),
      };
    }

    if (action === 'GENERATE_OUTLINE') {
      const outline = this.buildDefaultOutline(context.project.has_ai_features);
      await this.saveOutline(context, outline, userId);
      const response: OrchestratorResponse = {
        action: 'GENERATE_OUTLINE',
        status: 'success',
        message_to_user: `Rancangan outline ${outline.length} bab untuk ${projectName} telah disiapkan. Klik setujui untuk mulai menulis Bab 1.`,
        payload: { outline },
      };
      return {
        response,
        inputTokens: inputEstimate,
        outputTokens: estimateTokenCount(JSON.stringify(outline)),
      };
    }

    if (action === 'CRITIQUE_AND_REFINE') {
      const critique = this.buildDeterministicCritique(
        context,
        input.sectionNumber,
        input.userMessage
      );
      const response: OrchestratorResponse = {
        action: 'CRITIQUE_AND_REFINE',
        status: 'success',
        message_to_user: `Tinjauan PRD ${projectName} selesai (Skor: ${critique.overallScore}/100).`,
        payload: {
          overall_score: critique.overallScore,
          issues: critique.issues,
          content_markdown: this.formatCritiqueSummaryMarkdown(critique),
        },
      };
      return {
        response,
        inputTokens: critique.inputTokens,
        outputTokens: critique.outputTokens,
      };
    }

    const sectionNumber = input.sectionNumber || this.getNextSectionNumber(context);
    const title = this.getSectionTitle(sectionNumber);
    const contentMarkdown = this.buildContextualFallbackSection(
      sectionNumber,
      title,
      projectName,
      projectDesc,
      context.project.domain,
      context.project.has_ai_features,
      input.userMessage
    );

    const response: OrchestratorResponse = {
      action: 'GENERATE_SECTION',
      status: 'success',
      message_to_user: `Draf Bab ${sectionNumber} (${title}) untuk ${projectName} siap ditinjau. Klik "Timpa Bab" atau "Sisipkan di Bawah" untuk menerapkannya ke editor.`,
      payload: {
        section_number: sectionNumber,
        section_title: title,
        content_markdown: contentMarkdown,
      },
    };

    return {
      response,
      inputTokens: inputEstimate,
      outputTokens: estimateTokenCount(contentMarkdown),
    };
  }

  private isMechanicalNavigationMessage(message: string): boolean {
    const normalized = message.toLowerCase().trim();
    return (
      normalized.includes('sudah selesai') ||
      normalized.includes('lanjut susun bab') ||
      normalized.includes('outline disetujui') ||
      /^susun draf bab \d+/i.test(normalized)
    );
  }

  private buildContextualFallbackSection(
    sectionNumber: string,
    title: string,
    projectName: string,
    projectDesc: string,
    domain: string,
    hasAiFeatures: boolean,
    userInstruction: string
  ): string {
    const cleanInstructionNote =
      !this.isMechanicalNavigationMessage(userInstruction) && userInstruction.trim().length > 10
        ? `\n\n> **Catatan Fokus Tambahan:** ${userInstruction.trim()}`
        : '';

    switch (sectionNumber) {
      case '1':
        return `# 1. Executive Summary

## 1.1 Ringkasan Eksekutif & Visi Produk
**${projectName}** adalah produk pada domain \`${domain}\` yang dirancang untuk memberikan pengalaman layanan yang cepat, terukur, dan transparan sejak rilis versi pertama (V1). ${projectDesc}

Visi jangka menengah **${projectName}** adalah menyederhanakan alur kerja manual yang sebelumnya rawan kesalahan dan lambat menjadi proses digital end-to-end dengan status yang dapat dipantau secara real-time oleh seluruh pemangku kepentingan.

## 1.2 Latar Belakang & Pernyataan Masalah (Problem Statement)
- **Proses Manual & Terfragmentasi:** Pengguna saat ini harus menjalani tahapan berulang atau berpindah saluran komunikasi yang memicu keterlambatan penyelesaian layanan.
- **Minimnya Visibilitas Status:** Pemohon dan pengelola kesulitan melacak progres proses yang sedang berjalan secara langsung, sehingga menimbulkan antrean pertanyaan dan pengulangan input data.
- **Risiko Inkonsistensi Data:** Pencatatan tanpa validasi skema baku menyebabkan berkas tidak lengkap baru terdeteksi di tahap akhir.

## 1.3 Solusi yang Diusulkan & Proposisi Nilai
| Masalah Saat Ini | Kapabilitas Solusi ${projectName} | Dampak Terukur |
|------------------|-----------------------------------|----------------|
| Input data berulang & rawan salah format | Formulir terstruktur dengan validasi otomatis sebelum kirim | Menurunkan tingkat revisi berkas hingga >= 50% |
| Status proses tidak transparan | Pelacakan status bertahap (Draft -> Diproses -> Selesai) real-time | Memangkas waktu tindak lanjut operasional <= 1 hari kerja |
| Rekap laporan manual | Dasbor ringkasan aktivitas & riwayat audit terpusat | Menghemat waktu administrasi operator >= 60% |

## 1.4 Cakupan Rilis V1 vs Fase Lanjutan
- **Rilis V1 (MVP):** Autentikasi pengguna berbasis peran, alur pengajuan/transaksi inti, pelacakan status real-time, notifikasi status, serta manajemen data oleh operator/admin.
- **Fase Berikutnya (V1.1+):** Otomasi integrasi sistem eksternal lanjutan, analitik prediktif beban operasional, dan dukungan kanal multi-platform tambahan.${cleanInstructionNote}`;

      case '2':
        return `# 2. Goals & Scope

## 2.1 Tujuan Bisnis & Tujuan Produk
1. **Efisiensi Operasional (90 Hari):** Mempercepat siklus penyelesaian alur utama pada **${projectName}** minimal 50% dibandingkan proses manual.
2. **Keandalan Data & Kepatuhan (90 Hari):** Memastikan 100% transaksi/pengajuan melewati validasi kelengkapan wajib sebelum masuk antrean petugas.
3. **Adopsi Pengguna Berkelanjutan (6 Bulan):** Menjadikan **${projectName}** kanal utama layanan dengan retensi pengguna aktif bulanan yang stabil.

## 2.2 Metrik Keberhasilan (Success Metrics / KPI)
| Kategori | Metrik KPI | Baseline Saat Ini | Target V1 (90 Hari) | Target 6 Bulan | Cara Pengukuran |
|----------|------------|-------------------|---------------------|----------------|-----------------|
| Efisiensi | Waktu penyelesaian alur utama | 1-3 hari manual | <= 5 menit pengajuan, < 24 jam proses | < 12 jam proses | Timestamp status pada database |
| Kualitas | Rasio pengajuan ditolak akibat data kurang | ~30% berkas | <= 10% pengajuan | <= 5% pengajuan | Log validasi & alasan penolakan |
| Adopsi | Tingkat adopsi pengguna aktif mingguan | 0% (baru rilis) | >= 60% target pengguna | >= 80% target pengguna | Analitik sesi login & transaksi |
| Keandalan | Tingkat error API kritis (5xx) | N/A | < 0.5% permintaan | < 0.2% permintaan | Monitoring server & log error |
| Kepuasan | Skor kepuasan pengguna (CSAT) | Belum terukur | >= 4.2 / 5.0 | >= 4.5 / 5.0 | Survei singkat pasca-layanan |

## 2.3 Ruang Lingkup Rilis V1 (In-Scope)
- Registrasi, login aman, dan pengelolaan profil pengguna sesuai hak akses.
- Modul alur kerja inti **${projectName}** (pembuatan data/pengajuan, unggah lampiran pendukung, validasi input).
- Antrean kerja petugas/admin untuk verifikasi, persetujuan, atau permintaan revisi disertai catatan.
- Riwayat aktivitas dan notifikasi pembaruan status ke pengguna terkait.

## 2.4 Di Luar Ruang Lingkup Rilis V1 (Out-of-Scope)
- Integrasi kustom dengan sistem legacy/ERP pihak ketiga yang belum memiliki API standar.
- Aplikasi desktop native offline penuh tanpa koneksi internet.
- Kustomisasi alur persetujuan dinamis bertingkat tanpa batas oleh pengguna akhir (dijadwalkan di V2).

## 2.5 Asumsi Strategis & Ketergantungan
- Pengguna memiliki akses perangkat pada platform target (\`${domain}\`) dengan koneksi minimal 3G/4G stabil.
- SOP operasional tim admin/verifikator telah selaras dengan status alur kerja di dalam aplikasi.${cleanInstructionNote}`;

      case '3':
        return `# 3. Target Users

## 3.1 Matriks Segmen & Peran Pengguna
| Peran Pengguna | Kategori | Tanggung Jawab Utama | Frekuensi Penggunaan | Hak Akses Utama (RBAC) |
|----------------|----------|----------------------|----------------------|------------------------|
| Pengguna Akhir / Pemohon | Eksternal | Mengisi data, mengunggah syarat, memantau status layanan | Sesuai kebutuhan (Mingguan/Bulanan) | Create, Read milik sendiri, Edit saat revisi |
| Petugas Operasional / Verifikator | Internal | Memeriksa kelengkapan, memvalidasi data, meminta revisi | Harian | Read antrean, Update status verifikasi |
| Supervisor / Pimpinan Pengelola | Internal | Memberikan persetujuan akhir dan memantau SLA kinerja | Harian / Mingguan | Approve/Reject final, Read laporan agregat |
| Administrator Sistem | Internal | Mengelola master data, peran pengguna, dan konfigurasi layanan | Berkala | Full admin config & audit log |

## 3.2 Persona Pengguna Utama

### Persona 1: Pengguna Akhir / Pemohon Layanan
- **Profil & Konteks:** Pengguna dengan tingkat literasi digital beragam yang membutuhkan kepastian proses cepat tanpa harus datang berulang kali.
- **Perangkat & Jaringan:** Smartphone kelas menengah / peramban standar pada jaringan 4G yang terkadang tidak stabil.
- **Jobs-to-be-Done:** Menyelesaikan pengajuan atau transaksi di **${projectName}** dalam satu kali alur yang jelas dan menerima konfirmasi status secara transparan.
- **Pain Points:** Formulir membingungkan, syarat tidak jelas di awal, dan tidak tahu proses sudah sampai tahap mana.

### Persona 2: Petugas Verifikator / Admin Operasional
- **Profil & Konteks:** Staf operasional yang menangani puluhan hingga ratusan permintaan masuk setiap minggu.
- **Perangkat & Jaringan:** Desktop atau tablet kantor dengan kebutuhan pemindaian cepat atas kelengkapan berkas.
- **Jobs-to-be-Done:** Menyaring permintaan yang valid, memproses persetujuan secara tertib, dan mencatat alasan penolakan/revisi dengan cepat.
- **Pain Points:** Data pemohon sering kurang lengkap sehingga harus menghubungi manual satu per satu.

## 3.3 Perbandingan Perjalanan Pengguna (As-Is vs To-Be)
| Tahap | Kondisi Saat Ini (As-Is) | Kondisi Target dengan ${projectName} (To-Be) |
|-------|--------------------------|-----------------------------------------------|
| Persiapan | Mencari informasi syarat secara terpisah | Daftar syarat tampil jelas sebelum pengisian dimulai |
| Pengajuan | Mengisi berkas manual & menyerahkan fisik/chat | Pengisian formulir tervalidasi langsung dari aplikasi |
| Verifikasi | Menunggu tanpa kepastian status | Status real-time per tahap + notifikasi bila perlu revisi |
| Penyelesaian | Pengambilan hasil manual & arsip tercecer | Hasil terdokumentasi otomatis dalam riwayat akun |${cleanInstructionNote}`;

      case '4':
        return `# 4. Functional Requirements

## 4.1 Matriks Fitur & Aturan Bisnis Inti
| ID Fitur | Modul | Deskripsi Aturan Bisnis untuk ${projectName} | Prioritas (MoSCoW) |
|----------|-------|----------------------------------------------|---------------------|
| FR-01 | Autentikasi & RBAC | Pengguna wajib terautentikasi; akses data terisolasi berdasarkan pemilik dan peran | MUST |
| FR-02 | Pengajuan / Transaksi Inti | Formulir inti memvalidasi seluruh field wajib dan format lampiran sebelum disimpan | MUST |
| FR-03 | Verifikasi & Status Berjenjang | Petugas dapat mengubah status (Menunggu -> Verifikasi -> Disetujui/Revisi) dengan catatan wajib saat revisi/tolak | MUST |
| FR-04 | Pelacakan & Notifikasi Status | Setiap transisi status tercatat pada linimasa audit dan memicu pembaruan ke pengguna terkait | SHOULD |
| FR-05 | Pencarian, Filter & Ekspor Riwayat | Operator dapat memfilter daftar berdasarkan status, rentang tanggal, dan kata kunci | COULD |

## 4.2 User Stories & Acceptance Criteria

### Story ID: [US-001]
**As a** pengguna akhir terdaftar pada ${projectName},
**I want to** mengirimkan formulir layanan beserta dokumen pendukung yang tervalidasi otomatis,
**So that** permohonan saya langsung masuk antrean verifikasi tanpa risiko ditolak karena field wajib terlewat.

**Priority:** MUST
**Effort Estimate:** M

#### Acceptance Criteria
- **Given** pengguna berada pada halaman pembuatan permohonan baru dengan sesi login valid
  **When** pengguna mengisi seluruh field wajib, mengunggah lampiran valid (<= 5 MB), dan menekan tombol "Kirim"
  **Then** sistem menyimpan data dengan status awal "Menunggu Verifikasi", menghasilkan nomor referensi unik, dan menampilkannya di daftar riwayat dalam <= 2 detik.

- **Given** pengguna membiarkan salah satu field wajib kosong atau mengunggah berkas melebihi batas 5 MB
  **When** pengguna menekan tombol "Kirim"
  **Then** sistem membatalkan pengiriman, mempertahankan input yang sudah diisi, dan menampilkan pesan error spesifik tepat di bawah field terkait.

#### Assumptions
- Daftar jenis layanan dan syarat field wajib telah dikonfigurasi di master data sistem.

#### Open Questions
- Apakah pengguna diperbolehkan menyimpan draf sementara sebelum dikirim final pada V1?

---

### Story ID: [US-002]
**As a** petugas verifikator internal,
**I want to** meninjau detail permohonan masuk lalu menyetujui atau mengembalikan untuk revisi dengan alasan terstruktur,
**So that** hanya data yang memenuhi syarat yang diteruskan ke tahap persetujuan akhir.

**Priority:** MUST
**Effort Estimate:** M

#### Acceptance Criteria
- **Given** petugas membuka item berstatus "Menunggu Verifikasi" pada antrean kerja
  **When** petugas memilih aksi "Setujui Verifikasi" dan mengonfirmasi tindakan
  **Then** status berubah menjadi "Terverifikasi", waktu serta ID petugas tercatat di log audit, dan pengguna pemohon melihat pembaruan status secara langsung.

- **Given** petugas menemukan data kurang lengkap dan memilih aksi "Minta Revisi" tanpa mengisi catatan alasan
  **When** petugas mencoba menyimpan keputusan revisi
  **Then** sistem menolak aksi tersebut dan menampilkan pesan bahwa alasan revisi minimal 10 karakter wajib diisi.

#### Assumptions
- Hak akses verifikasi hanya diberikan kepada peran petugas atau supervisor yang telah disetujui administrator.

#### Open Questions
- Berapa batas waktu SLA maksimal sebelum pengajuan berstatus "Menunggu Verifikasi" memicu pengingat otomatis?${cleanInstructionNote}`;

      case '5':
        return `# 5. UX & User Flows

## 5.1 Prinsip Desain Antarmuka & Aksesibilitas
- **Kejelasan Langkah (Progressive Disclosure):** Formulir kompleks dipecah per langkah logis dengan indikator progres yang mudah dipahami pengguna dengan berbagai tingkat literasi digital.
- **Hierarki Aksi Tegas:** Setiap layar memiliki satu aksi utama yang kontras, label tombol berbentuk kata kerja konkret (mis. "Kirim Pengajuan", bukan sekadar "OK"), dan ukuran area sentuh minimal 44x44 px untuk perangkat seluler.
- **Bahasa Sederhana & Konsisten:** Pesan sistem dan error menggunakan bahasa Indonesia sehari-hari yang menjelaskan penyebab serta langkah perbaikannya.

## 5.2 Arsitektur Informasi & Peta Navigasi Layar
1. **Layar Autentikasi:** Login, Registrasi, dan Pemulihan Akun.
2. **Beranda / Ringkasan Layanan:** Kartu pintasan layanan utama, pengajuan aktif terakhir, dan status ringkas.
3. **Alur Formulir Inti:** Pemilihan jenis layanan -> Pengisian data -> Unggah lampiran -> Pratinjau & Konfirmasi.
4. **Riwayat & Detail Pelacakan:** Daftar transaksi dengan filter status serta linimasa tahapan proses.
5. **Workspace Verifikator (Peran Internal):** Antrean masuk, panel tinjauan dokumen, dan kontrol keputusan status.

## 5.3 Alur Pengguna Inti (End-to-End User Flows)
1. **Alur Pemohon Mengajukan Layanan:** Masuk aplikasi -> Pilih jenis layanan -> Isi formulir tervalidasi -> Unggah dokumen syarat -> Tinjau ringkasan -> Kirim -> Terima nomor tiket & pantau progres di Riwayat.
2. **Alur Penanganan Revisi:** Pemohon menerima status "Perlu Revisi" -> Buka detail pengajuan -> Baca catatan petugas -> Perbaiki field atau unggah ulang lampiran -> Kirim ulang tanpa mengisi ulang data yang sudah benar.
3. **Alur Petugas Memproses Antrean:** Login sebagai petugas -> Filter status "Menunggu Verifikasi" -> Buka detail & periksa lampiran -> Pilih "Setujui" atau "Minta Revisi" -> Sistem mencatat audit trail & memperbarui status pemohon.

## 5.4 Penanganan State Khusus
| Kondisi | Perilaku Antarmuka | Pesan / Aksi Pemulihan |
|---------|---------------------|------------------------|
| Koneksi terputus saat kirim | Tampilkan banner status offline tanpa menghapus input formulir | "Koneksi terputus. Periksa jaringan Anda lalu tekan Coba Lagi." |
| Daftar riwayat masih kosong | Tampilkan ilustrasi ringkas & CTA langsung ke alur utama | "Belum ada pengajuan. Mulai pengajuan pertama Anda." |
| Unggah file gagal / terlalu besar | Tandai kotak unggah dengan batas merah dan hentikan upload | "Ukuran berkas melebihi 5 MB. Pilih berkas PDF/JPG yang lebih kecil." |
| Akses tidak berizin (401/403) | Arahkan ke halaman login atau tampilkan pesan pembatasan peran | "Sesi berakhir atau Anda tidak memiliki akses ke halaman ini." |

## 5.5 Panduan Microcopy & Notifikasi Status
- **Status Menunggu:** *"Permohonan #ID telah diterima dan menunggu pemeriksaan petugas."*
- **Status Revisi:** *"Perlu perbaikan data: [alasan petugas]. Silakan perbarui sebelum diproses lanjut."*
- **Status Selesai:** *"Layanan #ID telah disetujui dan siap diunduh/digunakan."*${cleanInstructionNote}`;

      case '6':
        return hasAiFeatures
          ? `# 6. AI/ML Requirements

## 6.1 Use Case & Decision Rationale
**AI Use Case Type:** HYBRID (EXTRACTION & CLASSIFICATION)

**Problem Statement (AI-Specific):**
Pada **${projectName}**, pengguna sering mengunggah dokumen pendukung atau mengisi deskripsi kebutuhan secara tidak seragam, sementara petugas membutuhkan waktu lama untuk memeriksa kelengkapan dan mengelompokkan prioritas/jenis layanan secara manual.

| Alternatif | Keterbatasan Pendekatan Non-AI | Keunggulan AI pada ${projectName} |
|------------|--------------------------------|-----------------------------------|
| Aturan statis (Regex) | Rapuh terhadap variasi format dokumen & bahasa alami pengguna | Mampu mengekstrak entitas kunci & mengklasifikasikan kategori dari teks/lampiran tidak terstruktur |
| Pemeriksaan manual penuh | Memakan waktu 3-5 menit per berkas dan memicu antrean panjang | Menyediakan pra-validasi otomatis dalam <= 2.5 detik sebelum ditinjau petugas |

**Out of Scope for AI:**
AI tidak diperbolehkan mengambil keputusan persetujuan akhir secara otonom tanpa verifikasi petugas berwenang pada keputusan berdampak hukum/administratif.

## 6.2 Persyaratan Data & Kepatuhan
- **Sumber Data:** Data formulir historis yang telah dianonimkan dan contoh dokumen uji internal dengan persetujuan pengguna.
- **Privasi & PII:** Seluruh data pribadi (NIK, nomor telepon, alamat lengkap) wajib di-masking atau dienkripsi saat pencatatan log evaluasi sesuai UU PDP Indonesia.
- **Retensi Log Inferensi:** Log prompt/hasil AI dibatasi maksimal 30 hari untuk audit kualitas.

## 6.3 Spesifikasi Model & Target Performa
| Metrik | Target Produksi | Baseline Manual | Stretch Goal |
|--------|-----------------|-----------------|--------------|
| F1-Score Klasifikasi / Ekstraksi | >= 0.88 | 0.75 (aturan statis) | >= 0.93 |
| Latensi Inferensi P95 | <= 2.5 detik | 3-5 menit (manual) | <= 1.2 detik |
| Tingkat Penerimaan Saran AI oleh Petugas | >= 85% | N/A | >= 92% |
| Estimasi Biaya per 1.000 Permintaan | <= $1.50 | ~$25 (waktu staf) | <= $0.80 |

**Ambang Kepercayaan (Confidence Thresholds):**
- **Skor >= 0.85:** Pra-isi kolom formulir atau rekomendasikan kategori otomatis dengan label "Saran AI".
- **0.65 <= Skor < 0.85:** Tampilkan saran dengan penanda kuning agar petugas memverifikasi manual.
- **Skor < 0.65:** Nonaktifkan pengisian otomatis dan arahkan langsung ke input/tinjauan manual.

## 6.4 Strategi Fallback & Human-in-the-Loop (HITL)
| Kondisi Pemicu | Aksi Fallback | SLA Pemulihan | Pemilik |
|----------------|---------------|---------------|---------|
| Timeout layanan AI (> 5 detik) | Beralih ke validasi skema aturan dasar & lanjutkan alur manual | Seketika (0ms blokir) | Backend Service |
| Skor kepercayaan < 0.65 | Tandai item untuk pemeriksaan penuh oleh petugas verifikator | Sesuai antrean SLA | Tim Operasional |
| Output AI gagal validasi JSON | Tolak hasil AI secara diam-diam dan gunakan form kosong tervalidasi | Seketika | Platform |

## 6.5 Etika, Keamanan & Pemantauan Berkelanjutan
- **Transparansi Pengguna:** Setiap saran otomatis wajib mencantumkan label *"Dibantu AI — mohon periksa kembali sebelum mengirim"*.
- **Pertahanan Prompt Injection:** Input pengguna dipisahkan secara ketat dari instruksi sistem dan divalidasi dengan skema JSON sebelum ditampilkan di UI.
- **Monitoring:** Pantau rasio koreksi manual pengguna (override rate); bila melebihi 20% selama 7 hari berturut-turut, lakukan evaluasi ulang prompt/dataset.${cleanInstructionNote}`
          : `# 6. AI/ML Requirements

> **Catatan Status Modul:** Proyek **${projectName}** saat ini menonaktifkan fitur AI/ML (\`has_ai_features = false\`). Seluruh alur bisnis pada rilis V1 menggunakan logika deterministik berbasis aturan validasi yang transparan dan mudah diaudit. Jika kebutuhan otomasi cerdas diaktifkan pada fase berikutnya, spesifikasi model, dataset, ambang kepercayaan, dan fallback HITL dapat ditambahkan pada bab ini.`;

      case '7':
        return `# 7. Non-Functional Requirements

## 7.1 Target Performa & Latensi (SLA)
| Komponen | Metrik Target (P95) | Kondisi Beban Normal |
|----------|---------------------|----------------------|
| Waktu muat layar awal (First Contentful Load) | <= 2.0 detik | Koneksi 4G standar |
| Endpoint baca daftar/detail (GET) | <= 300 ms | <= 200 concurrent users |
| Endpoint simpan/perbarui status (POST/PATCH) | <= 500 ms | Termasuk penulisan audit log |
| Unggah lampiran dokumen (<= 5 MB) | <= 4.0 detik | Koneksi 4G >= 5 Mbps |

## 7.2 Keamanan, Autentikasi & Privasi Data
- **Kontrol Autentikasi & Sesi:** Token/cookie sesi bertanda tangan kriptografis (\`HttpOnly\`, \`SameSite=Lax\`), batas percobaan login gagal (rate limiting), dan hashing kata sandi standar industri (bcrypt/argon2/PBKDF2).
- **Otorisasi & Isolasi Data (RBAC & RLS):** Setiap permintaan baca/tulis wajib memverifikasi kepemilikan (\`owner_id\`) atau peran resmi di level server/database untuk mencegah akses lintas akun (IDOR).
- **Enkripsi Data:** Seluruh lalu lintas wajib menggunakan HTTPS/TLS 1.3; data sensitif & lampiran di penyimpanan dienkripsi saat diam (AES-256).
- **Validasi Input & Unggahan:** Validasi tipe MIME aktual, batas ukuran file, sanitasi XSS, serta kepatuhan terhadap prinsip minimasi data UU PDP Indonesia.

## 7.3 Skalabilitas & Kapasitas Beban
- Sistem dirancang mendukung pertumbuhan hingga 10x lonjakan trafik musiman melalui arsitektur backend stateless, indeks database pada kolom status & pemilik, serta penyimpanan lampiran terpisah di Object Storage.

## 7.4 Keandalan, Ketersediaan & Pemulihan Bencana
- **Target Uptime:** >= 99.5% per bulan pada jam operasional layanan.
- **Pencadangan Otomatis:** Backup harian database transaksional dengan retensi minimal 30 hari.
- **Target Pemulihan:** Recovery Time Objective (**RTO**) <= 2 jam dan Recovery Point Objective (**RPO**) <= 15 menit.

## 7.5 Kompatibilitas & Aksesibilitas
- Mendukung 2 versi mayor terakhir peramban modern (Chrome, Safari, Firefox, Edge) serta perangkat mobile Android/iOS versi aktif terpopuler, dengan rasio kontras teks memenuhi standar WCAG 2.1 AA.${cleanInstructionNote}`;

      case '8':
        return `# 8. Technical Architecture

## 8.1 Arsitektur Sistem Tingkat Tinggi
Arsitektur **${projectName}** (\`${domain}\`) dibagi ke dalam lapisan modular agar mudah dirawat, diuji, dan diskalakan:

\`\`\`
[Client App (${domain})]
        |  HTTPS / JSON + Multipart Upload
        v
[API Gateway / App Server] ---> [Auth & RBAC Middleware]
        |
        +---> [Database Transaksional (PostgreSQL + RLS)]
        +---> [Object Storage (Dokumen & Lampiran Terenkripsi)]
        +---> [Notification Worker (Push / Email / WhatsApp)]${
          hasAiFeatures ? '\n        +---> [AI Inference Service + Rule Fallback]' : ''
        }
\`\`\`

## 8.2 Model Data & Entitas Inti
| Entitas | Atribut Kunci | Relasi & Indeks Penting |
|---------|---------------|-------------------------|
| \`users\` | \`id\`, \`full_name\`, \`email\`, \`role\`, \`created_at\` | Indeks unik pada \`email\`; relasi 1:N ke pengajuan |
| \`service_requests\` | \`id\`, \`user_id\`, \`service_type\`, \`status\`, \`payload_json\`, \`submitted_at\` | FK \`user_id\`; indeks komposit \`(status, submitted_at DESC)\` |
| \`attachments\` | \`id\`, \`request_id\`, \`storage_key\`, \`mime_type\`, \`size_bytes\` | FK \`request_id\` (cascade/restrict sesuai kebijakan arsip) |
| \`audit_logs\` | \`id\`, \`request_id\`, \`actor_id\`, \`from_status\`, \`to_status\`, \`notes\`, \`created_at\` | Append-only; indeks pada \`request_id\` |

## 8.3 Daftar Endpoint API & Integrasi Eksternal
| Method & Path | Fungsi | Autentikasi / Role | Respons Utama |
|---------------|--------|--------------------|---------------|
| \`POST /api/auth/login\` | Autentikasi pengguna | Publik (Rate-limited) | Sesi terautentikasi & profil peran |
| \`GET /api/requests\` | Daftar transaksi/pengajuan sesuai peran | Pemohon (milik sendiri) / Petugas | Paginated list + metadata status |
| \`POST /api/requests\` | Membuat pengajuan baru tervalidasi | Pemohon terautentikasi | \`201 Created\` dengan nomor tiket |
| \`PATCH /api/requests/:id/status\` | Verifikasi / revisi / persetujuan status | Petugas / Supervisor (RBAC) | Status terbaru & catatan audit |
| \`POST /api/uploads\` | Unggah lampiran dokumen aman | Pemohon terautentikasi | ID/metadata berkas terverifikasi |

## 8.4 Observability, Logging & Audit Trail
- Setiap permintaan mutasi mencatat \`request_id\`, \`actor_id\`, timestamp UTC, dan kode hasil tanpa menyimpan data rahasia/token di log teks.
- Perubahan status penting bersifat immutable pada tabel \`audit_logs\` untuk keperluan penelusuran dan akuntabilitas.${cleanInstructionNote}`;

      case '9':
        return `# 9. Release Strategy

## 9.1 Peta Jalan & Tahapan Peluncuran
| Fase | Target Waktu | Peserta / Cakupan | Tujuan Utama | Kriteria Lanjut ke Fase Berikutnya |
|------|--------------|-------------------|--------------|------------------------------------|
| Fase 1: Internal Alpha | Minggu 1-2 | Tim QA, Product & Admin Internal | Memverifikasi seluruh skenario BDD, RBAC & kestabilan API | 0 bug blocker/critical, seluruh test suite lulus |
| Fase 2: Pilot / Beta Terbatas | Minggu 3-4 | 10-20% pengguna awal & petugas percontohan | Menguji alur nyata di lapangan dan kejelasan microcopy | Tingkat penyelesaian alur >= 85%, error API < 0.5% |
| Fase 3: Peluncuran V1 (GA) | Minggu 5 | 100% target pengguna | Operasional penuh menggantikan alur manual lama | Monitoring uptime >= 99.5% stabil 7 hari berturut-turut |
| Fase 4: Iterasi V1.1 | Minggu 6+ | Seluruh pengguna | Optimasi berdasarkan umpan balik Beta & V1 | Prioritas backlog disepakati dari metrik adopsi |

## 9.2 Kriteria Kesiapan Rilis (Release Readiness Checklist)
- [ ] Seluruh skenario Acceptance Criteria (Bab 4) terverifikasi lulus di lingkungan staging.
- [ ] Audit keamanan otorisasi (anti-akses lintas akun, validasi input, rate limiting) selesai diuji.
- [ ] Uji beban puncak (load test) memenuhi SLA latensi pada Bab 7.
- [ ] Prosedur backup database & pemulihan telah diuji coba sukses minimal 1 kali.

## 9.3 Strategi Onboarding, Migrasi & Pelatihan Pengguna
- **Petugas / Admin:** Sesi pelatihan langsung 60 menit disertai panduan ringkas penanganan antrean dan revisi.
- **Pengguna Akhir:** Panduan langkah pertama (first-time tips) langsung di dalam aplikasi dan poster/tautan ringkas alur layanan.

## 9.4 Rencana Rollback & Mitigasi Insiden Hari Peluncuran
- Gunakan feature flag untuk menonaktifkan modul non-kritis bila terjadi lonjakan error tanpa menghentikan layanan utama.
- Jika tingkat error 5xx melebihi 2% selama > 5 menit atau terdapat regresi integritas data, lakukan rollback build ke rilis stabil sebelumnya dalam <= 15 menit serta aktifkan mode pengumuman pemeliharaan.${cleanInstructionNote}`;

      case '10':
        return `# 10. Risks & Open Questions

## 10.1 Matriks Manajemen Risiko
| ID | Kategori | Deskripsi Risiko | Probabilitas | Dampak | Strategi Mitigasi & Pemilik |
|----|----------|------------------|--------------|--------|-----------------------------|
| R-01 | Adopsi Produk | Pengguna terbiasa dengan proses manual/chat sehingga enggan beralih ke ${projectName} | Sedang | Tinggi | Sederhanakan formulir <= 5 menit, sediakan panduan visual, dan aktifkan notifikasi status jelas (Product) |
| R-02 | Operasional | Penumpukan antrean verifikasi akibat kurangnya kapasitas petugas saat jam sibuk | Sedang | Tinggi | Terapkan filter prioritas SLA, validasi kelengkapan di sisi klien sebelum kirim (Ops Lead) |
| R-03 | Keamanan | Kebocoran data pribadi atau akses tidak sah ke dokumen pengguna lain | Rendah | Kritis | Terapkan RLS/ownership check ketat di server, enkripsi berkas, dan audit izin berkala (Tech Lead) |
| R-04 | Teknis / Jaringan | Koneksi internet tidak stabil menyebabkan pengiriman formulir gagal atau ganda | Tinggi | Sedang | Gunakan idempotency key, simpan draf lokal sementara, dan tampilkan retry yang aman (Engineering) |
| R-05 | Kepatuhan | Perubahan syarat administratif atau kebijakan privasi data di tengah proyek | Sedang | Sedang | Pisahkan konfigurasi syarat layanan ke master data dinamis agar tidak perlu rilis ulang kode (PM) |

## 10.2 Daftar Pertanyaan Terbuka (Open Questions)
| ID | Pertanyaan Keputusan | Opsi yang Dipertimbangkan | PIC / Pemilik | Target Tenggat |
|----|----------------------|----------------------------|---------------|----------------|
| OQ-01 | Kanal notifikasi utama apa yang wajib aktif pada V1 saat status berubah? | A) Notifikasi dalam aplikasi + Email, B) Tambah integrasi WhatsApp Gateway | Product Owner | Sebelum Sprint 2 |
| OQ-02 | Berapa lama masa retensi arsip berkas lampiran setelah layanan selesai? | A) 1 tahun aktif + arsip dingin, B) 5 tahun sesuai aturan dokumen | Compliance / Operasional | Sebelum UAT |
| OQ-03 | Apakah diperlukan tanda tangan/verifikasi QR pada dokumen keluaran V1? | A) Nomor tiket terverifikasi, B) QR Code verifikasi keaslian | Stakeholder Utama | Sebelum Sprint 3 |

## 10.3 Asumsi Kritis yang Perlu Divalidasi
- Ketersediaan administrator/petugas terlatih sebelum fase uji coba terbatas (Pilot) dimulai.
- Format dan ukuran maksimal lampiran dokumen yang umum dimiliki pengguna telah sesuai batas sistem (<= 5 MB).${cleanInstructionNote}`;

      case '11':
      default:
        return `# 11. Appendix

## 11.1 Glosarium Istilah Domain & Teknis
| Istilah | Definisi dalam Konteks ${projectName} |
|---------|---------------------------------------|
| PRD (Product Requirements Document) | Dokumen spesifikasi produk yang menjadi acuan bersama tim Product, Design, Engineering, dan QA. |
| RBAC (Role-Based Access Control) | Mekanisme pembatasan hak akses berdasarkan peran pengguna (Pemohon, Petugas, Supervisor, Admin). |
| BDD (Given / When / Then) | Format penulisan kriteria penerimaan yang menggambarkan kondisi awal, aksi, dan hasil terukur untuk pengujian QA. |
| SLA (Service Level Agreement) | Komitmen target waktu respons sistem maupun waktu penyelesaian proses layanan. |
| RTO & RPO | Target waktu maksimal pemulihan layanan (RTO) dan batas toleransi kehilangan data (RPO) saat gangguan terjadi. |
| Audit Trail | Catatan kronologis perubahan status dan aktor yang melakukannya serta tidak dapat diubah secara sepihak. |

## 11.2 Standar, Regulasi & Referensi Terkait
- **UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP):** Acuan persetujuan pemrosesan data, enkripsi, dan hak penghapusan/pembatasan data pribadi.
- **OWASP Top 10 & ASVS Level 1-2:** Standar keamanan aplikasi web/API mencakup pencegahan IDOR, XSS, injeksi, dan manajemen sesi aman.
- **WCAG 2.1 Level AA:** Pedoman aksesibilitas antarmuka untuk keterbacaan dan kemudahan navigasi.

## 11.3 Ringkasan Pemetaan Artefak Pendukung
| Artefak | Tujuan | Pemilik | Status |
|---------|--------|---------|--------|
| Desain Wireframe & UI Kit | Referensi tata letak layar dan komponen interaksi | Product Designer | Menyusul setelah Bab 5 disetujui |
| Spesifikasi Kontrak API (OpenAPI) | Dokumentasi detail skema request/response endpoint | Backend Engineer | Mengacu Bab 4 & Bab 8 |
| Rencana Uji QA (Test Plan) | Kasus uji otomatis & manual berbasis skenario BDD | QA Engineer | Mengacu Bab 4 & Bab 7 |

## 11.4 Log Perubahan Dokumen
| Versi | Tanggal | Peran | Ringkasan Perubahan |
|-------|---------|-------|---------------------|
| v1.0-draft | ${new Date().toISOString().slice(0, 10)} | Product Team | Penyusunan awal PRD lengkap 11 bab untuk **${projectName}** |${cleanInstructionNote}`;
    }
  }

  private buildDefaultOutline(hasAiFeatures: boolean): OutlineNode[] {
    const base: OutlineNode[] = [
      { section: '1', title: 'Executive Summary', subsections: ['Latar Belakang', 'Visi Produk', 'Target Rilis'] },
      { section: '2', title: 'Goals & Scope', subsections: ['Metrik Keberhasilan', 'In-Scope & Out-of-Scope'] },
      { section: '3', title: 'Target Users', subsections: ['Persona Utama', 'Pain Points'] },
      { section: '4', title: 'Functional Requirements', subsections: ['Skenario BDD', 'Aturan Bisnis'] },
      { section: '5', title: 'UX & User Flows', subsections: ['Alur Pengguna Inti', 'Edge Cases'] },
    ];
    if (hasAiFeatures) {
      base.push({
        section: '6',
        title: 'AI/ML Requirements',
        subsections: ['Arsitektur Model', 'Evaluasi & Fallback Strategy'],
      });
    }
    base.push(
      { section: '7', title: 'Non-Functional Requirements', subsections: ['Performa', 'Keamanan & RLS'] },
      { section: '8', title: 'Technical Architecture', subsections: ['Stack Teknologi', 'Skema Database'] },
      { section: '9', title: 'Release Strategy', subsections: ['Milestone', 'Rollout Plan'] },
      { section: '10', title: 'Risks & Open Questions', subsections: ['Matriks Risiko', 'Mitigasi'] },
      { section: '11', title: 'Appendix', subsections: ['Glosarium & Referensi'] }
    );
    return base;
  }

  private async saveOutline(
    context: ProjectContext,
    outline: OutlineNode[],
    userId?: string
  ): Promise<void> {
    if (!isSupabaseConfigured) {
      if (userId) {
        previewStore.updateProjectOutline(context.project.id, outline, userId);
      }
      return;
    }

    if (context.prd?.id) {
      const supabase = await createClient();
      await supabase
        .from('prd_documents')
        .update({ outline })
        .eq('id', context.prd.id);
    }
  }

  private async saveSection(
    context: ProjectContext,
    sectionNumber: string,
    content: string,
    userId?: string,
    versionSummary?: string
  ): Promise<void> {
    if (!isSupabaseConfigured) {
      if (userId) {
        previewStore.upsertSection(
          context.project.id,
          sectionNumber,
          {
            title: this.getSectionTitle(sectionNumber),
            content_markdown: content,
            status: 'draft',
          },
          userId,
          {
            source: 'ai_generate',
            summary: versionSummary || `Draf AI Bab ${sectionNumber}`,
          }
        );
      }
      return;
    }

    if (!context.prd?.id) return;
    const supabase = await createClient();
    const { error } = await supabase
      .from('prd_sections')
      .upsert(
        {
          prd_id: context.prd.id,
          section_number: sectionNumber,
          title: this.getSectionTitle(sectionNumber),
          content_markdown: content,
          status: 'draft',
          ai_generated: true,
          last_generated_at: new Date().toISOString(),
          last_edited_at: new Date().toISOString(),
        },
        { onConflict: 'prd_id,section_number' }
      );

    if (error) throw error;
  }

  private async saveConversationMessage(
    input: OrchestrateInput,
    response: OrchestratorResponse,
    userId?: string
  ): Promise<void> {
    if (!isSupabaseConfigured) {
      if (userId) {
        previewStore.addMessage(
          input.projectId,
          { role: 'user', content: input.userMessage },
          userId
        );
        previewStore.addMessage(
          input.projectId,
          {
            role: 'assistant',
            content: response.message_to_user,
            action_type: response.action,
            payload: response.payload,
          },
          userId
        );
      }
      return;
    }

    const supabase = await createClient();
    let conversationId = input.conversationId;

    if (!conversationId) {
      const { data: existingConv } = await supabase
        .from('conversations')
        .select('id')
        .eq('project_id', input.projectId)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingConv) {
        conversationId = existingConv.id as string;
      } else {
        const { data: conv, error: convError } = await supabase
          .from('conversations')
          .insert({
            project_id: input.projectId,
            title: 'Asisten AI PRD',
            status: 'active',
          })
          .select('id')
          .single();

        if (convError) throw convError;
        conversationId = conv.id as string;
      }
    }

    await supabase.from('conversation_messages').insert({
      conversation_id: conversationId,
      role: 'user',
      content: input.userMessage,
    });

    await supabase.from('conversation_messages').insert({
      conversation_id: conversationId,
      role: 'assistant',
      content: response.message_to_user,
      action_type: response.action,
      payload: response.payload,
    });
  }

  private getNextSectionNumber(context: ProjectContext): string {
    if (!context.sections.length) return '1';
    const lastSection = context.sections[context.sections.length - 1];
    const parts = lastSection.section_number.split('.');
    const lastNum = parseInt(parts[parts.length - 1], 10);
    if (Number.isNaN(lastNum)) return '1';
    let nextNum = Math.min(11, lastNum + 1);
    if (nextNum === 6 && !context.project.has_ai_features) {
      nextNum = 7;
    }
    parts[parts.length - 1] = nextNum.toString();
    return parts.join('.');
  }

  private getSectionTitle(sectionNumber: string): string {
    return SECTION_TITLES[sectionNumber] || `Section ${sectionNumber}`;
  }

  private extractJSON(text: string): ParsedLLMJson {
    const trimmed = text.trim();
    if (!trimmed.startsWith('{') && !trimmed.startsWith('```json')) {
      return { payload: { content_markdown: text } };
    }
    const jsonMatch = trimmed.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return { payload: { content_markdown: text } };
    }
    try {
      const parsed = JSON.parse(jsonMatch[0]) as ParsedLLMJson;
      if (parsed && (parsed.action || parsed.payload)) {
        return parsed;
      }
      return { payload: { content_markdown: text } };
    } catch {
      return { payload: { content_markdown: text } };
    }
  }

  private extractCritiqueJson(text: string): ParsedCritiqueJson | null {
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    try {
      return JSON.parse(jsonMatch[0]) as ParsedCritiqueJson;
    } catch {
      return null;
    }
  }

  private cleanConversationalFiller(content: string): string {
    if (!content) return '';
    let cleaned = content.trim();
    const outerFenceMatch = cleaned.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/i);
    if (outerFenceMatch) {
      cleaned = outerFenceMatch[1].trim();
    }
    const pattern1 =
      /(?:\n\s*(?:---|___|\*\*\*)\s*)?\n\s*(?:\*\*|### )?(?:Langkah Selanjutnya|Next Steps?|Sebagai langkah selanjutnya|Langkah berikutnya)(?:\*\*|:)?[\s\S]*$/i;
    const pattern2 =
      /(?:\n\s*(?:---|___|\*\*\*)\s*)?\n\s*[^\n]*(?:telah selesai|sudah selesai|berhasil dibuat)[^\n]*(?:Apakah kita|Shall we|Lanjut|Lanjutkan)[\s\S]*$/i;
    const pattern3 = /\n*[^\n]*Bab \d+ sudah selesai[^\n]*lanjut susun bab berikutnya\.?[^\n]*$/i;
    return cleaned.replace(pattern1, '').replace(pattern2, '').replace(pattern3, '').trim();
  }
}
