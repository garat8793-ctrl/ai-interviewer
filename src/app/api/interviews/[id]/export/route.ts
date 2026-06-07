import { NextResponse } from "next/server";
import { getSessionBundle } from "@/lib/session";
import type { InterviewBundle } from "@/lib/types";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const bundle = await getSessionBundle(id);

  if (!bundle) {
    return NextResponse.json({ error: "Interview not found" }, { status: 404 });
  }

  const payload: InterviewBundle = {
    sessionId: bundle.session.id,
    templateName: bundle.template.name,
    topic: bundle.template.topic,
    status: bundle.session.status,
    transcript: bundle.transcript,
    extraction: bundle.extraction,
    summary: bundle.session.summaryDraft,
    exportedAt: new Date().toISOString()
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="interview-${bundle.session.id}.json"`
    }
  });
}
