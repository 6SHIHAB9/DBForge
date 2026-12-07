import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/db";
import { apiDefinitions, apiExecutionLogs, projects } from "@/db/schema";
import { getSession } from "@/lib/auth";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: true, data: { logs: [] } });
  }

  try {
    const db = getDb();
    const logs = await db
      .select({
        id: apiExecutionLogs.id,
        apiId: apiExecutionLogs.apiId,
        apiName: apiDefinitions.name,
        projectName: projects.name,
        method: apiExecutionLogs.method,
        endpoint: apiExecutionLogs.endpoint,
        statusCode: apiExecutionLogs.statusCode,
        executionTimeMs: apiExecutionLogs.executionTimeMs,
        success: apiExecutionLogs.success,
        errorCategory: apiExecutionLogs.errorCategory,
        createdAt: apiExecutionLogs.createdAt,
      })
      .from(apiExecutionLogs)
      .leftJoin(apiDefinitions, eq(apiExecutionLogs.apiId, apiDefinitions.id))
      .leftJoin(projects, eq(apiExecutionLogs.projectId, projects.id))
      .orderBy(desc(apiExecutionLogs.createdAt))
      .limit(100);

    return NextResponse.json({ success: true, data: { logs } });
  } catch (error) {
    console.error("Load execution logs error:", error);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Failed to load execution logs." } },
      { status: 500 }
    );
  }
}
