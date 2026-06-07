import { describe, expect, it } from "vitest";
import { buildKnowledgeBaseContext, normalizeKnowledgeBaseFiles } from "@/lib/knowledge-base";
import { templateInputSchema } from "@/lib/validation";

const baseTemplate = {
  name: "File KB Interview",
  topic: "Understand policy context",
  extractionFields: [{ id: "current_state", label: "Current state", description: "Current facts.", required: true }],
  requiredQuestions: [],
  interestAreas: []
};

describe("knowledge base files", () => {
  it("normalizes stored file objects and legacy string entries", () => {
    const files = normalizeKnowledgeBaseFiles([
      { id: "file-1", name: "policy.md", type: "text/markdown", size: 12, content: "Policy text", uploadedAt: "2026-05-21T00:00:00.000Z" },
      "Legacy note"
    ]);

    expect(files).toHaveLength(2);
    expect(files[0].name).toBe("policy.md");
    expect(files[1].name).toBe("Knowledge base note 2");
  });

  it("builds prompt context from pasted text and uploaded files", () => {
    const context = buildKnowledgeBaseContext("Pasted context", [
      { id: "file-1", name: "policy.md", type: "text/markdown", size: 12, content: "Uploaded policy text", uploadedAt: "2026-05-21T00:00:00.000Z" }
    ]);

    expect(context).toContain("Pasted context");
    expect(context).toContain("Uploaded knowledge base files");
    expect(context).toContain("File: policy.md");
    expect(context).toContain("Uploaded policy text");
  });

  it("allows file-only knowledge bases", () => {
    const result = templateInputSchema.safeParse({
      ...baseTemplate,
      knowledgeBase: "",
      knowledgeBaseFiles: [
        { id: "file-1", name: "policy.md", type: "text/markdown", size: 12, content: "Uploaded policy text", uploadedAt: "2026-05-21T00:00:00.000Z" }
      ]
    });

    expect(result.success).toBe(true);
  });

  it("requires pasted text or at least one file", () => {
    const result = templateInputSchema.safeParse({ ...baseTemplate, knowledgeBase: "", knowledgeBaseFiles: [] });
    expect(result.success).toBe(false);
  });
});
