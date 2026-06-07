import { NextResponse } from "next/server";
import { generateText, fallbackSeedScript } from "@/lib/ai";
import { stringifyJson } from "@/lib/json";
import { buildKnowledgeBaseContext, normalizeKnowledgeBaseFiles } from "@/lib/knowledge-base";
import { normalizePersonalityConfig } from "@/lib/personality";
import { prisma } from "@/lib/prisma";
import { buildSeedScriptPrompt } from "@/lib/prompts";
import { validateExtractionFields } from "@/lib/schema";
import { templateInputSchema } from "@/lib/validation";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const template = await prisma.interviewTemplate.findUnique({ where: { id } });

  if (!template) {
    return NextResponse.json({ error: "Template not found" }, { status: 404 });
  }

  return NextResponse.json({ template });
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json();
  const input = templateInputSchema.parse(body);
  const fieldErrors = validateExtractionFields(input.extractionFields);

  if (fieldErrors.length) {
    return NextResponse.json({ errors: fieldErrors }, { status: 400 });
  }

  const fallback = fallbackSeedScript(input.topic, input.extractionFields, input.requiredQuestions, input.interestAreas);
  const personalityConfig = normalizePersonalityConfig(input.personalityConfig);
  const knowledgeBaseFiles = normalizeKnowledgeBaseFiles(input.knowledgeBaseFiles);
  const knowledgeBase = buildKnowledgeBaseContext(input.knowledgeBase, knowledgeBaseFiles);
  const seedScript = input.seedScript?.trim() || (await generateText(buildSeedScriptPrompt({ ...input, knowledgeBase, personalityConfig }), fallback, input.model));

  const template = await prisma.interviewTemplate.update({
    where: { id },
    data: {
      name: input.name,
      topic: input.topic,
      knowledgeBase: input.knowledgeBase,
      knowledgeBaseFiles: stringifyJson(knowledgeBaseFiles),
      extractionFields: stringifyJson(input.extractionFields),
      requiredQuestions: stringifyJson(input.requiredQuestions),
      interestAreas: stringifyJson(input.interestAreas),
      identityPrompt: input.identityPrompt || "",
      personalityConfig: stringifyJson(personalityConfig),
      seedScript,
      model: input.model || process.env.OPENAI_MODEL || "gpt-5.1"
    }
  });

  return NextResponse.json({ template });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const template = await prisma.interviewTemplate.findUnique({
    where: { id },
    include: { _count: { select: { sessions: true } } }
  });

  if (!template) {
    return NextResponse.json({ error: "Template not found" }, { status: 404 });
  }

  const body = await request.json().catch(() => ({}));
  if ((body as { confirmName?: string }).confirmName !== template.name) {
    return NextResponse.json({ error: "Template deletion requires confirmName to match the template name" }, { status: 400 });
  }

  await prisma.interviewTemplate.delete({ where: { id } });

  return NextResponse.json({ ok: true, deletedSessions: template._count.sessions });
}
