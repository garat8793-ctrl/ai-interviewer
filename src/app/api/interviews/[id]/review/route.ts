import { NextResponse } from "next/server";
import { stringifyJson } from "@/lib/json";
import { updateSessionState } from "@/lib/session";
import { reviewInputSchema } from "@/lib/validation";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const input = reviewInputSchema.parse(await request.json());
  const extraction = input.extraction as { missingFields?: string[] };

  await updateSessionState({
    id,
    summary: input.summary,
    extraction: {
      fields: (input.extraction as { fields?: Record<string, never> }).fields ?? {},
      missingFields: extraction.missingFields ?? [],
      interviewComplete: (input.extraction as { interviewComplete?: boolean }).interviewComplete ?? false
    },
    reviewState: "approved",
    status: "approved"
  });

  return NextResponse.json({ ok: true, extraction: stringifyJson(input.extraction), summary: input.summary });
}
