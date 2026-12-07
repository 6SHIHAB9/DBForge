import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      success: false,
      error: {
        code: "REGISTRATION_DISABLED",
        message: "Public registration is disabled. Contact your DBForge administrator.",
      },
    },
    { status: 403 }
  );
}
