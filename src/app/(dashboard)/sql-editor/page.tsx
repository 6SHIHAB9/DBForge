"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { OnMount } from "@monaco-editor/react";
import { format as formatSql } from "sql-formatter";

const Editor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center bg-[#1e1e1e] text-xs font-mono text-zinc-500">
      Loading SQL editor...
    </div>
  ),
});
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Database,
  History,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useProjectContext } from "@/components/dashboard/project-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface QueryResultState {
  command: string;
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  executionTimeMs: number;
}

interface QueryHistoryItem {
  id: string;
  sqlQuery: string;
  executionTimeMs: number;
  rowCount: number;
  success: boolean;
  errorMessage: string | null;
  createdAt: string;
}

function renderValue(val: unknown): string {
  if (val === null) return "NULL";
  if (val === undefined) return "";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

export default function SqlEditorPage() {
  const { selectedProject, selectedProjectId } = useProjectContext();

  const [sql, setSql] = useState<string>("SELECT * FROM customers;");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<QueryResultState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<QueryHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Resizable editor height
  const [editorHeight, setEditorHeight] = useState(280);
  const draggingRef = useRef(false);
  const startYRef = useRef(0);
  const startHeightRef = useRef(280);

  const fetchHistory = useCallback(async (projectId: string) => {
    setLoadingHistory(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/sql`);
      const data = await res.json();
      if (res.ok && data.success) {
        setHistory(data.data.history);
      }
    } catch {
      // Ignore history load failures
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    if (selectedProjectId) {
      fetchHistory(selectedProjectId);
    } else {
      setHistory([]);
    }
    setResult(null);
    setError(null);
  }, [selectedProjectId, fetchHistory]);

  const executeQuery = useCallback(
    async (queryOverride?: string) => {
      if (!selectedProjectId) return;
      const queryToRun = (queryOverride ?? sql).trim();
      if (!queryToRun) {
        setError("SQL query cannot be empty.");
        return;
      }

      setRunning(true);
      setError(null);
      try {
        const res = await fetch(`/api/projects/${selectedProjectId}/sql`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sql: queryToRun }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setResult(null);
          setError(data.error?.message ?? "Query execution failed.");
        } else {
          setResult(data.data);
        }
        fetchHistory(selectedProjectId);
      } catch {
        setResult(null);
        setError("Network error while executing query.");
      } finally {
        setRunning(false);
      }
    },
    [selectedProjectId, sql, fetchHistory]
  );

  const handleEditorMount: OnMount = (editor, monaco) => {
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      executeQuery(editor.getValue());
    });
  };

  function handleFormatSql() {
    try {
      const formatted = formatSql(sql, { language: "postgresql" });
      setSql(formatted);
    } catch (err) {
      setError(err instanceof Error ? `Format error: ${err.message}` : "Unable to format SQL.");
    }
  }

  useEffect(() => {
    function onMouseMove(e: MouseEvent) {
      if (!draggingRef.current) return;
      const delta = e.clientY - startYRef.current;
      const next = Math.min(560, Math.max(140, startHeightRef.current + delta));
      setEditorHeight(next);
    }
    function onMouseUp() {
      draggingRef.current = false;
    }
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  if (!selectedProject) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 bg-[#0f1115]/60 p-12 text-center">
        <Database className="h-8 w-8 text-zinc-600 mb-3" />
        <h2 className="text-sm font-semibold text-zinc-200">No Database Project Selected</h2>
        <p className="text-xs text-zinc-500 max-w-sm mt-1">
          Select a database project from the top bar or create one in Databases to run SQL queries.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 h-[calc(100vh-7rem)]">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-100">SQL Editor</h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              Execute PostgreSQL queries against your isolated project schema.
            </p>
          </div>
          <Badge variant="success" className="hidden sm:inline-flex">
            {selectedProject.name} • {selectedProject.databaseReference}
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleFormatSql} disabled={running}>
            <Sparkles className="h-3.5 w-3.5" />
            Format
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSql("");
              setResult(null);
              setError(null);
            }}
            disabled={running}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </Button>
          <Button size="sm" onClick={() => executeQuery()} disabled={running || !sql.trim()}>
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            Run Query
          </Button>
        </div>
      </div>

      {/* Main Split: Editor + Results on left, Query History on right */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-4 min-h-0">
        <div className="flex flex-col min-h-0 rounded-lg border border-zinc-800/90 bg-[#0f1115] overflow-hidden">
          {/* Monaco Editor */}
          <div style={{ height: editorHeight }} className="shrink-0 bg-[#1e1e1e]">
            <Editor
              height="100%"
              defaultLanguage="pgsql"
              theme="vs-dark"
              value={sql}
              onChange={(val) => setSql(val ?? "")}
              onMount={handleEditorMount}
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

          {/* Resize Handle */}
          <div
            onMouseDown={(e) => {
              draggingRef.current = true;
              startYRef.current = e.clientY;
              startHeightRef.current = editorHeight;
            }}
            className="h-1.5 cursor-row-resize bg-zinc-900 border-y border-zinc-800 hover:bg-emerald-500/40 transition-colors"
            title="Drag to resize editor"
          />

          {/* Results Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-950/50 px-4 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-medium text-zinc-300">Results</span>
              {result && (
                <>
                  <Badge variant="success" className="gap-1">
                    <CheckCircle2 className="h-3 w-3" />
                    {result.command}
                  </Badge>
                  <span className="font-mono text-[11px] text-zinc-400">
                    {result.rowCount} {result.rowCount === 1 ? "row" : "rows"}
                  </span>
                </>
              )}
              {error && (
                <Badge variant="danger" className="gap-1">
                  <AlertCircle className="h-3 w-3" />
                  Error
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-3 text-[11px] font-mono text-zinc-500">
              {result && (
                <span className="flex items-center gap-1 text-zinc-400">
                  <Clock className="h-3 w-3" />
                  {result.executionTimeMs}ms
                </span>
              )}
              <span className="hidden sm:inline">Ctrl+Enter to run</span>
            </div>
          </div>

          {/* Results Body */}
          <div className="flex-1 overflow-auto">
            {error ? (
              <div className="p-4">
                <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3.5 text-xs font-mono text-red-300 whitespace-pre-wrap">
                  {error}
                </div>
              </div>
            ) : !result ? (
              <div className="flex h-full items-center justify-center p-8 text-xs text-zinc-500">
                Write a PostgreSQL query above and click Run Query.
              </div>
            ) : result.columns.length === 0 ? (
              <div className="p-6 text-xs text-zinc-300">
                Statement <span className="font-mono text-emerald-400">{result.command}</span>{" "}
                completed successfully ({result.rowCount} rows affected in {result.executionTimeMs}
                ms).
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 bg-[#14171d] border-b border-zinc-800">
                  <tr>
                    {result.columns.map((col) => (
                      <th
                        key={col}
                        className="whitespace-nowrap border-r border-zinc-800/70 px-3 py-2 font-mono font-medium text-zinc-200"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {result.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={result.columns.length}
                        className="px-4 py-8 text-center text-xs text-zinc-500"
                      >
                        Query returned 0 rows.
                      </td>
                    </tr>
                  ) : (
                    result.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-zinc-900/50">
                        {result.columns.map((col) => {
                          const val = row[col];
                          return (
                            <td
                              key={col}
                              className="max-w-[300px] truncate border-r border-zinc-800/50 px-3 py-2 font-mono text-xs"
                              title={renderValue(val)}
                            >
                              {val === null ? (
                                <span className="italic text-zinc-600">NULL</span>
                              ) : (
                                <span className="text-zinc-200">{renderValue(val)}</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Query History Panel */}
        <div className="flex flex-col rounded-lg border border-zinc-800/90 bg-[#0f1115] overflow-hidden min-h-0">
          <div className="flex items-center justify-between border-b border-zinc-800/80 px-3.5 py-3">
            <div className="flex items-center gap-2">
              <History className="h-3.5 w-3.5 text-zinc-400" />
              <span className="text-xs font-semibold text-zinc-200">Query History</span>
            </div>
            <span className="text-[11px] font-mono text-zinc-500">{history.length}</span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/70">
            {loadingHistory && history.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500">Loading history...</div>
            ) : history.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500">
                Executed queries will appear here.
              </div>
            ) : (
              history.map((item) => (
                <div
                  key={item.id}
                  onClick={() => setSql(item.sqlQuery)}
                  className="group p-3 hover:bg-zinc-900/60 cursor-pointer transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          item.success ? "bg-emerald-400" : "bg-red-400"
                        }`}
                      />
                      <span className="text-[10px] font-mono text-zinc-500">
                        {item.success
                          ? `${item.rowCount} rows • ${item.executionTimeMs}ms`
                          : "Error"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSql(item.sqlQuery);
                        executeQuery(item.sqlQuery);
                      }}
                      className="opacity-0 group-hover:opacity-100 rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-emerald-400 transition-opacity"
                      title="Rerun query"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                  </div>
                  <pre className="text-[11px] font-mono text-zinc-300 line-clamp-3 whitespace-pre-wrap break-all">
                    {item.sqlQuery}
                  </pre>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
