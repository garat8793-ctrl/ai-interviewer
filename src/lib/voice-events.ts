export type RealtimeServerEvent = {
  type?: string;
  event_id?: string;
  item_id?: string;
  item?: {
    id?: string;
    type?: string;
    role?: string;
    status?: string;
    content?: Array<{
      type?: string;
      transcript?: string;
      text?: string;
    }>;
  };
  response?: {
    id?: string;
    status?: string;
    status_details?: { error?: { message?: string } };
  };
  session?: {
    id?: string;
  };
  delta?: string;
  transcript?: string;
  error?: {
    message?: string;
  };
};

export type NormalizedVoiceEvent = {
  eventType: string;
  providerEventId?: string;
  providerItemId?: string;
  role?: "assistant" | "user";
  text?: string;
};

export function extractRealtimeItemText(event: RealtimeServerEvent) {
  const item = event.item;
  if (!item?.content?.length) return "";

  return item.content
    .map((part) => {
      if (part.type === "input_audio" || part.type === "output_audio") return part.transcript ?? "";
      if (part.type === "input_text" || part.type === "output_text") return part.text ?? "";
      return part.transcript ?? part.text ?? "";
    })
    .filter(Boolean)
    .join(" ")
    .trim();
}

export function normalizeVoiceEvent(event: RealtimeServerEvent): NormalizedVoiceEvent | null {
  if (!event.type) return null;
  const itemRole = event.item?.role === "assistant" || event.item?.role === "user" ? event.item.role : undefined;
  const transcript = event.transcript?.trim();
  const itemText = extractRealtimeItemText(event);

  return {
    eventType: event.type,
    providerEventId: event.event_id,
    providerItemId: event.item?.id ?? event.item_id,
    role: itemRole,
    text: transcript || itemText || event.error?.message || event.response?.status_details?.error?.message
  };
}

export function isCompletedUserAudioEvent(event: RealtimeServerEvent) {
  return event.type === "conversation.item.done" && event.item?.role === "user" && Boolean(extractRealtimeItemText(event));
}

export function isCompletedUserTranscriptionEvent(event: RealtimeServerEvent) {
  return event.type === "conversation.item.input_audio_transcription.completed" && Boolean(event.transcript?.trim());
}

export function isCompletedAssistantAudioEvent(event: RealtimeServerEvent) {
  return event.type === "conversation.item.done" && event.item?.role === "assistant" && Boolean(extractRealtimeItemText(event));
}

export function isSessionCreatedEvent(event: RealtimeServerEvent) {
  return event.type === "session.created" && Boolean(event.session?.id);
}
