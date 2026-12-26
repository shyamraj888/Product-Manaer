import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import DashboardClient from "@/components/DashboardClient";

export const dynamic = "force-dynamic";

const DEFAULT_CATEGORIES = ["Smartphones", "Audio", "Kitchen", "Paints"];

export default async function HomePage() {
  const session = getSession();
  if (!session) redirect("/login");

  const [products, logs, dbCats] = await Promise.all([
    prisma.product.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.historyLog.findMany({ orderBy: { createdAt: "desc" }, take: 150 }),
    prisma.category.findMany({ orderBy: { createdAt: "asc" } })
  ]);

  let categories = dbCats.map((c) => c.name);
  if (categories.length === 0) {
    for (const name of DEFAULT_CATEGORIES) {
      await prisma.category.upsert({ where: { name }, update: {}, create: { name } });
    }
    categories = DEFAULT_CATEGORIES;
  }

  return (
    <DashboardClient
      user={{
        id: session.userId,
        email: session.email,
        name: session.name,
        role: session.role
      }}
      initialCategories={categories}
      initialProducts={products.map((p) => ({
        ...p,
        createdAt: p.createdAt.toISOString()
      }))}
      initialLogs={logs.map((l) => ({
        id: l.id,
        sku: l.sku,
        name: l.name,
        type: l.type,
        delta: l.delta,
        note: l.note,
        actor: l.actor,
        createdAt: l.createdAt.toISOString()
      }))}
    />
  );
}
