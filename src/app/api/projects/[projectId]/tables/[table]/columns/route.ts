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

const addColumnSchema = z.object({
  name: z.string().min(1),
  dataType: z.string().min(1),
  isNullable: z.boolean().optional().default(true),
  isUnique: z.boolean().optional().default(false),
  defaultValue: z.string().optional().nullable(),
});

const modifyColumnSchema = z.object({
  columnName: z.string().min(1),
  newName: z.string().min(1).optional(),
  dataType: z.string().min(1).optional(),
  isNullable: z.boolean().optional(),
  defaultValue: z.string().nullable().optional(),
});

const deleteColumnSchema = z.object({
  columnName: z.string().min(1),
});

export async function POST(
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

    const body = await request.json().catch(() => null);
    const parsed = addColumnSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Invalid column definition",
          },
        },
        { status: 400 }
      );
    }

    const colName = assertValidIdentifier(parsed.data.name, "Column name");
    const pgType = normalizePgType(parsed.data.dataType);
    const parts = [
      `ALTER TABLE ${quoteIdent(project.databaseReference)}.${quoteIdent(tableName)}`,
      `ADD COLUMN ${quoteIdent(colName)} ${pgType}`,
    ];

    if (!parsed.data.isNullable) {
      parts.push("NOT NULL");
    }
    if (parsed.data.isUnique) {
      parts.push("UNIQUE");
    }
    if (parsed.data.defaultValue && parsed.data.defaultValue.trim() !== "") {
      parts.push(`DEFAULT ${formatDefaultExpression(parsed.data.defaultValue)}`);
    }

    await withProjectPool(project, async (pool) => {
      await pool.query(parts.join(" "));
    });

    await logActivity(
      session.userId,
      project.id,
      "ADDED_COLUMN",
      "column",
      `${tableName}.${colName}`,
      pgType
    );

    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "ADD_COLUMN_FAILED",
          message: error instanceof Error ? error.message : "Failed to add column.",
        },
      },
      { status: 400 }
    );
  }
}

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
    const tableName = assertValidIdentifier(table, "Table name");

    const body = await request.json().catch(() => null);
    const parsed = modifyColumnSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Invalid column update",
          },
        },
        { status: 400 }
      );
    }

    let currentCol = assertValidIdentifier(parsed.data.columnName, "Column name");

    await withProjectPool(project, async (pool, schemaName) => {
      const fqTable = `${quoteIdent(schemaName)}.${quoteIdent(tableName)}`;

      if (parsed.data.dataType) {
        const pgType = normalizePgType(parsed.data.dataType);
        await pool.query(
          `ALTER TABLE ${fqTable} ALTER COLUMN ${quoteIdent(currentCol)} TYPE ${pgType} USING ${quoteIdent(currentCol)}::${pgType}`
        );
      }

      if (typeof parsed.data.isNullable === "boolean") {
        await pool.query(
          `ALTER TABLE ${fqTable} ALTER COLUMN ${quoteIdent(currentCol)} ${
            parsed.data.isNullable ? "DROP NOT NULL" : "SET NOT NULL"
          }`
        );
      }

      if (parsed.data.defaultValue !== undefined) {
        if (parsed.data.defaultValue === null || parsed.data.defaultValue.trim() === "") {
          await pool.query(
            `ALTER TABLE ${fqTable} ALTER COLUMN ${quoteIdent(currentCol)} DROP DEFAULT`
          );
        } else {
          await pool.query(
            `ALTER TABLE ${fqTable} ALTER COLUMN ${quoteIdent(currentCol)} SET DEFAULT ${formatDefaultExpression(parsed.data.defaultValue)}`
          );
        }
      }

      if (parsed.data.newName && parsed.data.newName.trim() !== currentCol) {
        const nextCol = assertValidIdentifier(parsed.data.newName, "New column name");
        await pool.query(
          `ALTER TABLE ${fqTable} RENAME COLUMN ${quoteIdent(currentCol)} TO ${quoteIdent(nextCol)}`
        );
        currentCol = nextCol;
      }
    });

    await logActivity(
      session.userId,
      project.id,
      "MODIFIED_COLUMN",
      "column",
      `${tableName}.${currentCol}`
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "MODIFY_COLUMN_FAILED",
          message: error instanceof Error ? error.message : "Failed to modify column.",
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

    const body = await request.json().catch(() => null);
    const parsed = deleteColumnSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Column name is required." },
        },
        { status: 400 }
      );
    }

    const colName = assertValidIdentifier(parsed.data.columnName, "Column name");

    await withProjectPool(project, async (pool, schemaName) => {
      await pool.query(
        `ALTER TABLE ${quoteIdent(schemaName)}.${quoteIdent(tableName)} DROP COLUMN ${quoteIdent(colName)}`
      );
    });

    await logActivity(
      session.userId,
      project.id,
      "DELETED_COLUMN",
      "column",
      `${tableName}.${colName}`
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "DELETE_COLUMN_FAILED",
          message: error instanceof Error ? error.message : "Failed to delete column.",
        },
      },
      { status: 400 }
    );
  }
}
