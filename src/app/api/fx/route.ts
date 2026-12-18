import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { fetchRateToMxn } from "@/lib/fx";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const url = new URL(req.url);
  const currency = (url.searchParams.get("currency") || "MXN").trim().toUpperCase();
  const date = url.searchParams.get("date") || undefined;

  const result = await fetchRateToMxn(currency, date);
  if (result) {
    return NextResponse.json(result);
  }

  return NextResponse.json(
    { error: "No disponible automáticamente. Ingresa el tipo de cambio manualmente." },
    { status: 404 }
  );
}
