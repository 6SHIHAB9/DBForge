import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getAuthorizedProject, withProjectPool } from "@/lib/project-db";

export interface ExplorerColumn {
  name: string;
  dataType: string;
  udtName: string;
  isNullable: boolean;
  defaultValue: string | null;
  isPrimaryKey: boolean;
  foreignKey: {
    table: string;
    column: string;
    constraintName: string;
  } | null;
}

export interface ExplorerIndex {
  name: string;
  definition: string;
}

export interface ExplorerTable {
  name: string;
  columns: ExplorerColumn[];
  primaryKeys: string[];
  indexes: ExplorerIndex[];
}

export async function GET(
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

    const tables = await withProjectPool(project, async (pool, schemaName) => {
      const tablesRes = await pool.query<{ table_name: string }>(
        `SELECT table_name
         FROM information_schema.tables
         WHERE table_schema = $1 AND table_type = 'BASE TABLE'
         ORDER BY table_name ASC`,
        [schemaName]
      );

      const colsRes = await pool.query<{
        table_name: string;
        column_name: string;
        data_type: string;
        udt_name: string;
        is_nullable: string;
        column_default: string | null;
      }>(
        `SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default
         FROM information_schema.columns
         WHERE table_schema = $1
         ORDER BY table_name ASC, ordinal_position ASC`,
        [schemaName]
      );

      const pkRes = await pool.query<{ table_name: string; column_name: string }>(
        `SELECT kcu.table_name, kcu.column_name
         FROM information_schema.table_constraints tc
         JOIN information_schema.key_column_usage kcu
           ON tc.constraint_name = kcu.constraint_name
           AND tc.table_schema = kcu.table_schema
         WHERE tc.constraint_type = 'PRIMARY KEY'
           AND tc.table_schema = $1`,
        [schemaName]
      );

      const fkRes = await pool.query<{
        table_name: string;
        column_name: string;
        constraint_name: string;
        foreign_table_name: string;
        foreign_column_name: string;
      }>(
        `SELECT
           tc.table_name,
           kcu.column_name,
           tc.constraint_name,
           ccu.table_name AS foreign_table_name,
           ccu.column_name AS foreign_column_name
         FROM information_schema.table_constraints tc
         JOIN information_schema.key_column_usage kcu
           ON tc.constraint_name = kcu.constraint_name
           AND tc.table_schema = kcu.table_schema
         JOIN information_schema.constraint_column_usage ccu
           ON ccu.constraint_name = tc.constraint_name
           AND ccu.table_schema = tc.table_schema
         WHERE tc.constraint_type = 'FOREIGN KEY'
           AND tc.table_schema = $1`,
        [schemaName]
      );

      const idxRes = await pool.query<{
        tablename: string;
        indexname: string;
        indexdef: string;
      }>(
        `SELECT tablename, indexname, indexdef
         FROM pg_indexes
         WHERE schemaname = $1
         ORDER BY indexname ASC`,
        [schemaName]
      );

      const pkMap = new Map<string, Set<string>>();
      for (const row of pkRes.rows) {
        if (!pkMap.has(row.table_name)) pkMap.set(row.table_name, new Set());
        pkMap.get(row.table_name)!.add(row.column_name);
      }

      const fkMap = new Map<string, Map<string, ExplorerColumn["foreignKey"]>>();
      for (const row of fkRes.rows) {
        if (!fkMap.has(row.table_name)) fkMap.set(row.table_name, new Map());
        fkMap.get(row.table_name)!.set(row.column_name, {
          table: row.foreign_table_name,
          column: row.foreign_column_name,
          constraintName: row.constraint_name,
        });
      }

      const idxMap = new Map<string, ExplorerIndex[]>();
      for (const row of idxRes.rows) {
        if (!idxMap.has(row.tablename)) idxMap.set(row.tablename, []);
        idxMap.get(row.tablename)!.push({
          name: row.indexname,
          definition: row.indexdef,
        });
      }

      const colMap = new Map<string, ExplorerColumn[]>();
      for (const row of colsRes.rows) {
        if (!colMap.has(row.table_name)) colMap.set(row.table_name, []);
        const isPrimaryKey = pkMap.get(row.table_name)?.has(row.column_name) ?? false;
        const foreignKey = fkMap.get(row.table_name)?.get(row.column_name) ?? null;
        colMap.get(row.table_name)!.push({
          name: row.column_name,
          dataType: row.data_type,
          udtName: row.udt_name,
          isNullable: row.is_nullable === "YES",
          defaultValue: row.column_default,
          isPrimaryKey,
          foreignKey,
        });
      }

      return tablesRes.rows.map(
        (t): ExplorerTable => ({
          name: t.table_name,
          columns: colMap.get(t.table_name) ?? [],
          primaryKeys: Array.from(pkMap.get(t.table_name) ?? []),
          indexes: idxMap.get(t.table_name) ?? [],
        })
      );
    });

    return NextResponse.json({
      success: true,
      data: {
        schemaName: project.databaseReference,
        tables,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "PROJECT_NOT_FOUND") {
      return NextResponse.json(
        { success: false, error: { code: "NOT_FOUND", message: "Project not found." } },
        { status: 404 }
      );
    }
    console.error("Explorer error:", error);
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "EXPLORER_FAILED",
          message: error instanceof Error ? error.message : "Failed to inspect schema.",
        },
      },
      { status: 500 }
    );
  }
}
