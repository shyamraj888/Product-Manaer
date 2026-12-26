import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

const bulkDeleteSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(200)
});

export async function POST(req: Request) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const parsed = bulkDeleteSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid ids" }, { status: 400 });

    const targets = await prisma.product.findMany({
      where: { id: { in: parsed.data.ids } }
    });

    if (targets.length === 0) {
      return NextResponse.json({ deletedCount: 0 });
    }

    await prisma.historyLog.createMany({
      data: targets.map((p) => ({
        sku: p.sku,
        name: p.name,
        type: "Deleted",
        delta: `-${p.stock}`,
        note: "Bulk deleted",
        userId: session.userId,
        actor: session.name
      }))
    });

    await prisma.product.deleteMany({
      where: { id: { in: targets.map((p) => p.id) } }
    });

    return NextResponse.json({ deletedCount: targets.length, ids: targets.map((p) => p.id) });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Bulk delete failed" }, { status: 500 });
  }
}
