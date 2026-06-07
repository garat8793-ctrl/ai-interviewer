import { NextResponse } from "next/server";
import { closeVoiceSession, startVoiceSession } from "@/lib/voice-gateway";

export const runtime = "nodejs";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  await closeVoiceSession(id);
  return NextResponse.json({ ok: true });
}

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  await startVoiceSession(id);
  return NextResponse.json({ ok: true });
}
