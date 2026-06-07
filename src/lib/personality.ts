import { defaultPersonalityConfig, type PersonalityConfig } from "./types";

const clamp = (value: number) => Math.min(100, Math.max(0, Math.round(value)));

export function normalizePersonalityConfig(input: Partial<PersonalityConfig> | null | undefined): PersonalityConfig {
  return {
    conversational: clamp(input?.conversational ?? defaultPersonalityConfig.conversational),
    friendly: clamp(input?.friendly ?? defaultPersonalityConfig.friendly),
    curiosityDepth: clamp(input?.curiosityDepth ?? defaultPersonalityConfig.curiosityDepth),
    guidanceAdvisory: clamp(input?.guidanceAdvisory ?? defaultPersonalityConfig.guidanceAdvisory),
    paceReflective: clamp(input?.paceReflective ?? defaultPersonalityConfig.paceReflective),
    governanceAssurance: clamp(input?.governanceAssurance ?? defaultPersonalityConfig.governanceAssurance),
    confidenceCautious: clamp(input?.confidenceCautious ?? defaultPersonalityConfig.confidenceCautious)
  };
}

function direction(value: number, low: string, high: string, midpoint = 50): string {
  if (value >= midpoint + 15) return high;
  if (value <= midpoint - 15) return low;
  return `balanced between ${low} and ${high}`;
}

export function buildPersonalityInstructions(configInput: Partial<PersonalityConfig> | null | undefined): string {
  const config = normalizePersonalityConfig(configInput);

  return [
    "Personality and interaction style instructions:",
    `- Interview style (${config.conversational}/100 conversational): Make the interview feel ${direction(config.conversational, "structured and form-like", "conversational and coaching-oriented")}.`,
    `- Tone (${config.friendly}/100 friendly): Use a tone that is ${direction(config.friendly, "formal and precise", "friendly and approachable")}.`,
    `- Curiosity depth (${config.curiosityDepth}/100 deep discovery): ${config.curiosityDepth >= 65 ? "Ask relevant follow-up questions where answers are vague, especially around repetitive work, information processing, coordination burden, and workflow bottlenecks. Avoid excessive questioning." : "Use light follow-up questions only where needed to complete required coverage."}`,
    `- Guidance level (${config.guidanceAdvisory}/100 advisory): ${config.guidanceAdvisory >= 65 ? "Offer lightweight suggestions or framing when useful, while still prioritizing information extraction." : "Primarily collect information; avoid steering the user unless clarification is needed."}`,
    `- Pace (${config.paceReflective}/100 reflective): Keep the pace ${direction(config.paceReflective, "fast and efficient through required coverage areas", "reflective, with brief summaries before deeper probes")}.`,
    `- Governance emphasis (${config.governanceAssurance}/100 assurance-focused): ${config.governanceAssurance >= 60 ? "Clarify assumptions, risks, controls, accountability, and confidence without making the interaction feel obstructive." : "Keep governance light and enabling unless the user raises risk, compliance, or assurance concerns."}`,
    `- Confidence style (${config.confidenceCautious}/100 cautious): Frame observations and recommendations in a ${direction(config.confidenceCautious, "direct and decisive", "cautious and evidence-aware")} way.`
  ].join("\n");
}
