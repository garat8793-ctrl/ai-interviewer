import { NextResponse } from "next/server";
import { generateExtraction, generateText } from "@/lib/ai";
import { stringifyJson } from "@/lib/json";
import { buildKnowledgeBaseContext } from "@/lib/knowledge-base";
import { buildExtractionPrompt, buildSummaryPrompt } from "@/lib/prompts";
import { getSessionBundle, updateSessionState } from "@/lib/session";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const bundle = await getSessionBundle(id);

  if (!bundle) {
    return NextResponse.json({ error: "Interview not found" }, { status: 404 });
  }

  const knowledgeBase = buildKnowledgeBaseContext(bundle.template.knowledgeBase, bundle.knowledgeBaseFiles);

  const extraction = await generateExtraction(
    buildExtractionPrompt({
      topic: bundle.template.topic,
      knowledgeBase,
      extractionFields: bundle.fields,
      requiredQuestions: bundle.requiredQuestions,
      interestAreas: bundle.interestAreas,
      transcript: bundle.transcript,
      previousExtractionSnapshot: stringifyJson(bundle.extraction)
    }),
    bundle.fields,
    bundle.transcript,
    bundle.template.model,
    bundle.extraction
  );

  const fallbackSummary = `Interview on ${bundle.template.topic}. Review the structured extraction before handoff. Missing required fields: ${
    extraction.missingFields.join(", ") || "none"
  }.`;
  const summary = await generateText(
    buildSummaryPrompt({
      topic: bundle.template.topic,
      transcript: bundle.transcript,
      extraction: stringifyJson(extraction)
    }),
    fallbackSummary,
    bundle.template.model
  );

  await updateSessionState({ id, extraction, summary, status: "review", reviewState: "pending" });

  return NextResponse.json({ extraction, summary });
}
