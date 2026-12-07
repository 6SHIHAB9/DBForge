"use client";

import { useState } from "react";
import { Loader2, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ExplorerTable } from "./types";

const COLUMN_TYPES = [
  "BIGSERIAL",
  "SERIAL",
  "INTEGER",
  "BIGINT",
  "TEXT",
  "VARCHAR(255)",
  "BOOLEAN",
  "DATE",
  "TIMESTAMP",
  "NUMERIC",
  "JSON",
  "JSONB",
  "UUID",
];

interface DraftColumn {
  name: string;
  dataType: string;
  isPrimaryKey: boolean;
  isNullable: boolean;
  isUnique: boolean;
  defaultValue: string;
  fkTable: string;
  fkColumn: string;
}

export function CreateTableModal({
  open,
  projectId,
  existingTables,
  onClose,
  onCreated,
}: {
  open: boolean;
  projectId: string;
  existingTables: ExplorerTable[];
  onClose: () => void;
  onCreated: (tableName: string) => void;
}) {
  const [tableName, setTableName] = useState("");
  const [columns, setColumns] = useState<DraftColumn[]>([
    {
      name: "id",
      dataType: "BIGSERIAL",
      isPrimaryKey: true,
      isNullable: false,
      isUnique: false,
      defaultValue: "",
      fkTable: "",
      fkColumn: "",
    },
    {
      name: "created_at",
      dataType: "TIMESTAMP",
      isPrimaryKey: false,
      isNullable: false,
      isUnique: false,
      defaultValue: "now()",
      fkTable: "",
      fkColumn: "",
    },
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  function addColumn() {
    setColumns((prev) => [
      ...prev,
      {
        name: "",
        dataType: "TEXT",
        isPrimaryKey: false,
        isNullable: true,
        isUnique: false,
        defaultValue: "",
        fkTable: "",
        fkColumn: "",
      },
    ]);
  }

  function updateColumn(idx: number, patch: Partial<DraftColumn>) {
    setColumns((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  }

  function removeColumn(idx: number) {
    setColumns((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const payload = {
        tableName,
        columns: columns.map((c) => ({
          name: c.name,
          dataType: c.dataType,
          isPrimaryKey: c.isPrimaryKey,
          isNullable: c.isNullable,
          isUnique: c.isUnique,
          defaultValue: c.defaultValue || null,
          foreignKey:
            c.fkTable && c.fkColumn ? { table: c.fkTable, column: c.fkColumn } : null,
        })),
      };

      const res = await fetch(`/api/projects/${projectId}/tables`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error?.message ?? "Failed to create table.");
        return;
      }

      const createdName = data.data.tableName as string;
      setTableName("");
      onCreated(createdName);
      onClose();
    } catch {
      setError("Network error while creating table.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-lg border border-zinc-800 bg-[#0f1115] shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Create New Table</h2>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Define columns, primary keys, constraints, and foreign keys.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="table-name">Table Name</Label>
            <Input
              id="table-name"
              placeholder="e.g. customers"
              value={tableName}
              onChange={(e) => setTableName(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Columns</Label>
              <Button type="button" variant="secondary" size="sm" onClick={addColumn}>
                <Plus className="h-3.5 w-3.5" />
                Add Column
              </Button>
            </div>

            <div className="space-y-2">
              {columns.map((col, idx) => {
                const fkTargetCols =
                  existingTables.find((t) => t.name === col.fkTable)?.columns ?? [];
                return (
                  <div
                    key={idx}
                    className="rounded-md border border-zinc-800 bg-zinc-950/60 p-3 space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-4">
                        <Input
                          placeholder="column_name"
                          value={col.name}
                          onChange={(e) => updateColumn(idx, { name: e.target.value })}
                          required
                          className="h-8 text-xs font-mono"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <select
                          value={col.dataType}
                          onChange={(e) => updateColumn(idx, { dataType: e.target.value })}
                          className="h-8 w-full rounded-md border border-zinc-800 bg-zinc-950 px-2 text-xs font-mono text-zinc-200 focus:outline-none focus:border-emerald-500/60"
                        >
                          {COLUMN_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-4">
                        <Input
                          placeholder="Default (e.g. now(), 0, 'active')"
                          value={col.defaultValue}
                          onChange={(e) => updateColumn(idx, { defaultValue: e.target.value })}
                          className="h-8 text-xs font-mono"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => removeColumn(idx)}
                          disabled={columns.length <= 1}
                          className="p-1.5 text-zinc-500 hover:text-red-400 disabled:opacity-30"
                          title="Remove column"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-400">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={col.isPrimaryKey}
                          onChange={(e) =>
                            updateColumn(idx, {
                              isPrimaryKey: e.target.checked,
                              isNullable: e.target.checked ? false : col.isNullable,
                            })
                          }
                          className="accent-emerald-500"
                        />
                        Primary Key
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!col.isNullable}
                          disabled={col.isPrimaryKey}
                          onChange={(e) => updateColumn(idx, { isNullable: !e.target.checked })}
                          className="accent-emerald-500"
                        />
                        NOT NULL
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={col.isUnique}
                          disabled={col.isPrimaryKey}
                          onChange={(e) => updateColumn(idx, { isUnique: e.target.checked })}
                          className="accent-emerald-500"
                        />
                        UNIQUE
                      </label>

                      {existingTables.length > 0 && (
                        <div className="flex items-center gap-1.5 ml-auto">
                          <span className="text-zinc-500">FK:</span>
                          <select
                            value={col.fkTable}
                            onChange={(e) =>
                              updateColumn(idx, { fkTable: e.target.value, fkColumn: "" })
                            }
                            className="h-6 rounded border border-zinc-800 bg-zinc-950 px-1.5 text-[11px] text-zinc-300"
                          >
                            <option value="">None</option>
                            {existingTables.map((t) => (
                              <option key={t.name} value={t.name}>
                                {t.name}
                              </option>
                            ))}
                          </select>
                          {col.fkTable && (
                            <select
                              value={col.fkColumn}
                              onChange={(e) => updateColumn(idx, { fkColumn: e.target.value })}
                              className="h-6 rounded border border-zinc-800 bg-zinc-950 px-1.5 text-[11px] text-zinc-300"
                            >
                              <option value="">Column...</option>
                              {fkTargetCols.map((fc) => (
                                <option key={fc.name} value={fc.name}>
                                  {fc.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-zinc-800">
            <Button type="button" variant="ghost" onClick={onClose} disabled={loading}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create Table
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
