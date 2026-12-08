import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { GoogleGenAI } from '@google/genai';
import { generateText, type LanguageModel } from 'ai';

export type LLMProvider = 'anthropic' | 'openai' | 'google';

export interface LLMConfig {
  provider: LLMProvider;
  model: string;
  temperature?: number;
  maxTokens?: number;
}

export interface LLMGenerationResult {
  text: string;
  provider: LLMProvider;
  model: string;
  inputTokens: number;
  outputTokens: number;
  usageSource: 'provider' | 'estimated';
}

const DEFAULT_MODEL_BY_PROVIDER: Record<LLMProvider, string> = {
  google: 'gemini-4-hydrogen',
  anthropic: 'claude-3-7-sonnet-20250219',
  openai: 'gpt-4o-mini',
};

const DEPRECATED_GOOGLE_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-2.5-flash',
]);

function getGoogleApiKey(): string {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || '';
  if (!key.trim() || key === 'MY_GEMINI_API_KEY') {
    return '';
  }
  return key.trim();
}

function hasProviderKey(provider: LLMProvider): boolean {
  if (provider === 'google') {
    return Boolean(getGoogleApiKey());
  }
  if (provider === 'anthropic') {
    return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  }
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

function normalizeGoogleModel(model: string): string {
  const trimmed = model.trim();
  if (!trimmed || DEPRECATED_GOOGLE_MODELS.has(trimmed)) {
    return DEFAULT_MODEL_BY_PROVIDER.google;
  }
  return trimmed;
}

export function resolveActiveProviderConfig(preferred?: Partial<LLMConfig>): LLMConfig | null {
  const envProviderRaw = process.env.DEFAULT_LLM_PROVIDER?.trim().toLowerCase();
  const preferredProvider: LLMProvider | undefined =
    preferred?.provider ||
    (envProviderRaw === 'google' || envProviderRaw === 'anthropic' || envProviderRaw === 'openai'
      ? envProviderRaw
      : undefined);

  const candidates: LLMProvider[] = preferredProvider
    ? [preferredProvider, 'google', 'anthropic', 'openai']
    : ['google', 'anthropic', 'openai'];

  const seen = new Set<LLMProvider>();
  for (const candidate of candidates) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    if (hasProviderKey(candidate)) {
      const envModel = process.env.DEFAULT_LLM_MODEL?.trim();
      const chosenModel =
        (candidate === preferredProvider && (preferred?.model || envModel)) ||
        DEFAULT_MODEL_BY_PROVIDER[candidate];
      return {
        provider: candidate,
        model: candidate === 'google' ? normalizeGoogleModel(chosenModel) : chosenModel,
        temperature: preferred?.temperature ?? 0.3,
        maxTokens: preferred?.maxTokens ?? 4096,
      };
    }
  }

  return null;
}

export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

function buildVercelModelInstance(provider: 'anthropic' | 'openai', model: string): LanguageModel {
  if (provider === 'anthropic') {
    const anthropic = createAnthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
      baseURL: process.env.ANTHROPIC_BASE_URL || undefined,
    });
    return anthropic(model);
  }

  const openai = createOpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL || undefined,
  });
  return openai(model);
}

function isRetryableStatusError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT')
  );
}

