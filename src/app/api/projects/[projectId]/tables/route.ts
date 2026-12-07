import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { getAuthorizedProject, logActivity, withProjectPool } from "@/lib/project-db";
import {
  assertValidIdentifier,
  formatDefaultExpression,
  normalizePgType,
  quoteIdent,
} from "@/lib/sql-utils";

const columnSchema = z.object({
  name: z.string().min(1),
  dataType: z.string().min(1),
  isPrimaryKey: z.boolean().optional().default(false),
  isNullable: z.boolean().optional().default(true),
  isUnique: z.boolean().optional().default(false),
  defaultValue: z.string().optional().nullable(),
  foreignKey: z
    .object({
      table: z.string().min(1),
      column: z.string().min(1),
    })
    .optional()
    .nullable(),
});

const createTableSchema = z.object({
  tableName: z.string().min(1, "Table name is required"),
  columns: z.array(columnSchema).min(1, "At least one column is required"),
});

export async function POST(
  request: Request,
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

    const body = await request.json().catch(() => null);
    const parsed = createTableSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Invalid table definition",
          },
        },
        { status: 400 }
      );
    }

    const tableName = assertValidIdentifier(parsed.data.tableName, "Table name");
    const pkColumns: string[] = [];

    const columnDefs = parsed.data.columns.map((col) => {
      const colName = assertValidIdentifier(col.name, "Column name");
      const pgType = normalizePgType(col.dataType);
      const parts = [quoteIdent(colName), pgType];

      if (col.isPrimaryKey) {
        pkColumns.push(quoteIdent(colName));
      } else {
        if (!col.isNullable) {
          parts.push("NOT NULL");
        }
        if (col.isUnique) {
          parts.push("UNIQUE");
        }
      }

      if (col.defaultValue && col.defaultValue.trim() !== "") {
        parts.push(`DEFAULT ${formatDefaultExpression(col.defaultValue)}`);
      }

      if (col.foreignKey && col.foreignKey.table && col.foreignKey.column) {
        const refTable = assertValidIdentifier(col.foreignKey.table, "Referenced table");
        const refCol = assertValidIdentifier(col.foreignKey.column, "Referenced column");
        parts.push(
          `REFERENCES ${quoteIdent(project.databaseReference)}.${quoteIdent(refTable)}(${quoteIdent(refCol)}) ON DELETE CASCADE`
        );
      }

      return parts.join(" ");
    });

    if (pkColumns.length > 0) {
      columnDefs.push(`PRIMARY KEY (${pkColumns.join(", ")})`);
    }

    const ddl = `CREATE TABLE ${quoteIdent(project.databaseReference)}.${quoteIdent(tableName)} (\n  ${columnDefs.join(",\n  ")}\n)`;

    await withProjectPool(project, async (pool) => {
      await pool.query(ddl);
    });

    await logActivity(
      session.userId,
      project.id,
      "CREATED",
      "table",
      `${project.databaseReference}.${tableName}`,
      `${parsed.data.columns.length} columns`
    );

    return NextResponse.json(
      { success: true, data: { tableName } },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error && error.message === "PROJECT_NOT_FOUND") {
      return NextResponse.json(
        { success: false, error: { code: "NOT_FOUND", message: "Project not found." } },
        { status: 404 }
      );
    }
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "CREATE_TABLE_FAILED",
          message: error instanceof Error ? error.message : "Failed to create table.",
        },
      },
      { status: 400 }
    );
  }
}
