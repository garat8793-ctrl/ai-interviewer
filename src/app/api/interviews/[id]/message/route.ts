import { NextResponse } from "next/server";
import { processUserInterviewTurn } from "@/lib/interview-engine";
import { getSessionBundle } from "@/lib/session";
import { composeAnswerWithPills } from "@/lib/suggestions";
import { messageInputSchema } from "@/lib/validation";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const input = messageInputSchema.parse(await request.json());
  const bundle = await getSessionBundle(id);

  if (!bundle) {
    return NextResponse.json({ error: "Interview not found" }, { status: 404 });
  }

  if (bundle.session.status !== "active") {
    return NextResponse.json({ error: "Interview is not active" }, { status: 400 });
  }

  const composedMessage = composeAnswerWithPills(input.message, input.selectedPills);
  if (!composedMessage) {
    return NextResponse.json({ error: "message or selectedPills is required" }, { status: 400 });
  }

  const result = await processUserInterviewTurn({
    sessionId: id,
    content: composedMessage,
    modality: "text",
    selectedPills: input.selectedPills,
    createAssistantTurn: true
  });

  if (!result) {
    return NextResponse.json({ error: "Interview not found" }, { status: 404 });
  }

  return NextResponse.json({
    assistantTurn: result.assistantTurn,
    transcript: result.transcript,
    extraction: result.extraction,
    suggestedPills: result.suggestedPills,
    session: result.session,
    safety: result.safety
      ? {
          status: result.safety.decision.status,
          terminated: result.safety.terminated,
          reason: result.safety.decision.reason
        }
      : undefined
  });
}
