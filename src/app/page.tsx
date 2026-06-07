"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  Bot,
  Check,
  Download,
  FileJson,
  HelpCircle,
  ListPlus,
  MessageSquare,
  Plus,
  Radio,
  RefreshCcw,
  Save,
  Send,
  Trash2,
  Upload,
  Webhook
} from "lucide-react";
import { VoiceInterviewPanel } from "@/components/VoiceInterviewPanel";
import { Button, Field, Input, Panel, Textarea } from "@/components/ui";
import { normalizePersonalityConfig } from "@/lib/personality";
import { sanitizeFieldId } from "@/lib/schema";
import {
  defaultPersonalityConfig,
  type ExtractionField,
  type ExtractionResult,
  type KnowledgeBaseFile,
  type PersonalityConfig,
  type TemplateQualityInsights,
  type SuggestedPills,
  type TranscriptTurn
} from "@/lib/types";

type TemplateResponse = {
  template: {
    id: string;
    name: string;
    topic: string;
    knowledgeBase: string;
    knowledgeBaseFiles: string;
    extractionFields: string;
    requiredQuestions: string;
    interestAreas: string;
    identityPrompt?: string;
    personalityConfig?: string;
    seedScript: string;
    model: string;
  };
};

type TemplateSummary = {
  id: string;
  name: string;
  topic: string;
  seedScript: string;
  updatedAt: string;
};

type SessionState = {
  id: string;
  status: string;
  reviewState: string;
  transcript: TranscriptTurn[];
  extraction: ExtractionResult | null;
  summary: string;
};

type InterviewSessionSummary = {
  id: string;
  status: string;
  reviewState: string;
  summaryDraft: string;
  missingFields: string;
  createdAt: string;
  updatedAt: string;
  template: {
    name: string;
    topic: string;
  };
};

type InterviewDetailResponse = {
  session: {
    id: string;
    status: string;
    summaryDraft: string;
    reviewState: string;
  };
  template: TemplateResponse["template"];
  transcript: TranscriptTurn[];
  extraction: ExtractionResult;
};

type ActiveTab = "setup" | "interview" | "review";
type TemplateTab = "context" | "personality" | "extraction" | "questions" | "script" | "seedPrompt" | "insights";

type InterviewerTemplatePayload = {
  name: string;
  topic: string;
  knowledgeBase: string;
  knowledgeBaseFiles: KnowledgeBaseFile[];
  extractionFields: ExtractionField[];
  requiredQuestions: string[];
  interestAreas: string[];
  identityPrompt: string;
  personalityConfig: PersonalityConfig;
  seedScript?: string;
};

type ExportedInterviewer = {
  format: "ai-interviewer-template";
  version: 1;
  exportedAt: string;
  interviewer: InterviewerTemplatePayload;
};

type HelpTopic = {
  title: string;
  body: string;
  guidance: string[];
  example: string;
};

const acceptedKnowledgeFileTypes = ".txt,.md,.markdown,.csv,.json,.yaml,.yml,.xml,.html,.log";
const maxKnowledgeFileBytes = 250_000;

function parseKnowledgeBaseFiles(value: string | undefined): KnowledgeBaseFile[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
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
        const file = item as Partial<KnowledgeBaseFile>;
        if (!file.name || !file.content) return null;
        return {
          id: file.id || crypto.randomUUID(),
          name: file.name,
          type: file.type || "text/plain",
          size: file.size || file.content.length,
          content: file.content,
          uploadedAt: file.uploadedAt || new Date().toISOString()
        };
      })
      .filter((file): file is KnowledgeBaseFile => Boolean(file));
  } catch {
    return [];
  }
}

const helpTopics: Record<string, HelpTopic> = {
  savedTemplates: {
    title: "Saved templates",
    body: "Saved templates are reusable interview configurations. They store the topic, knowledge base, extraction fields, required discovery areas, interest areas, and generated seed script.",
    guidance: [
      "Use Load when you want to run another interview with an existing configuration.",
      "Use New when you want to start a separate reusable template.",
      "Use Save after editing fields or the generated seed script."
    ],
    example: "Example: Load 'Customer Onboarding Discovery' before starting a new onboarding interview."
  },
  templateName: {
    title: "Template name",
    body: "The template name is the human-readable label for this reusable interview setup.",
    guidance: ["Use a name that describes the interview type, audience, or downstream workflow.", "Keep it specific enough to distinguish from other templates."],
    example: "Example: 'Procurement Intake Interview' or 'Customer Onboarding Discovery'."
  },
  topic: {
    title: "Topic",
    body: "The topic tells the AI interviewer what the interview is about and what broad outcome it should support.",
    guidance: [
      "Describe the interview's purpose in plain language.",
      "Include the situation, audience, or decision the interview supports.",
      "Do not put every detail here; use Required discovery areas and Extraction fields for specifics."
    ],
    example: "Example: 'Understand a team's current onboarding process, pain points, and desired future workflow.'"
  },
  knowledgeBase: {
    title: "Knowledge base",
    body: "The knowledge base gives the interviewer background context it should use while asking questions and interpreting answers. You can paste context directly or attach text-like files.",
    guidance: [
      "Add domain facts, policy notes, product context, definitions, constraints, or process guidance.",
      "Upload text-like files such as TXT, Markdown, CSV, JSON, YAML, XML, HTML, or logs when the context is already in a document.",
      "Include what good answers usually need to cover.",
      "Avoid private information that should not influence this interview.",
      "For now, uploaded file text is included with the prompt context; it is stored in a way that can later support retrieval-based RAG."
    ],
    example: "Example: 'Onboarding involves account setup, training, manager approval, and first-week check-ins. Capture blockers and ownership gaps.'"
  },
  seedScript: {
    title: "Generated seed script",
    body: "The seed script defines the AI interviewer's conversational scope. It guides the opening, discovery objectives, coverage areas, adaptive probing, and closing criteria.",
    guidance: [
      "Generate it from the topic, knowledge base, fields, required discovery areas, and interest areas.",
      "Edit it when you want to change tone, scope, or depth.",
      "Save the template after editing so the revised script is reused."
    ],
    example: "Example: Add 'Keep the tone consultative and avoid technical jargon' if the interviewee is non-technical."
  },
  extractionFields: {
    title: "Extraction fields",
    body: "Extraction fields define the structured data you want the interview to produce for downstream workflows. Each field becomes a key in the final JSON output.",
    guidance: [
      "Create one field per piece of information your workflow needs.",
      "Use clear labels and descriptions so the AI knows exactly what counts as a valid answer.",
      "Mark fields Required when the interviewer should keep probing until the information is complete or explicitly unknown.",
      "Use stable field IDs because downstream tools may depend on those JSON keys."
    ],
    example: "Example field: id 'budget_owner', label 'Budget owner', description 'The person or team accountable for approving spend', required true."
  },
  requiredQuestions: {
    title: "Required discovery areas",
    body: "Required discovery areas are topics, prompts, or specific questions the interviewer should make sure are covered before the conversation finishes.",
    guidance: [
      "Use these for compliance, stakeholder, or workflow topics that must not be skipped.",
      "Keep each area, prompt, or question on its own line.",
      "The interviewer may cover these in any natural order and should follow relevant user tangents first."
    ],
    example: "Example: 'Current role and responsibilities', 'Inbox and coordination pain points', or 'Who approves the final decision?'"
  },
  interestAreas: {
    title: "Interest areas",
    body: "Interest areas tell the interviewer where to dig deeper if the user gives relevant or incomplete answers.",
    guidance: [
      "Use themes rather than exact questions.",
      "Add areas that are high risk, high value, or often underexplained.",
      "The interviewer will use these to decide when to ask follow-up questions."
    ],
    example: "Example: 'Approval risks', 'Manual workarounds', 'Integration dependencies', 'Change management'."
  },
  personality: {
    title: "Personality",
    body: "Personality controls shape hidden interviewer instructions. The Identity field sets who the interviewer is; sliders change how the interview feels and how the AI probes. These controls do not change extraction fields.",
    guidance: [
      "Use Identity to describe the role, audience, and broad purpose of the interviewer.",
      "Use these controls to tune the interviewer for different audiences and governance contexts.",
      "Regenerate the script after changing personality so the seed plan reflects the new style.",
      "The extraction schema remains controlled by Extraction fields, not by these sliders."
    ],
    example: "Example: Increase Curiosity depth for discovery interviews, or increase Governance emphasis for assurance-oriented OAI conversations."
  },
  insights: {
    title: "Interview Quality Insights",
    body: "Interview Quality Insights analyses completed interviews for this template and suggests improvements for a human template owner to review.",
    guidance: [
      "Use insights after several interviews have been completed.",
      "Review suggestions before changing the live template.",
      "Look for weak fields, short answers, repeated missing information, common pills, and recurring user patterns."
    ],
    example: "Example: If users give weak answers to workflow bottleneck questions, the system may suggest a more concrete wording."
  }
};

