import crypto from "crypto";
import type { InterviewBundle } from "./interview-engine";
import { buildInitialRealtimeResponseInstructions, buildRealtimeInterviewInstructions } from "./interview-engine";

export type RealtimeTurnDetection =
  | {
      type: "semantic_vad";
      eagerness: "low" | "medium" | "high" | "auto";
      create_response: boolean;
      interrupt_response: boolean;
    }
  | {
      type: "server_vad";
      threshold: number;
      prefix_padding_ms: number;
      silence_duration_ms: number;
      create_response: boolean;
      interrupt_response: boolean;
    };

export type RealtimeSessionConfig = {
  type: "realtime";
  model: string;
  instructions: string;
  output_modalities: ["audio"];
  audio: {
    input: {
      noise_reduction: { type: "near_field" | "far_field" };
      transcription: {
        model: string;
        prompt?: string;
      };
      turn_detection: RealtimeTurnDetection;
    };
    output: {
      voice: string;
    };
  };
  tracing?: "auto";
};

export function getRealtimeModel() {
  return process.env.OPENAI_REALTIME_MODEL || "gpt-realtime-2";
}

export function getRealtimeVoice() {
  return process.env.OPENAI_REALTIME_VOICE || "marin";
}

export function getRealtimeTranscriptionModel() {
  return process.env.OPENAI_REALTIME_TRANSCRIPTION_MODEL || "gpt-4o-transcribe";
}

export function buildRealtimeTurnDetection(): RealtimeTurnDetection {
  if (process.env.OPENAI_REALTIME_TURN_DETECTION === "server_vad") {
    return {
      type: "server_vad",
      threshold: Number(process.env.OPENAI_REALTIME_VAD_THRESHOLD || 0.5),
      prefix_padding_ms: Number(process.env.OPENAI_REALTIME_VAD_PREFIX_MS || 300),
      silence_duration_ms: Number(process.env.OPENAI_REALTIME_VAD_SILENCE_MS || 650),
      create_response: false,
      interrupt_response: true
    };
  }

  return {
    type: "semantic_vad",
    eagerness: (process.env.OPENAI_REALTIME_SEMANTIC_EAGERNESS as "low" | "medium" | "high" | "auto" | undefined) || "medium",
    create_response: false,
    interrupt_response: true
  };
}

export function buildRealtimeSessionConfig(bundle: InterviewBundle, openingMessage?: string): RealtimeSessionConfig {
  const initialInstructions = buildInitialRealtimeResponseInstructions(bundle, openingMessage);

  return {
    type: "realtime",
    model: getRealtimeModel(),
    instructions: [
      buildRealtimeInterviewInstructions({ bundle, extraction: bundle.extraction }),
      initialInstructions,
      "The server controls when responses are created. Wait silently after the first opening response until a server-side response request is received."
    ].join("\n\n"),
    output_modalities: ["audio"],
    audio: {
      input: {
        noise_reduction: {
          type: process.env.OPENAI_REALTIME_NOISE_REDUCTION === "far_field" ? "far_field" : "near_field"
        },
        transcription: {
          model: getRealtimeTranscriptionModel(),
          prompt: `Interview topic: ${bundle.template.topic}`
        },
        turn_detection: buildRealtimeTurnDetection()
      },
      output: {
        voice: getRealtimeVoice()
      }
    },
    tracing: "auto"
  };
}

export function buildSafetyIdentifier(sessionId: string) {
  const salt = process.env.OPENAI_SAFETY_IDENTIFIER_SALT || "ai-interviewer-local";
  return crypto.createHash("sha256").update(`${salt}:${sessionId}`).digest("hex");
}
