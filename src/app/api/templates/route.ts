import { NextResponse } from "next/server";
import { generateText, fallbackSeedScript } from "@/lib/ai";
import { stringifyJson } from "@/lib/json";
import { buildKnowledgeBaseContext, normalizeKnowledgeBaseFiles } from "@/lib/knowledge-base";
import { normalizePersonalityConfig } from "@/lib/personality";
import { prisma } from "@/lib/prisma";
import { buildSeedScriptPrompt } from "@/lib/prompts";
import { validateExtractionFields } from "@/lib/schema";
import { templateInputSchema } from "@/lib/validation";

export async function GET() {
  const templates = await prisma.interviewTemplate.findMany({
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      name: true,
      topic: true,
      seedScript: true,
      updatedAt: true
    }
  });

  return NextResponse.json({ templates });
}

export async function POST(request: Request) {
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

  const template = await prisma.interviewTemplate.create({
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

  return NextResponse.json({ template }, { status: 201 });
}
