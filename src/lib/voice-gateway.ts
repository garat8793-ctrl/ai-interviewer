import { createRequire } from "module";
import type WebSocketType from "ws";
import { processUserInterviewTurn, persistAssistantAudioTurn } from "./interview-engine";
import { prisma } from "./prisma";
import { buildRealtimeSessionConfig, buildSafetyIdentifier, getRealtimeModel, getRealtimeVoice } from "./realtime-config";
import { getSessionBundle } from "./session";
import { stringifyJson } from "./json";
import {
  extractRealtimeItemText,
  isCompletedAssistantAudioEvent,
  isCompletedUserAudioEvent,
  isCompletedUserTranscriptionEvent,
  isSessionCreatedEvent,
  normalizeVoiceEvent,
  type RealtimeServerEvent
} from "./voice-events";

process.env.WS_NO_BUFFER_UTIL = "1";
process.env.WS_NO_UTF_8_VALIDATE = "1";

const require = createRequire(import.meta.url);
const WebSocket = require("ws") as typeof WebSocketType;

type SidebandState = {
  voiceSessionId: string;
  interviewSessionId: string;
  socket: WebSocketType;
  processedItemIds: Set<string>;
  openingInstructions: string;
  openingStarted: boolean;
};

const sidebands = new Map<string, SidebandState>();

function sendRealtimeEvent(socket: WebSocketType, event: Record<string, unknown>) {
  if (socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify(event));
}

function responseCreate(instructions: string) {
  return {
    type: "response.create",
    response: {
      output_modalities: ["audio"],
      instructions
    }
  };
}

function sessionUpdate(instructions: string) {
  return {
    type: "session.update",
    session: {
      instructions
    }
  };
}

async function recordVoiceEvent(voiceSessionId: string, event: RealtimeServerEvent) {
  const normalized = normalizeVoiceEvent(event);
  if (!normalized) return;

  try {
    await prisma.voiceEvent.create({
      data: {
        voiceSessionId,
        eventType: normalized.eventType,
        providerEventId: normalized.providerEventId,
        providerItemId: normalized.providerItemId,
        role: normalized.role,
        text: normalized.text,
        rawEvent: stringifyJson(event)
      }
    });
  } catch (error) {
    console.warn("Could not record stale Realtime voice event.", error);
  }
}

async function markVoiceSessionFailed(voiceSessionId: string, failureReason: string) {
  await prisma.voiceSession.updateMany({
    where: { id: voiceSessionId, status: { in: ["connecting", "active"] } },
    data: { status: "failed", failureReason }
  });
}

async function isVoiceSessionProcessable(state: SidebandState) {
  const voiceSession = await prisma.voiceSession.findUnique({
    where: { id: state.voiceSessionId },
    select: { status: true, interviewSessionId: true }
  });

  return Boolean(
    voiceSession &&
      voiceSession.interviewSessionId === state.interviewSessionId &&
      ["connecting", "active"].includes(voiceSession.status)
  );
}

async function handleRealtimeServerEvent(state: SidebandState, event: RealtimeServerEvent) {
  if (!(await isVoiceSessionProcessable(state))) {
    sidebands.delete(state.voiceSessionId);
    return;
  }

  await recordVoiceEvent(state.voiceSessionId, event);

  if (isSessionCreatedEvent(event)) {
    await prisma.voiceSession.updateMany({
      where: { id: state.voiceSessionId, status: { in: ["connecting", "active"] } },
      data: { providerSessionId: event.session?.id, status: "active" }
    });
    if (!state.openingStarted) {
      state.openingStarted = true;
      sendRealtimeEvent(state.socket, responseCreate(state.openingInstructions));
    }
    return;
  }

  if (event.type === "error" || event.response?.status === "failed") {
    await markVoiceSessionFailed(state.voiceSessionId, event.error?.message || event.response?.status_details?.error?.message || "Realtime sideband error");
    return;
  }

  if (isCompletedUserTranscriptionEvent(event) || isCompletedUserAudioEvent(event)) {
    const providerItemId = event.item?.id ?? event.item_id;
    if (providerItemId && state.processedItemIds.has(providerItemId)) return;
    if (providerItemId) state.processedItemIds.add(providerItemId);

    const text = event.transcript?.trim() || extractRealtimeItemText(event);
    const result = await processUserInterviewTurn({
      sessionId: state.interviewSessionId,
      content: text,
      modality: "audio",
      createAssistantTurn: false
    });

    if (!result) {
      sendRealtimeEvent(state.socket, responseCreate("The interview session could not be found. Say this briefly and stop asking questions."));
      return;
    }

    if (result.realtimeInstructions) {
      sendRealtimeEvent(state.socket, sessionUpdate(result.realtimeInstructions));
    }

    if (result.status === "blocked" || result.status === "terminated") {
      const assistantText = result.assistantTurn?.content || "I need to keep this interview within scope. Let's return to the configured interview topic.";
      sendRealtimeEvent(state.socket, responseCreate(`Say exactly this to the interviewee, then wait: ${assistantText}`));
      return;
    }

    sendRealtimeEvent(
      state.socket,
      responseCreate(
        [
          "Use the updated interview instructions and transcript state.",
          "Briefly acknowledge the interviewee's latest answer without repeating it back.",
          "Use that context as a natural bridge.",
          "Ask the next single natural interviewer question.",
          "Keep the response concise and spoken."
        ].join(" ")
      )
    );
    return;
  }

  if (isCompletedAssistantAudioEvent(event)) {
    const providerItemId = event.item?.id ?? event.item_id;
    if (providerItemId && state.processedItemIds.has(providerItemId)) return;
    if (providerItemId) state.processedItemIds.add(providerItemId);
    await persistAssistantAudioTurn({ sessionId: state.interviewSessionId, content: extractRealtimeItemText(event) });
  }
}

