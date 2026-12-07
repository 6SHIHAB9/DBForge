import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/db";
import {
  apiDefinitions,
  apiExecutionLogs,
  apiKeys,
  users,
  type ParameterDefinition,
} from "@/db/schema";
import { hashApiKey } from "@/lib/crypto";
import { getAuthorizedProject, withProjectPool } from "@/lib/project-db";
import { validateCustomApiSql } from "@/lib/sql-guard";
import { quoteIdent } from "@/lib/sql-utils";

function extractApiKey(request: Request): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const xApiKey = request.headers.get("x-api-key")?.trim();
  return xApiKey || null;
}

function matchPathPattern(
  pattern: string,
  actualPath: string
): Record<string, string> | null {
  const normPattern = pattern.replace(/\/+$/, "") || "/";
  const normActual = actualPath.replace(/\/+$/, "") || "/";

  if (normPattern === normActual) {
    return {};
  }

  const patternParts = normPattern.split("/");
  const actualParts = normActual.split("/");
  if (patternParts.length !== actualParts.length) {
    return null;
  }

  const params: Record<string, string> = {};
  for (let i = 0; i < patternParts.length; i++) {
    const pSeg = patternParts[i];
    const aSeg = actualParts[i];
    if (pSeg.startsWith(":") && pSeg.length > 1) {
      params[pSeg.slice(1)] = decodeURIComponent(aSeg);
    } else if (pSeg !== aSeg) {
      return null;
    }
  }
  return params;
}

function coerceParamValue(raw: unknown, param: ParameterDefinition): unknown {
  const type = param.dataType;

  if (type === "Number" || type === "INTEGER" || type === "BIGINT" || type === "NUMERIC") {
    if (typeof raw === "number") {
      if (!Number.isFinite(raw)) throw new Error(`Parameter "${param.name}" must be a finite number.`);
      return raw;
    }
    const str = String(raw).trim();
    if (!str || Number.isNaN(Number(str))) {
      throw new Error(`Parameter "${param.name}" must be a valid number.`);
    }
    if (type === "INTEGER" && !Number.isInteger(Number(str))) {
      throw new Error(`Parameter "${param.name}" must be an integer.`);
    }
    return type === "BIGINT" || type === "NUMERIC" ? str : Number(str);
  }

  if (type === "Boolean" || type === "BOOLEAN") {
    if (typeof raw === "boolean") return raw;
    const lower = String(raw).trim().toLowerCase();
    if (lower === "true" || lower === "1") return true;
    if (lower === "false" || lower === "0") return false;
    throw new Error(`Parameter "${param.name}" must be a boolean.`);
  }

  if (type === "JSON" || type === "JSONB") {
    if (typeof raw === "string") {
      JSON.parse(raw);
      return raw;
    }
    return JSON.stringify(raw);
  }

  if (type === "UUID") {
    const str = String(raw).trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str)) {
      throw new Error(`Parameter "${param.name}" must be a valid UUID.`);
    }
    return str;
  }

  return typeof raw === "string" ? raw : String(raw);
}

async function recordExecutionLog(entry: {
  apiId: string;
  projectId: string;
  method: string;
  endpoint: string;
  statusCode: number;
  executionTimeMs: number;
  success: boolean;
  errorCategory: string | null;
}) {
  try {
    const db = getDb();
    await db.insert(apiExecutionLogs).values(entry);
  } catch (err) {
    console.error("Failed to record API execution log:", err);
  }
}

