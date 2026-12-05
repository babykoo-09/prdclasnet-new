import { z } from 'zod';

export const OrchestrateActionSchema = z.enum([
  'ASK_CLARIFICATION',
  'GENERATE_OUTLINE',
  'GENERATE_SECTION',
  'CRITIQUE_AND_REFINE',
]);

export const OrchestrateInputSchema = z.object({
  projectId: z.string().trim().min(1).max(120),
  userMessage: z.string().trim().min(1).max(5000),
  action: OrchestrateActionSchema.optional(),
  sectionNumber: z.string().trim().max(20).optional(),
  answers: z.record(z.string(), z.string()).optional(),
  conversationId: z.string().trim().min(1).max(120).optional(),
});

export type OrchestrateInput = z.infer<typeof OrchestrateInputSchema>;

export const ClarificationQuestionSchema = z.object({
  id: z.string(),
  question: z.string(),
  type: z.enum(['multiple_choice', 'short_text']),
  options: z.array(z.string()).nullable(),
});

export const OutlineItemSchema = z.object({
  section: z.string(),
  title: z.string(),
  subsections: z.array(z.string()),
});

export const CritiqueIssueSchema = z.object({
  id: z.string(),
  sectionNumber: z.string(),
  severity: z.enum(['critical', 'major', 'minor']),
  category: z.enum(['completeness', 'consistency', 'testability', 'risk', 'clarity']),
  title: z.string(),
  description: z.string(),
  recommendation: z.string(),
  suggestedContentHtml: z.string().optional(),
  fixed: z.boolean(),
  fixedAt: z.string().nullable().optional(),
});

export const OrchestratorResponseSchema = z.object({
  action: OrchestrateActionSchema,
  status: z.enum(['success', 'needs_more_info']),
  message_to_user: z.string(),
  meta: z
    .object({
      provider: z.string(),
      model: z.string(),
      mode: z.enum(['llm', 'fallback']),
      inputTokens: z.number(),
      outputTokens: z.number(),
    })
    .optional(),
  payload: z.object({
    questions: z.array(ClarificationQuestionSchema).optional(),
    outline: z.array(OutlineItemSchema).optional(),
    section_number: z.string().optional(),
    section_title: z.string().optional(),
    content_markdown: z.string().optional(),
    critique_id: z.string().optional(),
    overall_score: z.number().optional(),
    issues: z.array(CritiqueIssueSchema).optional(),
  }),
});

export type OrchestratorResponse = z.infer<typeof OrchestratorResponseSchema>;
