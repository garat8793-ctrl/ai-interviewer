import { generateText } from "./ai";
import { parseJson } from "./json";
import type { ExtractionField, ExtractionResult, QualityInsightSuggestion, SubjectInsightItem, SubjectInsights, TemplateQualityInsights, TranscriptTurn } from "./types";

type SessionForInsights = {
  id: string;
  status: string;
  transcript: string;
  extractedDraft: string;
  summaryDraft: string;
  missingFields: string;
};

const emptyExtraction: ExtractionResult = { fields: {}, missingFields: [], interviewComplete: false };

type TemplatePerformanceMetrics = Omit<TemplateQualityInsights, "suggestions" | "notes" | "generatedAt" | "subjectInsights">;

function words(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

function topEntries(counts: Map<string, number>, limit = 8): Array<{ label: string; count: number }> {
  return [...counts.entries()]
    .sort((first, second) => second[1] - first[1])
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }));
}

function normalizeSuggestions(value: unknown): QualityInsightSuggestion[] {
  if (!Array.isArray(value)) return [];

  const allowed = new Set<QualityInsightSuggestion["type"]>([
    "question_wording",
    "follow_up",
    "interest_area",
    "extraction_field",
    "knowledge_base",
    "remove_redundancy",
    "pill_suggestion"
  ]);

  return value
    .map((item) => item as Partial<QualityInsightSuggestion>)
    .filter((item) => item.type && allowed.has(item.type) && item.target && item.suggestion && item.rationale)
    .slice(0, 8)
    .map((item) => ({
      type: item.type as QualityInsightSuggestion["type"],
      target: String(item.target).trim(),
      suggestion: String(item.suggestion).trim(),
      rationale: String(item.rationale).trim(),
      confidence: Math.min(1, Math.max(0, Number(item.confidence ?? 0.5)))
    }));
}

const emptySubjectInsights: SubjectInsights = {
  headline: "No subject insights are available yet.",
  themes: [],
  painPoints: [],
  opportunities: [],
  risks: [],
  unansweredQuestions: [],
  evidenceNotes: ""
};

function normalizeSubjectItems(value: unknown): SubjectInsightItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => item as Partial<SubjectInsightItem>)
    .filter((item) => item.title && item.detail)
    .slice(0, 8)
    .map((item) => ({
      title: String(item.title).trim(),
      detail: String(item.detail).trim(),
      evidence: Array.isArray(item.evidence) ? item.evidence.map(String).filter(Boolean).slice(0, 3) : [],
      count: Math.max(1, Number(item.count ?? 1))
    }));
}

function normalizeSubjectInsights(value: unknown, fallback: SubjectInsights): SubjectInsights {
  const parsed = value as Partial<SubjectInsights>;
  return {
    headline: typeof parsed.headline === "string" && parsed.headline.trim() ? parsed.headline.trim() : fallback.headline,
    themes: normalizeSubjectItems(parsed.themes),
    painPoints: normalizeSubjectItems(parsed.painPoints),
    opportunities: normalizeSubjectItems(parsed.opportunities),
    risks: normalizeSubjectItems(parsed.risks),
    unansweredQuestions: Array.isArray(parsed.unansweredQuestions) ? parsed.unansweredQuestions.map(String).filter(Boolean).slice(0, 10) : fallback.unansweredQuestions,
    evidenceNotes: typeof parsed.evidenceNotes === "string" ? parsed.evidenceNotes.trim() : fallback.evidenceNotes
  };
}

export function summarizeTemplatePerformance(args: {
  templateId: string;
  templateName: string;
  fields: ExtractionField[];
  sessions: SessionForInsights[];
}): TemplatePerformanceMetrics {
  const pillCounts = new Map<string, number>();
  const weakFieldCounts = new Map<string, { missingCount: number; partialCount: number }>();
  let userTurns = 0;
  let userWords = 0;
  let completeSessions = 0;

  for (const session of args.sessions) {
    const transcript = parseJson<TranscriptTurn[]>(session.transcript, []);
    const extraction = parseJson<ExtractionResult>(session.extractedDraft, emptyExtraction);

    for (const turn of transcript) {
      if (turn.role !== "user") continue;
      userTurns += 1;
      userWords += words(turn.content);
      for (const pill of turn.selectedPills ?? []) {
        pillCounts.set(pill, (pillCounts.get(pill) ?? 0) + 1);
      }
    }

    if (extraction.interviewComplete || extraction.missingFields.length === 0) completeSessions += 1;

    for (const field of args.fields) {
      const status = extraction.fields[field.id]?.status;
      const current = weakFieldCounts.get(field.id) ?? { missingCount: 0, partialCount: 0 };
      if (extraction.missingFields.includes(field.id) || status === "unknown") current.missingCount += 1;
      if (status === "partial") current.partialCount += 1;
      weakFieldCounts.set(field.id, current);
    }
  }

  const weakFields = [...weakFieldCounts.entries()]
    .map(([fieldId, counts]) => ({ fieldId, ...counts }))
    .filter((field) => field.missingCount || field.partialCount)
    .sort((first, second) => second.missingCount + second.partialCount - (first.missingCount + first.partialCount));

  return {
    templateId: args.templateId,
    templateName: args.templateName,
    interviewCount: args.sessions.length,
    averageUserResponseWords: userTurns ? Math.round(userWords / userTurns) : 0,
    averageUserTurns: args.sessions.length ? Math.round((userTurns / args.sessions.length) * 10) / 10 : 0,
    extractionCompletionRate: args.sessions.length ? Math.round((completeSessions / args.sessions.length) * 100) : 0,
    commonSelectedPills: topEntries(pillCounts),
    weakFields,
    detectedPatterns: []
  };
}

