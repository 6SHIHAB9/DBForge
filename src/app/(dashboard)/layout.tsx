import { Suspense } from "react";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { getDb, isDatabaseConfigured } from "@/db";
import { databaseConnections, projects } from "@/db/schema";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import type { ProjectSummary } from "@/components/dashboard/project-context";

async function AuthenticatedDashboard({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  let initialProjects: ProjectSummary[] = [];
  if (isDatabaseConfigured()) {
    try {
      const db = getDb();
      initialProjects = await db
        .select({
          id: projects.id,
          name: projects.name,
          description: projects.description,
          isolationMode: projects.isolationMode,
          databaseReference: projects.databaseReference,
          connectionStatus: databaseConnections.status,
        })
        .from(projects)
        .leftJoin(databaseConnections, eq(databaseConnections.projectId, projects.id))
        .where(eq(projects.userId, session.userId))
        .orderBy(desc(projects.createdAt));
    } catch {
      initialProjects = [];
    }
  }

  return (
    <DashboardShell
      user={{ name: session.name, email: session.email }}
      initialProjects={initialProjects}
    >
      {children}
    </DashboardShell>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#09090b] flex items-center justify-center text-xs font-mono text-zinc-500">
          Loading workspace...
        </div>
      }
    >
      <AuthenticatedDashboard>{children}</AuthenticatedDashboard>
    </Suspense>
  );
}
