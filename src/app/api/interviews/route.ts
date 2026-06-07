import { NextResponse } from "next/server";
import { extractUsableOpening, fallbackExtraction, fallbackInterviewerReply, generateText } from "@/lib/ai";
import { parseJson, stringifyJson } from "@/lib/json";
import { buildKnowledgeBaseContext, normalizeKnowledgeBaseFiles } from "@/lib/knowledge-base";
import { normalizePersonalityConfig } from "@/lib/personality";
import { prisma } from "@/lib/prisma";
import { buildInterviewerPrompt } from "@/lib/prompts";
import { newTurn } from "@/lib/session";
import { generateSuggestedPills } from "@/lib/suggestions";
import type { ExtractionField } from "@/lib/types";

export async function GET() {
  const sessions = await prisma.interviewSession.findMany({
    orderBy: { updatedAt: "desc" },
    include: { template: { select: { name: true, topic: true } } }
  });

  return NextResponse.json({ sessions });
}

export async function POST(request: Request) {
  const { templateId } = (await request.json()) as { templateId?: string };

  if (!templateId) {
    return NextResponse.json({ error: "templateId is required" }, { status: 400 });
  }

  const template = await prisma.interviewTemplate.findUnique({ where: { id: templateId } });
  if (!template) {
    return NextResponse.json({ error: "Template not found" }, { status: 404 });
  }

  const fields = parseJson<ExtractionField[]>(template.extractionFields, []);
  const requiredQuestions = parseJson<string[]>(template.requiredQuestions, []);
  const interestAreas = parseJson<string[]>(template.interestAreas, []);
  const knowledgeBaseFiles = normalizeKnowledgeBaseFiles(parseJson<unknown>(template.knowledgeBaseFiles, []));
  const knowledgeBase = buildKnowledgeBaseContext(template.knowledgeBase, knowledgeBaseFiles);
  const personalityConfig = normalizePersonalityConfig(parseJson(template.personalityConfig, null));
  const extraction = fallbackExtraction(fields, []);
  const fallbackOpening = extractUsableOpening(template.seedScript) ?? fallbackInterviewerReply(fields, extraction);
  const opening = await generateText(
    buildInterviewerPrompt({
      topic: template.topic,
      knowledgeBase,
      extractionFields: fields,
      requiredQuestions,
      interestAreas,
      identityPrompt: template.identityPrompt,
      personalityConfig,
      seedScript: template.seedScript,
      extractionSnapshot: stringifyJson(extraction)
    }) + "\n\nThis is the first turn of the interview. Write the opening interviewer message and include one clear first question.",
    fallbackOpening,
    template.model
  );
  const transcript = [newTurn("assistant", opening)];

  const session = await prisma.interviewSession.create({
    data: {
      templateId,
      transcript: stringifyJson(transcript),
      extractedDraft: stringifyJson(extraction),
      missingFields: stringifyJson(extraction.missingFields)
    }
  });

  const suggestedPills = await generateSuggestedPills({
    topic: template.topic,
    knowledgeBase,
    assistantQuestion: opening,
    transcript,
    extraction,
    model: template.model
  });

  return NextResponse.json({ session, transcript, extraction, suggestedPills }, { status: 201 });
}
