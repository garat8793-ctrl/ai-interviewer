import OpenAI from "openai";
import { buildExtractionJsonSchema } from "./schema";
import type { ExtractionField, ExtractionResult, FieldExtraction, TranscriptTurn } from "./types";

const defaultModel = process.env.OPENAI_MODEL || "gpt-5.1";

function getClient() {
  if (!process.env.OPENAI_API_KEY) return null;
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

function extractResponseText(response: unknown): string {
  const typed = response as { output_text?: string; output?: Array<{ content?: Array<{ text?: string }> }> };
  if (typed.output_text) return typed.output_text;

  return (
    typed.output
      ?.flatMap((item) => item.content ?? [])
      .map((content) => content.text)
      .filter(Boolean)
      .join("\n") || ""
  );
}

function normalizeGeneratedText(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013|\u2014/g, "-")
    .replace(/\u2026/g, "...");
}

export async function generateText(prompt: string, fallback: string, model = defaultModel): Promise<string> {
  const client = getClient();
  if (!client) return normalizeGeneratedText(fallback);

  try {
    const response = await client.responses.create({
      model,
      input: prompt
    });

    return normalizeGeneratedText(extractResponseText(response) || fallback);
  } catch (error) {
    console.error("OpenAI text generation failed; using local fallback.", error);
    return normalizeGeneratedText(fallback);
  }
}

export async function generateExtraction(
  prompt: string,
  fields: ExtractionField[],
  transcript: TranscriptTurn[],
  model = defaultModel,
  previousExtraction?: ExtractionResult
): Promise<ExtractionResult> {
  const client = getClient();
  if (!client) return mergeExtractionSnapshots(fields, previousExtraction, fallbackExtraction(fields, transcript));

  try {
    const response = await client.responses.create({
      model,
      input: prompt,
      text: {
        format: {
          type: "json_schema",
          name: "interview_extraction",
          strict: true,
          schema: buildExtractionJsonSchema(fields)
        }
      }
    });

    const text = extractResponseText(response);
    if (!text) return mergeExtractionSnapshots(fields, previousExtraction, fallbackExtraction(fields, transcript));

    return mergeExtractionSnapshots(fields, previousExtraction, JSON.parse(text) as ExtractionResult);
  } catch (error) {
    console.error("OpenAI extraction failed; using local fallback.", error);
    return mergeExtractionSnapshots(fields, previousExtraction, fallbackExtraction(fields, transcript));
  }
}

export function mergeExtractionSnapshots(
  fields: ExtractionField[],
  previousExtraction: ExtractionResult | undefined,
  nextExtraction: ExtractionResult
): ExtractionResult {
  if (!previousExtraction) return nextExtraction;

  const mergedFields: Record<string, FieldExtraction> = {};

  for (const field of fields) {
    const previous = previousExtraction.fields[field.id];
    const next = nextExtraction.fields[field.id];
    const previousHasAnswer = Boolean(previous?.value && previous.status !== "unknown");
    const nextHasAnswer = Boolean(next?.value && next.status !== "unknown");

    mergedFields[field.id] = nextHasAnswer || !previousHasAnswer
      ? next ?? {
          value: null,
          confidence: 0,
          evidenceQuotes: [],
          status: "unknown",
          notes: "No extraction returned for this field."
        }
      : previous;
  }

  const explicitlyMissing = new Set([...previousExtraction.missingFields, ...nextExtraction.missingFields]);
  const missingFields = fields
    .filter((field) => (field.required || explicitlyMissing.has(field.id)) && mergedFields[field.id]?.status !== "complete")
    .map((field) => field.id);

  return {
    fields: mergedFields,
    missingFields,
    interviewComplete: missingFields.length === 0
  };
}

export function fallbackSeedScript(topic: string, fields: ExtractionField[], requiredQuestions: string[], interestAreas: string[]): string {
  return [
    `Opening: Thanks for taking the time. I want to understand your context around ${topic} so we can capture useful detail for the next workflow.`,
    `Discovery objectives: build enough understanding across ${fields.map((field) => field.label).join(", ")}.`,
    `Required coverage areas: ${requiredQuestions.length ? requiredQuestions.join(" | ") : "Use the required extraction fields as the minimum coverage areas."}`,
    `Interest areas for deeper exploration: ${interestAreas.length ? interestAreas.join(", ") : "unclear, high-impact, or incomplete answers"}.`,
    "Adaptive probing guidance: follow relevant user-introduced workflow pain points, operational challenges, or AI opportunities before returning naturally to any remaining coverage areas.",
    "Closing criteria: required fields and coverage areas are complete, unknown, or explicitly not available."
  ].join("\n\n");
}

export function fallbackInterviewerReply(fields: ExtractionField[], extraction: ExtractionResult | null): string {
  const incompleteRequired = fields.find((field) => {
    if (!field.required) return false;
    const status = extraction?.fields[field.id]?.status;
    return status !== "complete";
  });

  const next = incompleteRequired ?? fields.find((field) => extraction?.fields[field.id]?.status !== "complete") ?? fields[0];
  return `To round out the picture, could you tell me more about ${next.label.toLowerCase()}? ${next.description}`;
}

export function extractUsableOpening(seedScript: string): string | null {
  const lines = seedScript
    .split("\n")
    .map((line) => line.trim().replace(/^[-*#\d.\s]+/, "").trim())
    .filter(Boolean);

  const badHeading =
    /^(opening|greet and set context|set expectations|interview goals|discovery objectives|required coverage areas|interest areas for deeper exploration|adaptive probing guidance|closing criteria|suggested flow|mandatory questions)$/i;
  const quotedLine = lines.find((line) => /["“”]/.test(line) && !badHeading.test(line));

  if (quotedLine) {
    return quotedLine
      .replace(/^["“”]+|["“”]+$/g, "")
      .replace(/^[“"]|[”"]$/g, "")
      .trim();
  }

  const openingLine = lines.find((line) => {
    if (badHeading.test(line)) return false;
    return line.toLowerCase().startsWith("opening:") && line.replace(/^opening:\s*/i, "").trim().length > 20;
  });

  if (openingLine) {
    return openingLine.replace(/^opening:\s*/i, "").trim();
  }

  return null;
}

export function fallbackExtraction(fields: ExtractionField[], transcript: TranscriptTurn[]): ExtractionResult {
  const userText = transcript
    .filter((turn) => turn.role === "user")
    .map((turn) => turn.content)
    .join(" ");

  const resultFields: Record<string, FieldExtraction> = Object.fromEntries(
    fields.map((field) => {
      const hasSignal = userText.toLowerCase().includes(field.label.toLowerCase().split(" ")[0] ?? "");
      return [
        field.id,
        {
          value: hasSignal ? userText.slice(0, 500) : null,
          confidence: hasSignal ? 0.35 : 0,
          evidenceQuotes: hasSignal && userText ? [userText.slice(0, 180)] : [],
          status: hasSignal ? "partial" : "unknown",
          notes: hasSignal ? "Local fallback detected possibly relevant text; review required." : "No local fallback signal found."
        }
      ];
    })
  );

  const missingFields = fields
    .filter((field) => field.required && resultFields[field.id].status !== "complete")
    .map((field) => field.id);

  return {
    fields: resultFields,
    missingFields,
    interviewComplete: missingFields.length === 0
  };
}
