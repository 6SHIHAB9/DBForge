"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RowEditorModal } from "./row-editor-modal";
import type { ExplorerTable, TableRecord, TableRowColumnMeta } from "./types";

function renderCellValue(val: unknown): string {
  if (val === null) return "NULL";
  if (val === undefined) return "";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

export function TableDataViewer({
  projectId,
  table,
  onManageTable,
}: {
  projectId: string;
  table: ExplorerTable;
  onManageTable: () => void;
}) {
  const [rows, setRows] = useState<TableRecord[]>([]);
  const [columns, setColumns] = useState<TableRowColumnMeta[]>([]);
  const [primaryKeys, setPrimaryKeys] = useState<string[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [sortBy, setSortBy] = useState<string>("");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [search, setSearch] = useState("");
  const [filterColumn, setFilterColumn] = useState("");
  const [filterOp, setFilterOp] = useState("contains");
  const [filterValue, setFilterValue] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editorState, setEditorState] = useState<{
    open: boolean;
    mode: "insert" | "edit";
    row: TableRecord | null;
  }>({ open: false, mode: "insert", row: null });

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (sortBy) {
        qs.set("sortBy", sortBy);
        qs.set("sortDir", sortDir);
      }
      if (search.trim()) qs.set("search", search.trim());
      if (filterColumn && filterValue.trim()) {
        qs.set("filterColumn", filterColumn);
        qs.set("filterOp", filterOp);
        qs.set("filterValue", filterValue.trim());
      }

      const res = await fetch(
        `/api/projects/${projectId}/tables/${table.name}/rows?${qs.toString()}`
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error?.message ?? "Failed to load records.");
        return;
      }
      setRows(data.data.rows);
      setColumns(data.data.columns);
      setPrimaryKeys(data.data.primaryKeys);
      setTotalCount(data.data.totalCount);
    } catch {
      setError("Network error loading table records.");
    } finally {
      setLoading(false);
    }
  }, [projectId, table.name, page, pageSize, sortBy, sortDir, search, filterColumn, filterOp, filterValue]);

  useEffect(() => {
    setPage(1);
    setSortBy("");
    setSearch("");
    setFilterColumn("");
    setFilterValue("");
  }, [projectId, table.name]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  function handleSort(colName: string) {
    if (sortBy === colName) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(colName);
      setSortDir("asc");
    }
    setPage(1);
  }

  async function handleDeleteRow(row: TableRecord) {
    if (!window.confirm("Delete this record?")) return;
    const where: Record<string, unknown> = {};
    if (primaryKeys.length > 0) {
      for (const pk of primaryKeys) {
        where[pk] = row[pk];
      }
    }

    const res = await fetch(`/api/projects/${projectId}/tables/${table.name}/rows`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        where: Object.keys(where).length > 0 ? where : undefined,
        ctid: row.__ctid,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      setError(data.error?.message ?? "Failed to delete record.");
      return;
    }
    fetchRows();
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const fkMap = new Map(
    table.columns.filter((c) => c.foreignKey).map((c) => [c.name, c.foreignKey!])
  );

  return (
    <div className="flex flex-col h-full rounded-lg border border-zinc-800/90 bg-[#0f1115] overflow-hidden">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-mono font-semibold text-zinc-100">{table.name}</h2>
          <span className="text-[11px] font-mono text-zinc-500">
            {totalCount} {totalCount === 1 ? "row" : "rows"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={onManageTable}>
            <Settings2 className="h-3.5 w-3.5" />
            Columns
          </Button>
          <Button variant="outline" size="sm" onClick={fetchRows} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => setEditorState({ open: true, mode: "insert", row: null })}
          >
            <Plus className="h-3.5 w-3.5" />
            Insert Row
          </Button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800/80 bg-zinc-950/40 px-4 py-2.5">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search all columns..."
            className="h-8 pl-8 text-xs"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={filterColumn}
            onChange={(e) => {
              setFilterColumn(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-md border border-zinc-800 bg-zinc-950 px-2 text-xs text-zinc-300"
          >
            <option value="">Filter column...</option>
            {columns.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          {filterColumn && (
            <>
              <select
                value={filterOp}
                onChange={(e) => setFilterOp(e.target.value)}
                className="h-8 rounded-md border border-zinc-800 bg-zinc-950 px-2 text-xs text-zinc-300"
              >
                <option value="contains">contains</option>
                <option value="eq">=</option>
                <option value="gt">&gt;</option>
                <option value="lt">&lt;</option>
              </select>
              <Input
                value={filterValue}
                onChange={(e) => {
                  setFilterValue(e.target.value);
                  setPage(1);
                }}
                placeholder="Value..."
                className="h-8 w-36 text-xs font-mono"
              />
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="m-3 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* Spreadsheet Grid */}
      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-[#14171d] border-b border-zinc-800">
            <tr>
              {columns.map((col) => {
                const isPk = primaryKeys.includes(col.name);
                const fk = fkMap.get(col.name);
                const isSorted = sortBy === col.name;
                return (
                  <th
                    key={col.name}
                    onClick={() => handleSort(col.name)}
                    className="cursor-pointer select-none whitespace-nowrap border-r border-zinc-800/70 px-3 py-2 font-medium text-zinc-200 hover:bg-zinc-800/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {isPk && <KeyRound className="h-3 w-3 text-amber-400" />}
                        {fk && <Link2 className="h-3 w-3 text-sky-400" />}
                        <span className="font-mono">{col.name}</span>
                        <span className="text-[10px] font-mono text-zinc-500 font-normal">
                          {col.udtName}
                        </span>
                      </div>
                      {isSorted &&
                        (sortDir === "asc" ? (
                          <ArrowUp className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <ArrowDown className="h-3 w-3 text-emerald-400" />
                        ))}
                    </div>
                  </th>
                );
              })}
              <th className="w-20 px-3 py-2 text-right text-zinc-400 font-medium">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-zinc-800/60">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(1, columns.length + 1)}
                  className="px-4 py-12 text-center text-xs text-zinc-500"
                >
                  {loading
                    ? "Loading records..."
                    : "No records found. Click 'Insert Row' to add data."}
                </td>
              </tr>
            ) : (
              rows.map((row, rowIdx) => (
                <tr
                  key={row.__ctid ?? rowIdx}
                  className="hover:bg-zinc-900/50 transition-colors"
                >
                  {columns.map((col) => {
                    const val = row[col.name];
                    const isNull = val === null;
                    return (
                      <td
                        key={col.name}
                        className="max-w-[260px] truncate border-r border-zinc-800/50 px-3 py-2 font-mono text-xs"
                        title={renderCellValue(val)}
                      >
                        {isNull ? (
                          <span className="text-zinc-600 italic">NULL</span>
                        ) : (
                          <span className="text-zinc-200">{renderCellValue(val)}</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-3 py-1.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditorState({ open: true, mode: "edit", row })}
                        className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                        title="Edit row"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRow(row)}
                        className="rounded p-1 text-zinc-400 hover:bg-red-500/15 hover:text-red-400"
                        title="Delete row"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="flex items-center justify-between border-t border-zinc-800/80 px-4 py-2.5 text-xs text-zinc-400">
        <span>
          Page <span className="font-mono text-zinc-200">{page}</span> of{" "}
          <span className="font-mono text-zinc-200">{totalPages}</span>
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1 || loading}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages || loading}
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <RowEditorModal
        open={editorState.open}
        mode={editorState.mode}
        projectId={projectId}
        tableName={table.name}
        columns={columns}
        primaryKeys={primaryKeys}
        initialRow={editorState.row}
        onClose={() => setEditorState({ open: false, mode: "insert", row: null })}
        onSaved={fetchRows}
      />
    </div>
  );
}