export function buildQualityInsightsPrompt(args: {
  templateName: string;
  topic: string;
  requiredQuestions: string[];
  interestAreas: string[];
  fields: ExtractionField[];
  metrics: TemplatePerformanceMetrics;
  sessions: SessionForInsights[];
}): string {
  const examples = args.sessions.slice(0, 6).map((session) => {
    const transcript = parseJson<TranscriptTurn[]>(session.transcript, []);
    const extraction = parseJson<ExtractionResult>(session.extractedDraft, emptyExtraction);
    const userTurns = transcript.filter((turn) => turn.role === "user").map((turn) => turn.content).slice(0, 4);
    return {
      id: session.id,
      status: session.status,
      userTurns,
      missingFields: extraction.missingFields,
      summary: session.summaryDraft
    };
  });

  return [
    "Generate template optimisation suggestions from completed interview evidence.",
    "Do not rewrite the template automatically. Produce recommendations for a human owner to accept, edit, or reject.",
    "Focus on better question wording, useful follow-ups, missing interest areas, vague extraction fields, KB gaps, redundant prompts, and better pill suggestions.",
    "Avoid self-learning, autonomous update, profiling, or audit language.",
    "Return JSON only in this exact shape: {\"detectedPatterns\":[\"pattern\"],\"suggestions\":[{\"type\":\"question_wording\",\"target\":\"string\",\"suggestion\":\"string\",\"rationale\":\"string\",\"confidence\":0.7}],\"notes\":\"string\"}.",
    `Template: ${args.templateName}`,
    `Topic: ${args.topic}`,
    `Required discovery areas:\n${args.requiredQuestions.map((item) => `- ${item}`).join("\n") || "- None"}`,
    `Interest areas:\n${args.interestAreas.map((item) => `- ${item}`).join("\n") || "- None"}`,
    `Extraction fields:\n${args.fields.map((field) => `- ${field.label} (${field.id})${field.required ? " [required]" : ""}: ${field.description}`).join("\n")}`,
    `Aggregate metrics:\n${JSON.stringify(args.metrics)}`,
    `Interview evidence examples:\n${JSON.stringify(examples)}`
  ].join("\n\n");
}

export function buildSubjectInsightsPrompt(args: {
  templateName: string;
  topic: string;
  fields: ExtractionField[];
  sessions: SessionForInsights[];
}): string {
  const examples = args.sessions.slice(0, 10).map((session) => {
    const transcript = parseJson<TranscriptTurn[]>(session.transcript, []);
    const extraction = parseJson<ExtractionResult>(session.extractedDraft, emptyExtraction);
    return {
      id: session.id,
      summary: session.summaryDraft,
      extractedFields: extraction.fields,
      userEvidence: transcript.filter((turn) => turn.role === "user").map((turn) => turn.content).slice(0, 5)
    };
  });

  return [
    "Generate subject insights from extracted interview information for the template topic.",
    "Focus on what the interviews reveal about the subject, not how the interviewer performed.",
    "Use evidence from user answers and extracted fields. Do not invent facts beyond the interview evidence.",
    "Surface recurring themes, pain points, opportunities, risks, and unanswered questions.",
    "Return JSON only in this exact shape: {\"headline\":\"string\",\"themes\":[{\"title\":\"string\",\"detail\":\"string\",\"evidence\":[\"quote\"],\"count\":1}],\"painPoints\":[],\"opportunities\":[],\"risks\":[],\"unansweredQuestions\":[\"string\"],\"evidenceNotes\":\"string\"}.",
    `Template: ${args.templateName}`,
    `Topic: ${args.topic}`,
    `Extraction fields:\n${args.fields.map((field) => `- ${field.label} (${field.id}): ${field.description}`).join("\n")}`,
    `Interview evidence:\n${JSON.stringify(examples)}`
  ].join("\n\n");
}

