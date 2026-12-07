"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Pencil, Plus, RefreshCw, Search, Trash2, Webhook } from "lucide-react";
import { ApiEditorView } from "@/components/api-builder/api-editor-view";
import type { ApiDefinitionItem, HttpMethod } from "@/components/api-builder/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const METHOD_FILTERS: Array<"ALL" | HttpMethod> = ["ALL", "GET", "POST", "PUT", "DELETE"];

function getMethodBadgeVariant(method: HttpMethod) {
  switch (method) {
    case "GET":
      return "info" as const;
    case "POST":
      return "success" as const;
    case "PUT":
      return "warning" as const;
    case "DELETE":
      return "danger" as const;
  }
}

interface ServerApiRow {
  id: string;
  name: string;
  description: string | null;
  method: HttpMethod;
  endpoint: string;
  projectId: string;
  projectName: string;
  sqlQuery: string;
  parameterSchema: ApiDefinitionItem["parameters"];
  requestBodySchema: Record<string, unknown> | null;
  isActive: boolean;
  createdAt: string;
}

function mapServerApi(row: ServerApiRow): ApiDefinitionItem {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    method: row.method,
    endpoint: row.endpoint,
    projectId: row.projectId,
    projectName: row.projectName,
    sqlQuery: row.sqlQuery,
    parameters: (row.parameterSchema ?? []).map((p, idx) => ({
      ...p,
      id: p.id || `param-${row.id}-${idx}`,
    })),
    requestBodySample: row.requestBodySchema
      ? JSON.stringify(row.requestBodySchema, null, 2)
      : "",
    isActive: row.isActive,
    createdAt: row.createdAt,
  };
}

