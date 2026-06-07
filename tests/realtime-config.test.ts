import { describe, expect, it } from "vitest";
import { buildRealtimeSessionConfig } from "@/lib/realtime-config";
import type { InterviewBundle } from "@/lib/interview-engine";

const bundle = {
  session: { id: "session-1", status: "active" },
  template: {
    topic: "Customer onboarding discovery",
    knowledgeBase: "Understand onboarding blockers.",
    knowledgeBaseFiles: "[]",
    extractionFields: "[]",
    requiredQuestions: "[]",
    interestAreas: "[]",
    identityPrompt: "You are an AI interviewer.",
    personalityConfig: "{}",
    seedScript: "Ask about the current process.",
    model: "gpt-5.1"
  },
  fields: [],
  transcript: [],
  extraction: { fields: {}, missingFields: [], interviewComplete: false },
  requiredQuestions: [],
  interestAreas: [],
  knowledgeBaseFiles: []
} as unknown as InterviewBundle;

describe("Realtime config", () => {
  it("builds a server-controlled audio session config", () => {
    const config = buildRealtimeSessionConfig(bundle, "What is your current onboarding process?");

    expect(config.type).toBe("realtime");
    expect(config.model).toBe("gpt-realtime-2");
    expect(config.output_modalities).toEqual(["audio"]);
    expect(config.audio.output.voice).toBe("marin");
    expect(config.audio.input.transcription.model).toBe("gpt-4o-transcribe");
    expect(config.audio.input.turn_detection.create_response).toBe(false);
    expect(config.audio.input.turn_detection.interrupt_response).toBe(true);
    expect(config.instructions).toContain("server controls when responses are created");
    expect(config.instructions).toContain("Opening message");
  });
});
