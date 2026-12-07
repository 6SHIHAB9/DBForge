"use client";

import { useRouter } from "next/navigation";
import { ChevronDown, Database, LogOut, Menu, User } from "lucide-react";
import { useProjectContext } from "./project-context";
import { Button } from "@/components/ui/button";

export function Topbar({
  user,
  onOpenSidebar,
}: {
  user: { name: string; email: string };
  onOpenSidebar: () => void;
}) {
  const router = useRouter();
  const { projects, selectedProjectId, setSelectedProjectId } = useProjectContext();

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-zinc-800/80 bg-[#09090b]/95 backdrop-blur px-4 lg:px-6">
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenSidebar}
          className="lg:hidden rounded-md p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
          aria-label="Open navigation"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2">
          <Database className="h-3.5 w-3.5 text-zinc-500 hidden sm:block" />
          <span className="text-xs text-zinc-500 hidden sm:inline">Database:</span>
          <div className="relative">
            <select
              value={selectedProjectId ?? ""}
              onChange={(e) => setSelectedProjectId(e.target.value || null)}
              aria-label="Select database project"
              className="h-8 appearance-none rounded-md border border-zinc-800 bg-[#0f1115] pl-3 pr-8 text-xs font-medium text-zinc-200 focus:outline-none focus:border-emerald-500/60 cursor-pointer"
            >
              {projects.length === 0 ? (
                <option value="">No databases yet</option>
              ) : (
                projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.databaseReference})
                  </option>
                ))
              )}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-2 h-4 w-4 text-zinc-500" />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="hidden sm:flex items-center gap-2 rounded-md border border-zinc-800/80 bg-[#0f1115] px-2.5 py-1">
          <User className="h-3.5 w-3.5 text-zinc-400" />
          <span className="text-xs text-zinc-300 font-medium">{user.name}</span>
          <span className="text-[11px] text-zinc-500 hidden md:inline">{user.email}</span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleLogout}
          className="text-zinc-400 hover:text-zinc-100"
          title="Sign out"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Sign out</span>
        </Button>
      </div>
    </header>
  );
}
