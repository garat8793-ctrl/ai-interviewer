import { describe, expect, it } from "vitest";
import {
  extractRealtimeItemText,
  isCompletedAssistantAudioEvent,
  isCompletedUserAudioEvent,
  isCompletedUserTranscriptionEvent,
  normalizeVoiceEvent
} from "@/lib/voice-events";

describe("voice event normalization", () => {
  it("extracts completed user audio transcripts", () => {
    const event = {
      type: "conversation.item.done",
      event_id: "event-1",
      item: {
        id: "item-1",
        role: "user",
        content: [{ type: "input_audio", transcript: "The current process is manual." }]
      }
    };

    expect(isCompletedUserAudioEvent(event)).toBe(true);
    expect(extractRealtimeItemText(event)).toBe("The current process is manual.");
    expect(normalizeVoiceEvent(event)).toEqual({
      eventType: "conversation.item.done",
      providerEventId: "event-1",
      providerItemId: "item-1",
      role: "user",
      text: "The current process is manual."
    });
  });

  it("extracts completed assistant audio transcripts", () => {
    const event = {
      type: "conversation.item.done",
      item: {
        id: "item-2",
        role: "assistant",
        content: [{ type: "output_audio", transcript: "What would a better outcome look like?" }]
      }
    };

    expect(isCompletedAssistantAudioEvent(event)).toBe(true);
    expect(extractRealtimeItemText(event)).toBe("What would a better outcome look like?");
  });

  it("treats final input audio transcription as a processable user turn", () => {
    expect(
      isCompletedUserTranscriptionEvent({
        type: "conversation.item.input_audio_transcription.completed",
        item_id: "item-3",
        transcript: "Hello, can you hear this?"
      })
    ).toBe(true);
  });
});