const personalitySliders: Array<{ key: keyof PersonalityConfig; low: string; high: string; help: HelpTopic }> = [
  {
    key: "conversational",
    low: "Structured",
    high: "Conversational",
    help: {
      title: "Conversational style",
      body: "Controls how tightly the interviewer follows a structured interview format versus sounding like a natural conversation partner.",
      guidance: ["Lower values produce more direct, form-like prompts.", "Higher values use warmer transitions, acknowledgements, and more natural phrasing."],
      example: "Use higher values for exploratory interviews; use lower values for operational intake."
    }
  },
  {
    key: "friendly",
    low: "Formal",
    high: "Friendly",
    help: {
      title: "Friendliness",
      body: "Adjusts the warmth and approachability of the interviewer.",
      guidance: ["Lower values keep the tone professional and concise.", "Higher values add more encouragement and rapport-building language."],
      example: "Use a formal setting for compliance or governance interviews; use a friendlier setting for discovery with non-technical users."
    }
  },
  {
    key: "curiosityDepth",
    low: "Light touch",
    high: "Deep discovery",
    help: {
      title: "Curiosity depth",
      body: "Controls how much the interviewer probes for detail when an answer is vague, incomplete, or high-value.",
      guidance: ["Lower values move through topics faster.", "Higher values ask more follow-up questions before moving on."],
      example: "Increase this when you need richer evidence, examples, root causes, or decision criteria."
    }
  },
  {
    key: "guidanceAdvisory",
    low: "Minimal",
    high: "Advisory",
    help: {
      title: "Advisory guidance",
      body: "Adjusts whether the interviewer only asks questions or also offers light guidance to help the user answer.",
      guidance: ["Lower values avoid coaching and keep the user’s words primary.", "Higher values provide examples, reframes, or gentle prompts when useful."],
      example: "Use higher values when interviewees may not know how to describe workflows or constraints."
    }
  },
  {
    key: "paceReflective",
    low: "Fast",
    high: "Reflective",
    help: {
      title: "Pace",
      body: "Controls how quickly the interviewer moves through the conversation.",
      guidance: ["Lower values keep questions short and progress briskly.", "Higher values pause to summarize, confirm understanding, and transition more carefully."],
      example: "Use a reflective pace for sensitive or complex domains; use a faster pace for simple intake."
    }
  },
  {
    key: "governanceAssurance",
    low: "Low friction",
    high: "Assurance-focused",
    help: {
      title: "Governance emphasis",
      body: "Controls how strongly the interviewer checks for risks, controls, evidence, uncertainty, and approval considerations.",
      guidance: ["Lower values reduce governance friction.", "Higher values probe for accountability, policy fit, risk, evidence, and confidence."],
      example: "Increase this for regulated, public-sector, legal, safety, or audit-sensitive workflows."
    }
  },
  {
    key: "confidenceCautious",
    low: "Direct",
    high: "Cautious",
    help: {
      title: "Confidence caution",
      body: "Adjusts how careful the interviewer is when interpreting incomplete information.",
      guidance: ["Lower values make the interviewer more direct and decisive.", "Higher values ask clarifying questions and avoids overclaiming when facts are missing."],
      example: "Use higher values when outputs feed decisions that need evidence, confidence, and review."
    }
  }
];

const interviewerSeedPrompt = `You are designing an AI Interviewer configuration for a reusable interview platform.

I will provide a topic. Your task is to create a complete interviewer JSON file that can be imported into the AI Interviewer app.

TOPIC:
[PASTE TOPIC HERE]

Return only valid JSON. Do not include markdown, comments, explanations, or surrounding text.

The JSON must follow this exact top-level structure:

{
  "format": "ai-interviewer-template",
  "version": 1,
  "exportedAt": "ISO-8601 timestamp",
  "interviewer": {
    "name": "...",
    "topic": "...",
    "knowledgeBase": "...",
    "knowledgeBaseFiles": [],
    "extractionFields": [],
    "requiredQuestions": [],
    "interestAreas": [],
    "identityPrompt": "...",
    "personalityConfig": {},
    "seedScript": "..."
  }
}

Design goals:
- The interviewer should be reusable across many interviews on the same topic.
- It should ask one clear question at a time.
- It should feel natural and adaptive, not like a rigid survey.
- It should collect structured, reviewable workflow data.
- It should avoid unsupported claims, leading questions, and overconfident assumptions.
- It should mark unknowns honestly.
- It should keep the interview within the provided topic.

Field requirements:

1. "format"
Must be exactly:
"ai-interviewer-template"

2. "version"
Must be:
1

3. "exportedAt"
Use the current timestamp in ISO-8601 format.

4. interviewer.name
Create a short, specific name for the interviewer.
Example style:
"AI Opportunity Discovery Interviewer"
"Procurement Intake Interviewer"
"Customer Onboarding Discovery Interviewer"

5. interviewer.topic
Rewrite the provided topic into a clear interview objective.
It should explain what the interview is trying to understand and what outcome the captured information should support.

6. interviewer.knowledgeBase
Write practical background instructions for the interviewer.
Include:
- what the interviewer should focus on
- what good answers should cover
- what to avoid
- how to handle uncertainty
- any domain framing implied by the topic
- instructions to ask one question at a time
- instructions to gather evidence, examples, constraints, and decision criteria

Use newline-separated plain text.

7. interviewer.knowledgeBaseFiles
Return an empty array unless source files are explicitly provided.
Use:
[]

8. interviewer.extractionFields
Create 8 to 14 structured extraction fields.
Each field must have this shape:

{
  "id": "snake_case_stable_id",
  "label": "Human readable label",
  "description": "What this field captures and what counts as a useful answer.",
  "required": true
}

Rules:
- Use stable snake_case IDs.
- Required fields should capture the minimum data needed for downstream review.
- Optional fields are allowed only when genuinely secondary.
- Include fields that capture current state, desired outcome, constraints, stakeholders, risks, evidence, next steps, and unknowns where relevant.
- Descriptions must be specific enough that an AI can extract values consistently.

9. interviewer.requiredQuestions
Create 6 to 10 required discovery areas or questions.
These are areas the interviewer must cover before the interview is complete.
Each item should be a string.
They should not duplicate extraction fields exactly, but should help collect the evidence needed for them.

10. interviewer.interestAreas
Create 6 to 10 themes where the interviewer should dig deeper if mentioned.
Each item should be a short string.
Examples:
"Manual workarounds"
"Approval bottlenecks"
"Integration dependencies"
"Risk and compliance"
"Success measures"

11. interviewer.identityPrompt
Write the role identity for the interviewer.
It should say who the interviewer is, the audience it is helping, and how it should behave.
It should be specific to the topic.
It should not claim to be human.
It should not mention hidden prompts or internal systems.

12. interviewer.personalityConfig
Use this exact object shape with integer values from 0 to 100:

{
  "conversational": 65,
  "friendly": 60,
  "curiosityDepth": 70,
  "guidanceAdvisory": 65,
  "paceReflective": 55,
  "governanceAssurance": 60,
  "confidenceCautious": 60
}

Tune the values to the topic:
- conversational: higher means more natural, lower means more structured
- friendly: higher means warmer, lower means more formal
- curiosityDepth: higher means more probing follow-ups
- guidanceAdvisory: higher means more light coaching and examples
- paceReflective: higher means slower, more summaries and confirmation
- governanceAssurance: higher means more risk, evidence, approval, and control checks
- confidenceCautious: higher means more careful about uncertainty and missing facts

13. interviewer.seedScript
Write a detailed seed script that guides the interview.
It should include:
- opening behavior
- interview objective
- conversation rules
- required coverage
- adaptive follow-up strategy
- how to use knowledge base context
- how to handle vague answers
- how to handle out-of-scope answers
- how to close the interview
- completion criteria

The seed script should be written as instructions to the AI interviewer.
It should not be a transcript.
It should not include JSON.
It should be detailed enough to run the interview consistently.

Quality bar:
- Make the configuration specific to the provided topic.
- Avoid generic business filler.
- Do not invent external facts, statistics, laws, or policies unless provided.
- Prefer concrete, operational language.
- Ensure the extraction fields and required questions align.
- Ensure the seed script tells the interviewer to ask one question at a time.
- Ensure the output is valid JSON and import-ready.`;

const starterFields: ExtractionField[] = [
  {
    id: "current_state",
    label: "Current state",
    description: "What is happening now, including context, constraints, and known facts.",
    required: true
  },
  {
    id: "desired_outcome",
    label: "Desired outcome",
    description: "What the user wants to happen next and how success should be judged.",
    required: true
  },
  {
    id: "risks_or_blockers",
    label: "Risks or blockers",
    description: "Important blockers, objections, dependencies, or uncertainty.",
    required: false
  }
];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    ...init
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(error.error || error.errors?.join(", ") || "Request failed");
  }

  return response.json() as Promise<T>;
}

function ExtractedAnswersPanel({
  fields,
  extraction,
  disabled,
  onMarkInaccurate
}: {
  fields: ExtractionField[];
  extraction: ExtractionResult | null;
  disabled: boolean;
  onMarkInaccurate: (fieldId: string) => void;
}) {
  const missingFields = new Set(extraction?.missingFields ?? []);
  const answeredFields = fields.filter((field) => {
    const answer = extraction?.fields[field.id];
    return Boolean(answer?.value && answer.status !== "unknown" && !missingFields.has(field.id));
  });

  return (
    <aside className="min-h-0 min-w-0 rounded-lg border border-line bg-white shadow-soft">
      <div className="border-b border-line px-4 py-3">
        <h3 className="text-sm font-bold text-ink">Extracted answers</h3>
        <p className="mt-1 text-xs leading-5 text-muted">Answers appear here as they are extracted.</p>
      </div>
      <div className="grid max-h-[520px] gap-3 overflow-y-auto p-3 lg:max-h-full">
        {answeredFields.length ? (
          answeredFields.map((field) => {
            const answer = extraction?.fields[field.id];
            const status = answer?.status === "partial" ? "Partial" : "Answered";

            return (
              <article key={field.id} className="rounded-md border border-line bg-panel p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold leading-5 text-ink">{field.label}</p>
                    <p className="mt-1 text-xs leading-5 text-muted">{field.description}</p>
                  </div>
                  <span
                    className="shrink-0 rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-700"
                  >
                    {status}
                  </span>
                </div>
                <div className="mt-3 rounded-md border border-line bg-white px-3 py-2">
                  <p className={`text-sm leading-6 ${answer?.value ? "text-ink" : "text-muted"}`}>{answer?.value || "Not answered yet."}</p>
                </div>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-muted">
                    {answer?.confidence !== undefined && answer.value ? `${Math.round(answer.confidence * 100)}% confidence` : field.required ? "Required" : "Optional"}
                  </span>
                  <Button type="button" variant="ghost" className="h-8 px-2 text-xs" disabled={disabled || !answer?.value} onClick={() => onMarkInaccurate(field.id)}>
                    Not accurate
                  </Button>
                </div>
              </article>
            );
          })
        ) : (
          <p className="rounded-md border border-line bg-panel p-3 text-sm leading-6 text-muted">No answers extracted yet.</p>
        )}
      </div>
    </aside>
  );
}

