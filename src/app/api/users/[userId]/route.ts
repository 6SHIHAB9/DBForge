import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getSession, isAdminEmail } from "@/lib/auth";
import { logActivity } from "@/lib/project-db";

const updateUserSchema = z.object({
  isActive: z.boolean(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }
  if (!session.isAdmin) {
    return NextResponse.json(
      { success: false, error: { code: "FORBIDDEN", message: "Administrator access required" } },
      { status: 403 }
    );
  }

  try {
    const { userId } = await params;
    const body = await request.json().catch(() => null);
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: { code: "VALIDATION_ERROR", message: "isActive boolean is required." } },
        { status: 400 }
      );
    }

    const db = getDb();
    const [target] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!target) {
      return NextResponse.json(
        { success: false, error: { code: "NOT_FOUND", message: "User not found." } },
        { status: 404 }
      );
    }

    if (target.id === session.userId || isAdminEmail(target.email)) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "FORBIDDEN_SELF_ACTION",
            message: "Administrator cannot disable their own account.",
          },
        },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(users)
      .set({ isActive: parsed.data.isActive, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        email: users.email,
        name: users.name,
        isActive: users.isActive,
        createdAt: users.createdAt,
      });

    await logActivity(
      session.userId,
      null,
      parsed.data.isActive ? "REACTIVATED" : "DISABLED",
      "user",
      updated.email
    );

    return NextResponse.json({
      success: true,
      data: { user: { ...updated, isAdmin: isAdminEmail(updated.email) } },
    });
  } catch (error) {
    console.error("Update user error:", error);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Failed to update user." } },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }
  if (!session.isAdmin) {
    return NextResponse.json(
      { success: false, error: { code: "FORBIDDEN", message: "Administrator access required" } },
      { status: 403 }
    );
  }

  try {
    const { userId } = await params;
    const db = getDb();
    const [target] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!target) {
      return NextResponse.json(
        { success: false, error: { code: "NOT_FOUND", message: "User not found." } },
        { status: 404 }
      );
    }

    if (target.id === session.userId || isAdminEmail(target.email)) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "FORBIDDEN_SELF_ACTION",
            message: "Administrator cannot delete their own account.",
          },
        },
        { status: 400 }
      );
    }

    await db.delete(users).where(eq(users.id, userId));
    await logActivity(session.userId, null, "DELETED", "user", target.email);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete user error:", error);
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "DELETE_USER_FAILED",
          message: "Failed to delete user. Consider disabling the account instead.",
        },
      },
      { status: 500 }
    );
  }
}
