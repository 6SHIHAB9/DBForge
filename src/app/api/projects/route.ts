import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDatabaseConfigured } from "@/db";
import { databaseConnections, projects } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { ensureProjectSchema, logActivity } from "@/lib/project-db";
import { generateProjectSchemaName } from "@/lib/sql-utils";

const createProjectSchema = z.object({
  name: z.string().trim().min(2, "Project name must be at least 2 characters").max(60),
  description: z.string().trim().max(300).optional().default(""),
});

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: true, data: { projects: [] } });
  }

  try {
    const db = getDb();
    const userProjects = await db
      .select({
        id: projects.id,
        name: projects.name,
        description: projects.description,
        isolationMode: projects.isolationMode,
        databaseReference: projects.databaseReference,
        createdAt: projects.createdAt,
        connectionStatus: databaseConnections.status,
      })
      .from(projects)
      .leftJoin(databaseConnections, eq(databaseConnections.projectId, projects.id))
      .where(eq(projects.userId, session.userId))
      .orderBy(desc(projects.createdAt));

    return NextResponse.json({ success: true, data: { projects: userProjects } });
  } catch (error) {
    console.error("List projects error:", error);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Failed to load projects." } },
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

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "DATABASE_NOT_CONFIGURED",
          message: "DATABASE_URL is not configured.",
        },
      },
      { status: 503 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = createProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Invalid project input",
          },
        },
        { status: 400 }
      );
    }

    const dbUrl = process.env.DATABASE_URL!.trim();
    const schemaName = generateProjectSchemaName(parsed.data.name);

    // Provision isolated PostgreSQL schema in Neon
    await ensureProjectSchema(dbUrl, schemaName);

    let host = "neon.tech";
    let databaseName = "neondb";
    try {
      const u = new URL(dbUrl);
      host = u.hostname;
      databaseName = u.pathname.replace(/^\//, "") || "neondb";
    } catch {
      // Keep defaults if URL parsing fails
    }

    const encryptedConnectionDetails = encryptSecret(JSON.stringify({ connectionUrl: dbUrl }));

    const db = getDb();
    const [created] = await db
      .insert(projects)
      .values({
        userId: session.userId,
        name: parsed.data.name,
        description: parsed.data.description || null,
        isolationMode: "schema",
        databaseReference: schemaName,
      })
      .returning();

    await db.insert(databaseConnections).values({
      projectId: created.id,
      provider: "neon",
      host,
      databaseName,
      schemaName,
      encryptedConnectionDetails,
      status: "connected",
      lastTestedAt: new Date(),
    });

    await logActivity(
      session.userId,
      created.id,
      "CREATED",
      "project",
      created.name,
      `Isolated schema: ${schemaName}`
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          project: {
            id: created.id,
            name: created.name,
            description: created.description,
            isolationMode: created.isolationMode,
            databaseReference: created.databaseReference,
            createdAt: created.createdAt,
            connectionStatus: "connected" as const,
          },
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create project error:", error);
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "CREATE_PROJECT_FAILED",
          message: error instanceof Error ? error.message : "Failed to create database project.",
        },
      },
      { status: 500 }
    );
  }
}
