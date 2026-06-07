import { describe, expect, it } from "vitest";
import { buildSuggestionPrompt, composeAnswerWithPills, fallbackSuggestedPills } from "@/lib/suggestions";
import type { ExtractionResult, TranscriptTurn } from "@/lib/types";

const extraction: ExtractionResult = { fields: {}, missingFields: [], interviewComplete: false };

describe("response suggestions", () => {
  it("composes a natural answer from pills only", () => {
    expect(composeAnswerWithPills("", ["Drafting", "Reporting", "Drafting"])).toBe("Relevant examples: Drafting, Reporting.");
  });

  it("preserves text-only answers", () => {
    expect(composeAnswerWithPills("I mostly coordinate approvals.", [])).toBe("I mostly coordinate approvals.");
  });

  it("combines free text and selected pills", () => {
    expect(composeAnswerWithPills("The slowest part is getting sign-off.", ["Slow approvals", "Manual reporting"])).toBe(
      "The slowest part is getting sign-off.\n\nRelevant examples: Slow approvals, Manual reporting."
    );
  });

  it("uses curated fallback suggestions based on transcript context", () => {
    const transcript: TranscriptTurn[] = [
      {
        id: "turn-1",
        role: "user",
        content: "I spend a lot of time in meetings, stakeholder coordination, and action tracking.",
        modality: "text",
        createdAt: "2026-05-20T00:00:00.000Z"
      }
    ];

    expect(fallbackSuggestedPills(transcript)).toEqual({
      group: "Information Work",
      options: ["Reviewing documents", "Summarising material", "Searching for information", "Comparing options", "Tracking actions"]
    });
  });

  it("keeps adaptive suggestion prompts framed as optional reflection support", () => {
    const prompt = buildSuggestionPrompt({
      topic: "AI capability uplift",
      knowledgeBase: "Help staff identify practical workflow support opportunities.",
      assistantQuestion: "What tasks take up most of your time?",
      transcript: [],
      extraction
    });

    expect(prompt).toContain("help reflection");
    expect(prompt).toContain("not classify, audit, profile");
    expect(prompt).toContain("Return JSON only");
  });
});
