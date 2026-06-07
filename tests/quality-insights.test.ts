import { describe, expect, it } from "vitest";
import { buildQualityInsightsPrompt, buildSubjectInsightsPrompt, generateTemplateQualityInsights, summarizeTemplatePerformance } from "@/lib/quality-insights";
import { stringifyJson } from "@/lib/json";
import type { ExtractionField, ExtractionResult, TranscriptTurn } from "@/lib/types";

const fields: ExtractionField[] = [
  { id: "workflow_pain", label: "Workflow pain", description: "Where work slows down.", required: true },
  { id: "ai_opportunity", label: "AI opportunity", description: "Potential AI support.", required: false }
];

const transcript: TranscriptTurn[] = [
  { id: "a1", role: "assistant", content: "What slows your work down?", modality: "text", createdAt: "2026-05-21T00:00:00.000Z" },
  {
    id: "u1",
    role: "user",
    content: "I spend a lot of time chasing email follow-ups.",
    modality: "text",
    createdAt: "2026-05-21T00:01:00.000Z",
    selectedPills: ["Inbox management", "Coordination"]
  }
];

const extraction: ExtractionResult = {
  fields: {
    workflow_pain: { value: "Chasing email follow-ups", confidence: 0.8, evidenceQuotes: ["chasing email follow-ups"], status: "complete", notes: "" },
    ai_opportunity: { value: null, confidence: 0, evidenceQuotes: [], status: "unknown", notes: "" }
  },
  missingFields: ["ai_opportunity"],
  interviewComplete: false
};

const sessions = [
  {
    id: "session-1",
    status: "review",
    transcript: stringifyJson(transcript),
    extractedDraft: stringifyJson(extraction),
    summaryDraft: "Inbox follow-up burden.",
    missingFields: stringifyJson(["ai_opportunity"])
  }
];

describe("template quality insights", () => {
  it("summarizes completed interview metrics", () => {
    const metrics = summarizeTemplatePerformance({
      templateId: "template-1",
      templateName: "AI uplift",
      fields,
      sessions
    });

    expect(metrics.interviewCount).toBe(1);
    expect(metrics.averageUserTurns).toBe(1);
    expect(metrics.commonSelectedPills).toEqual([
      { label: "Inbox management", count: 1 },
      { label: "Coordination", count: 1 }
    ]);
    expect(metrics.weakFields).toContainEqual({ fieldId: "ai_opportunity", missingCount: 1, partialCount: 0 });
  });

  it("builds a human-reviewed optimisation prompt", () => {
    const metrics = summarizeTemplatePerformance({ templateId: "template-1", templateName: "AI uplift", fields, sessions });
    const prompt = buildQualityInsightsPrompt({
      templateName: "AI uplift",
      topic: "AI support discovery",
      requiredQuestions: ["Workflow pain"],
      interestAreas: ["Inbox management"],
      fields,
      metrics,
      sessions
    });

    expect(prompt).toContain("human owner to accept, edit, or reject");
    expect(prompt).toContain("Workflow pain");
    expect(prompt).toContain("Inbox management");
    expect(prompt).toContain("chasing email follow-ups");
  });

  it("builds a subject insights prompt focused on extracted information", () => {
    const prompt = buildSubjectInsightsPrompt({
      templateName: "AI uplift",
      topic: "AI support discovery",
      fields,
      sessions
    });

    expect(prompt).toContain("Generate subject insights");
    expect(prompt).toContain("not how the interviewer performed");
    expect(prompt).toContain("recurring themes, pain points, opportunities, risks");
    expect(prompt).toContain("Chasing email follow-ups");
  });

  it("includes subject insights in generated insights", async () => {
    const insights = await generateTemplateQualityInsights({
      templateId: "template-1",
      templateName: "AI uplift",
      topic: "AI support discovery",
      requiredQuestions: [],
      interestAreas: [],
      fields,
      sessions
    });

    expect(insights.subjectInsights.headline).toContain("Subject insights");
    expect(insights.subjectInsights.painPoints[0].title).toContain("Inbox");
    expect(insights.subjectInsights.opportunities[0].title).toContain("Communication");
  });

  it("returns no suggestions when no interviews exist", async () => {
    const insights = await generateTemplateQualityInsights({
      templateId: "template-1",
      templateName: "AI uplift",
      topic: "AI support discovery",
      requiredQuestions: [],
      interestAreas: [],
      fields,
      sessions: []
    });

    expect(insights.interviewCount).toBe(0);
    expect(insights.subjectInsights.themes).toEqual([]);
    expect(insights.suggestions).toEqual([]);
    expect(insights.notes).toContain("No completed interviews");
  });
});
