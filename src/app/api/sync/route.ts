import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const clientSig = searchParams.get("sig") || "";

  const [latestProduct, productCount, latestLog, logCount] = await Promise.all([
    prisma.product.findFirst({ orderBy: { updatedAt: "desc" }, select: { updatedAt: true } }),
    prisma.product.count(),
    prisma.historyLog.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true } }),
    prisma.historyLog.count()
  ]);

  const sig = `${productCount}:${latestProduct?.updatedAt?.getTime() || 0}:${logCount}:${latestLog?.id || ""}`;

  // Fast path: nothing changed on another device → tiny 40-byte response!
  if (clientSig && clientSig === sig) {
    return NextResponse.json({ changed: false, sig });
  }

  const [products, logs, dbCats] = await Promise.all([
    prisma.product.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.historyLog.findMany({ orderBy: { createdAt: "desc" }, take: 150 }),
    prisma.category.findMany({ orderBy: { createdAt: "asc" } })
  ]);

  return NextResponse.json({
    changed: true,
    sig,
    products,
    logs,
    categories: dbCats.map((c) => c.name)
  });
}
