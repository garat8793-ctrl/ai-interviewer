import { NextResponse } from "next/server";
import { persistAssistantAudioTurn, processUserInterviewTurn } from "@/lib/interview-engine";
import { getSessionBundle } from "@/lib/session";

type RealtimeTurnInput = {
  role?: "assistant" | "user";
  content?: string;
};

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const input = (await request.json()) as RealtimeTurnInput;
  const content = input.content?.trim() ?? "";

  if (input.role !== "assistant" && input.role !== "user") {
    return NextResponse.json({ error: "role must be assistant or user" }, { status: 400 });
  }

  if (!content) {
    return NextResponse.json({ error: "content is required" }, { status: 400 });
  }

  const bundle = await getSessionBundle(id);
  if (!bundle) {
    return NextResponse.json({ error: "Interview not found" }, { status: 404 });
  }

  if (bundle.session.status !== "active") {
    return NextResponse.json({ error: "Interview is not active" }, { status: 400 });
  }

  if (input.role === "user") {
    const result = await processUserInterviewTurn({
      sessionId: id,
      content,
      modality: "audio",
      createAssistantTurn: false
    });
    if (!result) {
      return NextResponse.json({ error: "Interview not found" }, { status: 404 });
    }
    return NextResponse.json({ transcript: result.transcript, extraction: result.extraction });
  }

  const result = await persistAssistantAudioTurn({ sessionId: id, content });
  return NextResponse.json(result ?? { transcript: bundle.transcript, extraction: bundle.extraction });
}
