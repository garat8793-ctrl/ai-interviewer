import type { ExtractionField } from "./types";

const fieldIdPattern = /^[a-zA-Z][a-zA-Z0-9_]*$/;

export function sanitizeFieldId(label: string, fallbackIndex = 0): string {
  const normalized = label
    .trim()
    .replace(/[^a-zA-Z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");

  const id = normalized || `field_${fallbackIndex + 1}`;
  const prefixed = /^[a-zA-Z]/.test(id) ? id : `field_${id}`;
  return prefixed.replace(/_+/g, "_");
}

export function validateExtractionFields(fields: ExtractionField[]): string[] {
  const seen = new Set<string>();
  const errors: string[] = [];

  fields.forEach((field, index) => {
    if (!fieldIdPattern.test(field.id)) {
      errors.push(`Field ${index + 1} has an invalid id: ${field.id}`);
    }

    if (seen.has(field.id)) {
      errors.push(`Field id must be unique: ${field.id}`);
    }

    seen.add(field.id);
  });

  return errors;
}

export function buildExtractionJsonSchema(fields: ExtractionField[]) {
  const fieldProperties = Object.fromEntries(
    fields.map((field) => [
      field.id,
      {
        type: "object",
        additionalProperties: false,
        description: `${field.label}: ${field.description}`,
        properties: {
          value: {
            type: ["string", "null"],
            description: "The extracted answer, or null if not known."
          },
          confidence: {
            type: "number",
            minimum: 0,
            maximum: 1
          },
          evidenceQuotes: {
            type: "array",
            items: { type: "string" },
            description: "Short direct quotes from the user that support the value."
          },
          status: {
            type: "string",
            enum: ["unknown", "partial", "complete"]
          },
          notes: {
            type: "string"
          }
        },
        required: ["value", "confidence", "evidenceQuotes", "status", "notes"]
      }
    ])
  );

  return {
    type: "object",
    additionalProperties: false,
    properties: {
      fields: {
        type: "object",
        additionalProperties: false,
        properties: fieldProperties,
        required: fields.map((field) => field.id)
      },
      missingFields: {
        type: "array",
        items: { type: "string" }
      },
      interviewComplete: {
        type: "boolean"
      }
    },
    required: ["fields", "missingFields", "interviewComplete"]
  };
}