export function isFallbackEligibleLLMError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.startsWith('API_KEY_MISSING') ||
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('quota') ||
    msg.includes('rate limit') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNRESET') ||
    msg.includes('LLM_TIMEOUT') ||
    msg.includes('fetch failed')
  );
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`LLM_TIMEOUT: ${label}`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class LLMClient {
  private config: Partial<LLMConfig>;

  constructor(config: Partial<LLMConfig> = {}) {
    this.config = config;
  }

  getResolvedMetadata(): { provider: string; model: string; hasApiKey: boolean } {
    const resolved = resolveActiveProviderConfig(this.config);
    if (!resolved) {
      return {
        provider: 'local-fallback',
        model: 'clasnet-prd-rule-engine-v1',
        hasApiKey: false,
      };
    }
    return {
      provider: resolved.provider,
      model: resolved.model,
      hasApiKey: true,
    };
  }

  async generateWithUsage(
    systemPrompt: string,
    userMessage: string
  ): Promise<LLMGenerationResult> {
    const resolved = resolveActiveProviderConfig(this.config);
    if (!resolved) {
      throw new Error('API_KEY_MISSING:none');
    }

    if (resolved.provider === 'google') {
      const apiKey = getGoogleApiKey();
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const isGemini4 = resolved.model.startsWith('gemini-4-');
      let lastError: unknown;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await withTimeout(
            ai.models.generateContent({
              model: resolved.model,
              contents: userMessage,
              config: {
                systemInstruction: systemPrompt,
                ...(isGemini4 ? {} : { temperature: resolved.temperature }),
              },
            }),
            18000,
            'Gemini request exceeded 18s'
          );

          const fullText = response.text?.trim() || '';
          if (!fullText) {
            throw new Error('LLM_EMPTY_RESPONSE: Model Gemini mengembalikan respons kosong.');
          }

          const promptTokens = response.usageMetadata?.promptTokenCount;
          const outputTokens = response.usageMetadata?.candidatesTokenCount;
          const hasCounts =
            typeof promptTokens === 'number' &&
            promptTokens > 0 &&
            typeof outputTokens === 'number' &&
            outputTokens > 0;

          return {
            text: fullText,
            provider: 'google',
            model: resolved.model,
            inputTokens: hasCounts
              ? promptTokens
              : estimateTokenCount(`${systemPrompt}\n${userMessage}`),
            outputTokens: hasCounts ? outputTokens : estimateTokenCount(fullText),
            usageSource: hasCounts ? 'provider' : 'estimated',
          };
        } catch (err: unknown) {
          lastError = err;
          if (attempt === 0 && isRetryableStatusError(err)) {
            await sleep(300);
            continue;
          }
          throw err;
        }
      }

      throw lastError instanceof Error ? lastError : new Error('Gemini API request failed');
    }

    const modelInstance = buildVercelModelInstance(resolved.provider, resolved.model);
    const result = await generateText({
      model: modelInstance,
      system: systemPrompt,
      messages: [
        {
          role: 'user',
          content: userMessage,
        },
      ],
      temperature: resolved.temperature,
      maxOutputTokens: resolved.maxTokens,
    });

    const fullText = result.text?.trim() || '';
    if (!fullText) {
      throw new Error('LLM_EMPTY_RESPONSE: Model AI mengembalikan respons kosong.');
    }

    const rawUsage = result.usage as
      | { inputTokens?: number; outputTokens?: number; promptTokens?: number; completionTokens?: number }
      | undefined;

    const providerInput = rawUsage?.inputTokens ?? rawUsage?.promptTokens;
    const providerOutput = rawUsage?.outputTokens ?? rawUsage?.completionTokens;

    const hasProviderCounts =
      typeof providerInput === 'number' &&
      providerInput > 0 &&
      typeof providerOutput === 'number' &&
      providerOutput > 0;

    return {
      text: fullText,
      provider: resolved.provider,
      model: resolved.model,
      inputTokens: hasProviderCounts
        ? providerInput
        : estimateTokenCount(`${systemPrompt}\n${userMessage}`),
      outputTokens: hasProviderCounts ? providerOutput : estimateTokenCount(fullText),
      usageSource: hasProviderCounts ? 'provider' : 'estimated',
    };
  }

  async generateText(systemPrompt: string, userMessage: string): Promise<string> {
    const res = await this.generateWithUsage(systemPrompt, userMessage);
    return res.text;
  }
}

export const orchestratorLLM = new LLMClient({
  temperature: 0.3,
  maxTokens: 4096,
});

export const sectionLLM = new LLMClient({
  temperature: 0.2,
  maxTokens: 8192,
});