export default function ApiBuilderPage() {
  const [apis, setApis] = useState<ApiDefinitionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [methodFilter, setMethodFilter] = useState<"ALL" | HttpMethod>("ALL");
  const [editorMode, setEditorMode] = useState<"list" | "create" | "edit">("list");
  const [editingApi, setEditingApi] = useState<ApiDefinitionItem | null>(null);

  const fetchApis = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/apis");
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error?.message ?? "Failed to load API definitions.");
        return;
      }
      setApis((data.data.apis as ServerApiRow[]).map(mapServerApi));
    } catch {
      setError("Network error while loading API definitions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchApis();
  }, [fetchApis]);

  async function handleSaveApi(saved: ApiDefinitionItem) {
    const isEdit = editorMode === "edit" && Boolean(saved.id);
    const url = isEdit ? `/api/apis/${saved.id}` : "/api/apis";
    const method = isEdit ? "PATCH" : "POST";

    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: saved.name,
        description: saved.description,
        method: saved.method,
        endpoint: saved.endpoint,
        projectId: saved.projectId,
        sqlQuery: saved.sqlQuery,
        parameters: saved.parameters.map((p) => ({
          name: p.name,
          position: p.position,
          source: p.source,
          dataType: p.dataType,
          required: p.required,
        })),
        requestBodySample: saved.requestBodySample || null,
        isActive: saved.isActive,
      }),
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error?.message ?? "Failed to save API definition.");
    }

    const mapped = mapServerApi(data.data.api as ServerApiRow);
    setApis((prev) =>
      isEdit ? prev.map((a) => (a.id === mapped.id ? mapped : a)) : [mapped, ...prev]
    );
    setEditorMode("list");
    setEditingApi(null);
  }

  async function handleDeleteApi(id: string, name: string) {
    if (!window.confirm(`Delete API "${name}"?`)) return;
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/apis/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error?.message ?? "Failed to delete API.");
        return;
      }
      setApis((prev) => prev.filter((a) => a.id !== id));
    } catch {
      setError("Network error while deleting API.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleStatus(api: ApiDefinitionItem) {
    setBusyId(api.id);
    setError(null);
    try {
      const res = await fetch(`/api/apis/${api.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !api.isActive }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error?.message ?? "Failed to update API status.");
        return;
      }
      const mapped = mapServerApi(data.data.api as ServerApiRow);
      setApis((prev) => prev.map((a) => (a.id === mapped.id ? mapped : a)));
    } catch {
      setError("Network error while updating status.");
    } finally {
      setBusyId(null);
    }
  }

  const filteredApis = useMemo(() => {
    const q = search.trim().toLowerCase();
    return apis.filter((api) => {
      if (methodFilter !== "ALL" && api.method !== methodFilter) return false;
      if (!q) return true;
      return (
        api.name.toLowerCase().includes(q) ||
        api.endpoint.toLowerCase().includes(q) ||
        api.projectName.toLowerCase().includes(q) ||
        api.description.toLowerCase().includes(q)
      );
    });
  }, [apis, search, methodFilter]);

  if (editorMode !== "list") {
    return (
      <ApiEditorView
        initialApi={editorMode === "edit" ? editingApi : null}
        onSave={handleSaveApi}
        onCancel={() => {
          setEditorMode("list");
          setEditingApi(null);
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">API Builder</h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            Manually craft PostgreSQL queries and expose them as custom REST endpoints.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchApis} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEditingApi(null);
              setEditorMode("create");
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Create API
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* Search & HTTP Method Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search APIs by name or endpoint..."
            className="pl-8 text-xs"
          />
        </div>

        <div className="flex items-center gap-1 rounded-md border border-zinc-800 bg-[#0f1115] p-1">
          {METHOD_FILTERS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMethodFilter(m)}
              className={`rounded px-2.5 py-1 text-[11px] font-mono font-medium transition-colors cursor-pointer ${
                methodFilter === m
                  ? "bg-zinc-800 text-zinc-100"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* API Definitions Table / Empty State */}
      {loading ? (
        <Card className="p-10 flex items-center justify-center gap-2 text-xs text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
          Loading custom API definitions from Neon...
        </Card>
      ) : apis.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 bg-[#0f1115]/60 p-12 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 mb-3">
            <Webhook className="h-5 w-5" />
          </div>
          <h2 className="text-sm font-semibold text-zinc-100">No Custom APIs Yet</h2>
          <p className="text-xs text-zinc-400 max-w-sm mt-1">
            Write a custom PostgreSQL query, map request parameters to positional placeholders
            ($1, $2), and publish your first REST endpoint.
          </p>
          <Button
            size="sm"
            className="mt-4"
            onClick={() => {
              setEditingApi(null);
              setEditorMode("create");
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Create API
          </Button>
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-zinc-800 bg-[#14171d] text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">API Name</th>
                  <th className="px-4 py-3 font-medium">Method</th>
                  <th className="px-4 py-3 font-medium">Endpoint</th>
                  <th className="px-4 py-3 font-medium">Project</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Created</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredApis.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                      No APIs match your search or method filter.
                    </td>
                  </tr>
                ) : (
                  filteredApis.map((api) => (
                    <tr key={api.id} className="hover:bg-zinc-900/50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-medium text-zinc-100">{api.name}</div>
                        {api.description && (
                          <div className="text-[11px] text-zinc-500 truncate max-w-xs">
                            {api.description}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={getMethodBadgeVariant(api.method)}>
                          {api.method}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-zinc-300">
                        /api/custom{api.endpoint}
                      </td>
                      <td className="px-4 py-3 text-zinc-300">{api.projectName}</td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(api)}
                          disabled={busyId === api.id}
                          className="cursor-pointer disabled:opacity-50"
                          title="Click to toggle status"
                        >
                          <Badge variant={api.isActive ? "success" : "default"}>
                            {api.isActive ? "Active" : "Inactive"}
                          </Badge>
                        </button>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-zinc-500">
                        {new Date(api.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            disabled={busyId === api.id}
                            onClick={() => {
                              setEditingApi(api);
                              setEditorMode("edit");
                            }}
                            title="Edit API"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            disabled={busyId === api.id}
                            onClick={() => handleDeleteApi(api.id, api.name)}
                            className="hover:text-red-400"
                            title="Delete API"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
