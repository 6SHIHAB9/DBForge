import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/db";

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      success: true,
      data: {
        status: "unconfigured",
        databaseConfigured: false,
        databaseConnected: false,
      },
    });
  }

  try {
    const db = getDb();
    await db.execute(sql`SELECT 1`);
    return NextResponse.json({
      success: true,
      data: {
        status: "healthy",
        databaseConfigured: true,
        databaseConnected: true,
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        data: {
          status: "degraded",
          databaseConfigured: true,
          databaseConnected: false,
        },
        error: {
          code: "DATABASE_UNREACHABLE",
          message: error instanceof Error ? error.message : "Database connection failed",
        },
      },
      { status: 503 }
    );
  }
}
