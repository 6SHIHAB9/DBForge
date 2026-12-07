"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, KeyRound, Loader2, Plus, ShieldOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
}

export default function ApiKeysPage() {
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyName, setKeyName] = useState("");
  const [creating, setCreating] = useState(false);
  const [newRawKey, setNewRawKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchKeys = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/api-keys");
      const data = await res.json();
      if (res.ok && data.success) {
        setKeys(data.data.keys);
      } else {
        setError(data.error?.message ?? "Failed to load API keys.");
      }
    } catch {
      setError("Network error while loading API keys.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchKeys();
  }, [fetchKeys]);

  async function handleGenerateKey(e: React.FormEvent) {
    e.preventDefault();
    if (!keyName.trim()) return;
    setError(null);
    setCreating(true);
    setNewRawKey(null);
    try {
      const res = await fetch("/api/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: keyName.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error?.message ?? "Failed to generate API key.");
        return;
      }
      setKeyName("");
      setNewRawKey(data.data.rawKey);
      setKeys((prev) => [data.data.key, ...prev]);
    } catch {
      setError("Network error while generating API key.");
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(id: string, name: string) {
    if (!window.confirm(`Revoke API key "${name}"? Any apps using it will immediately fail.`)) {
      return;
    }
    setError(null);
    try {
      const res = await fetch(`/api/api-keys/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error?.message ?? "Failed to revoke key.");
        return;
      }
      setKeys((prev) =>
        prev.map((k) => (k.id === id ? { ...k, revokedAt: data.data.key.revokedAt } : k))
      );
    } catch {
      setError("Network error while revoking key.");
    }
  }

  async function handleCopy() {
    if (!newRawKey) return;
    await navigator.clipboard.writeText(newRawKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-zinc-100">API Keys</h1>
        <p className="text-xs text-zinc-400 mt-0.5">
          Personal API keys for authenticating calls to shared custom endpoints.
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
          {error}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-emerald-400" />
            Your Personal API Keys
          </CardTitle>
          <CardDescription>
            Keys are private to your account and hashed with SHA-256. Send via{" "}
            <code className="font-mono text-zinc-300">Authorization: Bearer &lt;key&gt;</code> or{" "}
            <code className="font-mono text-zinc-300">x-api-key</code>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleGenerateKey} className="flex flex-wrap items-center gap-2">
            <Input
              placeholder="Key name (e.g. Local Postman Key)"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              className="flex-1 min-w-[220px]"
              required
              minLength={2}
            />
            <Button type="submit" size="sm" disabled={creating}>
              {creating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              Generate API Key
            </Button>
          </form>

          {newRawKey && (
            <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-2">
              <div className="text-xs font-medium text-emerald-300">
                Copy your new API key now — it will not be shown again:
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 border border-zinc-800 break-all">
                  {newRawKey}
                </code>
                <Button type="button" size="sm" variant="secondary" onClick={handleCopy}>
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-md border border-zinc-800">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-zinc-800 bg-[#14171d] text-zinc-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-4 py-2.5 font-medium">Prefix</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Created</th>
                  <th className="px-4 py-2.5 font-medium">Last Used</th>
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                      Loading your API keys...
                    </td>
                  </tr>
                ) : keys.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                      You have not generated any API keys yet.
                    </td>
                  </tr>
                ) : (
                  keys.map((k) => {
                    const isRevoked = Boolean(k.revokedAt);
                    return (
                      <tr key={k.id} className="hover:bg-zinc-900/40">
                        <td className="px-4 py-2.5 font-medium text-zinc-200">{k.name}</td>
                        <td className="px-4 py-2.5 font-mono text-zinc-400">{k.keyPrefix}•••</td>
                        <td className="px-4 py-2.5">
                          <Badge variant={isRevoked ? "danger" : "success"}>
                            {isRevoked ? "Revoked" : "Active"}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-500">
                          {new Date(k.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-500">
                          {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleDateString() : "Never"}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {!isRevoked && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRevoke(k.id, k.name)}
                              className="text-red-400 hover:text-red-300 hover:bg-red-500/10"
                            >
                              <ShieldOff className="h-3.5 w-3.5" />
                              Revoke
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
