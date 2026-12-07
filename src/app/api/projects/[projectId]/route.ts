import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { projects } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { getAuthorizedProject, logActivity, withProjectPool } from "@/lib/project-db";
import { isReservedSchema, quoteIdent } from "@/lib/sql-utils";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  try {
    const { projectId } = await params;
    const project = await getAuthorizedProject(projectId, session.userId);

    if (isReservedSchema(project.databaseReference)) {
      return NextResponse.json(
        {
          success: false,
          error: { code: "FORBIDDEN", message: "Cannot drop a reserved or internal schema." },
        },
        { status: 403 }
      );
    }

    if (project.isolationMode === "schema") {
      await withProjectPool(project, async (pool, schemaName) => {
        await pool.query(`DROP SCHEMA IF EXISTS ${quoteIdent(schemaName)} CASCADE`);
      });
    }

    const db = getDb();
    await db
      .delete(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, session.userId)));

    await logActivity(
      session.userId,
      null,
      "DELETED",
      "project",
      project.name,
      `Dropped schema: ${project.databaseReference}`
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "PROJECT_NOT_FOUND") {
      return NextResponse.json(
        { success: false, error: { code: "NOT_FOUND", message: "Project not found." } },
        { status: 404 }
      );
    }
    console.error("Delete project error:", error);
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "DELETE_PROJECT_FAILED",
          message: error instanceof Error ? error.message : "Failed to delete database project.",
        },
      },
      { status: 500 }
    );
  }
}
