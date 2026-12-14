import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  try {
    const db = getDb();
    db.prepare("SELECT 1").get();
    return NextResponse.json({ ok: true, status: "healthy" });
  } catch {
    return NextResponse.json({ ok: false, status: "error" }, { status: 500 });
  }
}
