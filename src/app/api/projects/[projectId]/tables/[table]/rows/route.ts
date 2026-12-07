import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { getAuthorizedProject, logActivity, withProjectPool } from "@/lib/project-db";
import { assertValidIdentifier, quoteIdent } from "@/lib/sql-utils";

async function getTableMetadata(
  pool: import("pg").Pool,
  schemaName: string,
  tableName: string
) {
  const colsRes = await pool.query<{
    column_name: string;
    data_type: string;
    udt_name: string;
    is_nullable: string;
    column_default: string | null;
  }>(
    `SELECT column_name, data_type, udt_name, is_nullable, column_default
     FROM information_schema.columns
     WHERE table_schema = $1 AND table_name = $2
     ORDER BY ordinal_position ASC`,
    [schemaName, tableName]
  );

  const pkRes = await pool.query<{ column_name: string }>(
    `SELECT kcu.column_name
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON tc.constraint_name = kcu.constraint_name
       AND tc.table_schema = kcu.table_schema
     WHERE tc.constraint_type = 'PRIMARY KEY'
       AND tc.table_schema = $1
       AND tc.table_name = $2`,
    [schemaName, tableName]
  );

  return {
    columns: colsRes.rows.map((c) => ({
      name: c.column_name,
      dataType: c.data_type,
      udtName: c.udt_name,
      isNullable: c.is_nullable === "YES",
      defaultValue: c.column_default,
    })),
    primaryKeys: pkRes.rows.map((p) => p.column_name),
  };
}

