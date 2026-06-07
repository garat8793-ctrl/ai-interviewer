import { describe, expect, it } from "vitest";
import { buildExtractionJsonSchema, sanitizeFieldId, validateExtractionFields } from "@/lib/schema";
import type { ExtractionField } from "@/lib/types";

const fields: ExtractionField[] = [
  {
    id: "desired_outcome",
    label: "Desired outcome",
    description: "The target result.",
    required: true
  },
  {
    id: "blockers",
    label: "Blockers",
    description: "Known constraints.",
    required: false
  }
];

describe("schema helpers", () => {
  it("sanitizes labels into stable field ids", () => {
    expect(sanitizeFieldId("123 Desired Outcome!")).toBe("field_123_Desired_Outcome");
    expect(sanitizeFieldId("")).toBe("field_1");
  });

  it("validates invalid and duplicate field ids", () => {
    expect(validateExtractionFields([{ ...fields[0], id: "1bad" }, { ...fields[1], id: "1bad" }])).toEqual([
      "Field 1 has an invalid id: 1bad",
      "Field 2 has an invalid id: 1bad",
      "Field id must be unique: 1bad"
    ]);
  });

  it("builds strict structured output schema for all configured fields", () => {
    const schema = buildExtractionJsonSchema(fields);

    expect(schema.additionalProperties).toBe(false);
    expect(schema.properties.fields.required).toEqual(["desired_outcome", "blockers"]);
    expect(schema.properties.fields.properties.desired_outcome.required).toEqual([
      "value",
      "confidence",
      "evidenceQuotes",
      "status",
      "notes"
    ]);
  });
});
