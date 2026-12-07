import { isReservedSchema } from "./sql-utils";

const FORBIDDEN_STATEMENTS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\bALTER\s+SYSTEM\b/i, label: "ALTER SYSTEM" },
  { pattern: /\b(CREATE|ALTER|DROP)\s+(ROLE|USER|GROUP)\b/i, label: "Role/User management" },
  { pattern: /\b(CREATE|ALTER|DROP)\s+DATABASE\b/i, label: "Database management" },
  { pattern: /\b(CREATE|ALTER|DROP)\s+SCHEMA\b/i, label: "Schema management" },
  { pattern: /\bSET\s+(LOCAL\s+|SESSION\s+)?(ROLE|SEARCH_PATH)\b/i, label: "SET ROLE / SEARCH_PATH" },
  { pattern: /\bRESET\s+(ROLE|ALL)\b/i, label: "RESET ROLE" },
  { pattern: /\b(GRANT|REVOKE)\b/i, label: "GRANT / REVOKE" },
  { pattern: /\bCOPY\b/i, label: "COPY" },
  {
    pattern: /\b(pg_read_file|pg_read_binary_file|pg_ls_dir|pg_stat_file|lo_import|lo_export|dblink|dblink_exec)\b/i,
    label: "Restricted PostgreSQL system function",
  },
];

function stripCommentsAndStrings(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/'(?:''|[^'])*'/g, "''");
}

export function validateProjectSql(sql: string, allowedSchema: string): string {
  const trimmed = sql.trim();
  if (!trimmed) {
    throw new Error("SQL query cannot be empty.");
  }

  const sanitized = stripCommentsAndStrings(trimmed);

  for (const rule of FORBIDDEN_STATEMENTS) {
    if (rule.pattern.test(sanitized)) {
      throw new Error(`Security policy blocked "${rule.label}" in project SQL execution.`);
    }
  }

  // Check schema-qualified references like schema.table
  const schemaRefRegex = /("?[a-zA-Z_][a-zA-Z0-9_]*"?)\s*\.\s*"?[a-zA-Z_][a-zA-Z0-9_]*"?/g;
  let match: RegExpExecArray | null;
  while ((match = schemaRefRegex.exec(sanitized)) !== null) {
    const rawSchema = match[1].replace(/^"|"$/g, "");
    const lower = rawSchema.toLowerCase();

    if (isReservedSchema(lower)) {
      throw new Error(
        `Access to reserved or internal schema "${rawSchema}" is forbidden.`
      );
    }

    if (lower.startsWith("proj_") && lower !== allowedSchema.toLowerCase()) {
      throw new Error(
        `Cross-project schema access ("${rawSchema}") is forbidden.`
      );
    }
  }

  return trimmed;
}

const ALLOWED_API_VERBS = /^(SELECT|WITH|INSERT|UPDATE|DELETE)\b/i;

export function validateCustomApiSql(sql: string, allowedSchema: string): string {
  const validated = validateProjectSql(sql, allowedSchema);
  const sanitized = stripCommentsAndStrings(validated).trim();
  const withoutTrailingSemicolon = sanitized.replace(/;\s*$/, "");

  if (withoutTrailingSemicolon.includes(";")) {
    throw new Error("Multiple SQL statements are not allowed in custom APIs.");
  }

  if (!ALLOWED_API_VERBS.test(withoutTrailingSemicolon)) {
    throw new Error(
      "Custom APIs only support SELECT, WITH, INSERT, UPDATE, and DELETE queries."
    );
  }

  return validated;
}
