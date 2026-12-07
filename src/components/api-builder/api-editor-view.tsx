"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { format as formatSql } from "sql-formatter";
import {
  ArrowLeft,
  Braces,
  Info,
  Loader2,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useProjectContext } from "@/components/dashboard/project-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  ApiDefinitionItem,
  ApiParameterItem,
  HttpMethod,
  ParamDataType,
  ParamSource,
} from "./types";

const Editor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center bg-[#1e1e1e] text-xs font-mono text-zinc-500">
      Loading editor...
    </div>
  ),
});

const HTTP_METHODS: HttpMethod[] = ["GET", "POST", "PUT", "DELETE"];
const PARAM_SOURCES: Array<{ value: ParamSource; label: string }> = [
  { value: "query", label: "Query Parameter" },
  { value: "path", label: "Path Parameter" },
  { value: "body", label: "Request Body" },
];
const PARAM_TYPES: ParamDataType[] = ["String", "Number", "Boolean"];

const SAMPLE_SQL = `SELECT
  customer_id,
  customer_name,
  email,
  status
FROM customers
WHERE customer_id = $1;`;

const SAMPLE_BODY = `{
  "customer_id": 123456
}`;

function createEmptyParam(position: number, method: HttpMethod): ApiParameterItem {
  return {
    id: crypto.randomUUID(),
    name: "",
    position,
    source: method === "GET" || method === "DELETE" ? "query" : "body",
    dataType: "String",
    required: true,
  };
}

