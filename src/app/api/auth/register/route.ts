import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDatabaseConfigured } from "@/db";
import { users } from "@/db/schema";
import { hashPassword } from "@/lib/crypto";
import { getSessionCookieOptions, signSessionToken } from "@/lib/auth";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export async function POST(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "DATABASE_NOT_CONFIGURED",
            message: "DATABASE_URL is not configured. Please set up Neon PostgreSQL first.",
          },
        },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Invalid input",
          },
        },
        { status: 400 }
      );
    }

    const db = getDb();
    const { name, email, password } = parsed.data;

    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: { code: "EMAIL_EXISTS", message: "An account with this email already exists." },
        },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const [createdUser] = await db
      .insert(users)
      .values({ name, email, passwordHash })
      .returning({ id: users.id, email: users.email, name: users.name, createdAt: users.createdAt });

    const token = await signSessionToken({
      userId: createdUser.id,
      email: createdUser.email,
      name: createdUser.name,
    });

    const response = NextResponse.json(
      { success: true, data: { user: createdUser } },
      { status: 201 }
    );
    response.cookies.set({ ...getSessionCookieOptions(), value: token });
    return response;
  } catch (error) {
    console.error("Register error:", error);
    return NextResponse.json(
      {
        success: false,
        error: { code: "INTERNAL_ERROR", message: "Failed to create account." },
      },
      { status: 500 }
    );
  }
}
