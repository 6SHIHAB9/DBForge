import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { getAuthorizedProject, logActivity, withProjectPool } from "@/lib/project-db";
import { assertValidIdentifier, quoteIdent } from "@/lib/sql-utils";

const renameTableSchema = z.object({
  newName: z.string().min(1, "New table name is required"),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ projectId: string; table: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  try {
    const { projectId, table } = await params;
    const project = await getAuthorizedProject(projectId, session.userId);
    const oldTable = assertValidIdentifier(table, "Table name");

    const body = await request.json().catch(() => null);
    const parsed = renameTableSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Invalid table name",
          },
        },
        { status: 400 }
      );
    }

    const newTable = assertValidIdentifier(parsed.data.newName, "New table name");

    await withProjectPool(project, async (pool, schemaName) => {
      await pool.query(
        `ALTER TABLE ${quoteIdent(schemaName)}.${quoteIdent(oldTable)} RENAME TO ${quoteIdent(newTable)}`
      );
    });

    await logActivity(
      session.userId,
      project.id,
      "RENAMED",
      "table",
      `${project.databaseReference}.${newTable}`,
      `From ${oldTable}`
    );

    return NextResponse.json({ success: true, data: { tableName: newTable } });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "RENAME_TABLE_FAILED",
          message: error instanceof Error ? error.message : "Failed to rename table.",
        },
      },
      { status: 400 }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ projectId: string; table: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  try {
    const { projectId, table } = await params;
    const project = await getAuthorizedProject(projectId, session.userId);
    const tableName = assertValidIdentifier(table, "Table name");
    const url = new URL(request.url);
    const cascade = url.searchParams.get("cascade") === "true";

    await withProjectPool(project, async (pool, schemaName) => {
      await pool.query(
        `DROP TABLE ${quoteIdent(schemaName)}.${quoteIdent(tableName)}${cascade ? " CASCADE" : ""}`
      );
    });

    await logActivity(
      session.userId,
      project.id,
      "DELETED",
      "table",
      `${project.databaseReference}.${tableName}`
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "DELETE_TABLE_FAILED",
          message: error instanceof Error ? error.message : "Failed to delete table.",
        },
      },
      { status: 400 }
    );
  }
}
