import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import DashboardClient from "@/components/DashboardClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = getSession();
  if (!session) redirect("/login");

  const [products, logs] = await Promise.all([
    prisma.product.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.historyLog.findMany({ orderBy: { createdAt: "desc" }, take: 150 })
  ]);

  return (
    <DashboardClient
      user={{
        id: session.userId,
        email: session.email,
        name: session.name,
        role: session.role
      }}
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
