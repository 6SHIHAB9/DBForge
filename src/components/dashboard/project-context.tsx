"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export interface ProjectSummary {
  id: string;
  name: string;
  description: string | null;
  isolationMode: "schema" | "database";
  databaseReference: string;
  connectionStatus?: "connected" | "error" | "untested" | null;
}

interface ProjectContextValue {
  projects: ProjectSummary[];
  selectedProjectId: string | null;
  selectedProject: ProjectSummary | null;
  setSelectedProjectId: (id: string | null) => void;
  setProjects: (projects: ProjectSummary[]) => void;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);
const STORAGE_KEY = "dbforge_selected_project_id";

export function ProjectProvider({
  initialProjects = [],
  children,
}: {
  initialProjects?: ProjectSummary[];
  children: React.ReactNode;
}) {
  const [projects, setProjects] = useState<ProjectSummary[]>(initialProjects);
  const [selectedProjectId, setSelectedProjectIdState] = useState<string | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && projects.some((p) => p.id === saved)) {
      setSelectedProjectIdState(saved);
    } else if (projects.length > 0 && !selectedProjectId) {
      setSelectedProjectIdState(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  const setSelectedProjectId = (id: string | null) => {
    setSelectedProjectIdState(id);
    if (id) {
      window.localStorage.setItem(STORAGE_KEY, id);
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  };

  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  return (
    <ProjectContext.Provider
      value={{
        projects,
        selectedProjectId,
        selectedProject,
        setSelectedProjectId,
        setProjects,
      }}
    >
      {children}
    </ProjectContext.Provider>
  );
}

export function useProjectContext() {
  const ctx = useContext(ProjectContext);
  if (!ctx) {
    throw new Error("useProjectContext must be used within ProjectProvider");
  }
  return ctx;
}
