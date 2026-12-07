import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { queryHistory } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { getAuthorizedProject, logActivity, withProjectPool } from "@/lib/project-db";
import { validateProjectSql } from "@/lib/sql-guard";
import { quoteIdent } from "@/lib/sql-utils";

const executeSqlSchema = z.object({
  sql: z.string().min(1, "SQL query is required").max(50_000, "SQL query is too large"),
});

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
    await getAuthorizedProject(projectId, session.userId);

    const db = getDb();
    const history = await db
      .select({
        id: queryHistory.id,
        sqlQuery: queryHistory.sqlQuery,
        executionTimeMs: queryHistory.executionTimeMs,
        rowCount: queryHistory.rowCount,
        success: queryHistory.success,
        errorMessage: queryHistory.errorMessage,
        createdAt: queryHistory.createdAt,
      })
      .from(queryHistory)
      .where(and(eq(queryHistory.projectId, projectId), eq(queryHistory.userId, session.userId)))
      .orderBy(desc(queryHistory.createdAt))
      .limit(30);

    return NextResponse.json({ success: true, data: { history } });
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
          code: "HISTORY_ERROR",
          message: error instanceof Error ? error.message : "Failed to load query history.",
        },
      },
      { status: 500 }
    );
  }
}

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

  let projectId = "";
  let sqlText = "";

  try {
    const resolved = await params;
    projectId = resolved.projectId;
    const project = await getAuthorizedProject(projectId, session.userId);

    const body = await request.json().catch(() => null);
    const parsed = executeSqlSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Invalid SQL payload.",
          },
        },
        { status: 400 }
      );
    }

    sqlText = validateProjectSql(parsed.data.sql, project.databaseReference);

    const startTime = Date.now();
    const execResult = await withProjectPool(project, async (pool, schemaName) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SET LOCAL statement_timeout = '10000'");
        // Strictly scope search_path to the project's isolated schema only (no public)
        await client.query(`SET LOCAL search_path TO ${quoteIdent(schemaName)}`);

        const rawResult = await client.query(sqlText);
        await client.query("COMMIT");

        // pg returns an array of QueryResult if multiple statements were executed
        const finalResult = Array.isArray(rawResult)
          ? rawResult[rawResult.length - 1]
          : rawResult;

        const columns = (finalResult?.fields ?? []).map((f: { name: string }) => f.name);
        const rows = finalResult?.rows ?? [];
        const rowCount =
          typeof finalResult?.rowCount === "number" ? finalResult.rowCount : rows.length;

        return {
          command: finalResult?.command ?? "SQL",
          columns,
          rows,
          rowCount,
        };
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    });

    const executionTimeMs = Date.now() - startTime;

    const db = getDb();
    await db.insert(queryHistory).values({
      userId: session.userId,
      projectId: project.id,
      sqlQuery: sqlText,
      executionTimeMs,
      rowCount: execResult.rowCount,
      success: true,
      errorMessage: null,
    });

    await logActivity(
      session.userId,
      project.id,
      "EXECUTED_SQL",
      "sql",
      execResult.command,
      `${execResult.rowCount} rows in ${executionTimeMs}ms`
    );

    return NextResponse.json({
      success: true,
      data: {
        command: execResult.command,
        columns: execResult.columns,
        rows: execResult.rows,
        rowCount: execResult.rowCount,
        executionTimeMs,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "PROJECT_NOT_FOUND") {
      return NextResponse.json(
        { success: false, error: { code: "NOT_FOUND", message: "Project not found." } },
        { status: 404 }
      );
    }

    const pgError = error as {
      message?: string;
      detail?: string;
      hint?: string;
      code?: string;
      position?: string;
    };

    const message = pgError?.message ?? "Query execution failed.";
    const formattedParts = [message];
    if (pgError?.detail) formattedParts.push(`Detail: ${pgError.detail}`);
    if (pgError?.hint) formattedParts.push(`Hint: ${pgError.hint}`);
    const fullErrorMessage = formattedParts.join("\n");

    if (projectId && sqlText) {
      try {
        const db = getDb();
        await db.insert(queryHistory).values({
          userId: session.userId,
          projectId,
          sqlQuery: sqlText,
          executionTimeMs: 0,
          rowCount: 0,
          success: false,
          errorMessage: fullErrorMessage,
        });
      } catch {
        // Ignore history logging errors
      }
    }

    return NextResponse.json(
      {
        success: false,
        error: {
          code: pgError?.code ?? "SQL_EXECUTION_ERROR",
          message: fullErrorMessage,
        },
      },
      { status: 400 }
    );
  }
}
