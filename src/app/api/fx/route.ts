import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const url = new URL(req.url);
  const currency = (url.searchParams.get("currency") || "MXN").trim().toUpperCase();
  if (currency === "MXN") {
    return NextResponse.json({ currency: "MXN", rateToMxn: 1 });
  }

  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(currency)}`, {
      signal: AbortSignal.timeout(3500),
      cache: "no-store",
    });
    if (res.ok) {
      const data = (await res.json()) as { rates?: Record<string, number> };
      const rate = data?.rates?.MXN;
      if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) {
        return NextResponse.json({ currency, rateToMxn: Number(rate.toFixed(4)) });
      }
    }
  } catch {
    // Fallback below
  }

  return NextResponse.json(
    { error: "No disponible automáticamente. Ingresa el tipo de cambio manualmente." },
    { status: 404 }
  );
}
