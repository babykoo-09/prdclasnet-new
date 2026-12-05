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
  orchestratorLLM,
  sectionLLM,
} from './llm-client';
import { ORCHESTRATOR_PROMPT } from '@/lib/prompts/orchestrator';
import { SECTION_4_PROMPT } from '@/lib/prompts/sections/section-4';
import { SECTION_6_PROMPT } from '@/lib/prompts/sections/section-6';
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

const SECTION_TITLES: Record<string, string> = {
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
    userId?: string
  ): Promise<OrchestratorResponse> {
    const startTime = Date.now();
    let activeProvider = 'local-fallback';
    let activeModel = 'clasnet-prd-rule-engine-v1';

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
        const message = err instanceof Error ? err.message : '';
        if (message.startsWith('API_KEY_MISSING')) {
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
    const fullSectionsText = context.sections
      .filter((s) => !targetSectionNumber || s.section_number === targetSectionNumber)
      .map((s) => `### Bab ${s.section_number}: ${s.title}\n${s.content_markdown}`)
      .join('\n\n');

    const critiqueSystemPrompt = `Anda adalah Principal Product Manager & Technical Reviewer senior.
Tugas Anda adalah meninjau dokumen PRD dan mengembalikan JSON murni (tanpa code block markdown) berisi:
{
  "overall_score": number (0-100),
  "summary": "ringkasan eksekutif temuan",
  "issues": [
    {
      "sectionNumber": "1" | "2" | ... | "11",
      "severity": "critical" | "major" | "minor",
      "category": "completeness" | "consistency" | "testability" | "risk" | "clarity",
      "title": "judul singkat temuan",
      "description": "penjelasan masalah atau celah spesifikasi",
      "recommendation": "saran perbaikan konkret",
      "suggestedContentHtml": "HTML rapi siap dimasukkan ke TipTap (h1/h2/p/ul/li/table) yang melengkapi atau memperbaiki bab tersebut"
    }
  ]
}
Berikan maksimal 5 temuan paling berdampak dalam bahasa Indonesia.`;

    const critiqueUserPrompt = `${startContext}\n\n<sections_full>\n${fullSectionsText || '(Belum ada isi bab PRD)'}\n</sections_full>\n\nAnalisis kelengkapan, konsistensi ruang lingkup, metrik terukur, skenario BDD (Given/When/Then), risiko, dan kesesuaian fitur AI.`;

    try {
      const llmRes = await orchestratorLLM.generateWithUsage(
        critiqueSystemPrompt,
        critiqueUserPrompt
      );
      const parsed = this.extractCritiqueJson(llmRes.text);
      if (parsed && Array.isArray(parsed.issues) && parsed.issues.length > 0) {
        const issues: CritiqueIssue[] = parsed.issues.slice(0, 6).map((item, idx) => ({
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

        return {
          overallScore: Math.max(20, Math.min(98, Math.round(parsed.overall_score ?? 72))),
          summary:
            parsed.summary ||
            `Ditemukan ${issues.length} area peningkatan kualitas pada dokumen ${context.project.name}.`,
          provider: llmRes.provider,
          model: llmRes.model,
          mode: 'llm',
          inputTokens: llmRes.inputTokens,
          outputTokens: llmRes.outputTokens,
          issues,
        };
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.startsWith('API_KEY_MISSING')) {
        console.warn('[OrchestrateService] Critique LLM fallback triggered:', msg);
      }
    }

    return this.buildDeterministicCritique(context, targetSectionNumber, critiqueUserPrompt);
  }

  private buildDeterministicCritique(
    context: ProjectContext,
    targetSectionNumber: string | undefined,
    promptForTokenEstimate: string
  ): CritiqueRunOutput {
    const projectName = context.project.name;
    const byNumber = new Map(context.sections.map((s) => [s.section_number, s]));
    const issues: CritiqueIssue[] = [];

    const sec2 = byNumber.get('2');
    const sec2Text = sec2?.content_markdown || '';
    const hasNumbersInSec2 = /\d/.test(sec2Text);
    if (!sec2 || sec2Text.length < 120 || !hasNumbersInSec2) {
      issues.push({
        id: `iss-sec2-metrics-${Date.now()}`,
        sectionNumber: '2',
        severity: 'critical',
        category: 'testability',
        title: 'KPI & Batasan Scope Bab 2 Belum Terukur',
        description: `Bab 2 (Goals & Scope) untuk ${projectName} belum mencantumkan metrik angka konkret dan batas tegas Out-of-Scope untuk rilis V1.`,
        recommendation:
          'Tambahkan tabel Success Metrics dengan baseline, target 90 hari, serta daftar Out-of-Scope agar tim engineering tidak mengalami scope creep.',
        suggestedContentHtml: `<h1>2. Goals &amp; Scope</h1>
<h2>Metrik Keberhasilan V1</h2>
<table>
  <thead><tr><th>KPI</th><th>Target 90 Hari</th><th>Instrumen Pengukuran</th></tr></thead>
  <tbody>
    <tr><td>Waktu Penyelesaian Alur Utama</td><td>&lt; 2 menit per tugas</td><td>Telemetri event aplikasi</td></tr>
    <tr><td>Adopsi Pengguna Aktif Mingguan</td><td>&ge; 70% pengguna terundang</td><td>Analitik retensi mingguan</td></tr>
    <tr><td>Tingkat Error Kritis API</td><td>&lt; 0.5% permintaan</td><td>Log server &amp; alert monitoring</td></tr>
  </tbody>
</table>
<h2>Batasan Ruang Lingkup (In-Scope &amp; Out-of-Scope)</h2>
<ul>
  <li><strong>In-Scope V1:</strong> Alur inti produk ${projectName}, kontrol akses pengguna, serta laporan operasional standar.</li>
  <li><strong>Out-of-Scope V1:</strong> Integrasi ERP pihak ketiga kustom dan aplikasi desktop offline penuh.</li>
</ul>`,
        fixed: false,
        fixedAt: null,
      });
    }

    const sec4 = byNumber.get('4');
    const sec4Text = sec4?.content_markdown || '';
    const hasBdd = /given/i.test(sec4Text) && /when/i.test(sec4Text) && /then/i.test(sec4Text);
    if (!sec4 || !hasBdd) {
      issues.push({
        id: `iss-sec4-bdd-${Date.now()}`,
        sectionNumber: '4',
        severity: 'critical',
        category: 'completeness',
        title: 'Skenario Functional Requirements Belum Memakai Format BDD',
        description: `Bab 4 pada ${projectName} memerlukan kriteria penerimaan Given / When / Then agar QA dan developer memiliki definisi selesai (Definition of Done) yang objektif.`,
        recommendation:
          'Lengkapi Bab 4 dengan skenario BDD eksplisit mencakup happy path dan skenario validasi gagal.',
        suggestedContentHtml: `<h1>4. Functional Requirements (BDD)</h1>
<h2>FR-01: Eksekusi Alur Inti ${projectName}</h2>
<ul>
  <li><strong>Given</strong> pengguna telah terautentikasi dengan hak akses yang valid</li>
  <li><strong>When</strong> pengguna mengirimkan input data utama yang memenuhi skema validasi</li>
  <li><strong>Then</strong> sistem menyimpan perubahan secara persisten dan menampilkan status sukses dalam &lt; 500ms</li>
</ul>
<h2>FR-02: Penanganan Error &amp; Validasi Input</h2>
<ul>
  <li><strong>Given</strong> input tidak lengkap atau melewati batas kuota paket</li>
  <li><strong>When</strong> pengguna menekan tombol simpan</li>
  <li><strong>Then</strong> sistem menolak mutasi secara aman dan menampilkan pesan koreksi spesifik</li>
</ul>`,
        fixed: false,
        fixedAt: null,
      });
    }

    if (context.project.has_ai_features) {
      const sec6 = byNumber.get('6');
      if (!sec6 || sec6.content_markdown.length < 120) {
        issues.push({
          id: `iss-sec6-ai-${Date.now()}`,
          sectionNumber: '6',
          severity: 'major',
          category: 'consistency',
          title: 'Spesifikasi Bab 6 (AI/ML Requirements) Masih Kosong',
          description: `Proyek ${projectName} mengaktifkan fitur AI/ML, namun Bab 6 belum mendefinisikan model, ambang latensi, dan strategi fallback saat API AI tidak tersedia.`,
          recommendation:
            'Isi Bab 6 dengan spesifikasi model AI, evaluasi akurasi, batasan token/biaya, dan fallback deterministik.',
          suggestedContentHtml: `<h1>6. AI/ML Requirements</h1>
<h2>Arsitektur Model &amp; Routing</h2>
<p>${projectName} menggunakan orchestrator LLM terstruktur dengan fallback terukur apabila API key eksternal atau layanan model mengalami gangguan.</p>
<ul>
  <li><strong>Target Latensi P95:</strong> &lt; 4 detik untuk generasi draf pendek.</li>
  <li><strong>Guardrails:</strong> Validasi output JSON menggunakan skema Zod dan pembatasan konteks proyek.</li>
  <li><strong>Pelacakan Biaya:</strong> Setiap pemanggilan mencatat input/output token serta estimasi biaya USD.</li>
</ul>`,
          fixed: false,
          fixedAt: null,
        });
      }
    }

    const sec7 = byNumber.get('7');
    if (!sec7 || sec7.content_markdown.length < 100) {
      issues.push({
        id: `iss-sec7-nfr-${Date.now()}`,
        sectionNumber: '7',
        severity: 'major',
        category: 'risk',
        title: 'Keamanan, Enkripsi & Target SLA Bab 7 Belum Terdokumentasi',
        description:
          'Bab 7 (Non-Functional Requirements) diperlukan untuk memastikan kontrol autentikasi, perlindungan CSRF/RLS, dan target ketersediaan sistem.',
        recommendation:
          'Tambahkan target SLA uptime, kontrol autentikasi cookie/RLS, serta batasan performa API.',
        suggestedContentHtml: `<h1>7. Non-Functional Requirements</h1>
<ul>
  <li><strong>Keamanan &amp; Isolasi Data:</strong> Setiap entitas proyek terikat pada <code>owner_id</code> dengan Row-Level Security (RLS) di Supabase dan verifikasi sesi bertanda tangan HMAC pada mode lokal.</li>
  <li><strong>Ketersediaan &amp; Keandalan:</strong> Target uptime &ge; 99.5% dengan auto-save editor debounced agar draf tidak hilang.</li>
  <li><strong>Performa API:</strong> P95 endpoint CRUD &lt; 300ms pada beban normal.</li>
</ul>`,
        fixed: false,
        fixedAt: null,
      });
    }

    const sec10 = byNumber.get('10');
    if (!sec10 || sec10.content_markdown.length < 80) {
      issues.push({
        id: `iss-sec10-risks-${Date.now()}`,
        sectionNumber: '10',
        severity: 'minor',
        category: 'risk',
        title: 'Matriks Risiko & Pertanyaan Terbuka Bab 10 Belum Terisi',
        description:
          'Belum ada mitigasi risiko operasional dan ketergantungan pihak ketiga pada Bab 10.',
        recommendation:
          'Dokumentasikan minimal 3 risiko utama beserta rencana mitigasinya sebelum pengembangan dimulai.',
        suggestedContentHtml: `<h1>10. Risks &amp; Open Questions</h1>
<table>
  <thead><tr><th>Risiko</th><th>Dampak</th><th>Mitigasi</th></tr></thead>
  <tbody>
    <tr><td>Ketergantungan API LLM Eksternal</td><td>Tinggi</td><td>Fallback aturan terstruktur lokal sehingga workflow tetap berjalan.</td></tr>
    <tr><td>Scope Creep Fitur Tambahan</td><td>Sedang</td><td>Penguncian cakupan V1 di Bab 2 sebelum sprint dimulai.</td></tr>
  </tbody>
</table>`,
        fixed: false,
        fixedAt: null,
      });
    }

    const filteredIssues = targetSectionNumber
      ? issues.filter((i) => i.sectionNumber === targetSectionNumber)
      : issues;
    const finalIssues = filteredIssues.length > 0 ? filteredIssues : issues.slice(0, 3);

    const populatedCount = context.sections.filter((s) => s.content_markdown.length > 60).length;
    const expectedCount = context.project.has_ai_features ? 11 : 10;
    const baseScore = Math.round((populatedCount / expectedCount) * 75 + 20);
    const penalty = finalIssues.reduce(
      (acc, cur) => acc + (cur.severity === 'critical' ? 10 : cur.severity === 'major' ? 6 : 3),
      0
    );
    const overallScore = Math.max(25, Math.min(95, baseScore - Math.min(penalty, 30)));

    const outputText = JSON.stringify({ overallScore, issues: finalIssues });
    return {
      overallScore,
      summary:
        finalIssues.length === 0
          ? `Dokumen PRD ${projectName} sudah sangat lengkap dan siap ditinjau tim engineering.`
          : `Analisis menemukan ${finalIssues.length} celah penting pada ${projectName}. Anda dapat meninjau atau menerapkan Auto-Fix secara langsung per bab.`,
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
    const userPrompt = `${formatContextForPrompt(context)}\n\n<user_message>\n${input.userMessage}\n</user_message>`;
    const llmRes = await orchestratorLLM.generateWithUsage(ORCHESTRATOR_PROMPT, userPrompt);
    const parsed = this.extractJSON(llmRes.text);

    const actualAction =
      parsed.action === 'ASK_CLARIFICATION' || parsed.action === 'GENERATE_OUTLINE'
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

    const outline = parsed.payload?.outline || this.buildDefaultOutline(context.project.has_ai_features);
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

    let systemPrompt = ORCHESTRATOR_PROMPT;
    if (sectionNumber.startsWith('4')) {
      systemPrompt = SECTION_4_PROMPT;
    } else if (sectionNumber.startsWith('6')) {
      systemPrompt = SECTION_6_PROMPT;
    }

    const userPrompt = `${formatContextForPrompt(context)}\n\n<section_to_generate>\n${sectionNumber}\n</section_to_generate>\n\n<user_instruction>\n${input.userMessage}\n</user_instruction>`;
    const llmRes = await sectionLLM.generateWithUsage(systemPrompt, userPrompt);

    let contentMarkdown = llmRes.text;
    let messageToUser = `Draf Bab ${sectionNumber} (${this.getSectionTitle(sectionNumber)}) selesai disusun.`;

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
          section_title: this.getSectionTitle(sectionNumber),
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
      input.userMessage
    );

    const response: OrchestratorResponse = {
      action: 'GENERATE_SECTION',
      status: 'success',
      message_to_user: `Draf Bab ${sectionNumber} (${title}) untuk ${projectName} siap ditinjau. Klik "Masukkan ke Dokumen" untuk menerapkannya ke editor.`,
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

  private buildContextualFallbackSection(
    sectionNumber: string,
    title: string,
    projectName: string,
    projectDesc: string,
    domain: string,
    userInstruction: string
  ): string {
    if (sectionNumber === '4') {
      return `# ${sectionNumber}. ${title}\n\n## Konteks Produk\n${projectName} (${domain}) — ${projectDesc}\n\n## Skenario Penerimaan (BDD)\n- **Given** pengguna masuk ke workspace ${projectName} dengan hak akses valid\n- **When** pengguna menjalankan instruksi: *${userInstruction}*\n- **Then** sistem memproses data secara atomik, memperbarui status UI secara real-time, dan mencatat riwayat perubahan.\n\n## Aturan Validasi\n- Semua payload input divalidasi dengan skema ketat sebelum disimpan.\n- Akses lintas akun pengguna ditolak pada level otorisasi.`;
    }

    if (sectionNumber === '6') {
      return `# ${sectionNumber}. ${title}\n\n## Arsitektur AI pada ${projectName}\n- **Orkestrator Multi-Provider:** Mendukung Gemini, Anthropic, dan OpenAI dengan fallback terstruktur.\n- **Target Performa:** Latensi P95 di bawah 4 detik untuk generasi draf per bab.\n- **Telemetry:** Mencatat input token, output token, dan biaya per permintaan.`;
    }

    return `# ${sectionNumber}. ${title}\n\n## Ringkasan Kontekstual (${projectName})\n${projectDesc}\n\n## Poin Spesifikasi Utama\n- Disusun selaras dengan domain **${domain}** serta arahan terbaru: *${userInstruction}*.\n- Mendefinisikan perilaku sistem yang dapat diuji langsung oleh tim engineering dan QA.\n- Mengutamakan konsistensi antar bab serta kesiapan produksi sejak rilis V1.`;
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
        previewStore.updateProjectOutline(context.project.id, outline);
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
    userId?: string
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
            summary: `Draf AI Bab ${sectionNumber}`,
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
    parts[parts.length - 1] = Math.min(11, lastNum + 1).toString();
    return parts.join('.');
  }

  private getSectionTitle(sectionNumber: string): string {
    return SECTION_TITLES[sectionNumber] || `Section ${sectionNumber}`;
  }

  private extractJSON(text: string): ParsedLLMJson {
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return { payload: { content_markdown: text } };
    }
    try {
      return JSON.parse(jsonMatch[0]) as ParsedLLMJson;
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
    const pattern1 =
      /(?:\n\s*(?:---|___|\*\*\*)\s*)?\n\s*(?:\*\*|### )?(?:Langkah Selanjutnya|Next Steps?|Sebagai langkah selanjutnya|Langkah berikutnya)(?:\*\*|:)?[\s\S]*$/i;
    const pattern2 =
      /(?:\n\s*(?:---|___|\*\*\*)\s*)?\n\s*[^\n]*(?:telah selesai|sudah selesai|berhasil dibuat)[^\n]*(?:Apakah kita|Shall we|Lanjut|Lanjutkan)[\s\S]*$/i;
    return content.replace(pattern1, '').replace(pattern2, '').trim();
  }
}
