import { NextResponse } from "next/server";
import { createVoiceCall } from "@/lib/voice-gateway";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") || "";
    let sessionId = request.headers.get("x-interview-session-id") || "";
    let openingMessage = request.headers.get("x-opening-message") || "";
    let offerSdp = "";

    if (contentType.includes("application/json")) {
      const body = (await request.json()) as { sessionId?: string; offerSdp?: string; openingMessage?: string };
      sessionId = body.sessionId || sessionId;
      openingMessage = body.openingMessage || openingMessage;
      offerSdp = body.offerSdp || "";
    } else {
      offerSdp = await request.text();
    }

    if (!sessionId) {
      return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
    }
    if (!offerSdp.trim()) {
      return NextResponse.json({ error: "offerSdp is required" }, { status: 400 });
    }

    const call = await createVoiceCall({ interviewSessionId: sessionId, offerSdp, openingMessage });

    return NextResponse.json(call);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not create Realtime voice call" }, { status: 500 });
  }
}
