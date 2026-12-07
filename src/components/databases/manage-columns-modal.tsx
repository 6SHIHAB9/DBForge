"use client";

import { useState } from "react";
import { Loader2, Plus, Save, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import type { ExplorerTable } from "./types";

const COLUMN_TYPES = [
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

export function ManageColumnsModal({
  open,
  projectId,
  table,
  onClose,
  onUpdated,
  onTableDeleted,
}: {
  open: boolean;
  projectId: string;
  table: ExplorerTable | null;
  onClose: () => void;
  onUpdated: (newTableName?: string) => void;
  onTableDeleted: () => void;
}) {
  const [renameValue, setRenameValue] = useState("");
  const [newColName, setNewColName] = useState("");
  const [newColType, setNewColType] = useState("TEXT");
  const [newColNullable, setNewColNullable] = useState(true);
  const [newColUnique, setNewColUnique] = useState(false);
  const [newColDefault, setNewColDefault] = useState("");
  const [editingCol, setEditingCol] = useState<{
    columnName: string;
    newName: string;
    dataType: string;
    isNullable: boolean;
    defaultValue: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open || !table) return null;

  async function handleRenameTable(e: React.FormEvent) {
    e.preventDefault();
    if (!table || !renameValue.trim()) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/tables/${table.name}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newName: renameValue.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error?.message ?? "Failed to rename table.");
        return;
      }
      setRenameValue("");
      onUpdated(data.data.tableName);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteTable() {
    if (!table) return;
    if (!window.confirm(`Delete table "${table.name}" and all its rows?`)) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/tables/${table.name}?cascade=true`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error?.message ?? "Failed to delete table.");
        return;
      }
      onTableDeleted();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function handleAddColumn(e: React.FormEvent) {
    e.preventDefault();
    if (!table) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/tables/${table.name}/columns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newColName,
          dataType: newColType,
          isNullable: newColNullable,
          isUnique: newColUnique,
          defaultValue: newColDefault || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error?.message ?? "Failed to add column.");
        return;
      }
      setNewColName("");
      setNewColDefault("");
      onUpdated();
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveColumnEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!table || !editingCol) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/tables/${table.name}/columns`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          columnName: editingCol.columnName,
          newName: editingCol.newName,
          dataType: editingCol.dataType,
          isNullable: editingCol.isNullable,
          defaultValue: editingCol.defaultValue,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error?.message ?? "Failed to update column.");
        return;
      }
      setEditingCol(null);
      onUpdated();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteColumn(columnName: string) {
    if (!table) return;
    if (!window.confirm(`Drop column "${columnName}" from "${table.name}"?`)) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/tables/${table.name}/columns`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ columnName }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error?.message ?? "Failed to delete column.");
        return;
      }
      onUpdated();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-lg border border-zinc-800 bg-[#0f1115] shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Manage Table: <span className="font-mono text-emerald-400">{table.name}</span>
            </h2>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Rename or drop table, and add, modify, or remove columns.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {error && (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {error}
            </div>
          )}

          {/* Rename / Delete Table */}
          <div className="rounded-md border border-zinc-800 bg-zinc-950/60 p-3.5 space-y-3">
            <Label>Table Actions</Label>
            <div className="flex flex-wrap items-center gap-2">
              <form onSubmit={handleRenameTable} className="flex flex-1 items-center gap-2">
                <Input
                  placeholder={`Rename "${table.name}"...`}
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  className="h-8 text-xs font-mono"
                />
                <Button type="submit" size="sm" variant="secondary" disabled={busy || !renameValue.trim()}>
                  Rename
                </Button>
              </form>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={handleDeleteTable}
                disabled={busy}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Table
              </Button>
            </div>
          </div>

          {/* Existing Columns */}
          <div className="space-y-2">
            <Label>Existing Columns ({table.columns.length})</Label>
            <div className="divide-y divide-zinc-800/80 rounded-md border border-zinc-800 bg-zinc-950/40">
              {table.columns.map((col) => (
                <div key={col.name} className="p-3 text-xs space-y-2">
                  {editingCol?.columnName === col.name ? (
                    <form onSubmit={handleSaveColumnEdit} className="space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <Input
                          value={editingCol.newName}
                          onChange={(e) =>
                            setEditingCol({ ...editingCol, newName: e.target.value })
                          }
                          className="h-8 text-xs font-mono"
                          placeholder="Column name"
                        />
                        <select
                          value={editingCol.dataType}
                          onChange={(e) =>
                            setEditingCol({ ...editingCol, dataType: e.target.value })
                          }
                          className="h-8 rounded-md border border-zinc-800 bg-zinc-950 px-2 text-xs font-mono text-zinc-200"
                        >
                          {COLUMN_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                        <Input
                          value={editingCol.defaultValue}
                          onChange={(e) =>
                            setEditingCol({ ...editingCol, defaultValue: e.target.value })
                          }
                          className="h-8 text-xs font-mono"
                          placeholder="Default (empty to drop)"
                        />
                      </div>
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={!editingCol.isNullable}
                            onChange={(e) =>
                              setEditingCol({ ...editingCol, isNullable: !e.target.checked })
                            }
                            className="accent-emerald-500"
                          />
                          NOT NULL
                        </label>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setEditingCol(null)}
                          >
                            Cancel
                          </Button>
                          <Button type="submit" size="sm" disabled={busy}>
                            <Save className="h-3 w-3" />
                            Save
                          </Button>
                        </div>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <span className="font-mono font-medium text-zinc-200">{col.name}</span>
                        <Badge>{col.udtName.toUpperCase()}</Badge>
                        {col.isPrimaryKey && <Badge variant="success">PK</Badge>}
                        {!col.isNullable && <Badge variant="warning">NOT NULL</Badge>}
                        {col.foreignKey && (
                          <Badge variant="info">
                            FK → {col.foreignKey.table}.{col.foreignKey.column}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setEditingCol({
                              columnName: col.name,
                              newName: col.name,
                              dataType: COLUMN_TYPES.includes(col.udtName.toUpperCase())
                                ? col.udtName.toUpperCase()
                                : "TEXT",
                              isNullable: col.isNullable,
                              defaultValue: col.defaultValue ?? "",
                            })
                          }
                        >
                          Edit
                        </Button>
                        <button
                          type="button"
                          onClick={() => handleDeleteColumn(col.name)}
                          disabled={busy || col.isPrimaryKey}
                          className="p-1.5 text-zinc-500 hover:text-red-400 disabled:opacity-30"
                          title={col.isPrimaryKey ? "Cannot drop primary key column" : "Drop column"}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Add Column */}
          <form
            onSubmit={handleAddColumn}
            className="rounded-md border border-zinc-800 bg-zinc-950/60 p-3.5 space-y-3"
          >
            <Label>Add New Column</Label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Input
                placeholder="column_name"
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                required
                className="h-8 text-xs font-mono"
              />
              <select
                value={newColType}
                onChange={(e) => setNewColType(e.target.value)}
                className="h-8 rounded-md border border-zinc-800 bg-zinc-950 px-2 text-xs font-mono text-zinc-200"
              >
                {COLUMN_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <Input
                placeholder="Default (optional)"
                value={newColDefault}
                onChange={(e) => setNewColDefault(e.target.value)}
                className="h-8 text-xs font-mono"
              />
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4 text-[11px] text-zinc-400">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!newColNullable}
                    onChange={(e) => setNewColNullable(!e.target.checked)}
                    className="accent-emerald-500"
                  />
                  NOT NULL
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newColUnique}
                    onChange={(e) => setNewColUnique(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  UNIQUE
                </label>
              </div>
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Add Column
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
