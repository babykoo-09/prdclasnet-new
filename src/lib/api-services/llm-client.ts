import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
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
  google: 'gemini-2.5-flash',
  anthropic: 'claude-3-7-sonnet-20250219',
  openai: 'gpt-4o-mini',
};

function hasProviderKey(provider: LLMProvider): boolean {
  if (provider === 'google') {
    const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY || '';
    return Boolean(key.trim() && key !== 'MY_GEMINI_API_KEY');
  }
  if (provider === 'anthropic') {
    return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  }
  return Boolean(process.env.OPENAI_API_KEY?.trim());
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
      const useCustomModel =
        candidate === preferredProvider && (preferred?.model || envModel);
      return {
        provider: candidate,
        model: useCustomModel || DEFAULT_MODEL_BY_PROVIDER[candidate],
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

function buildModelInstance(provider: LLMProvider, model: string): LanguageModel {
  if (provider === 'anthropic') {
    const anthropic = createAnthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
      baseURL: process.env.ANTHROPIC_BASE_URL || undefined,
    });
    return anthropic(model);
  }

  if (provider === 'openai') {
    const openai = createOpenAI({
      apiKey: process.env.OPENAI_API_KEY,
      baseURL: process.env.OPENAI_BASE_URL || undefined,
    });
    return openai(model);
  }

  const google = createGoogleGenerativeAI({
    apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY,
  });
  return google(model);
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

    const modelInstance = buildModelInstance(resolved.provider, resolved.model);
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
