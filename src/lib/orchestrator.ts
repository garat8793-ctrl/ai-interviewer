import { generateText } from "./ai";
import type { ExtractionResult, OrchestrationGuidance, TranscriptTurn } from "./types";

export const emptyOrchestrationGuidance: OrchestrationGuidance = {
  coveredAreas: [],
  weakOrMissingAreas: [],
  detectedPatterns: [],
  likelyOpportunities: [],
  governanceTriggers: [],
  suggestedFollowUps: [],
  recommendedNextMove: "Continue the conversation naturally while building coverage.",
  notes: ""
};

export function buildOrchestrationPrompt(args: {
  topic: string;
  knowledgeBase: string;
  seedScript: string;
  requiredQuestions: string[];
  interestAreas: string[];
  transcript: TranscriptTurn[];
  extraction: ExtractionResult;
}): string {
  return [
    "You are the hidden interview orchestrator for a conversational discovery interview.",
    "Your job is to support the interviewer with private reasoning guidance. Suggest; do not control.",
    "Identify coverage, weak areas, emerging work patterns, likely AI opportunities, governance or assurance triggers, and natural follow-up options.",
    "Do not use rigid classification, profiling, audit, or compliance-monitoring language.",
    "Do not force the interviewer back to an earlier question when the user's tangent is relevant.",
    "Return JSON only in this exact shape:",
    JSON.stringify(emptyOrchestrationGuidance),
    `Topic: ${args.topic}`,
    `Knowledge base:\n${args.knowledgeBase}`,
    `Seed script scope:\n${args.seedScript}`,
    `Required discovery areas:\n${args.requiredQuestions.map((question) => `- ${question}`).join("\n") || "- None"}`,
    `Interest areas:\n${args.interestAreas.map((area) => `- ${area}`).join("\n") || "- None"}`,
    `Recent transcript:\n${args.transcript.slice(-8).map((turn) => `${turn.role}: ${turn.content}`).join("\n")}`,
    `Current extraction snapshot:\n${JSON.stringify(args.extraction)}`
  ].join("\n\n");
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean).slice(0, 10) : [];
}

export function normalizeOrchestrationGuidance(value: unknown): OrchestrationGuidance {
  const candidate = value as Partial<OrchestrationGuidance>;

  return {
    coveredAreas: stringArray(candidate.coveredAreas),
    weakOrMissingAreas: stringArray(candidate.weakOrMissingAreas),
    detectedPatterns: stringArray(candidate.detectedPatterns),
    likelyOpportunities: stringArray(candidate.likelyOpportunities),
    governanceTriggers: stringArray(candidate.governanceTriggers),
    suggestedFollowUps: stringArray(candidate.suggestedFollowUps),
    recommendedNextMove: typeof candidate.recommendedNextMove === "string" && candidate.recommendedNextMove.trim()
      ? candidate.recommendedNextMove.trim()
      : emptyOrchestrationGuidance.recommendedNextMove,
    notes: typeof candidate.notes === "string" ? candidate.notes.trim() : ""
  };
}

export function fallbackOrchestrationGuidance(transcript: TranscriptTurn[], extraction: ExtractionResult): OrchestrationGuidance {
  const userText = transcript
    .filter((turn) => turn.role === "user")
    .map((turn) => turn.content)
    .join(" ")
    .toLowerCase();

  const detectedPatterns: string[] = [];
  const likelyOpportunities: string[] = [];
  const suggestedFollowUps: string[] = [];

  if (/inbox|email|message/.test(userText)) {
    detectedPatterns.push("Inbox pressure", "Information triage", "Coordination burden");
    likelyOpportunities.push("Email summarisation", "Action extraction", "Priority triage");
    suggestedFollowUps.push("Is the inbox workload mostly coordination and follow-up related, or more about information overload and prioritisation?");
  }

  if (/report|brief|draft/.test(userText)) {
    detectedPatterns.push("Drafting or reporting burden");
    likelyOpportunities.push("Drafting support", "Reporting support");
  }

  if (/approval|risk|governance|compliance/.test(userText)) {
    detectedPatterns.push("Approval or assurance dependency");
    suggestedFollowUps.push("Where do approvals, risk checks, or assurance steps slow the work down?");
  }

  if (!detectedPatterns.length && extraction.missingFields.length === 0) return emptyOrchestrationGuidance;

  return {
    coveredAreas: [],
    weakOrMissingAreas: extraction.missingFields,
    detectedPatterns: [...new Set(detectedPatterns)],
    likelyOpportunities: [...new Set(likelyOpportunities)],
    governanceTriggers: /risk|governance|compliance|approval/.test(userText) ? ["Assurance or approval dependency"] : [],
    suggestedFollowUps: [...new Set(suggestedFollowUps)],
    recommendedNextMove: suggestedFollowUps[0] || "Ask a natural clarification that strengthens the weakest remaining coverage area.",
    notes: "Local fallback guidance generated from transcript signals."
  };
}

export async function generateOrchestrationGuidance(args: {
  topic: string;
  knowledgeBase: string;
  seedScript: string;
  requiredQuestions: string[];
  interestAreas: string[];
  transcript: TranscriptTurn[];
  extraction: ExtractionResult;
  model?: string;
}): Promise<OrchestrationGuidance> {
  const fallback = fallbackOrchestrationGuidance(args.transcript, args.extraction);
  const text = await generateText(buildOrchestrationPrompt(args), JSON.stringify(fallback), args.model);

  try {
    return normalizeOrchestrationGuidance(JSON.parse(text));
  } catch {
    return fallback;
  }
}
