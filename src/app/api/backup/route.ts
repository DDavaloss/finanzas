import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const db = getDb();
  const accounts = db.prepare("SELECT * FROM accounts ORDER BY id ASC").all();
  const categories = db.prepare("SELECT * FROM categories ORDER BY id ASC").all();
  const transactions = db.prepare("SELECT * FROM transactions ORDER BY date DESC, id DESC").all();

  const payload = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: 1,
      accounts,
      categories,
      transactions,
    },
    null,
    2
  );

  const dateTag = new Date().toISOString().slice(0, 10);
  return new NextResponse(payload, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="finanzas-backup-${dateTag}.json"`,
    },
  });
}
