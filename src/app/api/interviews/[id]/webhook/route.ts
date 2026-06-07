import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionBundle } from "@/lib/session";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const { targetUrl, secret } = (await request.json()) as { targetUrl?: string; secret?: string };
  const bundle = await getSessionBundle(id);

  if (!bundle) {
    return NextResponse.json({ error: "Interview not found" }, { status: 404 });
  }

  if (!targetUrl) {
    return NextResponse.json({ error: "targetUrl is required" }, { status: 400 });
  }

  await prisma.webhookConfig.create({
    data: { targetUrl, secret }
  });

  const payload = {
    sessionId: bundle.session.id,
    templateName: bundle.template.name,
    topic: bundle.template.topic,
    extraction: bundle.extraction,
    summary: bundle.session.summaryDraft,
    transcript: bundle.transcript,
    sentAt: new Date().toISOString()
  };
  const body = JSON.stringify(payload);
  const headers: Record<string, string> = { "content-type": "application/json" };

  if (secret) {
    headers["x-ai-interviewer-signature"] = crypto.createHmac("sha256", secret).update(body).digest("hex");
  }

  const response = await fetch(targetUrl, {
    method: "POST",
    headers,
    body
  });

  return NextResponse.json({ ok: response.ok, status: response.status });
}
