import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { mutateLocalDb, readLocalDb } from '@/lib/persistence/local-db';

export interface GenerationInput {
  projectId: string;
  prdId?: string;
  sectionId?: string;
  provider: string;
  model: string;
  promptType: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  status: 'success' | 'error' | 'timeout';
  errorMessage?: string;
}

const COST_PER_1K_TOKENS: Record<string, { input: number; output: number }> = {
  'gemini-4-hydrogen': { input: 0.00015, output: 0.0006 },
  'gemini-3.5-flash-lite': { input: 0.0001, output: 0.0004 },
  'gemini-3.1-flash-lite': { input: 0.0001, output: 0.0004 },
  'gemini-2.5-flash': { input: 0.00015, output: 0.0006 },
  'gemini-2.5-pro': { input: 0.00125, output: 0.005 },
  'claude-3-7-sonnet-20250219': { input: 0.003, output: 0.015 },
  'claude-3-5-sonnet-20241022': { input: 0.003, output: 0.015 },
  'gpt-4o': { input: 0.0025, output: 0.01 },
  'gpt-4o-mini': { input: 0.00015, output: 0.0006 },
  'clasnet-prd-rule-engine-v1': { input: 0, output: 0 },
};

export function calculateCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number
): number {
  const rates = COST_PER_1K_TOKENS[model] || { input: 0, output: 0 };
  return (inputTokens / 1000) * rates.input + (outputTokens / 1000) * rates.output;
}

export async function trackAIGeneration(input: GenerationInput): Promise<void> {
  const costUsd = calculateCostUsd(input.model, input.inputTokens, input.outputTokens);

  if (!isSupabaseConfigured) {
    try {
      mutateLocalDb((db) => {
        db.aiGenerations.unshift({
          id: `gen-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          project_id: input.projectId,
          prd_id: input.prdId,
          provider: input.provider,
          model: input.model,
          prompt_type: input.promptType,
          input_tokens: input.inputTokens,
          output_tokens: input.outputTokens,
          cost_usd: costUsd,
          latency_ms: input.latencyMs,
          status: input.status,
          error_message: input.errorMessage,
          created_at: new Date().toISOString(),
        });
        db.aiGenerations = db.aiGenerations.slice(0, 500);
      });
    } catch (err) {
      console.error('Failed to track local AI generation:', err);
    }
    return;
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.from('ai_generations').insert({
      project_id: input.projectId,
      prd_id: input.prdId,
      provider: input.provider,
      model: input.model,
      prompt_type: input.promptType,
      input_tokens: input.inputTokens,
      output_tokens: input.outputTokens,
      cost_usd: costUsd,
      latency_ms: input.latencyMs,
      status: input.status,
      error_message: input.errorMessage,
    });

    if (error) {
      console.error('Failed to track AI generation:', error);
    }
  } catch (err) {
    console.error('Failed to track AI generation:', err);
  }
}

export async function getProjectCost(projectId: string): Promise<number> {
  if (!isSupabaseConfigured) {
    const db = readLocalDb();
    return db.aiGenerations
      .filter((g) => g.project_id === projectId && g.status === 'success')
      .reduce((sum, g) => sum + (g.cost_usd || 0), 0);
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('ai_generations')
      .select('cost_usd')
      .eq('project_id', projectId)
      .eq('status', 'success');

    if (error) {
      console.error('Failed to get project cost:', error);
      return 0;
    }

    return (data || []).reduce(
      (sum: number, gen: { cost_usd?: string | number | null }) =>
        sum + (parseFloat(String(gen.cost_usd ?? 0)) || 0),
      0
    );
  } catch (err) {
    console.error('Failed to get project cost:', err);
    return 0;
  }
}
