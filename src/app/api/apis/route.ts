import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDatabaseConfigured } from "@/db";
import { apiDefinitions, projects, type ParameterDefinition } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { getAuthorizedProject, logActivity } from "@/lib/project-db";

const parameterItemSchema = z.object({
  name: z.string().trim().min(1, "Parameter name is required").max(80),
  position: z.number().int().min(1).max(100),
  source: z.enum(["query", "path", "body"]),
  dataType: z.enum([
    "String",
    "Number",
    "Boolean",
    "INTEGER",
    "BIGINT",
    "TEXT",
    "VARCHAR",
    "BOOLEAN",
    "DATE",
    "TIMESTAMP",
    "NUMERIC",
    "JSON",
    "JSONB",
    "UUID",
  ]),
  required: z.boolean().default(true),
  description: z.string().max(300).optional(),
  defaultValue: z.string().max(200).optional(),
});

const createApiSchema = z.object({
  name: z.string().trim().min(1, "API name is required").max(100),
  description: z.string().trim().max(500).optional().default(""),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  endpoint: z
    .string()
    .trim()
    .min(1, "Endpoint path is required")
    .max(200)
    .transform((v) => (v.startsWith("/") ? v : `/${v}`))
    .refine((v) => /^\/[a-zA-Z0-9/_:-]*$/.test(v), {
      message: "Endpoint may only contain letters, numbers, '/', '_', '-', and ':'.",
    }),
  projectId: z.string().uuid("Valid project ID is required"),
  sqlQuery: z.string().trim().min(1, "SQL query is required").max(50_000),
  parameters: z.array(parameterItemSchema).default([]),
  requestBodySample: z.string().max(50_000).optional().nullable(),
  isActive: z.boolean().default(true),
});

function parseRequestBodyJson(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw || !raw.trim()) return null;
  const parsed = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Request body template must be a JSON object.");
  }
  return parsed as Record<string, unknown>;
}

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: true, data: { apis: [] } });
  }

  try {
    const db = getDb();
    const rows = await db
      .select({
        id: apiDefinitions.id,
        name: apiDefinitions.name,
        description: apiDefinitions.description,
        method: apiDefinitions.method,
        endpoint: apiDefinitions.endpoint,
        projectId: apiDefinitions.projectId,
        projectName: projects.name,
        sqlQuery: apiDefinitions.sqlQuery,
        parameterSchema: apiDefinitions.parameterSchema,
        requestBodySchema: apiDefinitions.requestBodySchema,
        isActive: apiDefinitions.isActive,
        createdAt: apiDefinitions.createdAt,
        updatedAt: apiDefinitions.updatedAt,
      })
      .from(apiDefinitions)
      .innerJoin(projects, eq(apiDefinitions.projectId, projects.id))
      .where(eq(apiDefinitions.userId, session.userId))
      .orderBy(desc(apiDefinitions.createdAt));

    return NextResponse.json({ success: true, data: { apis: rows } });
  } catch (error) {
    console.error("List APIs error:", error);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Failed to load API definitions." } },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = createApiSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Invalid API configuration.",
          },
        },
        { status: 400 }
      );
    }

    const project = await getAuthorizedProject(parsed.data.projectId, session.userId);

    let requestBodySchema: Record<string, unknown> | null = null;
    try {
      requestBodySchema = parseRequestBodyJson(parsed.data.requestBodySample);
    } catch (err) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "INVALID_JSON",
            message: err instanceof Error ? err.message : "Request body must be valid JSON.",
          },
        },
        { status: 400 }
      );
    }

    const db = getDb();
    const [created] = await db
      .insert(apiDefinitions)
      .values({
        userId: session.userId,
        projectId: project.id,
        name: parsed.data.name,
        description: parsed.data.description || null,
        method: parsed.data.method,
        endpoint: parsed.data.endpoint,
        sqlQuery: parsed.data.sqlQuery,
        parameterSchema: parsed.data.parameters as ParameterDefinition[],
        requestBodySchema,
        isActive: parsed.data.isActive,
      })
      .returning();

    await logActivity(
      session.userId,
      project.id,
      "CREATED",
      "api",
      `${created.method} ${created.endpoint}`,
      created.name
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          api: {
            ...created,
            projectName: project.name,
          },
        },
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error && error.message === "PROJECT_NOT_FOUND") {
      return NextResponse.json(
        { success: false, error: { code: "NOT_FOUND", message: "Target project not found." } },
        { status: 404 }
      );
    }
    const pgErr = error as { code?: string };
    if (pgErr?.code === "23505") {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "ENDPOINT_EXISTS",
            message: "An API with this HTTP method and endpoint already exists.",
          },
        },
        { status: 409 }
      );
    }
    console.error("Create API error:", error);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Failed to save API definition." } },
      { status: 500 }
    );
  }
}
