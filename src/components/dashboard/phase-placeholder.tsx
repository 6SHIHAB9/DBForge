import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function PhasePlaceholder({
  title,
  description,
  phase,
  capabilities,
}: {
  title: string;
  description: string;
  phase: string;
  capabilities: string[];
}) {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">{title}</h1>
          <p className="text-xs text-zinc-400 mt-0.5">{description}</p>
        </div>
        <Badge variant="info">{phase}</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Scheduled Implementation</CardTitle>
          <CardDescription>
            Phase 1 (Core Infrastructure, Auth, Neon Schema &amp; Dashboard Shell) is complete.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2 text-xs text-zinc-300">
            {capabilities.map((cap) => (
              <li key={cap} className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
