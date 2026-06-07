import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Presentation, PresentationFile } from "@oai/artifact-tool";

const __filename = fileURLToPath(import.meta.url);
const srcDir = path.dirname(__filename);
const workspaceDir = path.resolve(srcDir, "..");
const repoDir = path.resolve(workspaceDir, "..", "..");
const scratchDir = path.join(workspaceDir, "scratch");
const outputDir = path.join(workspaceDir, "output");
const previewDir = path.join(scratchDir, "previews");

fs.mkdirSync(scratchDir, { recursive: true });
fs.mkdirSync(outputDir, { recursive: true });
fs.mkdirSync(previewDir, { recursive: true });

const W = 1920;
const H = 1080;

const colors = {
  ink: "#172026",
  muted: "#607178",
  quiet: "#7B8B92",
  teal: "#0F766E",
  tealDark: "#115E59",
  tealSoft: "#D4F1EF",
  tealMist: "#EFFAF9",
  panel: "#F6F8F8",
  line: "#D7E0E0",
  white: "#FFFFFF",
  amber: "#F2B544",
  slate: "#27343A"
};

const font = {
  display: "Aptos Display",
  body: "Aptos"
};

const presentation = Presentation.create({
  slideSize: { width: W, height: H }
});

async function saveBlob(blob, filePath) {
  if (blob && typeof blob.save === "function") {
    await blob.save(filePath);
    return;
  }
  const buffer = Buffer.from(await blob.arrayBuffer());
  fs.writeFileSync(filePath, buffer);
}

function addSlide() {
  const slide = presentation.slides.add();
  slide.background.fill = { type: "solid", color: colors.white };
  return slide;
}

function addShape(slide, { left, top, width, height, fill = colors.white, line = null, radius = false, name }) {
  const shape = slide.shapes.add({
    geometry: radius ? "roundRect" : "rect",
    position: { left, top, width, height },
    fill: typeof fill === "string" ? { type: "solid", color: fill } : fill,
    line: line || { style: "solid", fill: fill, width: 0 }
  });
  if (name) shape.name = name;
  return shape;
}

function addText(slide, value, frame, style = {}) {
  const shape = addShape(slide, {
    ...frame,
    fill: style.fill || { color: "#FFFFFF", transparency: 100000 },
    line: { style: "solid", fill: style.fill || colors.white, width: 0 },
    name: style.name
  });
  shape.text.style = {
    typeface: style.typeface || font.body,
    fontSize: style.fontSize || 28,
    color: style.color || colors.ink,
    bold: Boolean(style.bold),
    italic: Boolean(style.italic),
    alignment: style.alignment || "left",
    verticalAlignment: style.verticalAlignment || "top"
  };
  shape.text = value;
  return shape;
}

function title(slide, eyebrow, headline, subtitle) {
  addText(slide, eyebrow.toUpperCase(), { left: 110, top: 72, width: 520, height: 36 }, {
    name: "eyebrow",
    fontSize: 18,
    bold: true,
    color: colors.teal,
    typeface: font.body
  });
  addText(slide, headline, { left: 110, top: 126, width: 1180, height: 118 }, {
    name: "slide-title",
    fontSize: 54,
    bold: true,
    color: colors.ink,
    typeface: font.display
  });
  if (subtitle) {
    addText(slide, subtitle, { left: 112, top: 250, width: 1080, height: 76 }, {
      name: "slide-subtitle",
      fontSize: 25,
      color: colors.muted
    });
  }
}

function footer(slide, index) {
  addText(slide, `AI Interviewer executive briefing | ${index}`, { left: 110, top: 1014, width: 600, height: 26 }, {
    name: "footer",
    fontSize: 13,
    color: colors.quiet
  });
}

function pill(slide, label, left, top, width, color = colors.tealMist) {
  addShape(slide, {
    left,
    top,
    width,
    height: 48,
    fill: color,
    line: { style: "solid", fill: colors.line, width: 1 },
    radius: true,
    name: `pill-${label}`
  });
  addText(slide, label, { left: left + 20, top: top + 11, width: width - 40, height: 28 }, {
    fontSize: 19,
    bold: true,
    color: colors.tealDark,
    verticalAlignment: "middle"
  });
}

function addScreenshot(slide, imagePath, frame, alt) {
  const dataUrl = `data:image/png;base64,${fs.readFileSync(imagePath).toString("base64")}`;
  const img = slide.images.add({
    dataUrl,
    alt,
    position: frame,
    fit: "contain"
  });
  img.frame = frame;
  img.fit = "contain";
  return img;
}

