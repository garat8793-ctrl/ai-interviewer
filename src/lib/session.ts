import { prisma } from "./prisma";
import { parseJson, stringifyJson } from "./json";
import { normalizeKnowledgeBaseFiles } from "./knowledge-base";
import type { ExtractionField, ExtractionResult, TranscriptTurn } from "./types";

export function newTurn(
  role: TranscriptTurn["role"],
  content: string,
  modality: TranscriptTurn["modality"] = "text",
  selectedPills?: string[]
): TranscriptTurn {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    modality,
    createdAt: new Date().toISOString(),
    ...(selectedPills?.length ? { selectedPills } : {})
  };
}

export async function getSessionBundle(id: string) {
  const session = await prisma.interviewSession.findUnique({
    where: { id },
    include: { template: true }
  });

  if (!session) return null;

  const fields = parseJson<ExtractionField[]>(session.template.extractionFields, []);
  const transcript = parseJson<TranscriptTurn[]>(session.transcript, []);
  const extraction = parseJson<ExtractionResult>(session.extractedDraft, {
    fields: {},
    missingFields: fields.filter((field) => field.required).map((field) => field.id),
    interviewComplete: false
  });

  return {
    session,
    template: session.template,
    fields,
    transcript,
    extraction,
    requiredQuestions: parseJson<string[]>(session.template.requiredQuestions, []),
    interestAreas: parseJson<string[]>(session.template.interestAreas, []),
    knowledgeBaseFiles: normalizeKnowledgeBaseFiles(parseJson<unknown>(session.template.knowledgeBaseFiles, []))
  };
}

export async function updateSessionState(args: {
  id: string;
  transcript?: TranscriptTurn[];
  extraction?: ExtractionResult;
  summary?: string;
  status?: string;
  reviewState?: string;
}) {
  return prisma.interviewSession.update({
    where: { id: args.id },
    data: {
      ...(args.transcript ? { transcript: stringifyJson(args.transcript) } : {}),
      ...(args.extraction
        ? {
            extractedDraft: stringifyJson(args.extraction),
            missingFields: stringifyJson(args.extraction.missingFields)
          }
        : {}),
      ...(args.summary !== undefined ? { summaryDraft: args.summary } : {}),
      ...(args.status ? { status: args.status } : {}),
      ...(args.reviewState ? { reviewState: args.reviewState } : {})
    }
  });
}
