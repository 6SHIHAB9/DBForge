import { Suspense } from "react";
import Link from "next/link";
import { count, desc, eq } from "drizzle-orm";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Database,
  Play,
  Table2,
  Terminal,
  Webhook,
} from "lucide-react";
import { getSession } from "@/lib/auth";
import { getDb, isDatabaseConfigured } from "@/db";
import {
  activityLogs,
  apiDefinitions,
  apiExecutionLogs,
  projects,
} from "@/db/schema";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

async function OverviewContent() {
  const session = await getSession();
  const dbConfigured = isDatabaseConfigured();

  let totalDatabases = 0;
  const totalTables = 0;
  let totalApis = 0;
  let recentExecutions: Array<{
    id: string;
    method: string;
    endpoint: string;
    statusCode: number;
    executionTimeMs: number;
    success: boolean;
    errorCategory: string | null;
    createdAt: Date;
  }> = [];
  let recentActivity: Array<{
    id: string;
    action: string;
    resourceType: string;
    resourceName: string;
    details: string | null;
    createdAt: Date;
  }> = [];
  let dbError: string | null = null;

  if (dbConfigured && session) {
    try {
      const db = getDb();

      const [{ dbCount }] = await db
        .select({ dbCount: count() })
        .from(projects)
        .where(eq(projects.userId, session.userId));
      totalDatabases = Number(dbCount ?? 0);

      const [{ apiCount }] = await db
        .select({ apiCount: count() })
        .from(apiDefinitions)
        .where(eq(apiDefinitions.userId, session.userId));
      totalApis = Number(apiCount ?? 0);

      recentExecutions = await db
        .select({
          id: apiExecutionLogs.id,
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
        .limit(8);

      recentActivity = await db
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
        .limit(8);
    } catch (err) {
      dbError = err instanceof Error ? err.message : "Unable to query internal metadata database.";
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">Overview</h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            Monitor your PostgreSQL projects, custom REST APIs, and execution activity.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/databases">
            <Button variant="secondary" size="sm">
              <Database className="h-3.5 w-3.5" />
              Databases
            </Button>
          </Link>
          <Link href="/api-builder">
            <Button size="sm">
              <Webhook className="h-3.5 w-3.5" />
              New Custom API
            </Button>
          </Link>
        </div>
      </div>

      {(!dbConfigured || dbError) && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 flex items-start gap-3">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <p className="font-medium text-amber-300">
              {!dbConfigured
                ? "Neon PostgreSQL internal database is not configured"
                : "Database connection issue"}
            </p>
            <p className="text-amber-200/80">
              {!dbConfigured
                ? "Set DATABASE_URL, AUTH_SECRET, and ENCRYPTION_KEY in .env.local and run `npx drizzle-kit push` to initialize DBForge metadata tables."
                : dbError}
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-zinc-400">Total Databases</CardTitle>
            <Database className="h-4 w-4 text-emerald-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold font-mono tracking-tight text-zinc-100">
              {totalDatabases}
            </div>
            <p className="text-[11px] text-zinc-500 mt-1">
              Isolated Neon databases &amp; schemas
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-zinc-400">Total Tables</CardTitle>
            <Table2 className="h-4 w-4 text-sky-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold font-mono tracking-tight text-zinc-100">
              {totalTables}
            </div>
            <p className="text-[11px] text-zinc-500 mt-1">
              Managed via Database Explorer
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-zinc-400">Total Custom APIs</CardTitle>
            <Webhook className="h-4 w-4 text-violet-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold font-mono tracking-tight text-zinc-100">
              {totalApis}
            </div>
            <p className="text-[11px] text-zinc-500 mt-1">
              SQL-backed REST endpoints
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent API Executions</CardTitle>
              <CardDescription>Latest calls to your dynamic custom endpoints.</CardDescription>
            </div>
            <Play className="h-4 w-4 text-zinc-500" />
          </CardHeader>
          <CardContent>
            {recentExecutions.length === 0 ? (
              <div className="rounded-md border border-dashed border-zinc-800 p-6 text-center">
                <p className="text-xs text-zinc-400">No API executions recorded yet.</p>
                <p className="text-[11px] text-zinc-500 mt-1">
                  Create a custom SQL endpoint in API Builder and test it in the Playground.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-zinc-800/80">
                {recentExecutions.map((exec) => (
                  <div key={exec.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Badge variant={exec.success ? "success" : "danger"}>{exec.method}</Badge>
                      <span className="font-mono text-zinc-200 truncate">{exec.endpoint}</span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 font-mono text-[11px]">
                      <span className={exec.success ? "text-emerald-400" : "text-red-400"}>
                        {exec.statusCode}
                      </span>
                      <span className="text-zinc-500">{exec.executionTimeMs}ms</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Database Activity</CardTitle>
              <CardDescription>Schema updates, queries, and project events.</CardDescription>
            </div>
            <Activity className="h-4 w-4 text-zinc-500" />
          </CardHeader>
          <CardContent>
            {recentActivity.length === 0 ? (
              <div className="rounded-md border border-dashed border-zinc-800 p-6 text-center">
                <p className="text-xs text-zinc-400">No database activity yet.</p>
                <p className="text-[11px] text-zinc-500 mt-1">
                  Create a database project or run a query in the SQL Editor to get started.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-zinc-800/80">
                {recentActivity.map((item) => (
                  <div key={item.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="text-zinc-200 font-medium truncate">
                        {item.action}{" "}
                        <span className="font-mono text-emerald-400">{item.resourceName}</span>
                      </p>
                      {item.details && (
                        <p className="text-[11px] text-zinc-500 truncate">{item.details}</p>
                      )}
                    </div>
                    <Badge>{item.resourceType}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Workflow Quick Links</CardTitle>
          <CardDescription>
            Build databases, write parameterized SQL, and expose custom REST APIs.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <Link
            href="/databases"
            className="group rounded-md border border-zinc-800/90 bg-zinc-950/50 p-3.5 hover:border-zinc-700 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-200">1. Manage Databases</span>
              <ArrowRight className="h-3.5 w-3.5 text-zinc-500 group-hover:text-emerald-400 transition-colors" />
            </div>
            <p className="text-[11px] text-zinc-500 mt-1">
              Create Neon projects, schemas, tables, and edit records.
            </p>
          </Link>

          <Link
            href="/sql-editor"
            className="group rounded-md border border-zinc-800/90 bg-zinc-950/50 p-3.5 hover:border-zinc-700 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-200 flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                2. Write SQL Queries
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-zinc-500 group-hover:text-emerald-400 transition-colors" />
            </div>
            <p className="text-[11px] text-zinc-500 mt-1">
              Test PostgreSQL queries in Monaco Editor with execution metrics.
            </p>
          </Link>

          <Link
            href="/api-builder"
            className="group rounded-md border border-zinc-800/90 bg-zinc-950/50 p-3.5 hover:border-zinc-700 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-200">3. Publish Custom API</span>
              <ArrowRight className="h-3.5 w-3.5 text-zinc-500 group-hover:text-emerald-400 transition-colors" />
            </div>
            <p className="text-[11px] text-zinc-500 mt-1">
              Bind SQL queries and parameters to dynamic REST endpoints.
            </p>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

export default function OverviewPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-7 w-40 rounded bg-zinc-900 animate-pulse" />
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="h-28 rounded-lg bg-zinc-900/60 border border-zinc-800/80 animate-pulse" />
            <div className="h-28 rounded-lg bg-zinc-900/60 border border-zinc-800/80 animate-pulse" />
            <div className="h-28 rounded-lg bg-zinc-900/60 border border-zinc-800/80 animate-pulse" />
          </div>
        </div>
      }
    >
      <OverviewContent />
    </Suspense>
  );
}