function callout(slide, label, body, left, top, width, height, accent = colors.teal) {
  addShape(slide, {
    left,
    top,
    width,
    height,
    fill: colors.panel,
    line: { style: "solid", fill: colors.line, width: 1 },
    radius: true
  });
  addShape(slide, { left, top, width: 9, height, fill: accent, line: { style: "solid", fill: accent, width: 0 } });
  addText(slide, label, { left: left + 34, top: top + 24, width: width - 62, height: 34 }, {
    fontSize: 24,
    bold: true,
    color: colors.ink
  });
  addText(slide, body, { left: left + 34, top: top + 66, width: width - 64, height: height - 84 }, {
    fontSize: 20,
    color: colors.muted
  });
}

function line(slide, x1, y1, x2, y2, color = colors.teal, weight = 3) {
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const width = Math.max(weight, Math.abs(x2 - x1));
  const height = Math.max(weight, Math.abs(y2 - y1));
  return addShape(slide, {
    left,
    top,
    width,
    height,
    fill: color,
    line: { style: "solid", fill: color, width: 0 },
    name: "connector-line"
  });
}

// 1. Cover
{
  const slide = addSlide();
  addShape(slide, { left: 0, top: 0, width: W, height: H, fill: colors.ink, line: { style: "solid", fill: colors.ink, width: 0 } });
  addShape(slide, { left: 1170, top: 0, width: 750, height: H, fill: colors.tealDark, line: { style: "solid", fill: colors.tealDark, width: 0 } });
  addShape(slide, { left: 1230, top: 128, width: 520, height: 92, fill: "#173A3A", line: { style: "solid", fill: "#2A6B67", width: 1 }, radius: true });
  addText(slide, "Template", { left: 1270, top: 154, width: 150, height: 36 }, { fontSize: 22, bold: true, color: colors.tealSoft });
  addText(slide, "Seed script", { left: 1450, top: 154, width: 190, height: 36 }, { fontSize: 22, bold: true, color: colors.white });
  addShape(slide, { left: 1415, top: 170, width: 20, height: 20, fill: colors.tealSoft, line: { style: "solid", fill: colors.tealSoft, width: 0 }, radius: true });
  addShape(slide, { left: 1320, top: 314, width: 470, height: 92, fill: "#173A3A", line: { style: "solid", fill: "#2A6B67", width: 1 }, radius: true });
  addText(slide, "Interview", { left: 1360, top: 340, width: 180, height: 36 }, { fontSize: 22, bold: true, color: colors.white });
  addText(slide, "Adaptive follow-up", { left: 1540, top: 340, width: 220, height: 36 }, { fontSize: 22, bold: true, color: colors.tealSoft });
  addShape(slide, { left: 1272, top: 500, width: 520, height: 92, fill: "#173A3A", line: { style: "solid", fill: "#2A6B67", width: 1 }, radius: true });
  addText(slide, "Structured JSON", { left: 1312, top: 526, width: 230, height: 36 }, { fontSize: 22, bold: true, color: colors.white });
  addText(slide, "Evidence", { left: 1586, top: 526, width: 150, height: 36 }, { fontSize: 22, bold: true, color: colors.tealSoft });
  addShape(slide, { left: 1330, top: 686, width: 430, height: 92, fill: "#173A3A", line: { style: "solid", fill: "#2A6B67", width: 1 }, radius: true });
  addText(slide, "Review", { left: 1370, top: 712, width: 120, height: 36 }, { fontSize: 22, bold: true, color: colors.white });
  addText(slide, "Export / webhook", { left: 1510, top: 712, width: 220, height: 36 }, { fontSize: 22, bold: true, color: colors.tealSoft });
  line(slide, 1510, 221, 1510, 312, "#73D7CF", 2);
  line(slide, 1510, 407, 1510, 498, "#73D7CF", 2);
  line(slide, 1510, 593, 1510, 684, "#73D7CF", 2);

  addText(slide, "AI Interviewer", { left: 110, top: 250, width: 880, height: 104 }, {
    name: "cover-title",
    fontSize: 82,
    bold: true,
    color: colors.white,
    typeface: font.display
  });
  addText(slide, "Reusable AI interviews that turn guided conversations into workflow-ready data.", { left: 116, top: 386, width: 780, height: 120 }, {
    name: "cover-subtitle",
    fontSize: 34,
    color: "#DDE8E8"
  });
  addText(slide, "Executive stakeholder briefing", { left: 116, top: 664, width: 520, height: 34 }, {
    fontSize: 21,
    bold: true,
    color: colors.tealSoft
  });
  addText(slide, "Grounded in the current Next.js, Prisma, and OpenAI implementation.", { left: 116, top: 712, width: 760, height: 36 }, {
    fontSize: 20,
    color: "#B8C8C8"
  });
}