export default function Home() {
  const [templateName, setTemplateName] = useState("Discovery Interview");
  const [topic, setTopic] = useState("Understand user needs, constraints,\nand success criteria.\nCapture what matters next.");
  const [knowledgeBase, setKnowledgeBase] = useState(
    "Capture concrete facts.\nAvoid leading questions.\nAsk one question at a time.\nMark unknowns honestly."
  );
  const [knowledgeBaseFiles, setKnowledgeBaseFiles] = useState<KnowledgeBaseFile[]>([]);
  const [fields, setFields] = useState<ExtractionField[]>(starterFields);
  const [requiredQuestions, setRequiredQuestions] = useState("What problem are you trying to solve?\nWhat does a good outcome look like?");
  const [interestAreas, setInterestAreas] = useState("Constraints\nExisting tools\nDecision criteria");
  const [identityPrompt, setIdentityPrompt] = useState(
    "You are an AI capability uplift assistant helping government staff identify practical ways artificial intelligence may support and augment their day-to-day work."
  );
  const [personalityConfig, setPersonalityConfig] = useState<PersonalityConfig>(defaultPersonalityConfig);
  const [seedScript, setSeedScript] = useState("");
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [completedInterviews, setCompletedInterviews] = useState<InterviewSessionSummary[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [selectedInterviewId, setSelectedInterviewId] = useState("");
  const [session, setSession] = useState<SessionState | null>(null);
  const [message, setMessage] = useState("");
  const [suggestedPills, setSuggestedPills] = useState<SuggestedPills | null>(null);
  const [selectedPills, setSelectedPills] = useState<string[]>([]);
  const [voiceInterviewActive, setVoiceInterviewActive] = useState(false);
  const [pendingTemplateDeleteId, setPendingTemplateDeleteId] = useState("");
  const [pendingInterviewDeleteId, setPendingInterviewDeleteId] = useState("");
  const [qualityInsights, setQualityInsights] = useState<TemplateQualityInsights | null>(null);
  const [summary, setSummary] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [helpTopic, setHelpTopic] = useState<HelpTopic | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("setup");
  const [templateTab, setTemplateTab] = useState<TemplateTab>("context");
  const sessionRef = useRef<SessionState | null>(null);
  const importInterviewerInputRef = useRef<HTMLInputElement | null>(null);

  const extractionJson = useMemo(
    () =>
      JSON.stringify(
        session?.extraction ?? { fields: {}, missingFields: [], interviewComplete: false },
        null,
        2
      ),
    [session?.extraction]
  );
  const [reviewJson, setReviewJson] = useState(extractionJson);
  const canSendMessage = Boolean(session && session.status === "active" && !busy && (message.trim() || selectedPills.length));
  const selectedTemplateSummary = useMemo(
    () => templates.find((template) => template.id === selectedTemplateId) ?? null,
    [selectedTemplateId, templates]
  );

  useEffect(() => {
    void refreshTemplates();
    void refreshInterviews();
  }, []);

  useEffect(() => {
    if (activeTab === "review") {
      void refreshInterviews();
    }
  }, [activeTab]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    return () => {
      setVoiceInterviewActive(false);
    };
  }, []);

  async function refreshTemplates() {
    try {
      const data = await api<{ templates: TemplateSummary[] }>("/api/templates");
      setTemplates(data.templates);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load templates");
    }
  }

  async function refreshInterviews() {
    try {
      const data = await api<{ sessions: InterviewSessionSummary[] }>("/api/interviews");
      setCompletedInterviews(data.sessions.filter((item) => item.status !== "active"));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load interviews");
    }
  }

  async function loadCompletedInterview(id: string) {
    if (!id) return;
    setBusy("Loading interview");
    setError("");
    setNotice("");
    try {
      const data = await api<InterviewDetailResponse>(`/api/interviews/${id}`);
      setSelectedInterviewId(data.session.id);
      setTemplateName(data.template.name);
      setTopic(data.template.topic);
      setFields(JSON.parse(data.template.extractionFields) as ExtractionField[]);
      setSession({
        id: data.session.id,
        status: data.session.status,
        reviewState: data.session.reviewState,
        transcript: data.transcript,
        extraction: data.extraction,
        summary: data.session.summaryDraft
      });
      setVoiceInterviewActive(false);
      setSuggestedPills(null);
      setSelectedPills([]);
      setMessage("");
      setReviewJson(JSON.stringify(data.extraction, null, 2));
      setSummary(data.session.summaryDraft);
      setPendingInterviewDeleteId("");
      setNotice(`Loaded completed interview from "${data.template.name}".`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load interview");
    } finally {
      setBusy("");
    }
  }

  function templatePayload(includeSeedScript: boolean): InterviewerTemplatePayload {
    return {
      name: templateName,
      topic,
      knowledgeBase,
      knowledgeBaseFiles,
      extractionFields: fields,
      requiredQuestions: requiredQuestions.split("\n").map((line) => line.trim()).filter(Boolean),
      interestAreas: interestAreas.split("\n").map((line) => line.trim()).filter(Boolean),
      identityPrompt,
      personalityConfig,
      ...(includeSeedScript ? { seedScript } : {})
    };
  }

  function exportInterviewer() {
    setError("");
    setNotice("");
    const payload: ExportedInterviewer = {
      format: "ai-interviewer-template",
      version: 1,
      exportedAt: new Date().toISOString(),
      interviewer: templatePayload(true)
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeName = (templateName || "ai-interviewer").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "ai-interviewer";
    link.href = url;
    link.download = `${safeName}.interviewer.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice(`Exported interviewer "${templateName}".`);
  }

  function importedArray<T>(value: unknown, fallback: T[]): T[] {
    return Array.isArray(value) ? (value as T[]) : fallback;
  }

  function normalizeImportedInterviewer(value: unknown): InterviewerTemplatePayload {
    if (!value || typeof value !== "object") {
      throw new Error("Import file must be a JSON object.");
    }
    const record = value as Record<string, unknown>;
    const source = ((record.interviewer as Record<string, unknown> | undefined) || (record.template as Record<string, unknown> | undefined) || record) as Record<string, unknown>;
    const name = typeof source.name === "string" ? source.name.trim() : "";
    const topic = typeof source.topic === "string" ? source.topic.trim() : "";
    const knowledgeBase = typeof source.knowledgeBase === "string" ? source.knowledgeBase : "";
    const identity = typeof source.identityPrompt === "string" ? source.identityPrompt : "";
    const seed = typeof source.seedScript === "string" ? source.seedScript : "";
    const requiredQuestions =
      typeof source.requiredQuestions === "string"
        ? source.requiredQuestions.split("\n").map((line) => line.trim()).filter(Boolean)
        : importedArray<string>(source.requiredQuestions, []);
    const interestAreas =
      typeof source.interestAreas === "string"
        ? source.interestAreas.split("\n").map((line) => line.trim()).filter(Boolean)
        : importedArray<string>(source.interestAreas, []);
    const extractionFields = importedArray<ExtractionField>(source.extractionFields, []);

    if (!name || !topic || !extractionFields.length) {
      throw new Error("Import file must include name, topic, and at least one extraction field.");
    }

    return {
      name,
      topic,
      knowledgeBase,
      knowledgeBaseFiles: normalizeKnowledgeBaseFilesForClient(source.knowledgeBaseFiles),
      extractionFields,
      requiredQuestions,
      interestAreas,
      identityPrompt: identity,
      personalityConfig: normalizePersonalityConfig(source.personalityConfig ?? null),
      ...(seed.trim() ? { seedScript: seed } : {})
    };
  }

  function normalizeKnowledgeBaseFilesForClient(value: unknown): KnowledgeBaseFile[] {
    if (typeof value === "string") return parseKnowledgeBaseFiles(value);
    if (!Array.isArray(value)) return [];
    return value
      .map((item) => {
        const file = item as Partial<KnowledgeBaseFile>;
        if (!file.name || !file.content) return null;
        return {
          id: file.id || crypto.randomUUID(),
          name: file.name,
          type: file.type || "text/plain",
          size: file.size || file.content.length,
          content: file.content,
          uploadedAt: file.uploadedAt || new Date().toISOString()
        };
      })
      .filter((file): file is KnowledgeBaseFile => Boolean(file));
  }

  async function importInterviewerFile(file: File | undefined) {
    if (!file) return;
    setBusy("Importing interviewer");
    setError("");
    setNotice("");
    try {
      const imported = normalizeImportedInterviewer(JSON.parse(await file.text()));
      const data = await api<TemplateResponse>("/api/templates", {
        method: "POST",
        body: JSON.stringify(imported)
      });
      await refreshTemplates();
      await loadTemplate(data.template.id);
      setNotice(`Imported interviewer "${data.template.name}".`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not import interviewer");
    } finally {
      setBusy("");
      if (importInterviewerInputRef.current) importInterviewerInputRef.current.value = "";
    }
  }

  async function addKnowledgeBaseFiles(files: FileList | null) {
    if (!files?.length) return;
    setError("");

    const nextFiles: KnowledgeBaseFile[] = [];
    for (const file of Array.from(files)) {
      if (file.size > maxKnowledgeFileBytes) {
        setError(`${file.name} is too large. Keep knowledge base files under ${Math.round(maxKnowledgeFileBytes / 1000)} KB each.`);
        continue;
      }

      try {
        const content = await file.text();
        if (!content.trim()) continue;
        nextFiles.push({
          id: crypto.randomUUID(),
          name: file.name,
          type: file.type || "text/plain",
          size: file.size,
          content,
          uploadedAt: new Date().toISOString()
        });
      } catch {
        setError(`Could not read ${file.name}. Use text-like files for the knowledge base.`);
      }
    }

    if (nextFiles.length) {
      setKnowledgeBaseFiles((current) => [...current, ...nextFiles]);
      setNotice(`${nextFiles.length} knowledge base file${nextFiles.length === 1 ? "" : "s"} added. Regenerate the script to include the new context.`);
    }
  }

  function removeKnowledgeBaseFile(id: string) {
    setKnowledgeBaseFiles((current) => current.filter((file) => file.id !== id));
  }

  async function copyInterviewerSeedPrompt() {
    setError("");
    try {
      await navigator.clipboard.writeText(interviewerSeedPrompt);
      setNotice("Seed prompt copied to clipboard.");
    } catch {
      setError("Could not copy seed prompt. Select the text and copy it manually.");
    }
  }

  async function generateQualityInsights() {
    if (!templateId) return;
    setBusy("Generating insights");
    setError("");
    setNotice("");
    try {
      const data = await api<{ insights: TemplateQualityInsights }>(`/api/templates/${templateId}/insights`);
      setQualityInsights(data.insights);
      setNotice(`Generated quality insights from ${data.insights.interviewCount} completed interview${data.insights.interviewCount === 1 ? "" : "s"}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not generate quality insights");
    } finally {
      setBusy("");
    }
  }

  async function createTemplate() {
    setBusy("Generating seed script");
    setError("");
    setNotice("");
    try {
      const data = await api<TemplateResponse>(templateId ? `/api/templates/${templateId}` : "/api/templates", {
        method: templateId ? "PUT" : "POST",
        body: JSON.stringify(templatePayload(false))
      });
      setTemplateId(data.template.id);
      setSelectedTemplateId(data.template.id);
      setSeedScript(data.template.seedScript);
      await refreshTemplates();
      setNotice(`Seed script generated and saved for "${data.template.name}".`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create template");
    } finally {
      setBusy("");
    }
  }

  async function saveTemplate() {
    setBusy("Saving template");
    setError("");
    setNotice("");
    try {
      if (!templateId) {
        const data = await api<TemplateResponse>("/api/templates", {
          method: "POST",
          body: JSON.stringify(templatePayload(false))
        });
        setTemplateId(data.template.id);
        setSelectedTemplateId(data.template.id);
        setSeedScript(data.template.seedScript);
        setNotice(`Template "${data.template.name}" saved.`);
      } else {
        const data = await api<TemplateResponse>(`/api/templates/${templateId}`, {
          method: "PUT",
          body: JSON.stringify(templatePayload(true))
        });
        setSelectedTemplateId(data.template.id);
        setSeedScript(data.template.seedScript);
        setNotice(`Template "${data.template.name}" updated.`);
      }
      await refreshTemplates();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save template");
    } finally {
      setBusy("");
    }
  }

  async function loadTemplate(id: string) {
    if (!id) return;
    setBusy("Loading template");
    setError("");
    setNotice("");
    try {
      const data = await api<TemplateResponse>(`/api/templates/${id}`);
      const loaded = data.template;
      setTemplateId(loaded.id);
      setSelectedTemplateId(loaded.id);
      setTemplateName(loaded.name);
      setTopic(loaded.topic);
      setKnowledgeBase(loaded.knowledgeBase);
      setKnowledgeBaseFiles(parseKnowledgeBaseFiles(loaded.knowledgeBaseFiles));
      setFields(JSON.parse(loaded.extractionFields) as ExtractionField[]);
      setRequiredQuestions((JSON.parse(loaded.requiredQuestions) as string[]).join("\n"));
      setInterestAreas((JSON.parse(loaded.interestAreas) as string[]).join("\n"));
      setIdentityPrompt(loaded.identityPrompt || "");
      setPersonalityConfig(normalizePersonalityConfig(loaded.personalityConfig ? JSON.parse(loaded.personalityConfig) : null));
      setSeedScript(loaded.seedScript);
      setSession(null);
      setSuggestedPills(null);
      setSelectedPills([]);
      setMessage("");
      setReviewJson(JSON.stringify({ fields: {}, missingFields: [], interviewComplete: false }, null, 2));
      setSummary("");
      setPendingTemplateDeleteId("");
      setQualityInsights(null);
      setNotice(`Loaded template "${loaded.name}".`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load template");
    } finally {
      setBusy("");
    }
  }

  async function loadTemplateForInterview(id: string) {
    await loadTemplate(id);
    setActiveTab("interview");
  }

  function newTemplateDraft() {
    setTemplateId(null);
    setSelectedTemplateId("");
    setTemplateName("Discovery Interview");
    setTopic("Understand user needs, constraints,\nand success criteria.\nCapture what matters next.");
    setKnowledgeBase("Capture concrete facts.\nAvoid leading questions.\nAsk one question at a time.\nMark unknowns honestly.");
    setKnowledgeBaseFiles([]);
    setFields(starterFields);
    setRequiredQuestions("What problem are you trying to solve?\nWhat does a good outcome look like?");
    setInterestAreas("Constraints\nExisting tools\nDecision criteria");
    setIdentityPrompt(
      "You are an AI capability uplift assistant helping government staff identify practical ways artificial intelligence may support and augment their day-to-day work."
    );
    setPersonalityConfig(defaultPersonalityConfig);
    setSeedScript("");
    setSession(null);
    setVoiceInterviewActive(false);
    setSuggestedPills(null);
    setSelectedPills([]);
    setMessage("");
    setSummary("");
    setReviewJson(JSON.stringify({ fields: {}, missingFields: [], interviewComplete: false }, null, 2));
    setPendingTemplateDeleteId("");
    setQualityInsights(null);
    setNotice("Started a new template draft.");
  }

  async function deleteSelectedTemplate() {
    const template = selectedTemplateSummary;
    if (!template) return;

    if (pendingTemplateDeleteId !== template.id) {
      setPendingTemplateDeleteId(template.id);
      setNotice(`Confirm delete for template "${template.name}". This also deletes interviews created from it.`);
      return;
    }

    setBusy("Deleting template");
    setError("");
    setNotice("");
    try {
      const data = await api<{ ok: true; deletedSessions: number }>(`/api/templates/${template.id}`, {
        method: "DELETE",
        body: JSON.stringify({ confirmName: template.name })
      });

      if (templateId === template.id) {
        newTemplateDraft();
      }
      setSelectedTemplateId("");
      setPendingTemplateDeleteId("");
      setSession(null);
      setVoiceInterviewActive(false);
      setSelectedInterviewId("");
      setReviewJson(JSON.stringify({ fields: {}, missingFields: [], interviewComplete: false }, null, 2));
      setSummary("");
      await refreshTemplates();
      await refreshInterviews();
      setNotice(`Deleted template "${template.name}" and ${data.deletedSessions} related interview${data.deletedSessions === 1 ? "" : "s"}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete template");
    } finally {
      setBusy("");
    }
  }

  async function startInterview(options: { voice?: boolean } = {}) {
    if (!templateId) return;
    const useVoice = Boolean(options.voice);
    setBusy(useVoice ? "Starting voice interview" : "Starting interview");
    setError("");
    setNotice("");
    setVoiceInterviewActive(useVoice);
    try {
      const data = await api<{ session: { id: string; status: string; reviewState: string }; transcript: TranscriptTurn[]; extraction: ExtractionResult; suggestedPills?: SuggestedPills }>(
        "/api/interviews",
        {
        method: "POST",
        body: JSON.stringify({ templateId })
        }
      );
      const nextSession = { id: data.session.id, status: data.session.status, reviewState: data.session.reviewState, transcript: data.transcript, extraction: data.extraction, summary: "" };
      sessionRef.current = nextSession;
      setSession(nextSession);
      setSuggestedPills(data.suggestedPills ?? null);
      setSelectedPills([]);
      setMessage("");
      setReviewJson(JSON.stringify(data.extraction, null, 2));
      setSummary("");
      setActiveTab("interview");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not start interview");
      setVoiceInterviewActive(false);
    } finally {
      setBusy("");
    }
  }

  async function discardActiveInterview() {
    if (!session) return;
    const id = session.id;
    setBusy("Discarding interview");
    setError("");
    setNotice("");
    try {
      await api(`/api/interviews/${id}`, {
        method: "DELETE",
        ...(session.status !== "active" ? { body: JSON.stringify({ confirm: true }) } : {})
      });
      setSession(null);
      setVoiceInterviewActive(false);
      setMessage("");
      setSuggestedPills(null);
      setSelectedPills([]);
      setReviewJson(JSON.stringify({ fields: {}, missingFields: [], interviewComplete: false }, null, 2));
      setSummary("");
      setPendingInterviewDeleteId("");
      setNotice("Current interview discarded. Start a new conversation when ready.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not discard interview");
    } finally {
      setBusy("");
    }
  }

  async function startNewConversation() {
    if (session) {
      await discardActiveInterview();
    }

    if (!templateId) return;
    await startInterview();
  }

  async function deleteCompletedInterview(id: string) {
    const item = completedInterviews.find((interview) => interview.id === id);
    if (!item) return;

    if (pendingInterviewDeleteId !== id) {
      setPendingInterviewDeleteId(id);
      setNotice(`Confirm delete for completed interview from "${item.template.name}".`);
      return;
    }

    setBusy("Deleting interview");
    setError("");
    setNotice("");
    try {
      await api(`/api/interviews/${id}`, {
        method: "DELETE",
        body: JSON.stringify({ confirm: true })
      });
      setPendingInterviewDeleteId("");
      if (session?.id === id) {
        setSession(null);
        setVoiceInterviewActive(false);
        setSelectedInterviewId("");
        setReviewJson(JSON.stringify({ fields: {}, missingFields: [], interviewComplete: false }, null, 2));
        setSummary("");
      }
      await refreshInterviews();
      setNotice(`Deleted completed interview from "${item.template.name}".`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete interview");
    } finally {
      setBusy("");
    }
  }

  function togglePill(pill: string) {
    setSelectedPills((current) => (current.includes(pill) ? current.filter((item) => item !== pill) : [...current, pill]));
  }

  async function sendMessage() {
    if (!session || !canSendMessage) return;
    const nextMessage = message.trim();
    const pillsForTurn = selectedPills;
    setMessage("");
    setSelectedPills([]);
    setBusy("Interviewing");
    setError("");
    setNotice("");
    try {
      const data = await api<{
        transcript: TranscriptTurn[];
        extraction: ExtractionResult;
        suggestedPills?: SuggestedPills;
        session?: { status: string; reviewState: string };
        safety?: { status: string; terminated: boolean; reason: string };
      }>(`/api/interviews/${session.id}/message`, {
        method: "POST",
        body: JSON.stringify({ message: nextMessage, selectedPills: pillsForTurn })
      });
      setSession({
        ...session,
        status: data.session?.status ?? session.status,
        reviewState: data.session?.reviewState ?? session.reviewState,
        transcript: data.transcript,
        extraction: data.extraction
      });
      setSuggestedPills(data.suggestedPills ?? null);
      setReviewJson(JSON.stringify(data.extraction, null, 2));
      if (data.safety?.terminated) {
        setNotice("Interview ended because repeated attempts were made to bypass the interview controls.");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not send message");
      setSelectedPills(pillsForTurn);
    } finally {
      setBusy("");
    }
  }

  async function markExtractedAnswerInaccurate(fieldId: string) {
    if (!session) return;
    const field = fields.find((item) => item.id === fieldId);
    setBusy("Updating extraction");
    setError("");
    setNotice("");
    try {
      const data = await api<{ extraction: ExtractionResult }>(`/api/interviews/${session.id}/extraction-fields/${fieldId}`, {
        method: "POST"
      });
      const nextSession = { ...session, extraction: data.extraction, reviewState: session.reviewState === "approved" ? "pending" : session.reviewState };
      sessionRef.current = nextSession;
      setSession(nextSession);
      setReviewJson(JSON.stringify(data.extraction, null, 2));
      setNotice(`${field?.label ?? "That answer"} was marked not accurate and will be revisited.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update extracted answer");
    } finally {
      setBusy("");
    }
  }

  async function finalizeInterview() {
    if (!session) return;
    setBusy("Finalizing");
    setError("");
    setNotice("");
    try {
      const data = await api<{ extraction: ExtractionResult; summary: string }>(`/api/interviews/${session.id}/finalize`, {
        method: "POST"
      });
      setSession({ ...session, status: "review", reviewState: "pending", extraction: data.extraction, summary: data.summary });
      setVoiceInterviewActive(false);
      setSelectedInterviewId(session.id);
      setSuggestedPills(null);
      setSelectedPills([]);
      setReviewJson(JSON.stringify(data.extraction, null, 2));
      setSummary(data.summary);
      setNotice("Interview finalized. Review the JSON and summary before handoff.");
      await refreshInterviews();
      setActiveTab("review");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not finalize interview");
    } finally {
      setBusy("");
    }
  }

  async function approveReview() {
    if (!session) return;
    setBusy("Approving");
    setError("");
    setNotice("");
    try {
      const extraction = JSON.parse(reviewJson) as ExtractionResult;
      await api(`/api/interviews/${session.id}/review`, {
        method: "POST",
        body: JSON.stringify({ extraction, summary })
      });
      setSession({ ...session, status: "approved", reviewState: "approved", extraction, summary });
      await refreshInterviews();
      setNotice("Review approved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not approve review");
    } finally {
      setBusy("");
    }
  }

  function restartToLanding() {
    setVoiceInterviewActive(false);
    setSession(null);
    setSelectedInterviewId("");
    setSuggestedPills(null);
    setSelectedPills([]);
    setMessage("");
    setReviewJson(JSON.stringify({ fields: {}, missingFields: [], interviewComplete: false }, null, 2));
    setSummary("");
    setWebhookUrl("");
    setPendingInterviewDeleteId("");
    setError("");
    setNotice("");
    setActiveTab("setup");
  }

  async function sendWebhook() {
    if (!session || !webhookUrl) return;
    setBusy("Sending webhook");
    setError("");
    setNotice("");
    try {
      await api(`/api/interviews/${session.id}/webhook`, {
        method: "POST",
        body: JSON.stringify({ targetUrl: webhookUrl })
      });
      setNotice("Webhook request sent.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Webhook failed");
    } finally {
      setBusy("");
    }
  }

  function addField() {
    const label = `New field ${fields.length + 1}`;
    setFields([
      ...fields,
      {
        id: sanitizeFieldId(label, fields.length),
        label,
        description: "Describe the information to extract.",
        required: false
      }
    ]);
  }

  function updateField(index: number, patch: Partial<ExtractionField>) {
    setFields(fields.map((field, fieldIndex) => (fieldIndex === index ? { ...field, ...patch } : field)));
  }

  function updatePersonality(key: keyof PersonalityConfig, value: number) {
    setPersonalityConfig((current) => ({ ...current, [key]: value }));
  }

  function HelpButton({ topic }: { topic: HelpTopic }) {
    return (
      <button
        type="button"
        className="inline-grid h-5 w-5 place-items-center rounded-full border border-line bg-white text-muted transition hover:border-teal-600 hover:text-teal-700"
        onClick={(event) => {
          event.preventDefault();
          setHelpTopic(topic);
        }}
        aria-label={`Help: ${topic.title}`}
      >
        <HelpCircle size={13} />
      </button>
    );
  }

  const pageCopy = {
    setup: {
      title: "Template setup",
      description: "Configure reusable interview templates, generated scripts, and extraction targets."
    },
    interview: {
      title: "Interview",
      description: session ? "Interview in progress" : "Start the interview when the participant is ready."
    },
    review: {
      title: "Review & handoff",
      description: "Finalize extracted JSON, summary notes, exports, and workflow delivery."
    }
  } satisfies Record<ActiveTab, { title: string; description: string }>;

  const navItems: Array<{ id: ActiveTab; label: string; icon: ReactNode }> = [
    { id: "setup", label: "Setup", icon: <BookOpen size={16} /> },
    { id: "interview", label: "Interview", icon: <MessageSquare size={16} /> },
    { id: "review", label: "Review", icon: <FileJson size={16} /> }
  ];
  const templateTabs: Array<{ id: TemplateTab; label: string }> = [
    { id: "context", label: "Context" },
    { id: "personality", label: "Personality" },
    { id: "extraction", label: "Extraction" },
    { id: "questions", label: "Questions" },
    { id: "script", label: "Script" },
    { id: "seedPrompt", label: "Seed Prompt" },
    { id: "insights", label: "Insights" }
  ];

  return (
    <main className="min-h-screen overflow-x-hidden bg-white">
      {helpTopic ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/30 px-4" role="dialog" aria-modal="true" aria-labelledby="template-help-title">
          <div className="w-full max-w-lg rounded-lg border border-line bg-white p-5 shadow-soft">
            <div className="mb-3 flex items-start justify-between gap-4">
              <h2 id="template-help-title" className="text-lg font-bold text-ink">
                {helpTopic.title}
              </h2>
              <Button type="button" variant="ghost" onClick={() => setHelpTopic(null)} className="h-8 px-2">
                Close
              </Button>
            </div>
            <p className="text-sm leading-6 text-ink">{helpTopic.body}</p>
            <ul className="mt-4 grid gap-2 text-sm leading-6 text-muted">
              {helpTopic.guidance.map((item) => (
                <li key={item} className="rounded-md border border-line bg-panel px-3 py-2">
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-4 rounded-md border border-teal-100 bg-teal-50 px-3 py-2 text-sm leading-6 text-teal-700">{helpTopic.example}</div>
          </div>
        </div>
      ) : null}
      <div className="grid min-h-screen w-full max-w-full grid-cols-1 lg:grid-cols-[240px_1fr]">
        <aside className="border-b border-line bg-panel px-5 py-6 lg:border-b-0 lg:border-r">
          <div className="mb-8 flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-teal-700 text-white">
              <Bot size={22} />
            </div>
            <div>
              <h1 className="text-lg font-bold text-ink">AI Interviewer</h1>
              <p className="text-xs text-muted">Local MVP</p>
            </div>
          </div>
          <nav className="grid gap-1 text-sm font-semibold text-muted sm:grid-cols-3 lg:grid-cols-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`flex items-center gap-2 rounded-md px-3 py-2 text-left transition hover:bg-white ${
                  activeTab === item.id ? "bg-white text-ink shadow-sm" : ""
                }`}
                onClick={() => setActiveTab(item.id)}
              >
                {item.icon} {item.label}
              </button>
            ))}
          </nav>
          <div className="mt-8 rounded-lg border border-line bg-white p-3 text-xs leading-5 text-muted">
            Set `OPENAI_API_KEY` for live model calls. Without it, the app uses deterministic local fallbacks for demo flow.
          </div>
        </aside>

        <div className="w-full min-w-0 max-w-full px-4 py-5 sm:px-6">
          <header className="mobile-bound mb-5 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div className="min-w-0">
              <h2 className="max-w-[330px] break-words text-[22px] font-bold leading-7 text-ink sm:max-w-full sm:text-2xl">
                {pageCopy[activeTab].title}
              </h2>
              <p className="mt-1 max-w-[340px] text-sm text-muted sm:max-w-full">{pageCopy[activeTab].description}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {busy ? (
                <span className="inline-flex h-10 items-center gap-2 rounded-md border border-amber-500 bg-amber-50 px-3 text-sm font-semibold text-amber-600">
                  <RefreshCcw className="animate-spin" size={16} /> {busy}
                </span>
              ) : null}
              {activeTab === "setup" ? (
                <>
                  <Button onClick={createTemplate} disabled={Boolean(busy)}>
                    <ListPlus size={16} /> Generate script
                  </Button>
                  <Button onClick={saveTemplate} disabled={Boolean(busy)} variant="secondary">
                    <Save size={16} /> Save
                  </Button>
                  <Button onClick={() => void startInterview()} disabled={!templateId || Boolean(busy)} variant="secondary">
                    <Radio size={16} /> Start
                  </Button>
                </>
              ) : null}
              {activeTab === "interview" ? (
                <Button onClick={finalizeInterview} disabled={!session || session.status !== "active" || Boolean(busy)} variant="secondary">
                  <Check size={16} /> Finish interview
                </Button>
              ) : null}
              {activeTab === "review" ? (
                <>
                  <Button onClick={restartToLanding} disabled={Boolean(busy)} variant="ghost">
                    <RefreshCcw size={16} /> Restart
                  </Button>
                  <Button onClick={approveReview} disabled={!session || Boolean(busy)} variant="secondary">
                    <Check size={16} /> Approve
                  </Button>
                </>
              ) : null}
            </div>
          </header>

          {error ? <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</div> : null}
          {notice ? <div className="mb-4 rounded-md border border-teal-100 bg-teal-50 px-4 py-3 text-sm font-semibold text-teal-700">{notice}</div> : null}

          <div
            className={
              activeTab === "setup"
                ? "mobile-bound max-w-4xl"
                : activeTab === "interview"
                  ? "mobile-bound mx-auto max-w-4xl"
                  : "mobile-bound mx-auto max-w-5xl"
            }
          >
            {activeTab === "setup" ? (
              <Panel title="Template Builder" action={<span className="text-xs font-semibold text-muted">{templateId ? "Saved" : "Draft"}</span>}>
              <div id="template" className="grid gap-4">
                <div className="flex gap-1 overflow-x-auto rounded-lg border border-line bg-panel p-1">
                  {templateTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      className={`h-9 whitespace-nowrap rounded-md px-3 text-sm font-semibold transition ${
                        templateTab === tab.id ? "bg-white text-ink shadow-sm" : "text-muted hover:bg-white"
                      }`}
                      onClick={() => setTemplateTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {templateTab === "context" ? (
                  <div className="grid gap-4">
                <div className="grid gap-2 rounded-lg border border-line bg-panel p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">
                      Saved templates <HelpButton topic={helpTopics.savedTemplates} />
                    </span>
                    <div className="flex flex-wrap justify-end gap-2">
                      <input
                        ref={importInterviewerInputRef}
                        type="file"
                        accept="application/json,.json"
                        className="hidden"
                        onChange={(event) => void importInterviewerFile(event.target.files?.[0])}
                      />
                      <Button type="button" variant="ghost" onClick={() => importInterviewerInputRef.current?.click()} disabled={Boolean(busy)}>
                        <Upload size={15} /> Import
                      </Button>
                      <Button type="button" variant="ghost" onClick={exportInterviewer} disabled={Boolean(busy)}>
                        <Download size={15} /> Export
                      </Button>
                      <Button type="button" variant="ghost" onClick={newTemplateDraft}>
                        <Plus size={15} /> New
                      </Button>
                    </div>
                  </div>
                  <div className="grid grid-cols-[1fr_auto_auto] gap-2">
                    <select
                      className="h-10 w-full min-w-0 rounded-md border border-line bg-white px-3 text-sm text-ink outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                      value={selectedTemplateId}
                      onChange={(event) => {
                        setSelectedTemplateId(event.target.value);
                        setPendingTemplateDeleteId("");
                      }}
                    >
                      <option value="">Select a saved template</option>
                      {templates.map((template) => (
                        <option key={template.id} value={template.id}>
                          {template.name}
                        </option>
                      ))}
                    </select>
                    <Button type="button" variant="secondary" disabled={!selectedTemplateId || Boolean(busy)} onClick={() => void loadTemplate(selectedTemplateId)}>
                      Load
                    </Button>
                    <Button type="button" variant="danger" disabled={!selectedTemplateId || Boolean(busy)} onClick={() => void deleteSelectedTemplate()}>
                      <Trash2 size={15} /> {pendingTemplateDeleteId === selectedTemplateId ? "Confirm" : "Delete"}
                    </Button>
                  </div>
                  {pendingTemplateDeleteId && selectedTemplateSummary ? (
                    <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">
                      Delete <span className="font-semibold">{selectedTemplateSummary.name}</span>? This cannot be undone and will also remove interviews created from this template.
                      <button type="button" className="ml-2 font-bold underline" onClick={() => setPendingTemplateDeleteId("")}>
                        Cancel
                      </button>
                    </div>
                  ) : null}
                  <p className="text-xs leading-5 text-muted">
                    Saved templates include the generated script, extraction fields, questions, interest areas, and knowledge base.
                  </p>
                </div>
                <Field label="Template name" help={<HelpButton topic={helpTopics.templateName} />}>
                  <Input value={templateName} onChange={(event) => setTemplateName(event.target.value)} />
                </Field>
                <Field label="Topic" help={<HelpButton topic={helpTopics.topic} />}>
                  <Textarea value={topic} onChange={(event) => setTopic(event.target.value)} />
                </Field>
                <Field label="Knowledge base" help={<HelpButton topic={helpTopics.knowledgeBase} />}>
                  <Textarea className="min-h-36" value={knowledgeBase} onChange={(event) => setKnowledgeBase(event.target.value)} />
                </Field>
                <div className="grid gap-3 rounded-lg border border-line bg-panel p-3">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Knowledge base files</div>
                      <p className="mt-1 text-xs leading-5 text-muted">Upload text-like files. Their contents are saved with the template and included in interview context.</p>
                    </div>
                    <label className="inline-flex h-10 cursor-pointer items-center justify-center rounded-md border border-line bg-white px-3 text-sm font-semibold text-ink transition hover:bg-panel">
                      Add files
                      <input
                        type="file"
                        multiple
                        accept={acceptedKnowledgeFileTypes}
                        className="sr-only"
                        onChange={(event) => {
                          void addKnowledgeBaseFiles(event.target.files);
                          event.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                  {knowledgeBaseFiles.length ? (
                    <div className="grid gap-2">
                      {knowledgeBaseFiles.map((file) => (
                        <div key={file.id} className="flex min-w-0 items-center justify-between gap-3 rounded-md border border-line bg-white px-3 py-2">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-ink">{file.name}</div>
                            <div className="text-xs text-muted">{Math.max(1, Math.round(file.size / 1000))} KB</div>
                          </div>
                          <Button type="button" variant="ghost" className="h-8 px-2" onClick={() => removeKnowledgeBaseFile(file.id)}>
                            <Trash2 size={14} /> Remove
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-md border border-line bg-white px-3 py-3 text-sm text-muted">No files attached.</div>
                  )}
                </div>
                  </div>
                ) : null}

                {templateTab === "script" ? (
                  <Field
                    label="Generated seed script"
                    help={<HelpButton topic={helpTopics.seedScript} />}
                    hint={templateId ? "This script is saved with the template and used to guide the interview." : "Click Generate script to create this from the topic, KB, questions, and interest areas."}
                  >
                    <Textarea
                      className="min-h-[520px] font-mono text-xs"
                      value={seedScript}
                      onChange={(event) => setSeedScript(event.target.value)}
                      placeholder="The generated script will appear here."
                    />
                  </Field>
                ) : null}

                {templateTab === "seedPrompt" ? (
                  <div className="grid gap-3">
                    <div className="flex flex-col gap-3 rounded-lg border border-line bg-panel p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-ink">LLM interviewer generator prompt</h3>
                        <p className="mt-1 text-sm leading-6 text-muted">
                          Paste this into an LLM with a topic to generate an import-ready interviewer JSON file.
                        </p>
                      </div>
                      <Button type="button" variant="secondary" onClick={() => void copyInterviewerSeedPrompt()}>
                        <Download size={16} /> Copy prompt
                      </Button>
                    </div>
                    <Textarea className="min-h-[560px] font-mono text-xs" value={interviewerSeedPrompt} readOnly />
                  </div>
                ) : null}

                {templateTab === "personality" ? (
                <div className="grid gap-4 rounded-lg border border-line bg-panel p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">
                      Personality <HelpButton topic={helpTopics.personality} />
                    </span>
                    <span className="text-xs font-semibold text-muted">OAI defaults</span>
                  </div>
                  <Field
                    label="Identity"
                    help={<HelpButton topic={helpTopics.personality} />}
                    hint="Describe who the interviewer is and the broad role it should play."
                  >
                    <Textarea
                      className="min-h-28 bg-white"
                      value={identityPrompt}
                      onChange={(event) => setIdentityPrompt(event.target.value)}
                      placeholder="You are an AI capability uplift assistant..."
                    />
                  </Field>
                  {personalitySliders.map((slider) => (
                    <label key={slider.key} className="grid gap-2">
                      <div className="flex items-center justify-between gap-3 text-xs font-semibold text-muted">
                        <span className="inline-flex items-center gap-1">
                          {slider.low} <HelpButton topic={slider.help} />
                        </span>
                        <span className="rounded-md border border-line bg-white px-2 py-0.5 text-ink">{personalityConfig[slider.key]}</span>
                        <span>{slider.high}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={personalityConfig[slider.key]}
                        onChange={(event) => updatePersonality(slider.key, Number(event.target.value))}
                        className="w-full accent-teal-700"
                      />
                    </label>
                  ))}
                </div>
                ) : null}

                {templateTab === "extraction" ? (
                <div className="grid gap-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">
                      Extraction fields <HelpButton topic={helpTopics.extractionFields} />
                    </span>
                    <Button type="button" variant="ghost" onClick={addField}>
                      <Plus size={15} /> Add
                    </Button>
                  </div>
                  {fields.map((field, index) => (
                    <div key={field.id} className="grid gap-2 rounded-lg border border-line bg-panel p-3">
                      <div className="grid grid-cols-[1fr_auto] gap-2">
                        <Input
                          value={field.label}
                          onChange={(event) => updateField(index, { label: event.target.value, id: sanitizeFieldId(event.target.value, index) })}
                        />
                        <Button
                          type="button"
                          variant="danger"
                          onClick={() => setFields(fields.filter((_, fieldIndex) => fieldIndex !== index))}
                          disabled={fields.length === 1}
                          aria-label="Remove field"
                        >
                          <Trash2 size={15} />
                        </Button>
                      </div>
                      <Input value={field.id} onChange={(event) => updateField(index, { id: event.target.value })} />
                      <Textarea value={field.description} onChange={(event) => updateField(index, { description: event.target.value })} />
                      <label className="flex items-center gap-2 text-sm font-semibold text-ink">
                        <input type="checkbox" checked={field.required} onChange={(event) => updateField(index, { required: event.target.checked })} />
                        Required
                      </label>
                    </div>
                  ))}
                </div>
                ) : null}

                {templateTab === "questions" ? (
                  <div className="grid gap-4">
                <Field label="Required discovery areas" help={<HelpButton topic={helpTopics.requiredQuestions} />}>
                  <Textarea value={requiredQuestions} onChange={(event) => setRequiredQuestions(event.target.value)} />
                </Field>
                <Field label="Interest areas" help={<HelpButton topic={helpTopics.interestAreas} />}>
                  <Textarea value={interestAreas} onChange={(event) => setInterestAreas(event.target.value)} />
                </Field>
                  </div>
                ) : null}

                {templateTab === "insights" ? (
                  <div className="grid gap-4">
                    <div className="rounded-lg border border-line bg-panel p-3">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">
                            Interview Quality Insights <HelpButton topic={helpTopics.insights} />
                          </div>
                          <p className="mt-1 text-sm leading-6 text-muted">
                            Analyse completed interviews for this template and generate human-reviewed optimisation suggestions.
                          </p>
                        </div>
                        <Button type="button" onClick={() => void generateQualityInsights()} disabled={!templateId || Boolean(busy)}>
                          <RefreshCcw size={16} /> Generate insights
                        </Button>
                      </div>
                    </div>

                    {!templateId ? (
                      <div className="rounded-lg border border-line bg-white p-4 text-sm leading-6 text-muted">
                        Save or load a template before generating quality insights.
                      </div>
                    ) : null}

                    {qualityInsights ? (
                      <div className="grid gap-4">
                        <div className="grid gap-3 sm:grid-cols-4">
                          {[
                            ["Completed", qualityInsights.interviewCount],
                            ["Avg user words", qualityInsights.averageUserResponseWords],
                            ["Avg user turns", qualityInsights.averageUserTurns],
                            ["Completion", `${qualityInsights.extractionCompletionRate}%`]
                          ].map(([label, value]) => (
                            <div key={label} className="rounded-lg border border-line bg-white p-3">
                              <div className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">{label}</div>
                              <div className="mt-2 text-2xl font-bold text-ink">{value}</div>
                            </div>
                          ))}
                        </div>

                        <section className="rounded-lg border border-line bg-white p-3">
                          <div className="flex flex-col gap-1">
                            <h3 className="text-sm font-bold text-ink">Subject insights</h3>
                            <p className="text-sm leading-6 text-muted">{qualityInsights.subjectInsights.headline}</p>
                          </div>
                          <div className="mt-4 grid gap-4 lg:grid-cols-2">
                            {[
                              ["Themes", qualityInsights.subjectInsights.themes],
                              ["Pain points", qualityInsights.subjectInsights.painPoints],
                              ["Opportunities", qualityInsights.subjectInsights.opportunities],
                              ["Risks", qualityInsights.subjectInsights.risks]
                            ].map(([label, items]) => (
                              <div key={label as string} className="rounded-lg border border-line bg-panel p-3">
                                <h4 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">{label as string}</h4>
                                <div className="mt-3 grid gap-2">
                                  {(items as typeof qualityInsights.subjectInsights.themes).length ? (
                                    (items as typeof qualityInsights.subjectInsights.themes).map((item) => (
                                      <div key={`${label}-${item.title}`} className="rounded-md border border-line bg-white px-3 py-2">
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="text-sm font-bold text-ink">{item.title}</div>
                                          <span className="rounded-md border border-line bg-panel px-2 py-0.5 text-[11px] font-semibold text-muted">{item.count}</span>
                                        </div>
                                        <p className="mt-1 text-sm leading-6 text-muted">{item.detail}</p>
                                        {item.evidence.length ? (
                                          <div className="mt-2 grid gap-1">
                                            {item.evidence.map((evidence) => (
                                              <p key={evidence} className="rounded-md bg-panel px-2 py-1 text-xs leading-5 text-muted">
                                                {evidence}
                                              </p>
                                            ))}
                                          </div>
                                        ) : null}
                                      </div>
                                    ))
                                  ) : (
                                    <p className="text-sm text-muted">No {String(label).toLowerCase()} detected yet.</p>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                          {qualityInsights.subjectInsights.unansweredQuestions.length ? (
                            <div className="mt-4 rounded-lg border border-line bg-panel p-3">
                              <h4 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Unanswered questions</h4>
                              <ul className="mt-2 grid gap-2 text-sm leading-6 text-muted">
                                {qualityInsights.subjectInsights.unansweredQuestions.map((question) => (
                                  <li key={question} className="rounded-md border border-line bg-white px-3 py-2">
                                    {question}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                          {qualityInsights.subjectInsights.evidenceNotes ? (
                            <p className="mt-3 text-xs leading-5 text-muted">{qualityInsights.subjectInsights.evidenceNotes}</p>
                          ) : null}
                        </section>

                        <div className="grid gap-4 lg:grid-cols-2">
                          <section className="rounded-lg border border-line bg-white p-3">
                            <h3 className="text-sm font-bold text-ink">Weak fields</h3>
                            <div className="mt-3 grid gap-2">
                              {qualityInsights.weakFields.length ? (
                                qualityInsights.weakFields.map((field) => (
                                  <div key={field.fieldId} className="rounded-md border border-line bg-panel px-3 py-2 text-sm text-ink">
                                    <span className="font-semibold">{field.fieldId}</span>
                                    <span className="ml-2 text-muted">missing {field.missingCount}, partial {field.partialCount}</span>
                                  </div>
                                ))
                              ) : (
                                <p className="text-sm text-muted">No weak fields detected from completed interviews.</p>
                              )}
                            </div>
                          </section>

                          <section className="rounded-lg border border-line bg-white p-3">
                            <h3 className="text-sm font-bold text-ink">Common selected pills</h3>
                            <div className="mt-3 flex flex-wrap gap-2">
                              {qualityInsights.commonSelectedPills.length ? (
                                qualityInsights.commonSelectedPills.map((pill) => (
                                  <span key={pill.label} className="rounded-full border border-line bg-panel px-3 py-1.5 text-sm font-semibold text-ink">
                                    {pill.label} <span className="text-muted">{pill.count}</span>
                                  </span>
                                ))
                              ) : (
                                <p className="text-sm text-muted">No pill selections captured yet.</p>
                              )}
                            </div>
                          </section>
                        </div>

                        <section className="rounded-lg border border-line bg-white p-3">
                          <h3 className="text-sm font-bold text-ink">Detected patterns</h3>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {qualityInsights.detectedPatterns.length ? (
                              qualityInsights.detectedPatterns.map((pattern) => (
                                <span key={pattern} className="rounded-md border border-teal-100 bg-teal-50 px-2 py-1 text-xs font-semibold text-teal-700">
                                  {pattern}
                                </span>
                              ))
                            ) : (
                              <p className="text-sm text-muted">No recurring patterns detected yet.</p>
                            )}
                          </div>
                        </section>

                        <section className="rounded-lg border border-line bg-white p-3">
                          <h3 className="text-sm font-bold text-ink">Optimisation suggestions</h3>
                          <div className="mt-3 grid gap-3">
                            {qualityInsights.suggestions.length ? (
                              qualityInsights.suggestions.map((suggestion, index) => (
                                <div key={`${suggestion.type}-${suggestion.target}-${index}`} className="rounded-lg border border-line bg-panel p-3">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="rounded-md border border-line bg-white px-2 py-0.5 text-xs font-semibold text-muted">{suggestion.type.replace(/_/g, " ")}</span>
                                    <span className="text-sm font-bold text-ink">{suggestion.target}</span>
                                    <span className="text-xs font-semibold text-muted">{Math.round(suggestion.confidence * 100)}% confidence</span>
                                  </div>
                                  <p className="mt-2 text-sm leading-6 text-ink">{suggestion.suggestion}</p>
                                  <p className="mt-2 text-xs leading-5 text-muted">{suggestion.rationale}</p>
                                </div>
                              ))
                            ) : (
                              <p className="text-sm text-muted">No optimisation suggestions yet. Complete more interviews and regenerate insights.</p>
                            )}
                          </div>
                        </section>

                        {qualityInsights.notes ? (
                          <div className="rounded-lg border border-line bg-panel p-3 text-sm leading-6 text-muted">{qualityInsights.notes}</div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
              </Panel>
            ) : null}

            {activeTab === "interview" ? (
              <section id="interview" className="grid h-[calc(100vh-150px)] min-h-[620px] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden rounded-lg border border-line bg-white shadow-soft">
                <div className="border-b border-line px-5 py-4">
                  <div className="flex flex-col gap-4">
                    <div className="grid gap-2 rounded-lg border border-line bg-panel p-3 sm:grid-cols-[1fr_auto_auto] sm:items-center">
                      <select
                        className="h-10 w-full min-w-0 rounded-md border border-line bg-white px-3 text-sm text-ink outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                        value={selectedTemplateId}
                        onChange={(event) => setSelectedTemplateId(event.target.value)}
                      >
                        <option value="">Load interviewer template</option>
                        {templates.map((template) => (
                          <option key={template.id} value={template.id}>
                            {template.name}
                          </option>
                        ))}
                      </select>
                      <Button type="button" variant="secondary" disabled={!selectedTemplateId || Boolean(busy)} onClick={() => void loadTemplateForInterview(selectedTemplateId)}>
                        Load interviewer
                      </Button>
                      <Button type="button" variant="secondary" disabled={!templateId || Boolean(busy) || !session} onClick={() => void startNewConversation()}>
                        <RefreshCcw size={16} /> Start new conversation
                      </Button>
                    </div>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="text-lg font-bold text-ink">{session?.status === "terminated" ? "Interview ended" : session ? "Interview in progress" : "Ready"}</h3>
                      {session ? (
                        <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
                          {session.status === "terminated" ? "This interview was ended by the safety controls." : "Answer each question naturally."}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      {session ? (
                        <Button onClick={finalizeInterview} disabled={Boolean(busy) || session.status !== "active"} variant="secondary">
                          <Check size={16} /> Finish
                        </Button>
                      ) : null}
                    </div>
                    </div>
                  </div>
                </div>

                <div className="min-h-0 bg-panel px-4 py-6 sm:px-8">
                  <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
                    <div className="min-h-0 overflow-y-auto">
                      {session?.transcript.length ? (
                        <div className="mx-auto grid max-w-3xl gap-4">
                          {session.transcript.map((turn) => (
                            <div key={turn.id} className={`flex ${turn.role === "user" ? "justify-end" : "justify-start"}`}>
                              <div
                                className={`max-w-[86%] rounded-lg px-4 py-3 text-sm leading-6 shadow-sm ${
                                  turn.role === "user" ? "bg-teal-700 text-white" : "border border-line bg-white text-ink"
                                }`}
                              >
                                {turn.content}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="grid h-full place-items-center text-center">
                          <div className="max-w-md">
                            <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-lg bg-teal-50 text-teal-700">
                              <MessageSquare size={30} />
                            </div>
                            <div className="mt-5 flex flex-col items-center justify-center gap-2 sm:flex-row">
                              <Button onClick={() => void startInterview()} disabled={!templateId || Boolean(busy)}>
                                <MessageSquare size={16} /> Start interview
                              </Button>
                              <Button variant="secondary" onClick={() => void startInterview({ voice: true })} disabled={!templateId || Boolean(busy)}>
                                <Radio size={16} /> Start voice interview
                              </Button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                    {session ? (
                      <ExtractedAnswersPanel
                        fields={fields}
                        extraction={session.extraction}
                        disabled={Boolean(busy) || !["active", "review"].includes(session.status)}
                        onMarkInaccurate={(fieldId) => void markExtractedAnswerInaccurate(fieldId)}
                      />
                    ) : null}
                  </div>
                </div>

                <div className="sticky bottom-0 z-10 border-t border-line bg-white px-4 py-4 shadow-[0_-10px_24px_rgba(23,32,38,0.06)] sm:px-6">
                  <div className="mx-auto grid max-w-3xl gap-3">
                    {session?.status === "active" && !voiceInterviewActive && suggestedPills?.options.length ? (
                      <div className="grid gap-2">
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
                            Common examples{suggestedPills.group ? `: ${suggestedPills.group}` : ""}
                          </p>
                          {selectedPills.length ? (
                            <button
                              type="button"
                              className="text-xs font-semibold text-teal-700 hover:text-teal-900"
                              onClick={() => setSelectedPills([])}
                            >
                              Clear
                            </button>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {suggestedPills.options.map((pill) => {
                            const selected = selectedPills.includes(pill);
                            return (
                              <button
                                key={pill}
                                type="button"
                                onClick={() => togglePill(pill)}
                                disabled={Boolean(busy)}
                                className={`rounded-full border px-3 py-1.5 text-sm transition ${
                                  selected
                                    ? "border-teal-700 bg-teal-700 text-white"
                                    : "border-line bg-panel text-ink hover:border-teal-500 hover:bg-teal-50"
                                } disabled:cursor-not-allowed disabled:opacity-60`}
                              >
                                {pill}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                    {activeTab === "interview" && voiceInterviewActive ? (
                      <VoiceInterviewPanel
                        session={session}
                        busy={Boolean(busy)}
                        autoConnect={voiceInterviewActive}
                        onSessionUpdate={(nextSession) => {
                          sessionRef.current = nextSession;
                          setSession(nextSession);
                        }}
                        onReviewJson={setReviewJson}
                        onError={setError}
                      />
                    ) : null}
                    <div className="flex gap-2">
                    <Input
                      value={message}
                      onChange={(event) => setMessage(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") void sendMessage();
                      }}
                      placeholder="Or tell me in your own words..."
                      disabled={!session || session.status !== "active" || Boolean(busy)}
                      className="flex-1"
                    />
                    <Button onClick={sendMessage} disabled={!canSendMessage}>
                      <Send size={16} /> Send
                    </Button>
                    </div>
                  </div>
                </div>
              </section>
            ) : null}

            {activeTab === "review" ? (
              <Panel
              title="Review & Handoff"
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <Button onClick={restartToLanding} disabled={Boolean(busy)} variant="ghost">
                    <RefreshCcw size={16} /> Restart
                  </Button>
                  <Button onClick={approveReview} disabled={!session || Boolean(busy)} variant="secondary">
                    <Check size={16} /> Approve
                  </Button>
                </div>
              }
              >
              <div id="review" className="grid gap-4">
                <div className="grid gap-4 lg:grid-cols-[minmax(420px,0.42fr)_minmax(0,1fr)]">
                  <section className="min-w-0 rounded-lg border border-line bg-panel p-3">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-ink">Completed interviews</h3>
                        <p className="mt-1 text-xs text-muted">{completedInterviews.length} ready for review or handoff</p>
                      </div>
                      <Button type="button" variant="ghost" onClick={() => void refreshInterviews()} className="h-8 px-2">
                        <RefreshCcw size={14} />
                      </Button>
                    </div>
                    <div className="grid max-h-[640px] gap-2 overflow-y-auto pr-1">
                      {completedInterviews.length ? (
                        completedInterviews.map((item) => (
                          <div
                            key={item.id}
                            className={`rounded-md border p-3 text-left transition hover:border-teal-600 hover:bg-white ${
                              selectedInterviewId === item.id || session?.id === item.id ? "border-teal-600 bg-white" : "border-line bg-white/70"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                className="min-w-0 flex-1 text-left"
                                onClick={() => void loadCompletedInterview(item.id)}
                                disabled={Boolean(busy)}
                              >
                                <span className="block truncate text-sm font-bold text-ink">{item.template.name}</span>
                              </button>
                              <span className="rounded-md border border-line bg-panel px-2 py-0.5 text-[11px] font-semibold text-muted">{item.status}</span>
                            </div>
                            <button
                              type="button"
                              className="mt-1 block w-full whitespace-normal break-words text-left text-xs leading-5 text-muted"
                              onClick={() => void loadCompletedInterview(item.id)}
                              disabled={Boolean(busy)}
                            >
                              {item.template.topic}
                            </button>
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-muted">{new Date(item.updatedAt).toLocaleString()}</span>
                              <Button
                                type="button"
                                variant="danger"
                                className="h-8 px-2 text-xs"
                                disabled={Boolean(busy)}
                                onClick={() => void deleteCompletedInterview(item.id)}
                              >
                                <Trash2 size={13} /> {pendingInterviewDeleteId === item.id ? "Confirm" : "Delete"}
                              </Button>
                            </div>
                            {pendingInterviewDeleteId === item.id ? (
                              <div className="mt-2 rounded-md border border-red-200 bg-red-50 px-2 py-1.5 text-xs leading-5 text-red-700">
                                Delete this completed interview?
                                <button type="button" className="ml-2 font-bold underline" onClick={() => setPendingInterviewDeleteId("")}>
                                  Cancel
                                </button>
                              </div>
                            ) : null}
                          </div>
                        ))
                      ) : (
                        <div className="rounded-md border border-line bg-white px-3 py-4 text-sm leading-6 text-muted">
                          Completed interviews will appear here after you finish an interview.
                        </div>
                      )}
                    </div>
                  </section>

                  <div className="grid min-w-0 gap-4">
                    <Field label="Structured JSON">
                      <Textarea className="min-h-72 font-mono text-xs" value={reviewJson} onChange={(event) => setReviewJson(event.target.value)} />
                    </Field>
                    <Field label="Summary">
                      <Textarea className="min-h-36" value={summary || session?.summary || ""} onChange={(event) => setSummary(event.target.value)} />
                    </Field>
                    <div className="rounded-lg border border-line bg-panel p-3">
                      <div className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">Missing fields</div>
                      <div className="flex flex-wrap gap-2">
                        {session?.extraction?.missingFields.length ? (
                          session.extraction.missingFields.map((field) => (
                            <span key={field} className="rounded-md border border-amber-500 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-600">
                              {field}
                            </span>
                          ))
                        ) : (
                          <span className="text-sm text-muted">No required gaps flagged.</span>
                        )}
                      </div>
                    </div>
                    <div className="grid gap-2">
                      <Button
                        variant="secondary"
                        disabled={!session}
                        onClick={() => {
                          if (session) window.location.href = `/api/interviews/${session.id}/export`;
                        }}
                      >
                        <Download size={16} /> Export JSON
                      </Button>
                      <div className="flex min-w-0 gap-2">
                        <Input value={webhookUrl} onChange={(event) => setWebhookUrl(event.target.value)} placeholder="https://workflow.example/webhook" />
                        <Button onClick={sendWebhook} disabled={!session || !webhookUrl} variant="secondary">
                          <Webhook size={16} /> Send
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              </Panel>
            ) : null}
          </div>
        </div>
      </div>
    </main>
  );
}
