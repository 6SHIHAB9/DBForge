import {
  pgTable,
  uuid,
  text,
  boolean,
  integer,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export interface ParameterDefinition {
  name: string;
  position: number;
  dataType:
    | "String"
    | "Number"
    | "Boolean"
    | "INTEGER"
    | "BIGINT"
    | "TEXT"
    | "VARCHAR"
    | "BOOLEAN"
    | "DATE"
    | "TIMESTAMP"
    | "NUMERIC"
    | "JSON"
    | "JSONB"
    | "UUID";
  required: boolean;
  source: "query" | "body" | "path";
  description?: string;
  defaultValue?: string;
}

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    isolationMode: text("isolation_mode").$type<"schema" | "database">().default("schema").notNull(),
    databaseReference: text("database_reference").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("projects_user_id_idx").on(table.userId)]
);

export const databaseConnections = pgTable("database_connections", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .unique()
    .references(() => projects.id, { onDelete: "cascade" }),
  provider: text("provider").default("neon").notNull(),
  host: text("host").notNull(),
  databaseName: text("database_name").notNull(),
  schemaName: text("schema_name").default("public").notNull(),
  encryptedConnectionDetails: text("encrypted_connection_details").notNull(),
  status: text("status").$type<"connected" | "error" | "untested">().default("untested").notNull(),
  lastTestedAt: timestamp("last_tested_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const apiDefinitions = pgTable(
  "api_definitions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    method: text("method").$type<"GET" | "POST" | "PUT" | "PATCH" | "DELETE">().notNull(),
    endpoint: text("endpoint").notNull(),
    sqlQuery: text("sql_query").notNull(),
    parameterSchema: jsonb("parameter_schema").$type<ParameterDefinition[]>().default([]).notNull(),
    requestBodySchema: jsonb("request_body_schema").$type<Record<string, unknown> | null>().default(null),
    description: text("description"),
    authMode: text("auth_mode").$type<"protected" | "api_key" | "public">().default("api_key").notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    lastExecutedAt: timestamp("last_executed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("api_definitions_method_endpoint_idx").on(table.method, table.endpoint),
    index("api_definitions_project_id_idx").on(table.projectId),
    index("api_definitions_user_id_idx").on(table.userId),
  ]
);

export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyPrefix: text("key_prefix").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (table) => [index("api_keys_user_id_idx").on(table.userId)]
);

export const apiExecutionLogs = pgTable(
  "api_execution_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    apiId: uuid("api_id")
      .notNull()
      .references(() => apiDefinitions.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    method: text("method").notNull(),
    endpoint: text("endpoint").notNull(),
    statusCode: integer("status_code").notNull(),
    executionTimeMs: integer("execution_time_ms").notNull(),
    success: boolean("success").notNull(),
    errorCategory: text("error_category"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("api_execution_logs_api_id_idx").on(table.apiId),
    index("api_execution_logs_created_at_idx").on(table.createdAt),
  ]
);

export const queryHistory = pgTable(
  "query_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    sqlQuery: text("sql_query").notNull(),
    executionTimeMs: integer("execution_time_ms").notNull(),
    rowCount: integer("row_count").default(0).notNull(),
    success: boolean("success").notNull(),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("query_history_project_id_idx").on(table.projectId)]
);

export const activityLogs = pgTable(
  "activity_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    resourceType: text("resource_type").notNull(),
    resourceName: text("resource_name").notNull(),
    details: text("details"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("activity_logs_user_id_idx").on(table.userId),
    index("activity_logs_created_at_idx").on(table.createdAt),
  ]
);
