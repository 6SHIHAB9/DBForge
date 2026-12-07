import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { apiKeys } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { logActivity } from "@/lib/project-db";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ keyId: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  try {
    const { keyId } = await params;
    const db = getDb();

    const [revoked] = await db
      .update(apiKeys)
      .set({ revokedAt: new Date() })
      .where(and(eq(apiKeys.id, keyId), eq(apiKeys.userId, session.userId)))
      .returning({
        id: apiKeys.id,
        name: apiKeys.name,
        revokedAt: apiKeys.revokedAt,
      });

    if (!revoked) {
      return NextResponse.json(
        { success: false, error: { code: "NOT_FOUND", message: "API key not found." } },
        { status: 404 }
      );
    }

    await logActivity(session.userId, null, "REVOKED", "api_key", revoked.name);

    return NextResponse.json({ success: true, data: { key: revoked } });
  } catch (error) {
    console.error("Revoke API key error:", error);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Failed to revoke API key." } },
      { status: 500 }
    );
  }
}
