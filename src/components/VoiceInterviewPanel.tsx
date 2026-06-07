"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Bug, MicOff, Radio } from "lucide-react";
import { Button } from "@/components/ui";
import type { ExtractionResult, TranscriptTurn } from "@/lib/types";

type SessionState = {
  id: string;
  status: string;
  reviewState: string;
  transcript: TranscriptTurn[];
  extraction: ExtractionResult | null;
  summary: string;
};

type RealtimeServerEvent = {
  type?: string;
  delta?: string;
  transcript?: string;
  error?: { message?: string };
  response?: { status?: string; status_details?: { error?: { message?: string } } };
  item?: {
    role?: string;
    content?: Array<{
      transcript?: string;
      text?: string;
      type?: string;
    }>;
  };
};

type VoicePhase = "idle" | "permission" | "connecting" | "listening" | "user-speaking" | "processing" | "speaking" | "reconnecting" | "failed";

type VoiceCallResponse = {
  answerSdp: string;
  callId: string;
  voiceSessionId: string;
  model: string;
  voice: string;
};

function isVoiceCallResponse(value: VoiceCallResponse | { error?: string }): value is VoiceCallResponse {
  return "answerSdp" in value && "voiceSessionId" in value;
}

type InterviewDetailResponse = {
  session: {
    id: string;
    status: string;
    summaryDraft: string;
    reviewState: string;
  };
  transcript: TranscriptTurn[];
  extraction: ExtractionResult;
};

function isInterviewDetailResponse(value: InterviewDetailResponse | { error?: string }): value is InterviewDetailResponse {
  return "session" in value && "transcript" in value && "extraction" in value;
}

function phaseLabel(phase: VoicePhase, connected: boolean, connecting: boolean) {
  if (connecting) return "Connecting";
  if (!connected) return phase === "failed" ? "Needs attention" : "Disconnected";
  return {
    idle: "Connected",
    permission: "Permission",
    connecting: "Connecting",
    listening: "Listening",
    "user-speaking": "Hearing you",
    processing: "Processing",
    speaking: "Speaking",
    reconnecting: "Reconnecting",
    failed: "Needs attention"
  }[phase];
}

function eventText(event: RealtimeServerEvent) {
  return event.item?.content
    ?.map((part) => part.transcript || part.text || "")
    .filter(Boolean)
    .join(" ")
    .trim() || event.transcript?.trim() || "";
}

function InterviewerAvatar({ phase, connected }: { phase: VoicePhase; connected: boolean }) {
  const speaking = phase === "speaking";
  const listening = phase === "listening" || phase === "user-speaking";
  const processing = phase === "processing" || phase === "connecting" || phase === "permission";
  const failed = phase === "failed";

  return (
    <div className="flex items-center gap-4">
      <div
        className={`voice-avatar relative grid h-28 w-28 shrink-0 place-items-center rounded-full border bg-white shadow-soft ${
          speaking
            ? "voice-avatar-speaking border-teal-600"
            : failed
              ? "border-red-200"
              : connected
                ? "border-teal-100"
                : "border-line"
        }`}
        aria-hidden="true"
      >
        <div className={`voice-avatar-ring absolute inset-0 rounded-full ${speaking ? "voice-avatar-ring-speaking" : listening ? "voice-avatar-ring-listening" : ""}`} />
        <div className="relative grid h-20 w-20 place-items-center rounded-full bg-[linear-gradient(145deg,#e8fbf9,#ffffff_55%,#d7ecec)]">
          <div className="absolute top-5 flex w-10 justify-between">
            <span className={`h-2 w-2 rounded-full bg-ink ${processing ? "voice-avatar-eye-thinking" : ""}`} />
            <span className={`h-2 w-2 rounded-full bg-ink ${processing ? "voice-avatar-eye-thinking" : ""}`} />
          </div>
          <div
            className={`absolute bottom-5 rounded-full bg-teal-700 transition-all ${
              speaking ? "voice-avatar-mouth-speaking h-4 w-8" : listening ? "h-1.5 w-8" : failed ? "h-1 w-6 bg-red-500" : "h-2 w-6"
            }`}
          />
          {processing ? <div className="absolute bottom-4 h-1 w-10 animate-pulse rounded-full bg-teal-100" /> : null}
        </div>
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-teal-800">Interviewer avatar</p>
        <p className="mt-1 text-sm font-semibold text-ink">
          {failed ? "Needs attention" : speaking ? "Speaking" : listening ? "Listening" : processing ? "Preparing" : connected ? "Ready" : "Offline"}
        </p>
      </div>
    </div>
  );
}

