"use client";

import React, { useState } from "react";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { ProjectProvider, type ProjectSummary } from "./project-context";

export function DashboardShell({
  user,
  initialProjects,
  children,
}: {
  user: { name: string; email: string; isAdmin?: boolean };
  initialProjects: ProjectSummary[];
  children: React.ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <ProjectProvider initialProjects={initialProjects}>
      <div className="flex min-h-screen bg-[#09090b] text-zinc-100">
        <Sidebar
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          isAdmin={Boolean(user.isAdmin)}
        />
        <div className="flex flex-1 flex-col min-w-0">
          <Topbar user={user} onOpenSidebar={() => setSidebarOpen(true)} />
          <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto">{children}</main>
        </div>
      </div>
    </ProjectProvider>
  );
}
