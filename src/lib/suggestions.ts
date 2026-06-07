import { generateText } from "./ai";
import type { ExtractionResult, SuggestedPills, TranscriptTurn } from "./types";

export const curatedSuggestionGroups: SuggestedPills[] = [
  { group: "Work Activities", options: ["Drafting", "Reporting", "Analysis", "Coordination", "Research", "Scheduling", "Data entry"] },
  {
    group: "Pain Points",
    options: ["Repetitive work", "Information overload", "Too many meetings", "Manual reporting", "Context switching", "Slow approvals", "Duplicate effort"]
  },
  {
    group: "Information Work",
    options: ["Reviewing documents", "Summarising material", "Searching for information", "Comparing options", "Tracking actions"]
  },
  {
    group: "AI Interest Areas",
    options: ["Automation", "Copilot assistance", "Workflow improvement", "Meeting support", "Knowledge search", "Reporting support"]
  },
  { group: "Existing Usage", options: ["Copilot", "ChatGPT", "Power Automate", "Teams AI features", "No current AI usage"] }
];

export function fallbackSuggestedPills(transcript: TranscriptTurn[] = []): SuggestedPills {
  const userText = transcript
    .filter((turn) => turn.role === "user")
    .map((turn) => turn.content)
    .join(" ")
    .toLowerCase();

  if (/meeting|stakeholder|coordinate|project|action/.test(userText)) return curatedSuggestionGroups[2];
  if (/pain|slow|manual|repeat|duplicate|approval|overload/.test(userText)) return curatedSuggestionGroups[1];
  if (/ai|copilot|chatgpt|automate|teams/.test(userText)) return curatedSuggestionGroups[3];

  return curatedSuggestionGroups[0];
}

export function composeAnswerWithPills(message: string, selectedPills: string[] = []): string {
  const trimmed = message.trim();
  const uniquePills = [...new Set(selectedPills.map((pill) => pill.trim()).filter(Boolean))];

  if (!uniquePills.length) return trimmed;

  const pillText = `Relevant examples: ${uniquePills.join(", ")}.`;
  return trimmed ? `${trimmed}\n\n${pillText}` : pillText;
}

export function buildSuggestionPrompt(args: {
  topic: string;
  knowledgeBase: string;
  assistantQuestion: string;
  transcript: TranscriptTurn[];
  extraction: ExtractionResult;
}): string {
  return [
    "Generate optional response suggestion pills for an interview user.",
    "The pills must help reflection, not classify, audit, profile, or imply mandatory categories.",
    "Return JSON only in this exact shape: {\"group\":\"short group label\",\"options\":[\"pill\",\"pill\"]}.",
    "Use 5 to 10 short, concrete pill labels. Avoid duplicates. Keep each option under 4 words.",
    `Topic: ${args.topic}`,
    `Knowledge base:\n${args.knowledgeBase}`,
    `Current assistant question:\n${args.assistantQuestion}`,
    `Recent transcript:\n${args.transcript.slice(-6).map((turn) => `${turn.role}: ${turn.content}`).join("\n")}`,
    `Current extraction snapshot:\n${JSON.stringify(args.extraction)}`
  ].join("\n\n");
}

export async function generateSuggestedPills(args: {
  topic: string;
  knowledgeBase: string;
  assistantQuestion: string;
  transcript: TranscriptTurn[];
  extraction: ExtractionResult;
  model?: string;
}): Promise<SuggestedPills> {
  const fallback = fallbackSuggestedPills(args.transcript);
  const text = await generateText(buildSuggestionPrompt(args), JSON.stringify(fallback), args.model);

  try {
    const parsed = JSON.parse(text) as SuggestedPills;
    const options = [...new Set((parsed.options ?? []).map((option) => option.trim()).filter(Boolean))].slice(0, 10);
    if (!parsed.group || options.length < 3) return fallback;
    return { group: parsed.group.trim(), options };
  } catch {
    return fallback;
  }
}
