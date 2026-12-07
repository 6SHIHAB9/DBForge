import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDatabaseConfigured } from "@/db";
import { apiKeys } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { hashApiKey } from "@/lib/crypto";
import { logActivity } from "@/lib/project-db";

const createKeySchema = z.object({
  name: z.string().trim().min(2, "Key name must be at least 2 characters").max(60),
});

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: true, data: { keys: [] } });
  }

  try {
    const db = getDb();
    const keys = await db
      .select({
        id: apiKeys.id,
        name: apiKeys.name,
        keyPrefix: apiKeys.keyPrefix,
        createdAt: apiKeys.createdAt,
        revokedAt: apiKeys.revokedAt,
        lastUsedAt: apiKeys.lastUsedAt,
      })
      .from(apiKeys)
      .where(eq(apiKeys.userId, session.userId))
      .orderBy(desc(apiKeys.createdAt));

    return NextResponse.json({ success: true, data: { keys } });
  } catch (error) {
    console.error("List API keys error:", error);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Failed to load API keys." } },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = createKeySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Invalid API key name.",
          },
        },
        { status: 400 }
      );
    }

    const rawKey = `dbf_${randomBytes(24).toString("hex")}`;
    const keyPrefix = rawKey.slice(0, 12);
    const keyHash = hashApiKey(rawKey);

    const db = getDb();
    const [created] = await db
      .insert(apiKeys)
      .values({
        userId: session.userId,
        name: parsed.data.name,
        keyPrefix,
        keyHash,
      })
      .returning({
        id: apiKeys.id,
        name: apiKeys.name,
        keyPrefix: apiKeys.keyPrefix,
        createdAt: apiKeys.createdAt,
        revokedAt: apiKeys.revokedAt,
        lastUsedAt: apiKeys.lastUsedAt,
      });

    await logActivity(session.userId, null, "CREATED", "api_key", created.name, keyPrefix);

    return NextResponse.json(
      {
        success: true,
        data: {
          key: created,
          rawKey, // Returned once only
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create API key error:", error);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Failed to generate API key." } },
      { status: 500 }
    );
  }
}
