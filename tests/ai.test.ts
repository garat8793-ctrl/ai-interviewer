import { describe, expect, it } from "vitest";
import { fallbackExtraction, fallbackInterviewerReply, fallbackSeedScript, mergeExtractionSnapshots } from "@/lib/ai";
import type { ExtractionField, ExtractionResult, TranscriptTurn } from "@/lib/types";

const fields: ExtractionField[] = [
  {
    id: "current_state",
    label: "Current state",
    description: "Current facts.",
    required: true
  },
  {
    id: "desired_outcome",
    label: "Desired outcome",
    description: "Target result.",
    required: true
  }
];

describe("AI fallbacks", () => {
  it("generates a usable seed script without OpenAI", () => {
    const script = fallbackSeedScript("Intake", fields, ["What changed?"], ["Risks"]);
    expect(script).toContain("Opening");
    expect(script).toContain("Current state");
    expect(script).toContain("What changed?");
    expect(script).toContain("Required coverage areas");
    expect(script).toContain("Adaptive probing guidance");
    expect(script).not.toContain("Mandatory questions");
    expect(script).not.toContain("Suggested flow");
  });

  it("marks required fields missing when fallback has no signal", () => {
    const extraction = fallbackExtraction(fields, []);
    expect(extraction.missingFields).toEqual(["current_state", "desired_outcome"]);
    expect(extraction.interviewComplete).toBe(false);
  });

  it("selects an incomplete required field for the next question", () => {
    const transcript: TranscriptTurn[] = [
      {
        id: "1",
        role: "user",
        content: "The current process is manual.",
        modality: "text",
        createdAt: new Date().toISOString()
      }
    ];
    const extraction = fallbackExtraction(fields, transcript);
    const reply = fallbackInterviewerReply(fields, extraction);
    expect(reply).toContain("current state");
    expect(reply).toContain("round out the picture");
  });

  it("preserves previously answered extraction fields when a later pass omits them", () => {
    const previous: ExtractionResult = {
      fields: {
        current_state: {
          value: "I am a director and manage operational assurance work.",
          confidence: 0.86,
          evidenceQuotes: ["I am a director and manage operational assurance work."],
          status: "complete",
          notes: "Captured from the opening answer."
        },
        desired_outcome: {
          value: null,
          confidence: 0,
          evidenceQuotes: [],
          status: "unknown",
          notes: "Not answered yet."
        }
      },
      missingFields: ["desired_outcome"],
      interviewComplete: false
    };
    const next: ExtractionResult = {
      fields: {
        current_state: {
          value: null,
          confidence: 0,
          evidenceQuotes: [],
          status: "unknown",
          notes: "Not mentioned in the latest extraction pass."
        },
        desired_outcome: {
          value: "Reduce duplicated reporting effort.",
          confidence: 0.8,
          evidenceQuotes: ["Reduce duplicated reporting effort."],
          status: "complete",
          notes: "Captured from later answer."
        }
      },
      missingFields: [],
      interviewComplete: true
    };

    const merged = mergeExtractionSnapshots(fields, previous, next);

    expect(merged.fields.current_state.value).toBe("I am a director and manage operational assurance work.");
    expect(merged.fields.desired_outcome.value).toBe("Reduce duplicated reporting effort.");
    expect(merged.missingFields).toEqual([]);
    expect(merged.interviewComplete).toBe(true);
  });
});
