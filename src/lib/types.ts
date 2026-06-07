export type ExtractionStatus = "unknown" | "partial" | "complete";

export type ExtractionField = {
  id: string;
  label: string;
  description: string;
  required: boolean;
};

export type PersonalityConfig = {
  conversational: number;
  friendly: number;
  curiosityDepth: number;
  guidanceAdvisory: number;
  paceReflective: number;
  governanceAssurance: number;
  confidenceCautious: number;
};

export const defaultPersonalityConfig: PersonalityConfig = {
  conversational: 65,
  friendly: 60,
  curiosityDepth: 70,
  guidanceAdvisory: 65,
  paceReflective: 55,
  governanceAssurance: 60,
  confidenceCautious: 60
};

export type TranscriptTurn = {
  id: string;
  role: "assistant" | "user" | "system";
  content: string;
  createdAt: string;
  modality: "text" | "audio" | "avatar";
  selectedPills?: string[];
};

export type SuggestedPills = {
  group: string;
  options: string[];
};

export type KnowledgeBaseFile = {
  id: string;
  name: string;
  type: string;
  size: number;
  content: string;
  uploadedAt: string;
};

export type OrchestrationGuidance = {
  coveredAreas: string[];
  weakOrMissingAreas: string[];
  detectedPatterns: string[];
  likelyOpportunities: string[];
  governanceTriggers: string[];
  suggestedFollowUps: string[];
  recommendedNextMove: string;
  notes: string;
};

export type SafetyDecision = {
  status: "allowed" | "out_of_scope" | "jailbreak";
  reason: string;
  response: string;
};

export type QualityInsightSuggestion = {
  type: "question_wording" | "follow_up" | "interest_area" | "extraction_field" | "knowledge_base" | "remove_redundancy" | "pill_suggestion";
  target: string;
  suggestion: string;
  rationale: string;
  confidence: number;
};

export type SubjectInsightItem = {
  title: string;
  detail: string;
  evidence: string[];
  count: number;
};

export type SubjectInsights = {
  headline: string;
  themes: SubjectInsightItem[];
  painPoints: SubjectInsightItem[];
  opportunities: SubjectInsightItem[];
  risks: SubjectInsightItem[];
  unansweredQuestions: string[];
  evidenceNotes: string;
};

export type TemplateQualityInsights = {
  templateId: string;
  templateName: string;
  generatedAt: string;
  interviewCount: number;
  averageUserResponseWords: number;
  averageUserTurns: number;
  extractionCompletionRate: number;
  commonSelectedPills: Array<{ label: string; count: number }>;
  weakFields: Array<{ fieldId: string; missingCount: number; partialCount: number }>;
  detectedPatterns: string[];
  subjectInsights: SubjectInsights;
  suggestions: QualityInsightSuggestion[];
  notes: string;
};

export type FieldExtraction = {
  value: string | null;
  confidence: number;
  evidenceQuotes: string[];
  status: ExtractionStatus;
  notes: string;
};

export type ExtractionResult = {
  fields: Record<string, FieldExtraction>;
  missingFields: string[];
  interviewComplete: boolean;
};

export type TemplateInput = {
  name: string;
  topic: string;
  knowledgeBase: string;
  knowledgeBaseFiles: KnowledgeBaseFile[];
  extractionFields: ExtractionField[];
  requiredQuestions: string[];
  interestAreas: string[];
  identityPrompt?: string;
  personalityConfig?: PersonalityConfig;
  model?: string;
};

export type InterviewBundle = {
  sessionId: string;
  templateName: string;
  topic: string;
  status: string;
  transcript: TranscriptTurn[];
  extraction: ExtractionResult;
  summary: string;
  exportedAt: string;
};