function connectSideband(args: {
  voiceSessionId: string;
  interviewSessionId: string;
  callId: string;
  openingInstructions: string;
}) {
  return new Promise<void>((resolve, reject) => {
    const socket = new WebSocket(`wss://api.openai.com/v1/realtime?call_id=${encodeURIComponent(args.callId)}`, {
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
      }
    });
    const state: SidebandState = {
      voiceSessionId: args.voiceSessionId,
      interviewSessionId: args.interviewSessionId,
      socket,
      processedItemIds: new Set(),
      openingInstructions: args.openingInstructions,
      openingStarted: false
    };
    sidebands.set(args.voiceSessionId, state);
    const timeout = setTimeout(() => {
      reject(new Error("Realtime sideband connection timed out."));
    }, 10_000);

    socket.once("open", () => {
      clearTimeout(timeout);
      state.openingStarted = true;
      sendRealtimeEvent(socket, responseCreate(args.openingInstructions));
      void prisma.voiceSession.updateMany({
        where: { id: args.voiceSessionId, status: "connecting" },
        data: { status: "active" }
      });
      resolve();
    });

    socket.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    socket.on("message", (message) => {
      let event: RealtimeServerEvent;
      try {
        event = JSON.parse(message.toString()) as RealtimeServerEvent;
      } catch {
        return;
      }
      void handleRealtimeServerEvent(state, event).catch(async (error: unknown) => {
        await markVoiceSessionFailed(args.voiceSessionId, error instanceof Error ? error.message : "Realtime sideband event handling failed").catch((updateError: unknown) => {
          console.warn("Could not mark stale Realtime voice session failed.", updateError);
        });
      });
    });

    socket.once("close", () => {
      sidebands.delete(args.voiceSessionId);
      void prisma.voiceSession.updateMany({
        where: { id: args.voiceSessionId, status: { in: ["connecting", "active"] } },
        data: { status: "ended", endedAt: new Date() }
      });
    });
  });
}

export async function createVoiceCall(args: { interviewSessionId: string; offerSdp: string; openingMessage?: string }) {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is required for Realtime voice.");
  }
  const bundle = await getSessionBundle(args.interviewSessionId);
  if (!bundle) {
    throw new Error("Interview not found.");
  }
  if (bundle.session.status !== "active") {
    throw new Error("Interview is not active.");
  }

  const sessionConfig = buildRealtimeSessionConfig(bundle, args.openingMessage);
  const formData = new FormData();
  formData.set("sdp", args.offerSdp);
  formData.set("session", JSON.stringify(sessionConfig));

  const response = await fetch("https://api.openai.com/v1/realtime/calls", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "OpenAI-Safety-Identifier": buildSafetyIdentifier(args.interviewSessionId)
    },
    body: formData
  });

  const answerSdp = await response.text();
  if (!response.ok) {
    throw new Error(answerSdp || "Could not create Realtime WebRTC call.");
  }

  const location = response.headers.get("Location") || response.headers.get("location") || "";
  const callId = location.split("/").filter(Boolean).pop() || "";
  if (!callId) {
    throw new Error("Realtime call response did not include a call id.");
  }

  const voiceSession = await prisma.voiceSession.create({
    data: {
      interviewSessionId: args.interviewSessionId,
      providerCallId: callId,
      status: "connecting",
      model: getRealtimeModel(),
      voice: getRealtimeVoice()
    }
  });

  try {
    await connectSideband({
      voiceSessionId: voiceSession.id,
      interviewSessionId: args.interviewSessionId,
      callId,
      openingInstructions: sessionConfig.instructions
    });
  } catch (error) {
    await markVoiceSessionFailed(voiceSession.id, error instanceof Error ? error.message : "Could not connect Realtime sideband.");
    throw error;
  }

  return {
    answerSdp,
    callId,
    voiceSessionId: voiceSession.id,
    model: voiceSession.model,
    voice: voiceSession.voice
  };
}

export async function closeVoiceSession(voiceSessionId: string) {
  const sideband = sidebands.get(voiceSessionId);
  if (sideband) {
    sideband.socket.close();
    sidebands.delete(voiceSessionId);
  }

  await prisma.voiceSession.updateMany({
    where: { id: voiceSessionId, status: { in: ["connecting", "active", "failed"] } },
    data: { status: "ended", endedAt: new Date() }
  });
}

export async function startVoiceSession(voiceSessionId: string) {
  const sideband = sidebands.get(voiceSessionId);
  if (!sideband) {
    await prisma.voiceSession.updateMany({
      where: { id: voiceSessionId, status: "connecting" },
      data: {
        status: "failed",
        failureReason: "Realtime sideband was not available in this server context."
      }
    });
    return;
  }

  sendRealtimeEvent(sideband.socket, responseCreate(sideband.openingInstructions));
  await prisma.voiceSession.updateMany({
    where: { id: voiceSessionId, status: "connecting" },
    data: { status: "active" }
  });
}
