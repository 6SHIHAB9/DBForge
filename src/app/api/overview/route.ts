import { NextResponse } from "next/server";
import { count, desc, eq } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/db";
import {
  activityLogs,
  apiDefinitions,
  apiExecutionLogs,
  databaseConnections,
  projects,
} from "@/db/schema";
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
    return NextResponse.json({
      success: true,
      data: {
        databaseConfigured: false,
        stats: {
          totalDatabases: 0,
          totalTables: 0,
          totalApis: 0,
        },
        projects: [],
        recentExecutions: [],
        recentActivity: [],
      },
    });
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

    const [{ totalApis }] = await db
      .select({ totalApis: count() })
      .from(apiDefinitions)
      .where(eq(apiDefinitions.userId, session.userId));

    const recentExecutions = await db
      .select({
        id: apiExecutionLogs.id,
        apiId: apiExecutionLogs.apiId,
        method: apiExecutionLogs.method,
        endpoint: apiExecutionLogs.endpoint,
        statusCode: apiExecutionLogs.statusCode,
        executionTimeMs: apiExecutionLogs.executionTimeMs,
        success: apiExecutionLogs.success,
        errorCategory: apiExecutionLogs.errorCategory,
        createdAt: apiExecutionLogs.createdAt,
      })
      .from(apiExecutionLogs)
      .innerJoin(apiDefinitions, eq(apiExecutionLogs.apiId, apiDefinitions.id))
      .where(eq(apiDefinitions.userId, session.userId))
      .orderBy(desc(apiExecutionLogs.createdAt))
      .limit(10);

    const recentActivity = await db
      .select({
        id: activityLogs.id,
        action: activityLogs.action,
        resourceType: activityLogs.resourceType,
        resourceName: activityLogs.resourceName,
        details: activityLogs.details,
        createdAt: activityLogs.createdAt,
      })
      .from(activityLogs)
      .where(eq(activityLogs.userId, session.userId))
      .orderBy(desc(activityLogs.createdAt))
      .limit(10);

    return NextResponse.json({
      success: true,
      data: {
        databaseConfigured: true,
        stats: {
          totalDatabases: userProjects.length,
          totalTables: 0, // Populated in Phase 2 when project introspection runs
          totalApis: Number(totalApis ?? 0),
        },
        projects: userProjects,
        recentExecutions,
        recentActivity,
      },
    });
  } catch (error) {
    console.error("Overview API error:", error);
    return NextResponse.json(
      {
        success: false,
        error: { code: "INTERNAL_ERROR", message: "Failed to load dashboard overview." },
      },
      { status: 500 }
    );
  }
}
