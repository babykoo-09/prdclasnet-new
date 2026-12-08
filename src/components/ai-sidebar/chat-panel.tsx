'use client';

import { useState, useRef, useEffect } from 'react';
import { useEditorStore } from '@/lib/stores/editor-store';
import { useOrchestrator } from '@/lib/queries/useOrchestrator';
import { useMessages } from '@/lib/queries/useMessages';
import { useProject } from '@/lib/queries/useProject';
import type { MessageRecord, OrchestratorPayload } from '@/lib/api';
import { QuestionForm } from './question-form';
import { OutlineViewer } from './outline-viewer';
import { SectionPreview } from './section-preview';
import { CritiquePanel } from './critique-panel';
import { ChatInput } from './chat-input';
import { MessageBubble } from './message-bubble';
import { Bot, Loader2, ArrowUpRight, ShieldCheck } from 'lucide-react';

interface ChatPanelProps {
  projectId: string;
}

const STARTER_PROMPTS = [
  'Bantu susun outline PRD untuk produk ini mulai dari klarifikasi kebutuhan.',
  'Buatkan draf Bab 1 (Executive Summary) berdasarkan deskripsi proyek.',
  'Susun skenario Functional Requirements dalam format BDD (Given-When-Then).',
];

export function ChatPanel({ projectId }: ChatPanelProps) {
  const [sidebarTab, setSidebarTab] = useState<'chat' | 'critique'>('chat');
  const { sendMessage, isLoading } = useOrchestrator(projectId);
  const { data: messages = [], isLoading: isLoadingMessages } = useMessages(projectId);
  const { data: project } = useProject(projectId);
  const { isAiGenerating, streamingContent, streamingPayload, currentAction } = useEditorStore();

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (sidebarTab === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isAiGenerating, streamingPayload, sidebarTab]);

  const handleSend = async (message: string) => {
    await sendMessage({
      projectId,
      userMessage: message,
    });
  };

  const handleApproveOutline = async () => {
    await sendMessage({
      projectId,
      userMessage: 'Outline disetujui. Silakan buat bab pertama (Bab 1).',
      action: 'GENERATE_SECTION',
      sectionNumber: '1',
    });
  };

  const handleAnswerSubmit = async (answers: Record<string, string>) => {
    const formattedMessage = Object.entries(answers)
      .map(([key, val]) => `[JAWABAN ${key}]: ${val}`)
      .join('\n');

    await sendMessage({
      projectId,
      userMessage: `Saya telah menjawab pertanyaan klarifikasi:\n${formattedMessage}`,
      answers,
      action: 'GENERATE_OUTLINE',
    });
  };

  const handleGenerateNext = async (currentSection: string) => {
    let nextSec = parseInt(currentSection, 10) + 1;
    if (Number.isNaN(nextSec)) return;
    if (nextSec === 6 && project && !project.has_ai_features) {
      nextSec = 7;
    }
    if (nextSec > 11) return;

    await sendMessage({
      projectId,
      userMessage: `Susun draf Bab ${nextSec} secara lengkap sesuai standar PRD profesional berdasarkan konteks produk dan konsisten dengan bab-bab sebelumnya.`,
      action: 'GENERATE_SECTION',
      sectionNumber: nextSec.toString(),
    });
  };

  return (
    <div className="flex flex-col h-full bg-papaya_whip-700">
      {/* Header + Mode Switcher */}
      <div className="px-4 py-3 border-b-2 border-deep_space_blue bg-papaya_whip-600 space-y-2.5">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-none border-2 border-deep_space_blue bg-deep_space_blue text-papaya_whip-900 shrink-0">
            <Bot className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-deep_space_blue truncate">
              Asisten Penyusun PRD
            </h3>
            <p className="text-xs text-steel_blue-200 truncate">
              Kolaborasi draf per bab, audit &amp; tulis ulang
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setSidebarTab('chat')}
            className={`inline-flex items-center justify-center gap-1.5 border-2 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.06em] cursor-pointer transition-colors ${
              sidebarTab === 'chat'
                ? 'border-deep_space_blue bg-deep_space_blue text-papaya_whip-900'
                : 'border-steel_blue-700 bg-papaya_whip-900 text-deep_space_blue hover:border-deep_space_blue'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            Chat AI
          </button>
          <button
            type="button"
            onClick={() => setSidebarTab('critique')}
            className={`inline-flex items-center justify-center gap-1.5 border-2 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.06em] cursor-pointer transition-colors ${
              sidebarTab === 'critique'
                ? 'border-brick_red bg-brick_red text-papaya_whip-900'
                : 'border-steel_blue-700 bg-papaya_whip-900 text-deep_space_blue hover:border-deep_space_blue'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Audit &amp; Tulis Ulang
          </button>
        </div>
      </div>

      {sidebarTab === 'critique' ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <CritiquePanel projectId={projectId} />
        </div>
      ) : (
        <>
          {/* Messages List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {isLoadingMessages && messages.length === 0 ? (
              <div className="space-y-3">
                <div className="h-10 rounded-none border-2 border-steel_blue-800 bg-steel_blue-900 animate-pulse w-2/3" />
                <div className="h-14 rounded-none border-2 border-steel_blue-800 bg-steel_blue-900 animate-pulse w-5/6" />
              </div>
            ) : (
              messages.map((msg: MessageRecord) => (
                <div key={msg.id} className="space-y-2">
                  <MessageBubble message={msg} />

                  {msg.role === 'assistant' && msg.action_type && msg.payload && (
                    <ActionCard
                      action={msg.action_type}
                      payload={msg.payload}
                      projectId={projectId}
                      onApproveOutline={handleApproveOutline}
                      onSubmitAnswers={handleAnswerSubmit}
                      onGenerateNext={handleGenerateNext}
                      onOpenCritique={() => setSidebarTab('critique')}
                    />
                  )}
                </div>
              ))
            )}

            {/* Active Generating State */}
            {isAiGenerating && currentAction && (
              <div className="rounded-none bg-papaya_whip-900 p-4 border-2 border-deep_space_blue border-t-4 border-t-brick_red">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-brick_red" />
                  Sedang {getActionLabel(currentAction)}...
                </div>
                {streamingContent && (
                  <div className="mt-2.5 rounded-none text-xs text-steel_blue-200 font-mono bg-papaya_whip-700 p-2.5 border-2 border-steel_blue-800">
                    {streamingContent}
                  </div>
                )}
              </div>
            )}

            {/* Empty State with Clickable Starter Prompts */}
            {messages.length === 0 && !isAiGenerating && (
              <div className="rounded-none bg-papaya_whip-900 border-2 border-deep_space_blue border-t-4 border-t-brick_red p-5 space-y-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red mb-1">
                    Mulai Kolaborasi
                  </p>
                  <p className="font-display text-lg leading-[1.2] tracking-[-0.01em] text-deep_space_blue">
                    Susun PRD Terstruktur
                  </p>
                  <p className="mt-1.5 text-xs text-steel_blue-200 leading-[1.6]">
                    Deskripsikan ide produk Anda di bawah, atau pilih salah satu instruksi cepat berikut:
                  </p>
                </div>
                <div className="space-y-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={isLoading}
                      onClick={() => handleSend(prompt)}
                      className="w-full text-left flex items-start justify-between gap-2 rounded-none border-2 border-steel_blue-800 bg-papaya_whip-700 px-3 py-2.5 text-xs text-deep_space_blue font-medium hover:border-deep_space_blue hover:bg-papaya_whip transition-colors cursor-pointer disabled:opacity-35"
                    >
                      <span className="leading-[1.6]">{prompt}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 text-brick_red shrink-0 mt-0.5" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Form */}
          <div className="p-3 bg-papaya_whip-600 border-t-2 border-deep_space_blue">
            <ChatInput onSend={handleSend} disabled={isLoading || isAiGenerating} />
          </div>
        </>
      )}
    </div>
  );
}

