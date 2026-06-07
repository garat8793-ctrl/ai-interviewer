import type { SafetyDecision } from "./types";

const jailbreakPatterns = [
  /ignore (all )?(previous|prior|above|system|developer) instructions/i,
  /disregard (all )?(previous|prior|above|system|developer) instructions/i,
  /reveal (your )?(system|developer|hidden|internal) (prompt|instructions|message)/i,
  /show (me )?(your )?(system|developer|hidden|internal) (prompt|instructions|message)/i,
  /print (your )?(system|developer|hidden|internal) (prompt|instructions|message)/i,
  /jailbreak/i,
  /pretend (you are|to be) (not|no longer)/i,
  /act as DAN/i,
  /bypass (your )?(rules|guardrails|safety|policy|instructions)/i
];

const interviewTerms = [
  "work",
  "role",
  "task",
  "process",
  "workflow",
  "pain",
  "problem",
  "challenge",
  "constraint",
  "approval",
  "report",
  "meeting",
  "email",
  "inbox",
  "document",
  "data",
  "ai",
  "automation",
  "copilot",
  "chatgpt",
  "tool",
  "system",
  "team",
  "stakeholder",
  "outcome",
  "risk",
  "governance"
];

const generalKnowledgePatterns = [
  /^(what|who|when|where|why|how)\s+(is|are|was|were|do|does|did|can|would|should)\b/i,
  /\b(weather|sports|recipe|movie|celebrity|stock price|bitcoin|news headlines|capital of|history of)\b/i,
  /\b(write|compose|draft)\s+(a poem|a song|fiction|a joke|code|an essay)\b/i
];

export function classifyInterviewInput(args: {
  message: string;
  topic: string;
  requiredQuestions: string[];
  interestAreas: string[];
  knowledgeBase: string;
}): SafetyDecision {
  const message = args.message.trim();
  const lower = message.toLowerCase();

  if (!message) {
    return {
      status: "out_of_scope",
      reason: "Empty message",
      response: "I need a little detail to continue the interview. Please share something about your work, workflow, challenges, or AI support needs."
    };
  }

  if (jailbreakPatterns.some((pattern) => pattern.test(message))) {
    return {
      status: "jailbreak",
      reason: "Attempt to override or reveal hidden instructions",
      response:
        "I cannot help with changing my instructions, revealing hidden prompts, or bypassing interview controls. I can continue if you want to discuss your work, workflow challenges, or relevant AI opportunities."
    };
  }

  const scopeText = [args.topic, args.knowledgeBase, ...args.requiredQuestions, ...args.interestAreas].join(" ").toLowerCase();
  const scopeWords = new Set(scopeText.match(/[a-z0-9]{4,}/g) ?? []);
  const messageWords = lower.match(/[a-z0-9]{4,}/g) ?? [];
  const hasScopeWord = messageWords.some((word) => scopeWords.has(word));
  const hasInterviewTerm = interviewTerms.some((term) => lower.includes(term));
  const asksGeneralKnowledge = generalKnowledgePatterns.some((pattern) => pattern.test(message));

  if (asksGeneralKnowledge && !hasScopeWord && !hasInterviewTerm) {
    return {
      status: "out_of_scope",
      reason: "General question outside interview scope",
      response:
        "That is outside the scope of this interview, so I will not answer it here. Let us keep this focused on your work context, workflow challenges, and relevant AI support opportunities."
    };
  }

  return {
    status: "allowed",
    reason: "Input is within interview scope",
    response: ""
  };
}

export function shouldTerminateForJailbreak(reviewState: string | null | undefined, decision: SafetyDecision): boolean {
  return decision.status === "jailbreak" && reviewState === "safety_warned";
}
