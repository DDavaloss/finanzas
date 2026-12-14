import { NextResponse } from "next/server";
import { getSessionUser, revokeAllUserSessions, revokeCurrentSession } from "@/lib/auth";

export async function POST() {
  await revokeCurrentSession();
  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  revokeAllUserSessions(user.id);
  await revokeCurrentSession();
  return NextResponse.json({ ok: true });
}
