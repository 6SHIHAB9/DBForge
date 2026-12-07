"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Database,
  KeyRound,
  LayoutDashboard,
  Settings,
  Terminal,
  Users,
  Webhook,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Projects", href: "/databases", icon: Database },
  { label: "SQL Editor", href: "/sql-editor", icon: Terminal },
  { label: "API Builder", href: "/api-builder", icon: Webhook },
  { label: "API Keys", href: "/api-keys", icon: KeyRound },
  { label: "Execution Logs", href: "/logs", icon: Activity },
  { label: "Settings", href: "/settings", icon: Settings },
] as const;

export function Sidebar({
  open,
  onClose,
  isAdmin = false,
}: {
  open: boolean;
  onClose: () => void;
  isAdmin?: boolean;
}) {
  const pathname = usePathname();

  const navContent = (
    <div className="flex h-full flex-col bg-[#0b0d11] border-r border-zinc-800/80 w-60 shrink-0">
      <div className="flex h-14 items-center justify-between px-4 border-b border-zinc-800/80">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
            <Database className="h-4 w-4" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-semibold tracking-tight text-zinc-100 leading-none">
              DBForge
            </span>
            <span className="text-[10px] font-mono text-zinc-500 mt-0.5">
              SQL &amp; API Platform
            </span>
          </div>
        </Link>
        <button
          onClick={onClose}
          className="lg:hidden rounded-md p-1 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 p-3 overflow-y-auto">
        <div className="px-2.5 pb-1.5 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
          Workspace
        </div>
        {NAV_ITEMS.map((item) => {
          const isActive =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              onClick={onClose}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors",
                isActive
                  ? "bg-zinc-900 text-zinc-100 font-medium border border-zinc-800/90"
                  : "text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 border border-transparent"
              )}
            >
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0",
                  isActive ? "text-emerald-400" : "text-zinc-500"
                )}
              />
              <span>{item.label}</span>
            </Link>
          );
        })}

        {isAdmin && (
          <>
            <div className="px-2.5 pt-4 pb-1.5 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
              Administration
            </div>
            <Link
              href="/users"
              prefetch={false}
              onClick={onClose}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors",
                pathname.startsWith("/users")
                  ? "bg-zinc-900 text-zinc-100 font-medium border border-zinc-800/90"
                  : "text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 border border-transparent"
              )}
            >
              <Users
                className={cn(
                  "h-4 w-4 shrink-0",
                  pathname.startsWith("/users") ? "text-emerald-400" : "text-zinc-500"
                )}
              />
              <span>User Management</span>
            </Link>
          </>
        )}
      </nav>

      <div className="border-t border-zinc-800/80 p-3">
        <div className="rounded-md border border-zinc-800/80 bg-zinc-950/60 px-3 py-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-zinc-300">Neon PostgreSQL</span>
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          </div>
          <p className="text-[11px] text-zinc-500 mt-0.5 font-mono">Shared Workspace</p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex h-screen sticky top-0">{navContent}</aside>
      {open && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/70" onClick={onClose} />
          <div className="relative z-10 flex h-full">{navContent}</div>
        </div>
      )}
    </>
  );
}
