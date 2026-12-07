"use client";

import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { TableRecord, TableRowColumnMeta } from "./types";

function formatInitialValue(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "object") return JSON.stringify(val, null, 2);
  return String(val);
}

function parseInputValue(raw: string, col: TableRowColumnMeta, isNull: boolean): unknown {
  if (isNull) return null;
  if (raw === "" && col.defaultValue !== null) return undefined;

  const udt = col.udtName.toLowerCase();
  if (udt === "bool" || udt === "boolean") {
    return raw.toLowerCase() === "true";
  }
  if (udt === "int2" || udt === "int4" || udt === "integer") {
    if (raw === "") return null;
    const n = Number(raw);
    if (!Number.isInteger(n)) throw new Error(`${col.name} must be an integer.`);
    return n;
  }
  if (udt === "json" || udt === "jsonb") {
    if (raw.trim() === "") return null;
    return JSON.parse(raw);
  }
  return raw;
}

export function RowEditorModal({
  open,
  mode,
  projectId,
  tableName,
  columns,
  primaryKeys,
  initialRow,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: "insert" | "edit";
  projectId: string;
  tableName: string;
  columns: TableRowColumnMeta[];
  primaryKeys: string[];
  initialRow: TableRecord | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [nullFlags, setNullFlags] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const nextValues: Record<string, string> = {};
    const nextNulls: Record<string, boolean> = {};

    for (const col of columns) {
      if (mode === "edit" && initialRow) {
        const val = initialRow[col.name];
        nextNulls[col.name] = val === null;
        nextValues[col.name] = formatInitialValue(val);
      } else {
        nextNulls[col.name] = false;
        nextValues[col.name] = "";
      }
    }
    setValues(nextValues);
    setNullFlags(nextNulls);
  }, [open, mode, initialRow, columns]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const payloadValues: Record<string, unknown> = {};
      for (const col of columns) {
        const raw = values[col.name] ?? "";
        const isNull = Boolean(nullFlags[col.name]);
        if (mode === "insert" && raw === "" && !isNull && col.defaultValue !== null) {
          continue; // Let PostgreSQL apply the column DEFAULT
        }
        const parsed = parseInputValue(raw, col, isNull);
        if (parsed !== undefined) {
          payloadValues[col.name] = parsed;
        }
      }

      let res: Response;
      if (mode === "insert") {
        res = await fetch(`/api/projects/${projectId}/tables/${tableName}/rows`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ values: payloadValues }),
        });
      } else {
        const where: Record<string, unknown> = {};
        if (initialRow && primaryKeys.length > 0) {
          for (const pk of primaryKeys) {
            where[pk] = initialRow[pk];
          }
        }
        res = await fetch(`/api/projects/${projectId}/tables/${tableName}/rows`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            where: Object.keys(where).length > 0 ? where : undefined,
            ctid: initialRow?.__ctid,
            values: payloadValues,
          }),
        });
      }

      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error?.message ?? "Failed to save record.");
        return;
      }

      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save record.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-lg border border-zinc-800 bg-[#0f1115] shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              {mode === "insert" ? "Insert Record" : "Edit Record"}
            </h2>
            <p className="text-[11px] text-zinc-400 font-mono mt-0.5">{tableName}</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-3.5">
          {error && (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {error}
            </div>
          )}

          {columns.map((col) => {
            const isNull = Boolean(nullFlags[col.name]);
            const isJson = col.udtName === "json" || col.udtName === "jsonb";
            return (
              <div key={col.name} className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="font-mono">
                    {col.name}{" "}
                    <span className="text-[10px] text-zinc-500 font-normal">
                      ({col.udtName})
                    </span>
                  </Label>
                  {col.isNullable && (
                    <label className="flex items-center gap-1 text-[11px] text-zinc-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isNull}
                        onChange={(e) =>
                          setNullFlags((prev) => ({ ...prev, [col.name]: e.target.checked }))
                        }
                        className="accent-emerald-500"
                      />
                      NULL
                    </label>
                  )}
                </div>

                {isJson ? (
                  <textarea
                    rows={3}
                    disabled={isNull}
                    value={values[col.name] ?? ""}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [col.name]: e.target.value }))
                    }
                    placeholder={col.defaultValue ? `Default: ${col.defaultValue}` : "{}"}
                    className="w-full rounded-md border border-zinc-800 bg-zinc-950/70 p-2 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500/60 disabled:opacity-40"
                  />
                ) : (
                  <Input
                    disabled={isNull}
                    value={values[col.name] ?? ""}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [col.name]: e.target.value }))
                    }
                    placeholder={
                      col.defaultValue
                        ? `Default: ${col.defaultValue}`
                        : col.isNullable
                        ? "Optional"
                        : "Required"
                    }
                    className="h-8 text-xs font-mono"
                  />
                )}
              </div>
            );
          })}

          <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
            <Button type="button" variant="ghost" onClick={onClose} disabled={loading}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {mode === "insert" ? "Insert Row" : "Save Changes"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
