"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, Loader2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

interface ExecutionLogItem {
  id: string;
  apiId: string;
  apiName: string | null;
  projectName: string | null;
  method: string;
  endpoint: string;
  statusCode: number;
  executionTimeMs: number;
  success: boolean;
  errorCategory: string | null;
  createdAt: string;
}

export default function ExecutionLogsPage() {
  const [logs, setLogs] = useState<ExecutionLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/logs");
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error?.message ?? "Failed to load execution logs.");
        return;
      }
      setLogs(data.data.logs);
    } catch {
      setError("Network error while loading execution logs.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">
            Execution Logs
          </h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            Shared invocation history across all custom REST endpoints.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchLogs} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {error && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
          {error}
        </div>
      )}

      {loading && logs.length === 0 ? (
        <Card className="p-10 flex items-center justify-center gap-2 text-xs text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
          Loading execution logs...
        </Card>
      ) : logs.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 bg-[#0f1115]/60 p-12 text-center">
          <Activity className="h-8 w-8 text-zinc-600 mb-3" />
          <h2 className="text-sm font-semibold text-zinc-200">No API Executions Yet</h2>
          <p className="text-xs text-zinc-500 max-w-sm mt-1">
            Calls to <code className="font-mono">/api/custom/*</code> will appear here with
            HTTP status codes, latency, and error categories.
          </p>
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-zinc-800 bg-[#14171d] text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Method</th>
                  <th className="px-4 py-3 font-medium">Endpoint</th>
                  <th className="px-4 py-3 font-medium">API / Project</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Duration</th>
                  <th className="px-4 py-3 font-medium">Error Category</th>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-zinc-900/40">
                    <td className="px-4 py-2.5">
                      <Badge variant={log.success ? "success" : "danger"}>{log.method}</Badge>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-zinc-200">
                      /api/custom{log.endpoint}
                    </td>
                    <td className="px-4 py-2.5 text-zinc-300">
                      {log.apiName ?? "—"}
                      {log.projectName && (
                        <span className="text-zinc-500"> • {log.projectName}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      <span className={log.success ? "text-emerald-400" : "text-red-400"}>
                        {log.statusCode}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-zinc-400">
                      {log.executionTimeMs}ms
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-500">
                      {log.errorCategory ?? "—"}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-500">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