async function handleCustomApiRequest(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const startTime = Date.now();

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Database service is not configured." },
      },
      { status: 503 }
    );
  }

  const { path: pathSegments } = await params;
  const requestedEndpoint = "/" + (pathSegments ?? []).join("/");
  const method = request.method.toUpperCase();

  // 1. Authenticate API key
  const rawKey = extractApiKey(request);
  if (!rawKey) {
    return NextResponse.json(
      {
        success: false,
        error: { code: "UNAUTHORIZED", message: "Missing API key." },
      },
      { status: 401 }
    );
  }

  const db = getDb();
  const keyHash = hashApiKey(rawKey);
  const [apiKeyRecord] = await db
    .select({
      id: apiKeys.id,
      userId: apiKeys.userId,
    })
    .from(apiKeys)
    .innerJoin(users, eq(apiKeys.userId, users.id))
    .where(and(eq(apiKeys.keyHash, keyHash), isNull(apiKeys.revokedAt), eq(users.isActive, true)))
    .limit(1);

  if (!apiKeyRecord) {
    return NextResponse.json(
      {
        success: false,
        error: { code: "INVALID_API_KEY", message: "Invalid or revoked API key." },
      },
      { status: 401 }
    );
  }

  // Update lastUsedAt without failing the request if it errors
  db.update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiKeys.id, apiKeyRecord.id))
    .catch(() => {});

  // 2. Find matching shared API definition by HTTP method & endpoint
  const candidates = await db
    .select()
    .from(apiDefinitions)
    .where(eq(apiDefinitions.method, method as "GET" | "POST" | "PUT" | "PATCH" | "DELETE"));

  let matchedApi: (typeof candidates)[number] | null = null;
  let pathParams: Record<string, string> = {};

  for (const candidate of candidates) {
    const extracted = matchPathPattern(candidate.endpoint, requestedEndpoint);
    if (extracted !== null) {
      matchedApi = candidate;
      pathParams = extracted;
      break;
    }
  }

  if (!matchedApi) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "API_NOT_FOUND",
          message: `No custom ${method} API matches "${requestedEndpoint}".`,
        },
      },
      { status: 404 }
    );
  }

  // 3. Reject inactive APIs
  if (!matchedApi.isActive) {
    await recordExecutionLog({
      apiId: matchedApi.id,
      projectId: matchedApi.projectId,
      method,
      endpoint: matchedApi.endpoint,
      statusCode: 403,
      executionTimeMs: Date.now() - startTime,
      success: false,
      errorCategory: "API_INACTIVE",
    });

    return NextResponse.json(
      {
        success: false,
        error: { code: "API_INACTIVE", message: "This API endpoint is currently inactive." },
      },
      { status: 403 }
    );
  }

  // 4. Verify project ownership & resolve isolated schema
  let project;
  try {
    project = await getAuthorizedProject(matchedApi.projectId, apiKeyRecord.userId);
  } catch {
    await recordExecutionLog({
      apiId: matchedApi.id,
      projectId: matchedApi.projectId,
      method,
      endpoint: matchedApi.endpoint,
      statusCode: 500,
      executionTimeMs: Date.now() - startTime,
      success: false,
      errorCategory: "PROJECT_UNAVAILABLE",
    });

    return NextResponse.json(
      {
        success: false,
        error: { code: "PROJECT_UNAVAILABLE", message: "Target project is unavailable." },
      },
      { status: 500 }
    );
  }

  // 5. Validate saved SQL against security guard
  let safeSql: string;
  try {
    safeSql = validateCustomApiSql(matchedApi.sqlQuery, project.databaseReference);
  } catch {
    await recordExecutionLog({
      apiId: matchedApi.id,
      projectId: project.id,
      method,
      endpoint: matchedApi.endpoint,
      statusCode: 403,
      executionTimeMs: Date.now() - startTime,
      success: false,
      errorCategory: "SECURITY_POLICY_VIOLATION",
    });

    return NextResponse.json(
      {
        success: false,
        error: {
          code: "SECURITY_POLICY_VIOLATION",
          message: "API query failed security policy validation.",
        },
      },
      { status: 403 }
    );
  }

  // 6. Parse request parameters (query, path, body)
  const paramDefs = matchedApi.parameterSchema ?? [];
  const needsBody =
    method === "POST" ||
    method === "PUT" ||
    method === "PATCH" ||
    paramDefs.some((p) => p.source === "body");

  let bodyObj: Record<string, unknown> = {};
  if (needsBody) {
    const rawBodyText = await request.text();
    if (rawBodyText.trim()) {
      try {
        const parsed = JSON.parse(rawBodyText);
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
          throw new Error("Body must be a JSON object");
        }
        bodyObj = parsed as Record<string, unknown>;
      } catch {
        await recordExecutionLog({
          apiId: matchedApi.id,
          projectId: project.id,
          method,
          endpoint: matchedApi.endpoint,
          statusCode: 400,
          executionTimeMs: Date.now() - startTime,
          success: false,
          errorCategory: "INVALID_JSON",
        });

        return NextResponse.json(
          {
            success: false,
            error: { code: "INVALID_JSON", message: "Request body must be valid JSON." },
          },
          { status: 400 }
        );
      }
    }
  }

  const url = new URL(request.url);
  const maxPos = paramDefs.reduce((max, p) => Math.max(max, p.position), 0);
  const orderedParams: unknown[] = new Array(maxPos).fill(null);

  try {
    for (const p of paramDefs) {
      let rawVal: unknown;
      if (p.source === "query") {
        rawVal = url.searchParams.get(p.name);
      } else if (p.source === "path") {
        rawVal = pathParams[p.name];
      } else {
        rawVal = bodyObj[p.name];
      }

      const isMissing = rawVal === undefined || rawVal === null || rawVal === "";
      if (isMissing) {
        if (p.required) {
          throw new Error(`Missing required parameter: "${p.name}".`);
        }
        orderedParams[p.position - 1] = null;
      } else {
        orderedParams[p.position - 1] = coerceParamValue(rawVal, p);
      }
    }
  } catch (err) {
    await recordExecutionLog({
      apiId: matchedApi.id,
      projectId: project.id,
      method,
      endpoint: matchedApi.endpoint,
      statusCode: 400,
      executionTimeMs: Date.now() - startTime,
      success: false,
      errorCategory: "INVALID_PARAMETERS",
    });

    return NextResponse.json(
      {
        success: false,
        error: {
          code: "INVALID_PARAMETERS",
          message: err instanceof Error ? err.message : "Invalid request parameters.",
        },
      },
      { status: 400 }
    );
  }

  // 7. Execute parameterized SQL against isolated project schema
  try {
    const queryResult = await withProjectPool(project, async (pool, schemaName) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SET LOCAL statement_timeout = '10000'");
        await client.query(`SET LOCAL search_path TO ${quoteIdent(schemaName)}`);
        const res = await client.query(safeSql, orderedParams);
        await client.query("COMMIT");
        return {
          rows: res.rows ?? [],
          rowCount: typeof res.rowCount === "number" ? res.rowCount : (res.rows?.length ?? 0),
        };
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    });

    const executionTimeMs = Date.now() - startTime;
    const statusCode = method === "POST" ? 201 : 200;

    await Promise.all([
      recordExecutionLog({
        apiId: matchedApi.id,
        projectId: project.id,
        method,
        endpoint: matchedApi.endpoint,
        statusCode,
        executionTimeMs,
        success: true,
        errorCategory: null,
      }),
      db
        .update(apiDefinitions)
        .set({ lastExecutedAt: new Date() })
        .where(eq(apiDefinitions.id, matchedApi.id))
        .catch(() => {}),
    ]);

    return NextResponse.json(
      {
        success: true,
        data: queryResult.rows,
        meta: {
          rowCount: queryResult.rowCount,
          executionTimeMs,
        },
      },
      { status: statusCode }
    );
  } catch (err) {
    const executionTimeMs = Date.now() - startTime;
    const pgErr = err as { code?: string };
    const isConnectionError =
      pgErr?.code === "ECONNREFUSED" ||
      pgErr?.code === "ENOTFOUND" ||
      pgErr?.code === "57P01";

    const statusCode = isConnectionError ? 503 : 500;
    const errorCategory = isConnectionError ? "DATABASE_CONNECTION_ERROR" : "SQL_EXECUTION_ERROR";

    await recordExecutionLog({
      apiId: matchedApi.id,
      projectId: project.id,
      method,
      endpoint: matchedApi.endpoint,
      statusCode,
      executionTimeMs,
      success: false,
      errorCategory,
    });

    return NextResponse.json(
      {
        success: false,
        error: {
          code: errorCategory,
          message: isConnectionError
            ? "Database connection error."
            : "Failed to execute API query.",
        },
      },
      { status: statusCode }
    );
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleCustomApiRequest(request, context);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleCustomApiRequest(request, context);
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleCustomApiRequest(request, context);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleCustomApiRequest(request, context);
}
