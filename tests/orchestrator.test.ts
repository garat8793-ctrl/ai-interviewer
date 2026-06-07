import { describe, expect, it } from "vitest";
import { buildOrchestrationPrompt, emptyOrchestrationGuidance, fallbackOrchestrationGuidance, normalizeOrchestrationGuidance } from "@/lib/orchestrator";
import type { ExtractionResult, TranscriptTurn } from "@/lib/types";

const extraction: ExtractionResult = {
  fields: {},
  missingFields: ["current_role"],
  interviewComplete: false
};

const transcript: TranscriptTurn[] = [
  {
    id: "turn-1",
    role: "assistant",
    content: "What is your current role?",
    modality: "text",
    createdAt: "2026-05-21T00:00:00.000Z"
  },
  {
    id: "turn-2",
    role: "user",
    content: "I do AI stuff but I am really struggling with managing my inbox.",
    modality: "text",
    createdAt: "2026-05-21T00:01:00.000Z"
  }
];

describe("hidden interview orchestrator", () => {
  it("builds a private orchestration prompt with transcript, KB, extraction, and coverage context", () => {
    const prompt = buildOrchestrationPrompt({
      topic: "AI capability uplift",
      knowledgeBase: "Inbox pressure can indicate coordination burden.",
      seedScript: "Explore current work and AI opportunities.",
      requiredQuestions: ["Current role"],
      interestAreas: ["Inbox management"],
      transcript,
      extraction
    });

    expect(prompt).toContain("hidden interview orchestrator");
    expect(prompt).toContain("Inbox pressure can indicate coordination burden.");
    expect(prompt).toContain("Current role");
    expect(prompt).toContain("Inbox management");
    expect(prompt).toContain("struggling with managing my inbox");
    expect(prompt).toContain("current_role");
    expect(prompt).toContain("Suggest; do not control");
  });

  it("normalizes malformed guidance into safe defaults", () => {
    const guidance = normalizeOrchestrationGuidance({ detectedPatterns: ["Inbox pressure", ""], recommendedNextMove: "" });

    expect(guidance.detectedPatterns).toEqual(["Inbox pressure"]);
    expect(guidance.recommendedNextMove).toBe(emptyOrchestrationGuidance.recommendedNextMove);
    expect(guidance.suggestedFollowUps).toEqual([]);
  });

  it("detects inbox and coordination signals in fallback guidance", () => {
    const guidance = fallbackOrchestrationGuidance(transcript, extraction);

    expect(guidance.weakOrMissingAreas).toEqual(["current_role"]);
    expect(guidance.detectedPatterns).toContain("Inbox pressure");
    expect(guidance.detectedPatterns).toContain("Coordination burden");
    expect(guidance.likelyOpportunities).toContain("Email summarisation");
    expect(guidance.suggestedFollowUps[0]).toContain("inbox workload");
  });
});