export async function GET(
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
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") ?? "25") || 25));
    const sortBy = url.searchParams.get("sortBy") ?? "";
    const sortDir = url.searchParams.get("sortDir")?.toLowerCase() === "desc" ? "DESC" : "ASC";
    const search = (url.searchParams.get("search") ?? "").trim();
    const filterColumn = (url.searchParams.get("filterColumn") ?? "").trim();
    const filterOp = url.searchParams.get("filterOp") ?? "contains";
    const filterValue = (url.searchParams.get("filterValue") ?? "").trim();

    const result = await withProjectPool(project, async (pool, schemaName) => {
      const meta = await getTableMetadata(pool, schemaName, tableName);
      if (meta.columns.length === 0) {
        throw new Error(`Table "${tableName}" not found in schema "${schemaName}".`);
      }

      const validColNames = new Set(meta.columns.map((c) => c.name));
      const fqTable = `${quoteIdent(schemaName)}.${quoteIdent(tableName)}`;
      const whereClauses: string[] = [];
      const values: unknown[] = [];

      if (search) {
        values.push(`%${search}%`);
        const paramIdx = values.length;
        const searchConditions = meta.columns.map(
          (c) => `CAST(${quoteIdent(c.name)} AS TEXT) ILIKE $${paramIdx}`
        );
        whereClauses.push(`(${searchConditions.join(" OR ")})`);
      }

      if (filterColumn && filterValue !== "" && validColNames.has(filterColumn)) {
        const colIdent = quoteIdent(filterColumn);
        if (filterOp === "eq") {
          values.push(filterValue);
          whereClauses.push(`CAST(${colIdent} AS TEXT) = $${values.length}`);
        } else if (filterOp === "gt") {
          values.push(filterValue);
          whereClauses.push(`${colIdent} > $${values.length}`);
        } else if (filterOp === "lt") {
          values.push(filterValue);
          whereClauses.push(`${colIdent} < $${values.length}`);
        } else {
          values.push(`%${filterValue}%`);
          whereClauses.push(`CAST(${colIdent} AS TEXT) ILIKE $${values.length}`);
        }
      }

      const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";

      let orderSql = "";
      if (sortBy && validColNames.has(sortBy)) {
        orderSql = `ORDER BY ${quoteIdent(sortBy)} ${sortDir}`;
      } else if (meta.primaryKeys.length > 0) {
        orderSql = `ORDER BY ${quoteIdent(meta.primaryKeys[0])} ASC`;
      }

      const countRes = await pool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM ${fqTable} ${whereSql}`,
        values
      );
      const totalCount = Number(countRes.rows[0]?.total ?? 0);

      const offset = (page - 1) * pageSize;
      const limitParam = values.length + 1;
      const offsetParam = values.length + 2;

      const rowsRes = await pool.query(
        `SELECT ctid::text AS "__ctid", * FROM ${fqTable} ${whereSql} ${orderSql} LIMIT $${limitParam} OFFSET $${offsetParam}`,
        [...values, pageSize, offset]
      );

      return {
        rows: rowsRes.rows,
        totalCount,
        page,
        pageSize,
        columns: meta.columns,
        primaryKeys: meta.primaryKeys,
      };
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "FETCH_ROWS_FAILED",
          message: error instanceof Error ? error.message : "Failed to fetch table rows.",
        },
      },
      { status: 400 }
    );
  }
}

const insertRowSchema = z.object({
  values: z.record(z.string(), z.unknown()),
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
    const parsed = insertRowSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: { code: "VALIDATION_ERROR", message: "Invalid row payload." } },
        { status: 400 }
      );
    }

    const inserted = await withProjectPool(project, async (pool, schemaName) => {
      const meta = await getTableMetadata(pool, schemaName, tableName);
      const validCols = new Set(meta.columns.map((c) => c.name));

      const entries = Object.entries(parsed.data.values).filter(
        ([k, v]) => validCols.has(k) && v !== undefined
      );
      const fqTable = `${quoteIdent(schemaName)}.${quoteIdent(tableName)}`;

      if (entries.length === 0) {
        const res = await pool.query(`INSERT INTO ${fqTable} DEFAULT VALUES RETURNING *`);
        return res.rows[0];
      }

      const colNames = entries.map(([k]) => quoteIdent(k)).join(", ");
      const placeholders = entries.map((_, idx) => `$${idx + 1}`).join(", ");
      const vals = entries.map(([, v]) => v);

      const res = await pool.query(
        `INSERT INTO ${fqTable} (${colNames}) VALUES (${placeholders}) RETURNING *`,
        vals
      );
      return res.rows[0];
    });

    await logActivity(session.userId, project.id, "INSERTED_ROW", "table", tableName);

    return NextResponse.json({ success: true, data: { row: inserted } }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "INSERT_ROW_FAILED",
          message: error instanceof Error ? error.message : "Failed to insert record.",
        },
      },
      { status: 400 }
    );
  }
}

const updateRowSchema = z.object({
  where: z.record(z.string(), z.unknown()).optional(),
  ctid: z.string().optional(),
  values: z.record(z.string(), z.unknown()),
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
    const tableName = assertValidIdentifier(table, "Table name");

    const body = await request.json().catch(() => null);
    const parsed = updateRowSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: { code: "VALIDATION_ERROR", message: "Invalid update payload." } },
        { status: 400 }
      );
    }

    const updated = await withProjectPool(project, async (pool, schemaName) => {
      const meta = await getTableMetadata(pool, schemaName, tableName);
      const validCols = new Set(meta.columns.map((c) => c.name));
      const fqTable = `${quoteIdent(schemaName)}.${quoteIdent(tableName)}`;

      const updateEntries = Object.entries(parsed.data.values).filter(([k]) => validCols.has(k));
      if (updateEntries.length === 0) {
        throw new Error("No valid columns provided to update.");
      }

      const paramsList: unknown[] = [];
      const setSql = updateEntries
        .map(([k, v]) => {
          paramsList.push(v);
          return `${quoteIdent(k)} = $${paramsList.length}`;
        })
        .join(", ");

      const whereEntries = parsed.data.where
        ? Object.entries(parsed.data.where).filter(([k]) => validCols.has(k))
        : [];

      let whereSql = "";
      if (whereEntries.length > 0) {
        whereSql = whereEntries
          .map(([k, v]) => {
            paramsList.push(v);
            return `${quoteIdent(k)} = $${paramsList.length}`;
          })
          .join(" AND ");
      } else if (parsed.data.ctid) {
        paramsList.push(parsed.data.ctid);
        whereSql = `ctid = $${paramsList.length}::tid`;
      } else {
        throw new Error("Primary key or row identifier is required to update a record.");
      }

      const res = await pool.query(
        `UPDATE ${fqTable} SET ${setSql} WHERE ${whereSql} RETURNING *`,
        paramsList
      );
      return res.rows[0];
    });

    await logActivity(session.userId, project.id, "UPDATED_ROW", "table", tableName);

    return NextResponse.json({ success: true, data: { row: updated } });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "UPDATE_ROW_FAILED",
          message: error instanceof Error ? error.message : "Failed to update record.",
        },
      },
      { status: 400 }
    );
  }
}

const deleteRowSchema = z.object({
  where: z.record(z.string(), z.unknown()).optional(),
  ctid: z.string().optional(),
});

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
    const parsed = deleteRowSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: { code: "VALIDATION_ERROR", message: "Invalid delete payload." } },
        { status: 400 }
      );
    }

    await withProjectPool(project, async (pool, schemaName) => {
      const meta = await getTableMetadata(pool, schemaName, tableName);
      const validCols = new Set(meta.columns.map((c) => c.name));
      const fqTable = `${quoteIdent(schemaName)}.${quoteIdent(tableName)}`;
      const paramsList: unknown[] = [];

      const whereEntries = parsed.data.where
        ? Object.entries(parsed.data.where).filter(([k]) => validCols.has(k))
        : [];

      let whereSql = "";
      if (whereEntries.length > 0) {
        whereSql = whereEntries
          .map(([k, v]) => {
            paramsList.push(v);
            return `${quoteIdent(k)} = $${paramsList.length}`;
          })
          .join(" AND ");
      } else if (parsed.data.ctid) {
        paramsList.push(parsed.data.ctid);
        whereSql = `ctid = $${paramsList.length}::tid`;
      } else {
        throw new Error("Primary key or row identifier is required to delete a record.");
      }

      await pool.query(`DELETE FROM ${fqTable} WHERE ${whereSql}`, paramsList);
    });

    await logActivity(session.userId, project.id, "DELETED_ROW", "table", tableName);

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "DELETE_ROW_FAILED",
          message: error instanceof Error ? error.message : "Failed to delete record.",
        },
      },
      { status: 400 }
    );
  }
}
