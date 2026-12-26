import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function GET(req: Request) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type");
  const sku = searchParams.get("sku");

  const logs = await prisma.historyLog.findMany({
    where: {
      ...(type && type !== "ALL" ? { type } : {}),
      ...(sku
        ? {
            OR: [
              { sku: { contains: sku } },
              { name: { contains: sku } }
            ]
          }
        : {})
    },
    orderBy: { createdAt: "desc" },
    take: 150
  });

  return NextResponse.json({ logs });
}
