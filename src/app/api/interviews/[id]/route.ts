import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionBundle } from "@/lib/session";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const bundle = await getSessionBundle(id);

  if (!bundle) {
    return NextResponse.json({ error: "Interview not found" }, { status: 404 });
  }

  return NextResponse.json({
    session: bundle.session,
    template: bundle.template,
    transcript: bundle.transcript,
    extraction: bundle.extraction
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = await prisma.interviewSession.findUnique({ where: { id } });

  if (!session) {
    return NextResponse.json({ error: "Interview not found" }, { status: 404 });
  }

  if (session.status !== "active") {
    const body = await request.json().catch(() => ({}));
    if ((body as { confirm?: boolean }).confirm !== true) {
      return NextResponse.json({ error: "Completed interview deletion requires confirm: true" }, { status: 400 });
    }
  }

  await prisma.interviewSession.delete({ where: { id } });

  return NextResponse.json({ ok: true });
}
