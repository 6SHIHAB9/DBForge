import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { apiDefinitions, projects, type ParameterDefinition } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { getAuthorizedProject, logActivity } from "@/lib/project-db";

const parameterItemSchema = z.object({
  name: z.string().trim().min(1).max(80),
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

const updateApiSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).optional(),
  endpoint: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .transform((v) => (v.startsWith("/") ? v : `/${v}`))
    .refine((v) => /^\/[a-zA-Z0-9/_:-]*$/.test(v), {
      message: "Endpoint may only contain letters, numbers, '/', '_', '-', and ':'.",
    })
    .optional(),
  projectId: z.string().uuid().optional(),
  sqlQuery: z.string().trim().min(1).max(50_000).optional(),
  parameters: z.array(parameterItemSchema).optional(),
  requestBodySample: z.string().max(50_000).optional().nullable(),
  isActive: z.boolean().optional(),
});

function parseRequestBodyJson(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw || !raw.trim()) return null;
  const parsed = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Request body template must be a JSON object.");
  }
  return parsed as Record<string, unknown>;
}

async function handleUpdate(
  request: Request,
  { params }: { params: Promise<{ apiId: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  try {
    const { apiId } = await params;
    const db = getDb();

    const [existing] = await db
      .select()
      .from(apiDefinitions)
      .where(and(eq(apiDefinitions.id, apiId), eq(apiDefinitions.userId, session.userId)))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { success: false, error: { code: "NOT_FOUND", message: "API definition not found." } },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = updateApiSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Invalid API update payload.",
          },
        },
        { status: 400 }
      );
    }

    const targetProjectId = parsed.data.projectId ?? existing.projectId;
    const project = await getAuthorizedProject(targetProjectId, session.userId);

    const updateValues: Partial<typeof apiDefinitions.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (parsed.data.name !== undefined) updateValues.name = parsed.data.name;
    if (parsed.data.description !== undefined) {
      updateValues.description = parsed.data.description || null;
    }
    if (parsed.data.method !== undefined) updateValues.method = parsed.data.method;
    if (parsed.data.endpoint !== undefined) updateValues.endpoint = parsed.data.endpoint;
    if (parsed.data.projectId !== undefined) updateValues.projectId = project.id;
    if (parsed.data.sqlQuery !== undefined) updateValues.sqlQuery = parsed.data.sqlQuery;
    if (parsed.data.parameters !== undefined) {
      updateValues.parameterSchema = parsed.data.parameters as ParameterDefinition[];
    }
    if (parsed.data.isActive !== undefined) updateValues.isActive = parsed.data.isActive;
    if (parsed.data.requestBodySample !== undefined) {
      try {
        updateValues.requestBodySchema = parseRequestBodyJson(parsed.data.requestBodySample);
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
    }

    const [updated] = await db
      .update(apiDefinitions)
      .set(updateValues)
      .where(and(eq(apiDefinitions.id, apiId), eq(apiDefinitions.userId, session.userId)))
      .returning();

    const [projRow] = await db
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, updated.projectId))
      .limit(1);

    await logActivity(
      session.userId,
      updated.projectId,
      "UPDATED",
      "api",
      `${updated.method} ${updated.endpoint}`,
      updated.name
    );

    return NextResponse.json({
      success: true,
      data: {
        api: {
          ...updated,
          projectName: projRow?.name ?? project.name,
        },
      },
    });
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
    console.error("Update API error:", error);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Failed to update API." } },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ apiId: string }> }
) {
  return handleUpdate(request, context);
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ apiId: string }> }
) {
  return handleUpdate(request, context);
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ apiId: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  try {
    const { apiId } = await params;
    const db = getDb();

    const [deleted] = await db
      .delete(apiDefinitions)
      .where(and(eq(apiDefinitions.id, apiId), eq(apiDefinitions.userId, session.userId)))
      .returning();

    if (!deleted) {
      return NextResponse.json(
        { success: false, error: { code: "NOT_FOUND", message: "API definition not found." } },
        { status: 404 }
      );
    }

    await logActivity(
      session.userId,
      deleted.projectId,
      "DELETED",
      "api",
      `${deleted.method} ${deleted.endpoint}`,
      deleted.name
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete API error:", error);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Failed to delete API." } },
      { status: 500 }
    );
  }
}