// 2. Executive takeaway
{
  const slide = addSlide();
  title(slide, "Executive takeaway", "A repeatable way to capture high-quality discovery at scale", "The tool standardizes what gets asked, keeps the conversation natural, and converts answers into reviewable data.");
  const x = 118;
  const cols = [
    ["Consistent discovery", "Reusable templates define the topic, knowledge base, required areas, and fields that matter."],
    ["Guided conversation", "The interviewer asks one main question at a time and follows relevant user context."],
    ["Structured output", "Answers become JSON with confidence, evidence quotes, status, notes, and missing fields."],
    ["Controlled handoff", "A human reviews the result before export or webhook delivery into downstream workflows."]
  ];
  cols.forEach(([h, b], i) => callout(slide, h, b, x + i * 430, 438, 370, 260, i === 2 ? colors.amber : colors.teal));
  addText(slide, "Strategic shift", { left: 116, top: 810, width: 250, height: 38 }, { fontSize: 24, bold: true, color: colors.tealDark });
  addText(slide, "From ad hoc interviews and notes to governed, reusable interview operations.", { left: 378, top: 802, width: 1120, height: 56 }, {
    fontSize: 34,
    bold: true,
    color: colors.ink,
    typeface: font.display
  });
  footer(slide, 2);
}

// 3. Problem
{
  const slide = addSlide();
  title(slide, "The problem it solves", "Discovery conversations rarely become decision-grade data", "Executives need coverage, comparability, and auditability without turning every interview into a form.");
  addText(slide, "Today", { left: 125, top: 418, width: 200, height: 42 }, { fontSize: 30, bold: true, color: colors.ink });
  addText(slide, "With AI Interviewer", { left: 1060, top: 418, width: 380, height: 42 }, { fontSize: 30, bold: true, color: colors.ink });
  const leftItems = ["Different people ask different questions", "Important details remain buried in transcripts", "Outputs require manual cleanup before use", "Gaps are hard to spot until after handoff"];
  const rightItems = ["Templates lock in coverage and intent", "Extraction turns answers into structured fields", "Review keeps humans in control", "Missing fields and evidence are visible"];
  leftItems.forEach((t, i) => {
    addText(slide, t, { left: 150, top: 500 + i * 78, width: 610, height: 42 }, { fontSize: 28, color: colors.muted });
    addShape(slide, { left: 116, top: 512 + i * 78, width: 14, height: 14, fill: colors.amber, line: { style: "solid", fill: colors.amber, width: 0 }, radius: true });
  });
  rightItems.forEach((t, i) => {
    addText(slide, t, { left: 1098, top: 500 + i * 78, width: 650, height: 42 }, { fontSize: 28, color: colors.muted });
    addShape(slide, { left: 1060, top: 512 + i * 78, width: 14, height: 14, fill: colors.teal, line: { style: "solid", fill: colors.teal, width: 0 }, radius: true });
  });
  addShape(slide, { left: 882, top: 438, width: 78, height: 78, fill: colors.tealSoft, line: { style: "solid", fill: colors.tealSoft, width: 0 }, radius: true });
  addText(slide, "->", { left: 895, top: 455, width: 54, height: 48 }, { fontSize: 38, bold: true, color: colors.tealDark, alignment: "center" });
  footer(slide, 3);
}

