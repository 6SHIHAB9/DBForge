import { PhasePlaceholder } from "@/components/dashboard/phase-placeholder";

export default function ApiPlaygroundPage() {
  return (
    <PhasePlaceholder
      title="API Playground"
      description="Test custom REST endpoints with headers, JSON payloads, and cURL export."
      phase="Phase 4"
      capabilities={[
        "Select any saved custom API and inspect generated endpoint URL",
        "Send live HTTP requests with custom headers and JSON bodies",
        "Inspect HTTP status, response time, formatted JSON, and copy cURL commands",
      ]}
    />
  );
}
