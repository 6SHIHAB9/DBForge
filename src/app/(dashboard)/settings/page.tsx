import Link from "next/link";
import { KeyRound, Shield, Users } from "lucide-react";
import { getSession } from "@/lib/auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default async function SettingsPage() {
  const session = await getSession();

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-zinc-100">Settings</h1>
        <p className="text-xs text-zinc-400 mt-0.5">
          Account details and workspace configuration.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Developer Account</CardTitle>
          <CardDescription>Your authenticated session in the shared workspace.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="flex items-center justify-between py-1.5 border-b border-zinc-800/70">
            <span className="text-zinc-400">Name</span>
            <span className="font-medium text-zinc-200">{session?.name ?? "—"}</span>
          </div>
          <div className="flex items-center justify-between py-1.5 border-b border-zinc-800/70">
            <span className="text-zinc-400">Email</span>
            <span className="font-mono text-zinc-200">{session?.email ?? "—"}</span>
          </div>
          <div className="flex items-center justify-between py-1.5 border-b border-zinc-800/70">
            <span className="text-zinc-400">Role</span>
            {session?.isAdmin ? (
              <Badge variant="info" className="gap-1">
                <Shield className="h-3 w-3" />
                Administrator
              </Badge>
            ) : (
              <Badge>Workspace Member</Badge>
            )}
          </div>
          <div className="flex items-center justify-between py-1.5">
            <span className="text-zinc-400">Workspace Mode</span>
            <Badge variant="success">Globally Shared</Badge>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Link href="/api-keys">
          <Button variant="secondary" size="sm">
            <KeyRound className="h-3.5 w-3.5" />
            Manage Personal API Keys
          </Button>
        </Link>
        {session?.isAdmin && (
          <Link href="/users">
            <Button size="sm">
              <Users className="h-3.5 w-3.5" />
              User Management
            </Button>
          </Link>
        )}
      </div>
    </div>
  );
}