// 4. How it works
{
  const slide = addSlide();
  title(slide, "How it works", "A controlled lifecycle from template to handoff", "The operator defines the interview once, then reuses it across sessions.");
  const steps = [
    ["Configure template", "Topic, KB, fields, required discovery, interest areas"],
    ["Generate seed script", "Opening, objectives, probing guidance, closing criteria"],
    ["Conduct interview", "Natural AI-led chat with response suggestion pills"],
    ["Extract data", "Structured output updated during the session"],
    ["Review", "Edit JSON and summary before approval"],
    ["Export / webhook", "Send a reviewed bundle to the next workflow"]
  ];
  steps.forEach(([h, b], i) => {
    const left = 110 + i * 296;
    addShape(slide, { left, top: 446, width: 236, height: 236, fill: i % 2 ? colors.panel : colors.tealMist, line: { style: "solid", fill: colors.line, width: 1 }, radius: true });
    addText(slide, String(i + 1).padStart(2, "0"), { left: left + 24, top: 468, width: 70, height: 34 }, { fontSize: 22, bold: true, color: colors.tealDark });
    addText(slide, h, { left: left + 24, top: 526, width: 188, height: 58 }, { fontSize: 26, bold: true, color: colors.ink });
    addText(slide, b, { left: left + 24, top: 606, width: 188, height: 58 }, { fontSize: 17, color: colors.muted });
    if (i < steps.length - 1) addText(slide, "->", { left: left + 246, top: 536, width: 48, height: 48 }, { fontSize: 28, bold: true, color: colors.teal });
  });
  addText(slide, "The architecture keeps interview design, conversational transport, extraction, review, and handoff as separate concerns.", { left: 204, top: 806, width: 1510, height: 58 }, {
    fontSize: 32,
    bold: true,
    color: colors.ink,
    alignment: "center"
  });
  footer(slide, 4);
}

// 5. Engine
{
  const slide = addSlide();
  title(slide, "Inside the interview engine", "Guided by controls, but experienced as a conversation", "The interviewer sees rich context and private guidance while the user gets a simple one-question-at-a-time exchange.");
  const center = addShape(slide, { left: 700, top: 448, width: 520, height: 210, fill: colors.tealDark, line: { style: "solid", fill: colors.tealDark, width: 0 }, radius: true });
  center.text.style = { typeface: font.display, fontSize: 38, bold: true, color: colors.white, alignment: "center", verticalAlignment: "middle" };
  center.text = "Conversational\ninterviewer";
  const nodes = [
    ["Seed script", "Scope, objectives, coverage, probing, close criteria", 116, 388],
    ["Knowledge base", "Domain context, constraints, definitions, uploaded text", 116, 656],
    ["Extraction snapshot", "What is known, partial, unknown, and missing", 1302, 388],
    ["Orchestrator", "Coverage, patterns, opportunities, governance triggers", 1302, 656]
  ];
  nodes.forEach(([h, b, left, top], i) => {
    callout(slide, h, b, left, top, 500, 170, i === 3 ? colors.amber : colors.teal);
    line(slide, left < 700 ? left + 500 : 1220, top + 84, left < 700 ? 700 : 1302, 552, colors.line, 2);
  });
  pill(slide, "Safety: out-of-scope and jailbreak handling", 648, 746, 624, colors.tealMist);
  footer(slide, 5);
}

// 6. Output
{
  const slide = addSlide();
  title(slide, "What the output looks like", "Structured evidence, not just a transcript", "The review screen lets a human approve or correct the extracted record before it leaves the tool.");
  const desktop = path.join(repoDir, "qa-desktop.png");
  if (fs.existsSync(desktop)) {
    addScreenshot(slide, desktop, { left: 126, top: 382, width: 792, height: 428 }, "AI Interviewer desktop interface screenshot");
  }
  const fields = [
    ["value", "The extracted answer"],
    ["confidence", "0 to 1 confidence score"],
    ["evidenceQuotes", "User quotes supporting the value"],
    ["status", "unknown, partial, or complete"],
    ["notes", "Reviewer-facing caveats"],
    ["missingFields", "Required gaps still open"]
  ];
  addText(slide, "Extraction object", { left: 1040, top: 378, width: 470, height: 40 }, { fontSize: 28, bold: true, color: colors.ink });
  fields.forEach(([k, v], i) => {
    const y = 448 + i * 62;
    addText(slide, k, { left: 1042, top: y, width: 250, height: 34 }, { fontSize: 23, bold: true, color: colors.tealDark });
    addText(slide, v, { left: 1322, top: y, width: 430, height: 34 }, { fontSize: 22, color: colors.muted });
    addShape(slide, { left: 1040, top: y + 42, width: 710, height: 1, fill: colors.line, line: { style: "solid", fill: colors.line, width: 0 } });
  });
  footer(slide, 6);
}

