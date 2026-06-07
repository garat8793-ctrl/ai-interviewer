import { z } from "zod";

const fieldIdSchema = z
  .string()
  .trim()
  .min(1)
  .regex(/^[a-zA-Z][a-zA-Z0-9_]*$/, "Use letters, numbers, and underscores; start with a letter.");

export const extractionFieldSchema = z.object({
  id: fieldIdSchema,
  label: z.string().trim().min(1),
  description: z.string().trim().min(1),
  required: z.boolean().default(false)
});

const sliderSchema = z.coerce.number().min(0).max(100);

export const personalityConfigSchema = z.object({
  conversational: sliderSchema,
  friendly: sliderSchema,
  curiosityDepth: sliderSchema,
  guidanceAdvisory: sliderSchema,
  paceReflective: sliderSchema,
  governanceAssurance: sliderSchema,
  confidenceCautious: sliderSchema
});

export const knowledgeBaseFileSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  type: z.string().trim().min(1).default("text/plain"),
  size: z.coerce.number().nonnegative(),
  content: z.string().trim().min(1),
  uploadedAt: z.string().trim().min(1)
});

export const templateInputSchema = z
  .object({
    name: z.string().trim().min(1),
    topic: z.string().trim().min(1),
    knowledgeBase: z.string().trim().default(""),
    knowledgeBaseFiles: z.array(knowledgeBaseFileSchema).default([]),
    extractionFields: z.array(extractionFieldSchema).min(1),
    requiredQuestions: z.array(z.string().trim().min(1)).default([]),
    interestAreas: z.array(z.string().trim().min(1)).default([]),
    identityPrompt: z.string().trim().optional(),
    personalityConfig: personalityConfigSchema.optional(),
    seedScript: z.string().trim().optional(),
    model: z.string().trim().optional()
  })
  .superRefine((input, context) => {
    if (!input.knowledgeBase && input.knowledgeBaseFiles.length === 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["knowledgeBase"],
        message: "Add pasted knowledge base text or at least one knowledge base file."
      });
    }
  });

export const messageInputSchema = z.object({
  message: z.string().trim().default(""),
  selectedPills: z.array(z.string().trim().min(1)).default([])
});

export const reviewInputSchema = z.object({
  extraction: z.unknown(),
  summary: z.string().trim()
});
