import { randomBytes } from "node:crypto";

export const SUPPORTED_PG_TYPES = [
  "INTEGER",
  "BIGINT",
  "TEXT",
  "VARCHAR",
  "BOOLEAN",
  "DATE",
  "TIMESTAMP",
  "NUMERIC",
  "JSON",
  "JSONB",
  "UUID",
] as const;

export type SupportedPgType = (typeof SUPPORTED_PG_TYPES)[number];

const IDENTIFIER_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;

const RESERVED_SCHEMAS = new Set([
  "public",
  "pg_catalog",
  "information_schema",
  "pg_toast",
  "drizzle",
]);

export function isReservedSchema(schemaName: string): boolean {
  const lower = schemaName.toLowerCase();
  return RESERVED_SCHEMAS.has(lower) || lower.startsWith("pg_");
}

export function assertValidIdentifier(value: string, label = "Identifier"): string {
  const trimmed = value.trim();
  if (!IDENTIFIER_REGEX.test(trimmed)) {
    throw new Error(
      `${label} "${value}" is invalid. Use 1–63 characters: letters, numbers, and underscores, starting with a letter or underscore.`
    );
  }
  return trimmed;
}

export function quoteIdent(identifier: string): string {
  const valid = assertValidIdentifier(identifier);
  return `"${valid.replace(/"/g, '""')}"`;
}

export function normalizePgType(rawType: string): string {
  const upper = rawType.trim().toUpperCase();
  if (upper === "SERIAL" || upper === "BIGSERIAL") {
    return upper;
  }
  const varcharMatch = /^VARCHAR\((\d{1,4})\)$/.exec(upper);
  if (varcharMatch) {
    const len = Number(varcharMatch[1]);
    if (len >= 1 && len <= 10485760) return `VARCHAR(${len})`;
  }
  const numericMatch = /^NUMERIC\((\d{1,3}),\s*(\d{1,3})\)$/.exec(upper);
  if (numericMatch) {
    return `NUMERIC(${numericMatch[1]},${numericMatch[2]})`;
  }
  if ((SUPPORTED_PG_TYPES as readonly string[]).includes(upper)) {
    return upper;
  }
  throw new Error(`Unsupported PostgreSQL data type: "${rawType}".`);
}

export function generateProjectSchemaName(projectName: string): string {
  const slug = projectName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  const suffix = randomBytes(3).toString("hex");
  const base = slug ? `proj_${slug}_${suffix}` : `proj_${suffix}`;
  return assertValidIdentifier(base, "Schema");
}

const SAFE_DEFAULT_FUNCTIONS = new Set([
  "now()",
  "current_timestamp",
  "current_date",
  "gen_random_uuid()",
]);

export function formatDefaultExpression(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Default value cannot be empty.");
  }
  const lower = trimmed.toLowerCase();
  if (SAFE_DEFAULT_FUNCTIONS.has(lower)) {
    return trimmed;
  }
  if (lower === "true" || lower === "false" || lower === "null") {
    return lower.toUpperCase();
  }
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return trimmed;
  }
  if (/^'([^']*)'$/.test(trimmed)) {
    return trimmed;
  }
  // Treat plain text as a single-quoted SQL string literal
  return `'${trimmed.replace(/'/g, "''")}'`;
}
