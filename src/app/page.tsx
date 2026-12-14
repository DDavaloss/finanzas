import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import AuthView from "@/components/AuthView";
import FinanceApp from "@/components/FinanceApp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const db = getDb();
  const count = db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number };

  if (count.c === 0) {
    return <AuthView mode="setup" />;
  }

  const user = await getSessionUser();
  if (!user) {
    return <AuthView mode="login" />;
  }

  return <FinanceApp user={user} />;
}
