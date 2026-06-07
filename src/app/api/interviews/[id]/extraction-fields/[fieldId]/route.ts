import { NextResponse } from "next/server";
import { getSessionBundle, updateSessionState } from "@/lib/session";
import type { FieldExtraction } from "@/lib/types";

const emptyFieldExtraction: FieldExtraction = {
  value: null,
  confidence: 0,
  evidenceQuotes: [],
  status: "unknown",
  notes: "Marked not accurate by the interview reviewer. Revisit this field in the interview."
};

export async function POST(_request: Request, context: { params: Promise<{ id: string; fieldId: string }> }) {
  const { id, fieldId } = await context.params;
  const bundle = await getSessionBundle(id);

  if (!bundle) {
    return NextResponse.json({ error: "Interview not found" }, { status: 404 });
  }

  const field = bundle.fields.find((item) => item.id === fieldId);
  if (!field) {
    return NextResponse.json({ error: "Extraction field not found" }, { status: 404 });
  }

  if (!["active", "review"].includes(bundle.session.status)) {
    return NextResponse.json({ error: "Only active or review interviews can be corrected." }, { status: 400 });
  }

  const missingFields = Array.from(new Set([...bundle.extraction.missingFields, fieldId]));
  const extraction = {
    ...bundle.extraction,
    fields: {
      ...bundle.extraction.fields,
      [fieldId]: emptyFieldExtraction
    },
    missingFields,
    interviewComplete: false
  };

  await updateSessionState({ id, extraction, reviewState: bundle.session.reviewState === "approved" ? "pending" : bundle.session.reviewState });

  return NextResponse.json({ extraction });
}
