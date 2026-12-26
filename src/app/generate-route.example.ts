/**
 * ============================================================================
 * EXAMPLE : Next.js route handler  ->  app/api/generate/route.ts
 *
 * Shows how the outermost layer uses the system: it talks ONLY to the Facades
 * (GenerationService, TemplateService). It never imports the Gemini SDK,
 * the database, PromptBuilder or any renderer - that is the point of the Facade.
 *
 * Flow: authenticate -> generate spec (AI) -> save as template -> respond.
 * ============================================================================
 */
import { NextRequest, NextResponse } from "next/server";
import { getContainer } from "../container";
import { DomainError } from "../domain/errors";

/** Maps each DomainError.code to an HTTP status code. */
const STATUS: Record<string, number> = {
  VALIDATION: 400, UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404, PARSE: 502, AI_PROVIDER: 502,
};

export async function POST(req: NextRequest) {
  try {
    const { generation, templates, auth } = await getContainer();

    // 1. Who is calling?
    const session = await auth.verifySession(req.cookies.get("session")?.value);

    // 2. Read the request body.
    const { prompt, componentType, title } = await req.json();

    // 3. Facade call #1: run the entire AI pipeline behind one method.
    const spec = await generation.generateComponent({ prompt, componentType });

    // 4. Facade call #2: validate, authorise, persist and version the template.
    const template = await templates.createTemplate(session, { title: title ?? "Untitled", specification: spec });

    return NextResponse.json(template, { status: 201 });
  } catch (err) {
    // Known domain errors -> proper HTTP status; anything else -> 500 (details hidden).
    if (err instanceof DomainError) return NextResponse.json({ error: err.message }, { status: STATUS[err.code] ?? 500 });
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