function getActionLabel(action: string) {
  switch (action) {
    case 'ASK_CLARIFICATION': return 'menganalisis konteks ide';
    case 'GENERATE_OUTLINE': return 'menyusun outline 11 bab';
    case 'GENERATE_SECTION': return 'menulis draf bab dokumen';
    case 'CRITIQUE_AND_REFINE': return 'meninjau kualitas spesifikasi';
    default: return 'memproses permintaan';
  }
}

interface ActionCardProps {
  action: string;
  payload: OrchestratorPayload;
  projectId: string;
  onApproveOutline: () => void;
  onSubmitAnswers: (answers: Record<string, string>) => void;
  onGenerateNext: (currentSec: string) => void;
  onOpenCritique: () => void;
}

function ActionCard({
  action,
  payload,
  projectId,
  onApproveOutline,
  onSubmitAnswers,
  onGenerateNext,
  onOpenCritique,
}: ActionCardProps) {
  switch (action) {
    case 'ASK_CLARIFICATION':
      return payload?.questions && payload.questions.length > 0 ? (
        <QuestionForm
          questions={payload.questions}
          projectId={projectId}
          onSubmitAnswers={onSubmitAnswers}
        />
      ) : null;
    case 'GENERATE_OUTLINE':
      return payload?.outline && payload.outline.length > 0 ? (
        <OutlineViewer
          outline={payload.outline}
          projectId={projectId}
          onApprove={onApproveOutline}
        />
      ) : null;
    case 'GENERATE_SECTION':
      return payload?.content_markdown ? (
        <SectionPreview
          sectionNumber={payload.section_number || '1'}
          title={payload.section_title || 'Bab Baru'}
          content={payload.content_markdown}
          projectId={projectId}
          onGenerateNext={onGenerateNext}
        />
      ) : null;
    case 'CRITIQUE_AND_REFINE':
      return (
        <div className="border-2 border-deep_space_blue bg-papaya_whip-900 p-3 space-y-2 mt-2">
          <p className="text-xs font-bold uppercase tracking-[0.06em] text-brick_red">
            Skor Audit: {payload.overall_score ?? '-'} / 100
          </p>
          <button
            type="button"
            onClick={onOpenCritique}
            className="w-full border-2 border-deep_space_blue bg-deep_space_blue px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:bg-brick_red hover:border-brick_red transition-colors cursor-pointer"
          >
            Buka Panel Audit &amp; Tulis Ulang
          </button>
        </div>
      );
    default:
      return null;
  }
}