// 7. Enables
{
  const slide = addSlide();
  title(slide, "What it enables", "One interview surface, many operational use cases", "The same engine can support discovery, intake, triage, opportunity finding, and workflow handoff.");
  const caps = [
    ["Repeatable discovery", "Common coverage across teams and interviewers"],
    ["Intake automation", "Structured records ready for review and routing"],
    ["AI opportunity ID", "Patterns and likely opportunities surfaced from answers"],
    ["Workflow triage", "Missing fields and blockers visible before handoff"],
    ["Evidence capture", "Quotes and confidence preserved for review"],
    ["System handoff", "JSON export and signed webhook support"]
  ];
  caps.forEach(([h, b], i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const left = 130 + col * 570;
    const top = 390 + row * 220;
    addShape(slide, { left, top, width: 485, height: 150, fill: i === 5 ? colors.tealDark : colors.panel, line: { style: "solid", fill: i === 5 ? colors.tealDark : colors.line, width: 1 }, radius: true });
    addText(slide, h, { left: left + 28, top: top + 26, width: 424, height: 36 }, { fontSize: 27, bold: true, color: i === 5 ? colors.white : colors.ink });
    addText(slide, b, { left: left + 28, top: top + 74, width: 424, height: 46 }, { fontSize: 20, color: i === 5 ? "#D6F3F0" : colors.muted });
  });
  addText(slide, "Executive value: higher interview quality, faster structured capture, and clearer governance over what leaves the conversation.", { left: 205, top: 860, width: 1510, height: 54 }, {
    fontSize: 31,
    bold: true,
    color: colors.ink,
    alignment: "center"
  });
  footer(slide, 7);
}

// 8. Scale path
{
  const slide = addSlide();
  title(slide, "Scale path", "Designed to grow from local MVP to richer interview channels", "The current implementation already separates the core interview logic from future transport and presentation layers.");
  const lanes = [
    ["Now", "Single-admin local MVP", "Templates, chat interview, structured extraction, review, export, webhook, quality insights"],
    ["Next", "Operational hardening", "Authentication, shared template ownership, stronger reporting, downstream workflow connectors"],
    ["Future", "Voice and avatar-ready", "Transcript modality and transport-neutral orchestration support Realtime voice and talking-head layers"]
  ];
  lanes.forEach(([phase, h, b], i) => {
    const left = 150 + i * 560;
    addText(slide, phase, { left, top: 382, width: 260, height: 46 }, { fontSize: 34, bold: true, color: colors.tealDark, typeface: font.display });
    addShape(slide, { left, top: 454, width: 470, height: 250, fill: i === 0 ? colors.tealMist : colors.panel, line: { style: "solid", fill: colors.line, width: 1 }, radius: true });
    addText(slide, h, { left: left + 32, top: 490, width: 400, height: 44 }, { fontSize: 29, bold: true, color: colors.ink });
    addText(slide, b, { left: left + 32, top: 554, width: 398, height: 100 }, { fontSize: 21, color: colors.muted });
    if (i < lanes.length - 1) addText(slide, "->", { left: left + 484, top: 548, width: 58, height: 50 }, { fontSize: 32, bold: true, color: colors.teal });
  });
  addText(slide, "From conversations to decision-grade data.", { left: 280, top: 815, width: 1360, height: 76 }, {
    name: "closing-line",
    fontSize: 52,
    bold: true,
    color: colors.ink,
    alignment: "center",
    typeface: font.display
  });
  footer(slide, 8);
}

const pptxPath = path.join(outputDir, "output.pptx");
const pptxBlob = await PresentationFile.exportPptx(presentation);
await saveBlob(pptxBlob, pptxPath);

const previewPaths = [];
for (let i = 0; i < presentation.slides.count; i += 1) {
  const slide = presentation.slides.getItem(i);
  presentation.setActiveSlide(slide);
  const png = await slide.export({ format: "png", scale: 1 });
  const previewPath = path.join(previewDir, `slide-${String(i + 1).padStart(2, "0")}.png`);
  await saveBlob(png, previewPath);
  previewPaths.push(previewPath);
}

const montage = await presentation.export({ format: "png", montage: true, scale: 1 });
const montagePath = path.join(scratchDir, "montage.png");
await saveBlob(montage, montagePath);

const report = {
  generatedAt: new Date().toISOString(),
  slideCount: presentation.slides.count,
  pptxPath,
  previewPaths,
  montagePath,
  sourceScreenshots: {
    desktop: path.join(repoDir, "qa-desktop.png"),
    mobile: path.join(repoDir, "qa-mobile.png")
  }
};
fs.writeFileSync(path.join(scratchDir, "build-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(JSON.stringify(report, null, 2));
