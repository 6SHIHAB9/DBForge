"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  Settings2,
  Table2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { ExplorerTable } from "./types";

export function SchemaExplorer({
  schemaName,
  tables,
  selectedTable,
  loading,
  onSelectTable,
  onCreateTable,
  onManageTable,
  onRefresh,
}: {
  schemaName: string;
  tables: ExplorerTable[];
  selectedTable: string | null;
  loading: boolean;
  onSelectTable: (tableName: string) => void;
  onCreateTable: () => void;
  onManageTable: (table: ExplorerTable) => void;
  onRefresh: () => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  function toggleExpand(tableName: string, e: React.MouseEvent) {
    e.stopPropagation();
    setExpanded((prev) => ({ ...prev, [tableName]: !prev[tableName] }));
  }

  return (
    <div className="flex flex-col h-full rounded-lg border border-zinc-800/90 bg-[#0f1115] overflow-hidden">
      <div className="flex items-center justify-between border-b border-zinc-800/80 px-3.5 py-3">
        <div className="min-w-0">
          <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
            Schema
          </div>
          <div className="text-xs font-mono font-medium text-emerald-400 truncate">
            {schemaName}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onRefresh}
            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
            title="Refresh schema"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          </button>
        </div>
      </div>

      <div className="p-2.5 border-b border-zinc-800/80">
        <Button size="sm" className="w-full" onClick={onCreateTable}>
          <Plus className="h-3.5 w-3.5" />
          Create Table
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
          Tables ({tables.length})
        </div>

        {tables.length === 0 ? (
          <div className="px-2 py-6 text-center text-xs text-zinc-500">
            {loading ? "Inspecting schema..." : "No tables in this schema yet."}
          </div>
        ) : (
          tables.map((table) => {
            const isSelected = selectedTable === table.name;
            const isExpanded = Boolean(expanded[table.name]);
            return (
              <div key={table.name} className="space-y-0.5">
                <div
                  onClick={() => onSelectTable(table.name)}
                  className={cn(
                    "group flex items-center justify-between rounded-md px-2 py-1.5 text-xs cursor-pointer transition-colors",
                    isSelected
                      ? "bg-zinc-900 text-zinc-100 border border-zinc-800"
                      : "text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 border border-transparent"
                  )}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => toggleExpand(table.name, e)}
                      className="p-0.5 text-zinc-500 hover:text-zinc-200"
                      aria-label={`Toggle columns for ${table.name}`}
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3 w-3" />
                      ) : (
                        <ChevronRight className="h-3 w-3" />
                      )}
                    </button>
                    <Table2
                      className={cn(
                        "h-3.5 w-3.5 shrink-0",
                        isSelected ? "text-emerald-400" : "text-zinc-500"
                      )}
                    />
                    <span className="font-mono truncate">{table.name}</span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onManageTable(table);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 text-zinc-500 hover:text-zinc-100 transition-opacity"
                    title="Manage columns & table"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {isExpanded && (
                  <div className="ml-5 pl-2 border-l border-zinc-800/80 space-y-0.5 py-1">
                    {table.columns.map((col) => (
                      <div
                        key={col.name}
                        className="flex items-center justify-between gap-2 px-1.5 py-0.5 text-[11px] text-zinc-400"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {col.isPrimaryKey && (
                            <span title="Primary Key">
                              <KeyRound className="h-2.5 w-2.5 text-amber-400 shrink-0" />
                            </span>
                          )}
                          {col.foreignKey && (
                            <span title={`FK → ${col.foreignKey.table}.${col.foreignKey.column}`}>
                              <Link2 className="h-2.5 w-2.5 text-sky-400 shrink-0" />
                            </span>
                          )}
                          <span className="font-mono truncate text-zinc-300">{col.name}</span>
                        </div>
                        <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                          {col.udtName}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