export function VoiceInterviewPanel({
  session,
  busy,
  autoConnect,
  onSessionUpdate,
  onReviewJson,
  onError
}: {
  session: SessionState | null;
  busy: boolean;
  autoConnect: boolean;
  onSessionUpdate: (session: SessionState) => void;
  onReviewJson: (json: string) => void;
  onError: (message: string) => void;
}) {
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [status, setStatus] = useState("");
  const [lastEvent, setLastEvent] = useState("");
  const [eventCount, setEventCount] = useState(0);
  const [micStatus, setMicStatus] = useState("");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [userTranscript, setUserTranscript] = useState("");
  const [assistantTranscript, setAssistantTranscript] = useState("");
  const [voiceSessionId, setVoiceSessionId] = useState("");
  const [model, setModel] = useState("");
  const [voice, setVoice] = useState("");
  const [showDebug, setShowDebug] = useState(false);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const refreshTimerRef = useRef<number | null>(null);
  const autoStartedSessionRef = useRef("");

  const label = useMemo(() => phaseLabel(phase, connected, connecting), [connected, connecting, phase]);

  async function refreshDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "audioinput");
      setDevices(inputs);
      setSelectedDeviceId((current) => current || inputs[0]?.deviceId || "");
    } catch {
      setMicStatus("Could not list microphone devices.");
    }
  }

  async function refreshSessionSoon(delay = 600) {
    if (!session?.id) return;
    if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/interviews/${session.id}`);
        const data = (await response.json()) as InterviewDetailResponse | { error?: string };
        if (!response.ok || !isInterviewDetailResponse(data)) throw new Error("error" in data ? data.error : "Could not refresh interview");
        const nextSession = {
          id: data.session.id,
          status: data.session.status,
          reviewState: data.session.reviewState,
          transcript: data.transcript,
          extraction: data.extraction,
          summary: data.session.summaryDraft
        };
        onSessionUpdate(nextSession);
        onReviewJson(JSON.stringify(data.extraction, null, 2));
      } catch (error) {
        onError(error instanceof Error ? error.message : "Could not refresh voice transcript");
      }
    }, delay);
  }

  function handleRealtimeEvent(event: RealtimeServerEvent) {
    if (!event.type) return;
    setLastEvent(event.type);
    setEventCount((current) => current + 1);

    if (event.type === "session.created") {
      setStatus("Realtime voice connected. The server will manage interview turns.");
      setPhase("listening");
      return;
    }
    if (event.type === "error") {
      setStatus(event.error?.message || "Realtime voice error.");
      setPhase("failed");
      return;
    }
    if (event.type === "input_audio_buffer.speech_started") {
      setStatus("Listening to your response...");
      setPhase("user-speaking");
      return;
    }
    if (event.type === "input_audio_buffer.speech_stopped") {
      setStatus("Processing what you said...");
      setPhase("processing");
      return;
    }
    if (event.type === "conversation.item.input_audio_transcription.completed") {
      const transcript = event.transcript?.trim() || "";
      if (transcript) setUserTranscript(transcript);
      setStatus("Server is updating interview state...");
      setPhase("processing");
      void refreshSessionSoon();
      return;
    }
    if (event.type === "response.created") {
      setAssistantTranscript("");
      setStatus("Interviewer is preparing a response...");
      setPhase("processing");
      return;
    }
    if (event.type === "response.output_audio.delta" || event.type === "response.audio.delta" || event.type === "output_audio_buffer.started") {
      setStatus("Interviewer is speaking...");
      setPhase("speaking");
      return;
    }
    if (event.type === "response.output_audio_transcript.delta" || event.type === "response.audio_transcript.delta") {
      setAssistantTranscript((current) => `${current}${event.delta ?? ""}`);
      setStatus("Interviewer is speaking...");
      setPhase("speaking");
      return;
    }
    if (event.type === "response.output_audio_transcript.done" || event.type === "response.audio_transcript.done") {
      const transcript = event.transcript?.trim() || "";
      if (transcript) setAssistantTranscript(transcript);
      setStatus("Listening for your next response...");
      setPhase("listening");
      void refreshSessionSoon();
      return;
    }
    if (event.type === "conversation.item.done") {
      const text = eventText(event);
      if (event.item?.role === "user" && text) setUserTranscript(text);
      if (event.item?.role === "assistant" && text) setAssistantTranscript(text);
      setStatus(event.item?.role === "assistant" ? "Listening for your next response..." : "Server is updating interview state...");
      setPhase(event.item?.role === "assistant" ? "listening" : "processing");
      void refreshSessionSoon();
      return;
    }
    if (event.type === "response.done") {
      if (event.response?.status === "failed") {
        setStatus(event.response.status_details?.error?.message || "Realtime response failed.");
        setPhase("failed");
      } else {
        setStatus("Listening for your next response...");
        setPhase("listening");
        void refreshSessionSoon();
      }
    }
  }

  async function connect() {
    if (!session || session.status !== "active" || connecting || connected) return;
    setConnecting(true);
    setPhase("permission");
    setStatus("Requesting microphone permission...");
    setLastEvent("");
    setEventCount(0);
    setUserTranscript("");
    setAssistantTranscript("");
    onError("");

    try {
      const pc = new RTCPeerConnection();
      pcRef.current = pc;
      const audioElement = document.createElement("audio");
      audioElement.autoplay = true;
      audioRef.current = audioElement;
      pc.ontrack = (event) => {
        audioElement.srcObject = event.streams[0];
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          setConnected(true);
          setPhase("listening");
        }
        if (pc.connectionState === "disconnected") {
          setPhase("reconnecting");
          setStatus("Realtime transport disconnected. Trying to recover...");
        }
        if (pc.connectionState === "failed") {
          setPhase("failed");
          setStatus("Realtime transport failed. Disconnect and reconnect.");
        }
      };

      const mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(selectedDeviceId ? { deviceId: { exact: selectedDeviceId } } : {})
        }
      });
      streamRef.current = mediaStream;
      const [track] = mediaStream.getAudioTracks();
      if (!track) throw new Error("No microphone track was provided by the browser.");
      pc.addTrack(track, mediaStream);
      setMicStatus(`Microphone connected${track.label ? `: ${track.label}` : "."}`);
      track.addEventListener("mute", () => setMicStatus("Microphone track is muted by the browser or device."));
      track.addEventListener("unmute", () => setMicStatus(`Microphone connected${track.label ? `: ${track.label}` : "."}`));
      track.addEventListener("ended", () => setMicStatus("Microphone track ended."));
      void refreshDevices();

      const dataChannel = pc.createDataChannel("oai-events");
      dcRef.current = dataChannel;
      dataChannel.addEventListener("message", (event) => {
        try {
          handleRealtimeEvent(JSON.parse(event.data as string) as RealtimeServerEvent);
        } catch {
          // Ignore non-JSON transport messages.
        }
      });

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (!offer.sdp) throw new Error("Browser did not create a WebRTC SDP offer.");
      setPhase("connecting");
      setStatus("Creating server-controlled Realtime session...");
      const openingMessage = session.transcript.find((turn) => turn.role === "assistant")?.content || "";
      const response = await fetch("/api/realtime/calls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: session.id, offerSdp: offer.sdp, openingMessage })
      });
      const data = (await response.json()) as VoiceCallResponse | { error?: string };
      if (!response.ok || !isVoiceCallResponse(data)) throw new Error("error" in data ? data.error : "Could not create Realtime call.");

      setVoiceSessionId(data.voiceSessionId);
      setModel(data.model);
      setVoice(data.voice);
      await pc.setRemoteDescription({ type: "answer", sdp: data.answerSdp });

      setConnected(true);
      setStatus("Realtime voice connected. Opening question is playing.");
      setPhase("speaking");
    } catch (error) {
      disconnect(false);
      const message = error instanceof Error ? error.message : "Could not connect Realtime voice.";
      onError(message);
      setStatus(message);
      setPhase("failed");
    } finally {
      setConnecting(false);
    }
  }

  function disconnect(notifyServer = true) {
    const currentVoiceSessionId = voiceSessionId;
    dcRef.current?.close();
    dcRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (audioRef.current) {
      audioRef.current.srcObject = null;
      audioRef.current = null;
    }
    setConnected(false);
    setConnecting(false);
    setPhase("idle");
    setStatus("");
    setMicStatus("");
    setVoiceSessionId("");
    if (notifyServer && currentVoiceSessionId) {
      void fetch(`/api/realtime/voice-sessions/${currentVoiceSessionId}`, { method: "DELETE" });
    }
  }

  useEffect(() => {
    void refreshDevices();
    return () => {
      if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
      disconnect();
    };
    // cleanup only on unmount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!autoConnect || !session || session.status !== "active") return;
    if (autoStartedSessionRef.current === session.id) return;
    autoStartedSessionRef.current = session.id;
    void connect();
    // auto-connect should run only when a new voice session is first mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoConnect, session?.id, session?.status]);

  return (
    <div className="grid gap-3 rounded-lg border border-teal-100 bg-teal-50/60 p-3">
      <div className="grid gap-4 lg:grid-cols-[minmax(220px,0.38fr)_minmax(0,1fr)_auto] lg:items-center">
        <InterviewerAvatar phase={phase} connected={connected} />
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-teal-800">Realtime voice</p>
          <p className="mt-1 text-sm leading-5 text-muted">
            {!session || session.status !== "active"
              ? "Start an interview to connect the microphone to OpenAI Realtime."
              : status || "Connect once, then speak naturally. The server controls turns, safety, extraction, and audit logging."}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                phase === "failed"
                  ? "border-red-200 bg-red-50 text-red-700"
                  : connected || connecting
                    ? "border-teal-200 bg-white text-teal-800"
                    : "border-line bg-white text-muted"
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${phase === "failed" ? "bg-red-500" : connected || connecting ? "animate-pulse bg-teal-600" : "bg-muted"}`} />
              {label}
            </span>
            <button
              type="button"
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                showDebug ? "border-teal-600 bg-white text-teal-800" : "border-line bg-white text-muted hover:border-teal-200 hover:text-teal-800"
              }`}
              onClick={() => setShowDebug((current) => !current)}
              aria-expanded={showDebug}
            >
              <Bug size={13} /> Debug
            </button>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 lg:justify-end">
          <Button type="button" variant={connected ? "ghost" : "secondary"} onClick={() => void connect()} disabled={!session || session.status !== "active" || connecting || connected || busy}>
            <Radio size={16} />
            {connecting ? "Connecting" : connected ? "Connected" : "Connect"}
          </Button>
          <Button type="button" variant="ghost" onClick={() => disconnect()} disabled={!connected && !connecting}>
            <MicOff size={16} /> Disconnect
          </Button>
        </div>
      </div>
      {showDebug ? (
        <div className="grid gap-3 rounded-md border border-teal-100 bg-white p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-line bg-white px-2.5 py-1 text-xs font-semibold text-muted">Events {eventCount}</span>
            {lastEvent ? <span className="max-w-full truncate rounded-full border border-line bg-white px-2.5 py-1 text-xs font-semibold text-muted">{lastEvent}</span> : null}
            {model ? <span className="rounded-full border border-line bg-white px-2.5 py-1 text-xs font-semibold text-muted">{model}</span> : null}
            {voice ? <span className="rounded-full border border-line bg-white px-2.5 py-1 text-xs font-semibold text-muted">Voice {voice}</span> : null}
          </div>
          {connected ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { key: "listening", label: "Listening" },
                { key: "user-speaking", label: "Hearing you" },
                { key: "processing", label: "Processing" },
                { key: "speaking", label: "Speaking" }
              ].map((item) => (
                <div
                  key={item.key}
                  className={`rounded-md border px-2 py-1.5 text-center text-xs font-semibold ${
                    phase === item.key ? "border-teal-600 bg-teal-700 text-white" : "border-teal-100 bg-white text-muted"
                  }`}
                >
                  {item.label}
                </div>
              ))}
            </div>
          ) : null}
          {connected || connecting ? (
            <div className="grid gap-2">
              {micStatus ? <p className="text-xs leading-5 text-muted">{micStatus}</p> : null}
              {devices.length ? (
                <select
                  className="h-9 w-full max-w-md rounded-md border border-line bg-white px-2 text-xs font-semibold text-ink outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                  value={selectedDeviceId}
                  onChange={(event) => setSelectedDeviceId(event.target.value)}
                  disabled={connected || connecting}
                  aria-label="Microphone input"
                >
                  {devices.map((device, index) => (
                    <option key={device.deviceId || `audio-input-${index}`} value={device.deviceId}>
                      {device.label || `Microphone ${index + 1}`}
                    </option>
                  ))}
                </select>
              ) : null}
              <p className="text-xs leading-5 text-muted">Browser WebRTC handles audio only. Server sideband controls response creation, transcript persistence, and extraction.</p>
            </div>
          ) : null}
          {userTranscript || assistantTranscript ? (
            <div className="grid gap-2 rounded-md border border-teal-100 bg-teal-50/50 p-3 text-sm leading-5">
              {userTranscript ? (
                <div className="grid gap-1">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">You said</span>
                    <span className="text-xs font-semibold text-teal-700">Server processed</span>
                  </div>
                  <p className="text-ink">{userTranscript}</p>
                </div>
              ) : null}
              {assistantTranscript ? (
                <div className="grid gap-1">
                  <span className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Interviewer said</span>
                  <p className="text-ink">{assistantTranscript}</p>
                </div>
              ) : null}
            </div>
          ) : null}
          {!connected && !connecting && !userTranscript && !assistantTranscript && !eventCount ? (
            <p className="text-xs leading-5 text-muted">No debug events for this voice connection yet.</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
