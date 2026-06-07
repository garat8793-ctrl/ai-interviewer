# AI Interviewer MVP Plan

## Summary
Build a greenfield single-admin web chat app for reusable AI interviews. The operator creates an interview template with a topic, pasted/uploaded knowledge base, extraction schema, required questions, and deeper-interest areas. The app generates a seed interview script, conducts a natural-language chat, continuously tracks extracted information, then shows editable JSON plus a human-readable summary for review, export, and optional webhook handoff.

Use OpenAI first: Responses API for the text/chat MVP and structured outputs; design the orchestration so Realtime speech-to-speech can replace the chat transport later. Relevant docs: [Responses API](https://platform.openai.com/docs/api-reference/responses/object), [Structured Outputs](https://platform.openai.com/docs/guides/structured-outputs), [Realtime conversations](https://platform.openai.com/docs/guides/realtime-conversations).

## Key Changes
- Scaffold a TypeScript Next.js app with App Router, Tailwind, Prisma, SQLite, and the OpenAI JS SDK.
- Add local SQLite persistence for:
  - `InterviewTemplate`: topic, KB text/files, custom extraction fields, required questions, interest areas, generated seed script, model settings.
  - `InterviewSession`: template, status, transcript, extracted JSON draft, summary draft, missing fields, review state.
  - `WebhookConfig`: optional target URL and secret.
- Build admin UI screens:
  - Template builder with topic, KB paste/upload, extraction schema editor, required questions, and interest areas.
  - Generated seed script preview/regenerate control.
  - Chat interview screen.
  - Review screen for editable structured JSON, summary, transcript evidence, export, and webhook send.
- Backend API routes:
  - `POST /api/templates` create/update template and generate seed script.
  - `POST /api/interviews` start a session from a template.
  - `POST /api/interviews/:id/message` append user message, return next interviewer response, update extraction draft.
  - `POST /api/interviews/:id/finalize` produce final JSON + summary.
  - `POST /api/interviews/:id/webhook` send reviewed result.
  - `GET /api/interviews/:id/export` download JSON bundle.
- AI orchestration:
  - Seed-script generator creates opening, interview goals, suggested flow, mandatory questions, and probing strategy from template context.
  - Interviewer prompt uses the seed script but remains conversational, asks one main question at a time, probes interest areas, avoids repeating answered questions, and closes only when required fields are sufficiently covered or marked unknown.
  - Extraction pass uses Structured Outputs with a generated JSON Schema based on the template fields, including `value`, `confidence`, `evidenceQuotes`, `status`, and `notes`.
  - Summary pass produces concise human-readable notes from the final transcript and extracted data.

## Voice/Talking Head Path
- Keep interview logic transport-neutral: chat UI calls the same session/orchestration layer that a future voice client will use.
- Store transcript turns with modality metadata so text chat, audio transcript, and future avatar events share one session model.
- Later phase:
  - Add OpenAI Realtime API via browser WebRTC for live voice.
  - Add voice activity detection defaults and interruption handling.
  - Add talking-head layer as a separate UI adapter receiving assistant text/audio events, not embedded in extraction logic.

## Test Plan
- Unit test schema generation from user-defined extraction fields, including required/optional fields and invalid names.
- Unit test prompt assembly to ensure KB, seed script, required questions, and interest areas are included.
- Integration test template creation, session start, message turn, finalize, export, and webhook payload shape.
- Mock OpenAI responses for deterministic tests.
- Manual acceptance test with one sample template: verify the interviewer asks natural follow-ups, digs into interest areas, produces editable JSON + summary, and exports the reviewed result.

## Assumptions
- MVP is single-admin/local with no authentication.
- Persistence is local SQLite, with Prisma schema designed for later Postgres migration.
- Knowledge base input is pasted text and uploaded text-like documents initially; no URL crawling or vector database in v1.
- Downstream handoff is reviewed export plus optional webhook POST.
- OpenAI is the first provider; provider-neutral abstraction is deferred until there is a second real provider requirement.
