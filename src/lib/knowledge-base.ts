import type { KnowledgeBaseFile } from "./types";

const maxFileChars = 12000;

export function normalizeKnowledgeBaseFiles(input: unknown): KnowledgeBaseFile[] {
  if (!Array.isArray(input)) return [];

  return input
    .map((item, index) => {
      if (typeof item === "string") {
        const content = item.trim();
        if (!content) return null;
        return {
          id: `legacy_${index + 1}`,
          name: `Knowledge base note ${index + 1}`,
          type: "text/plain",
          size: content.length,
          content,
          uploadedAt: new Date(0).toISOString()
        };
      }

      const candidate = item as Partial<KnowledgeBaseFile>;
      const content = candidate.content?.trim();
      const name = candidate.name?.trim();
      if (!content || !name) return null;

      return {
        id: candidate.id?.trim() || `file_${index + 1}`,
        name,
        type: candidate.type?.trim() || "text/plain",
        size: Number.isFinite(candidate.size) ? Number(candidate.size) : content.length,
        content,
        uploadedAt: candidate.uploadedAt?.trim() || new Date().toISOString()
      };
    })
    .filter((item): item is KnowledgeBaseFile => Boolean(item));
}

export function buildKnowledgeBaseContext(knowledgeBase: string, files: KnowledgeBaseFile[] = []): string {
  const sections = [knowledgeBase.trim()].filter(Boolean);

  if (files.length) {
    sections.push(
      [
        "Uploaded knowledge base files:",
        ...files.map((file) => {
          const content = file.content.length > maxFileChars ? `${file.content.slice(0, maxFileChars)}\n[File truncated for prompt length.]` : file.content;
          return `File: ${file.name}\nType: ${file.type}\nContent:\n${content}`;
        })
      ].join("\n\n")
    );
  }

  return sections.join("\n\n");
}
