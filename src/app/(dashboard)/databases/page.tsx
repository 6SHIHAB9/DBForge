"use client";

import { useCallback, useEffect, useState } from "react";
import { Database, Loader2, Plus, Table2, Trash2 } from "lucide-react";
import { useProjectContext, type ProjectSummary } from "@/components/dashboard/project-context";
import { Button } from "@/components/ui/button";
import { CreateProjectModal } from "@/components/databases/create-project-modal";
import { CreateTableModal } from "@/components/databases/create-table-modal";
import { ManageColumnsModal } from "@/components/databases/manage-columns-modal";
import { SchemaExplorer } from "@/components/databases/schema-explorer";
import { TableDataViewer } from "@/components/databases/table-data-viewer";
import type { ExplorerTable } from "@/components/databases/types";

export default function DatabasesPage() {
  const { projects, selectedProject, selectedProjectId, setProjects, setSelectedProjectId } =
    useProjectContext();

  const [schemaName, setSchemaName] = useState<string>("");
  const [tables, setTables] = useState<ExplorerTable[]>([]);
  const [selectedTableName, setSelectedTableName] = useState<string | null>(null);
  const [loadingExplorer, setLoadingExplorer] = useState(false);
  const [explorerError, setExplorerError] = useState<string | null>(null);

  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [createTableOpen, setCreateTableOpen] = useState(false);
  const [manageTable, setManageTable] = useState<ExplorerTable | null>(null);
  const [deletingProject, setDeletingProject] = useState(false);

  const fetchExplorer = useCallback(async (projectId: string) => {
    setLoadingExplorer(true);
    setExplorerError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/explorer`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        setExplorerError(data.error?.message ?? "Failed to inspect database schema.");
        setTables([]);
        return;
      }
      setSchemaName(data.data.schemaName);
      const nextTables: ExplorerTable[] = data.data.tables;
      setTables(nextTables);
      setSelectedTableName((prev) => {
        if (prev && nextTables.some((t) => t.name === prev)) return prev;
        return nextTables[0]?.name ?? null;
      });
    } catch {
      setExplorerError("Network error while inspecting schema.");
    } finally {
      setLoadingExplorer(false);
    }
  }, []);

  useEffect(() => {
    if (selectedProjectId) {
      setSelectedTableName(null);
      fetchExplorer(selectedProjectId);
    } else {
      setSchemaName("");
      setTables([]);
      setSelectedTableName(null);
    }
  }, [selectedProjectId, fetchExplorer]);

  function handleProjectCreated(project: ProjectSummary) {
    setProjects([project, ...projects]);
    setSelectedProjectId(project.id);
  }

  async function handleDeleteProject() {
    if (!selectedProject) return;
    const confirmed = window.confirm(
      `Delete database "${selectedProject.name}"?\n\nThis will permanently drop schema "${selectedProject.databaseReference}" and all tables, records, and custom APIs in it.`
    );
    if (!confirmed) return;

    setDeletingProject(true);
    setExplorerError(null);
    try {
      const res = await fetch(`/api/projects/${selectedProject.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setExplorerError(data.error?.message ?? "Failed to delete database project.");
        return;
      }
      const remaining = projects.filter((p) => p.id !== selectedProject.id);
      setProjects(remaining);
      setSelectedProjectId(remaining[0]?.id ?? null);
    } catch {
      setExplorerError("Network error while deleting database project.");
    } finally {
      setDeletingProject(false);
    }
  }

  const selectedTable = tables.find((t) => t.name === selectedTableName) ?? null;

  return (
    <div className="flex flex-col gap-4 h-[calc(100vh-7rem)]">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">
            Database Explorer
          </h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            {selectedProject
              ? `${selectedProject.name} — ${selectedProject.description || `Isolated schema ${selectedProject.databaseReference}`}`
              : "Create a database project to start managing tables and records."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedProject && (
            <>
              <Button
                variant="destructive"
                size="sm"
                onClick={handleDeleteProject}
                disabled={deletingProject}
              >
                {deletingProject ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Delete Database
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setCreateTableOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                Create Table
              </Button>
            </>
          )}
          <Button size="sm" onClick={() => setCreateProjectOpen(true)}>
            <Database className="h-3.5 w-3.5" />
            Create Database
          </Button>
        </div>
      </div>

      {explorerError && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
          {explorerError}
        </div>
      )}

      {!selectedProject ? (
        <div className="flex-1 flex flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 bg-[#0f1115]/60 p-8 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 mb-3">
            <Database className="h-5 w-5" />
          </div>
          <h2 className="text-sm font-semibold text-zinc-100">No Database Projects Yet</h2>
          <p className="text-xs text-zinc-400 max-w-sm mt-1">
            Create your first DBForge project. Each project provisions an isolated PostgreSQL
            schema in Neon.
          </p>
          <Button className="mt-4" size="sm" onClick={() => setCreateProjectOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Create Database
          </Button>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4 min-h-0">
          {/* Left-side Schema & Table Explorer */}
          <SchemaExplorer
            schemaName={schemaName || selectedProject.databaseReference}
            tables={tables}
            selectedTable={selectedTableName}
            loading={loadingExplorer}
            onSelectTable={(name) => setSelectedTableName(name)}
            onCreateTable={() => setCreateTableOpen(true)}
            onManageTable={(t) => setManageTable(t)}
            onRefresh={() => fetchExplorer(selectedProject.id)}
          />

          {/* Central Spreadsheet-like Data Viewer */}
          {selectedTable ? (
            <TableDataViewer
              projectId={selectedProject.id}
              table={selectedTable}
              onManageTable={() => setManageTable(selectedTable)}
            />
          ) : (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 bg-[#0f1115]/60 p-8 text-center">
              <Table2 className="h-8 w-8 text-zinc-600 mb-2" />
              <h3 className="text-sm font-medium text-zinc-200">
                {tables.length === 0 ? "No Tables in Schema" : "Select a Table"}
              </h3>
              <p className="text-xs text-zinc-500 max-w-xs mt-1">
                {tables.length === 0
                  ? `Schema "${selectedProject.databaseReference}" has no tables yet. Create one to start inserting records.`
                  : "Choose a table from the left explorer to view and edit records."}
              </p>
              {tables.length === 0 && (
                <Button
                  className="mt-4"
                  size="sm"
                  onClick={() => setCreateTableOpen(true)}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create Table
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      <CreateProjectModal
        open={createProjectOpen}
        onClose={() => setCreateProjectOpen(false)}
        onCreated={handleProjectCreated}
      />

      {selectedProject && (
        <>
          <CreateTableModal
            open={createTableOpen}
            projectId={selectedProject.id}
            existingTables={tables}
            onClose={() => setCreateTableOpen(false)}
            onCreated={(tableName) => {
              setSelectedTableName(tableName);
              fetchExplorer(selectedProject.id);
            }}
          />

          <ManageColumnsModal
            open={Boolean(manageTable)}
            projectId={selectedProject.id}
            table={manageTable}
            onClose={() => setManageTable(null)}
            onUpdated={(newTableName) => {
              if (newTableName) {
                setSelectedTableName(newTableName);
              }
              fetchExplorer(selectedProject.id);
            }}
            onTableDeleted={() => {
              setSelectedTableName(null);
              fetchExplorer(selectedProject.id);
            }}
          />
        </>
      )}
    </div>
  );
}
