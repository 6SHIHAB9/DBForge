import { Pool } from "pg";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { activityLogs, databaseConnections, projects } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { isReservedSchema, quoteIdent } from "@/lib/sql-utils";

const poolCache = new Map<string, Pool>();

function getPoolForUrl(connectionUrl: string): Pool {
  let pool = poolCache.get(connectionUrl);
  if (!pool) {
    pool = new Pool({
      connectionString: connectionUrl,
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      ssl: connectionUrl.includes("sslmode=require") || connectionUrl.includes("neon.tech")
        ? { rejectUnauthorized: false }
        : undefined,
    });
    poolCache.set(connectionUrl, pool);
  }
  return pool;
}

export interface AuthorizedProject {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  isolationMode: "schema" | "database";
  databaseReference: string;
  connectionUrl: string;
}

export async function getAuthorizedProject(
  projectId: string,
  userId: string
): Promise<AuthorizedProject> {
  const db = getDb();

  const [row] = await db
    .select({
      id: projects.id,
      userId: projects.userId,
      name: projects.name,
      description: projects.description,
      isolationMode: projects.isolationMode,
      databaseReference: projects.databaseReference,
      encryptedConnectionDetails: databaseConnections.encryptedConnectionDetails,
    })
    .from(projects)
    .leftJoin(databaseConnections, eq(databaseConnections.projectId, projects.id))
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .limit(1);

  if (!row) {
    throw new Error("PROJECT_NOT_FOUND");
  }

  if (row.isolationMode === "schema" && isReservedSchema(row.databaseReference)) {
    throw new Error("FORBIDDEN_SCHEMA");
  }

  let connectionUrl = process.env.DATABASE_URL?.trim() ?? "";
  if (row.encryptedConnectionDetails) {
    try {
      const decrypted = JSON.parse(decryptSecret(row.encryptedConnectionDetails)) as {
        connectionUrl?: string;
      };
      if (decrypted.connectionUrl) {
        connectionUrl = decrypted.connectionUrl;
      }
    } catch {
      // Fallback to DATABASE_URL if ENCRYPTION_KEY rotated in dev
    }
  }

  if (!connectionUrl) {
    throw new Error("Database connection is not configured for this project.");
  }

  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    description: row.description,
    isolationMode: row.isolationMode,
    databaseReference: row.databaseReference,
    connectionUrl,
  };
}

export async function withProjectPool<T>(
  project: AuthorizedProject,
  fn: (pool: Pool, schemaName: string) => Promise<T>
): Promise<T> {
  if (isReservedSchema(project.databaseReference)) {
    throw new Error("Access to internal or system schemas is forbidden.");
  }

  const pool = getPoolForUrl(project.connectionUrl);
  return fn(pool, project.databaseReference);
}

export async function logActivity(
  userId: string,
  projectId: string | null,
  action: string,
  resourceType: string,
  resourceName: string,
  details?: string
) {
  try {
    const db = getDb();
    await db.insert(activityLogs).values({
      userId,
      projectId,
      action,
      resourceType,
      resourceName,
      details: details ?? null,
    });
  } catch (err) {
    console.error("Failed to record activity log:", err);
  }
}

export async function ensureProjectSchema(connectionUrl: string, schemaName: string) {
  if (isReservedSchema(schemaName)) {
    throw new Error("Cannot create reserved schema.");
  }
  const pool = getPoolForUrl(connectionUrl);
  await pool.query(`CREATE SCHEMA IF NOT EXISTS ${quoteIdent(schemaName)}`);
}
