import { NextResponse } from "next/server";
import { parseJson } from "@/lib/json";
import { prisma } from "@/lib/prisma";
import { generateTemplateQualityInsights } from "@/lib/quality-insights";
import type { ExtractionField } from "@/lib/types";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const template = await prisma.interviewTemplate.findUnique({
    where: { id },
    include: {
      sessions: {
        where: { status: { not: "active" } },
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          status: true,
          transcript: true,
          extractedDraft: true,
          summaryDraft: true,
          missingFields: true
        }
      }
    }
  });

  if (!template) {
    return NextResponse.json({ error: "Template not found" }, { status: 404 });
  }

  const insights = await generateTemplateQualityInsights({
    templateId: template.id,
    templateName: template.name,
    topic: template.topic,
    requiredQuestions: parseJson<string[]>(template.requiredQuestions, []),
    interestAreas: parseJson<string[]>(template.interestAreas, []),
    fields: parseJson<ExtractionField[]>(template.extractionFields, []),
    sessions: template.sessions,
    model: template.model
  });

  return NextResponse.json({ insights });
}