function fallbackSubjectInsights(sessions: SessionForInsights[]): SubjectInsights {
  const text = sessions
    .map((session) => {
      const transcript = parseJson<TranscriptTurn[]>(session.transcript, []);
      const extraction = parseJson<ExtractionResult>(session.extractedDraft, emptyExtraction);
      return [
        session.summaryDraft,
        ...Object.values(extraction.fields).map((field) => field.value ?? ""),
        ...transcript.filter((turn) => turn.role === "user").map((turn) => turn.content)
      ].join(" ");
    })
    .join(" ")
    .toLowerCase();

  const painPoints: SubjectInsightItem[] = [];
  const opportunities: SubjectInsightItem[] = [];
  const themes: SubjectInsightItem[] = [];

  if (/inbox|email|message/.test(text)) {
    painPoints.push({
      title: "Inbox and message pressure",
      detail: "Participants mentioned inbox, email, or message management as a source of workload or friction.",
      evidence: ["Inbox, email, or message references appeared in completed interviews."],
      count: 1
    });
    opportunities.push({
      title: "Communication triage support",
      detail: "There may be opportunities for summarisation, prioritisation, follow-up tracking, or action extraction.",
      evidence: ["Communication workload appeared in the interview evidence."],
      count: 1
    });
  }

  if (/report|brief|document|draft/.test(text)) {
    themes.push({
      title: "Document and reporting work",
      detail: "Participants referenced document, drafting, reporting, or briefing work.",
      evidence: ["Document or reporting terms appeared in completed interviews."],
      count: 1
    });
  }

  return {
    headline: sessions.length ? "Subject insights generated from completed interview evidence." : emptySubjectInsights.headline,
    themes,
    painPoints,
    opportunities,
    risks: /risk|approval|governance|compliance/.test(text)
      ? [{
          title: "Governance or approval dependencies",
          detail: "Interview evidence includes risk, approval, governance, or compliance signals.",
          evidence: ["Governance-related terms appeared in completed interviews."],
          count: 1
        }]
      : [],
    unansweredQuestions: [],
    evidenceNotes: sessions.length ? "Local fallback subject insights use transcript and extraction keyword signals." : ""
  };
}

function fallbackSuggestions(metrics: TemplatePerformanceMetrics): QualityInsightSuggestion[] {
  const suggestions: QualityInsightSuggestion[] = [];

  for (const field of metrics.weakFields.slice(0, 3)) {
    suggestions.push({
      type: "extraction_field",
      target: field.fieldId,
      suggestion: `Clarify the wording or add a follow-up prompt for ${field.fieldId}.`,
      rationale: `${field.fieldId} was missing or only partially captured in completed interviews.`,
      confidence: 0.65
    });
  }

  if (metrics.averageUserResponseWords > 0 && metrics.averageUserResponseWords < 12) {
    suggestions.push({
      type: "question_wording",
      target: "Short user responses",
      suggestion: "Rewrite broad questions to ask for concrete examples, recent situations, and where the work slows down.",
      rationale: "Average user responses are short, which may limit extraction quality.",
      confidence: 0.6
    });
  }

  return suggestions;
}

export async function generateTemplateQualityInsights(args: {
  templateId: string;
  templateName: string;
  topic: string;
  requiredQuestions: string[];
  interestAreas: string[];
  fields: ExtractionField[];
  sessions: SessionForInsights[];
  model?: string;
}): Promise<TemplateQualityInsights> {
  const metrics = summarizeTemplatePerformance({
    templateId: args.templateId,
    templateName: args.templateName,
    fields: args.fields,
    sessions: args.sessions
  });

  if (!args.sessions.length) {
    return {
      ...metrics,
      generatedAt: new Date().toISOString(),
      subjectInsights: emptySubjectInsights,
      suggestions: [],
      notes: "No completed interviews are available for this template yet."
    };
  }

  const fallback = {
    detectedPatterns: metrics.commonSelectedPills.map((pill) => pill.label),
    suggestions: fallbackSuggestions(metrics),
    notes: "Local fallback suggestions generated from aggregate interview metrics."
  };
  const text = await generateText(buildQualityInsightsPrompt({ ...args, metrics }), JSON.stringify(fallback), args.model);
  const subjectFallback = fallbackSubjectInsights(args.sessions);
  const subjectText = await generateText(
    buildSubjectInsightsPrompt({ templateName: args.templateName, topic: args.topic, fields: args.fields, sessions: args.sessions }),
    JSON.stringify(subjectFallback),
    args.model
  );
  const subjectInsights = (() => {
    try {
      return normalizeSubjectInsights(JSON.parse(subjectText), subjectFallback);
    } catch {
      return subjectFallback;
    }
  })();

  try {
    const parsed = JSON.parse(text) as { detectedPatterns?: unknown; suggestions?: unknown; notes?: unknown };
    return {
      ...metrics,
      generatedAt: new Date().toISOString(),
      detectedPatterns: Array.isArray(parsed.detectedPatterns) ? parsed.detectedPatterns.map(String).filter(Boolean).slice(0, 12) : fallback.detectedPatterns,
      subjectInsights,
      suggestions: normalizeSuggestions(parsed.suggestions),
      notes: typeof parsed.notes === "string" ? parsed.notes : fallback.notes
    };
  } catch {
    return {
      ...metrics,
      generatedAt: new Date().toISOString(),
      subjectInsights,
      ...fallback
    };
  }
}