export function ApiEditorView({
  initialApi,
  onSave,
  onCancel,
}: {
  initialApi: ApiDefinitionItem | null;
  onSave: (api: ApiDefinitionItem) => Promise<void>;
  onCancel: () => void;
}) {
  const { projects, selectedProjectId } = useProjectContext();

  const defaultProjectId =
    initialApi?.projectId || selectedProjectId || projects[0]?.id || "";

  const [name, setName] = useState(initialApi?.name ?? "");
  const [description, setDescription] = useState(initialApi?.description ?? "");
  const [method, setMethod] = useState<HttpMethod>(initialApi?.method ?? "GET");
  const [endpoint, setEndpoint] = useState(initialApi?.endpoint ?? "/customer-details");
  const [projectId, setProjectId] = useState(defaultProjectId);
  const [sqlQuery, setSqlQuery] = useState(initialApi?.sqlQuery ?? SAMPLE_SQL);
  const [parameters, setParameters] = useState<ApiParameterItem[]>(
    initialApi?.parameters ?? [
      {
        id: "param-default-1",
        name: "customer_id",
        position: 1,
        source: "query",
        dataType: "Number",
        required: true,
      },
    ]
  );
  const [requestBodySample, setRequestBodySample] = useState(
    initialApi?.requestBodySample ?? SAMPLE_BODY
  );
  const [isActive, setIsActive] = useState(initialApi?.isActive ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalizedEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const supportsBody = method === "POST" || method === "PUT";

  function handleAddParameter() {
    const nextPos =
      parameters.length > 0 ? Math.max(...parameters.map((p) => p.position)) + 1 : 1;
    setParameters((prev) => [...prev, createEmptyParam(nextPos, method)]);
  }

  function handleUpdateParameter(id: string, patch: Partial<ApiParameterItem>) {
    setParameters((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  function handleRemoveParameter(id: string) {
    setParameters((prev) => prev.filter((p) => p.id !== id));
  }

  function handleFormatSql() {
    try {
      setSqlQuery(formatSql(sqlQuery, { language: "postgresql" }));
    } catch (err) {
      setError(err instanceof Error ? `SQL format error: ${err.message}` : "Unable to format SQL.");
    }
  }

  function handleFormatJson() {
    try {
      const parsed = JSON.parse(requestBodySample);
      setRequestBodySample(JSON.stringify(parsed, null, 2));
      setError(null);
    } catch {
      setError("Request body sample is not valid JSON.");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("API Name is required.");
      return;
    }
    if (!endpoint.trim()) {
      setError("Endpoint path is required.");
      return;
    }
    if (!projectId) {
      setError("Please select a target database project.");
      return;
    }
    if (!sqlQuery.trim()) {
      setError("SQL query is required.");
      return;
    }
    for (const p of parameters) {
      if (!p.name.trim()) {
        setError(`Parameter at $${p.position} must have a name.`);
        return;
      }
    }
    if (supportsBody && requestBodySample.trim()) {
      try {
        JSON.parse(requestBodySample);
      } catch {
        setError("Request Body sample must be valid JSON.");
        return;
      }
    }

    const targetProject = projects.find((p) => p.id === projectId);

    setSaving(true);
    try {
      await onSave({
        id: initialApi?.id ?? "",
        name: name.trim(),
        description: description.trim(),
        method,
        endpoint: normalizedEndpoint.trim(),
        projectId,
        projectName: targetProject?.name ?? initialApi?.projectName ?? "Unassigned",
        sqlQuery: sqlQuery.trim(),
        parameters,
        requestBodySample: requestBodySample.trim(),
        isActive,
        createdAt: initialApi?.createdAt ?? new Date().toISOString(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save API.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 pb-8">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-100">
              {initialApi ? "Edit Custom API" : "Create Custom API"}
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              Bind a manually written PostgreSQL query to a custom REST endpoint.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled
            title="API execution will be enabled in the next phase"
          >
            <Play className="h-3.5 w-3.5" />
            Test API
          </Button>
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Save API
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* 1. Basic Configuration */}
      <Card>
        <CardHeader>
          <CardTitle>Basic Configuration</CardTitle>
          <CardDescription>
            Define the endpoint route, HTTP method, and target database project.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="api-name">API Name</Label>
              <Input
                id="api-name"
                placeholder="e.g. Get Customer Details"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="api-project">Target Project</Label>
              <select
                id="api-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="flex h-9 w-full rounded-md border border-zinc-800 bg-zinc-950/70 px-3 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500/70"
              >
                {projects.length === 0 ? (
                  <option value="">No projects available — create one in Databases</option>
                ) : (
                  projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.databaseReference})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-[160px_1fr]">
            <div className="space-y-1.5">
              <Label htmlFor="api-method">HTTP Method</Label>
              <select
                id="api-method"
                value={method}
                onChange={(e) => setMethod(e.target.value as HttpMethod)}
                className="flex h-9 w-full rounded-md border border-zinc-800 bg-zinc-950/70 px-3 text-sm font-mono text-zinc-100 focus:outline-none focus:border-emerald-500/70"
              >
                {HTTP_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="api-endpoint">Endpoint Path</Label>
              <div className="flex items-center">
                <span className="inline-flex h-9 items-center rounded-l-md border border-r-0 border-zinc-800 bg-zinc-900 px-3 text-xs font-mono text-zinc-400">
                  /api/custom
                </span>
                <Input
                  id="api-endpoint"
                  placeholder="/customer-details"
                  value={endpoint}
                  onChange={(e) => setEndpoint(e.target.value)}
                  className="rounded-l-none font-mono"
                  required
                />
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-[1fr_auto] items-end">
            <div className="space-y-1.5">
              <Label htmlFor="api-desc">Description</Label>
              <Input
                id="api-desc"
                placeholder="Optional summary of what this endpoint returns or modifies"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <label className="flex h-9 items-center gap-2 rounded-md border border-zinc-800 bg-zinc-950/60 px-3 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="accent-emerald-500"
              />
              Endpoint Active
            </label>
          </div>
        </CardContent>
      </Card>

      {/* 2. SQL Configuration */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>SQL Configuration</CardTitle>
            <CardDescription>
              Write your custom PostgreSQL query using positional placeholders ($1, $2, $3).
            </CardDescription>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={handleFormatSql}>
            <Sparkles className="h-3.5 w-3.5" />
            Format SQL
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="h-64 rounded-md border border-zinc-800 overflow-hidden bg-[#1e1e1e]">
            <Editor
              height="100%"
              defaultLanguage="pgsql"
              theme="vs-dark"
              value={sqlQuery}
              onChange={(val) => setSqlQuery(val ?? "")}
              options={{
                minimap: { enabled: false },
                fontSize: 13,
                lineNumbers: "on",
                scrollBeyondLastLine: false,
                automaticLayout: true,
                tabSize: 2,
                wordWrap: "on",
                padding: { top: 12, bottom: 12 },
              }}
            />
          </div>

          <div className="rounded-md border border-zinc-800/80 bg-zinc-950/70 p-3 flex items-start gap-2.5 text-xs">
            <Info className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-zinc-400">
              <p className="text-zinc-300 font-medium">Parameterized Placeholders Example</p>
              <p>
                Use <code className="font-mono text-emerald-400">$1</code>,{" "}
                <code className="font-mono text-emerald-400">$2</code> instead of interpolating
                values directly:
              </p>
              <pre className="rounded bg-zinc-900/90 px-2.5 py-1.5 font-mono text-[11px] text-zinc-300 overflow-x-auto">
                {`SELECT * FROM customers WHERE customer_id = $1 AND status = $2;`}
              </pre>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 3. Parameter Mapping */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Parameter Mapping</CardTitle>
            <CardDescription>
              Map incoming HTTP parameters to SQL positional placeholders ($1, $2, ...).
            </CardDescription>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={handleAddParameter}>
            <Plus className="h-3.5 w-3.5" />
            Add Parameter
          </Button>
        </CardHeader>
        <CardContent>
          {parameters.length === 0 ? (
            <div className="rounded-md border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
              No parameters mapped. Click &ldquo;Add Parameter&rdquo; if your SQL uses $1, $2, etc.
            </div>
          ) : (
            <div className="space-y-2.5">
              {parameters.map((param) => (
                <div
                  key={param.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center rounded-md border border-zinc-800 bg-zinc-950/60 p-3"
                >
                  <div className="sm:col-span-3 space-y-1">
                    <span className="text-[10px] font-mono uppercase text-zinc-500">Name</span>
                    <Input
                      placeholder="customer_id"
                      value={param.name}
                      onChange={(e) =>
                        handleUpdateParameter(param.id, { name: e.target.value })
                      }
                      className="h-8 text-xs font-mono"
                    />
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <span className="text-[10px] font-mono uppercase text-zinc-500">
                      Placeholder
                    </span>
                    <div className="flex items-center">
                      <span className="inline-flex h-8 items-center rounded-l-md border border-r-0 border-zinc-800 bg-zinc-900 px-2 text-xs font-mono text-emerald-400">
                        $
                      </span>
                      <Input
                        type="number"
                        min={1}
                        max={50}
                        value={param.position}
                        onChange={(e) =>
                          handleUpdateParameter(param.id, {
                            position: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className="h-8 rounded-l-none text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-3 space-y-1">
                    <span className="text-[10px] font-mono uppercase text-zinc-500">Source</span>
                    <select
                      value={param.source}
                      onChange={(e) =>
                        handleUpdateParameter(param.id, {
                          source: e.target.value as ParamSource,
                        })
                      }
                      className="h-8 w-full rounded-md border border-zinc-800 bg-zinc-950 px-2 text-xs text-zinc-200"
                    >
                      {PARAM_SOURCES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <span className="text-[10px] font-mono uppercase text-zinc-500">Type</span>
                    <select
                      value={param.dataType}
                      onChange={(e) =>
                        handleUpdateParameter(param.id, {
                          dataType: e.target.value as ParamDataType,
                        })
                      }
                      className="h-8 w-full rounded-md border border-zinc-800 bg-zinc-950 px-2 text-xs text-zinc-200"
                    >
                      {PARAM_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-2 pt-4 sm:pt-5">
                    <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={param.required}
                        onChange={(e) =>
                          handleUpdateParameter(param.id, { required: e.target.checked })
                        }
                        className="accent-emerald-500"
                      />
                      Required
                    </label>
                    <button
                      type="button"
                      onClick={() => handleRemoveParameter(param.id)}
                      className="p-1.5 text-zinc-500 hover:text-red-400"
                      title="Remove parameter"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 4. Request Body */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <CardTitle>Request Body (JSON)</CardTitle>
              {!supportsBody && (
                <Badge variant="default">Used for POST &amp; PUT</Badge>
              )}
            </div>
            <CardDescription>
              Configure a sample JSON payload for POST and PUT requests.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setRequestBodySample(SAMPLE_BODY)}
            >
              Load Sample
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleFormatJson}>
              <Braces className="h-3.5 w-3.5" />
              Format JSON
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="h-44 rounded-md border border-zinc-800 overflow-hidden bg-[#1e1e1e]">
            <Editor
              height="100%"
              defaultLanguage="json"
              theme="vs-dark"
              value={requestBodySample}
              onChange={(val) => setRequestBodySample(val ?? "")}
              options={{
                minimap: { enabled: false },
                fontSize: 13,
                lineNumbers: "on",
                scrollBeyondLastLine: false,
                automaticLayout: true,
                tabSize: 2,
                padding: { top: 10, bottom: 10 },
              }}
            />
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
