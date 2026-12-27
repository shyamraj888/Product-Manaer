import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

const stockSchema = z.object({
  delta: z.coerce.number().int().min(-100000).max(100000).optional(),
  setStock: z.coerce.number().int().min(0).max(1000000).optional()
});

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const parsed = stockSchema.safeParse(body);
    if (!parsed.success || (parsed.data.delta === undefined && parsed.data.setStock === undefined)) {
      return NextResponse.json({ error: "Invalid stock update" }, { status: 400 });
    }

    const existing = await prisma.product.findUnique({ where: { id: params.id } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const nextStock =
      parsed.data.setStock !== undefined
        ? Math.max(0, parsed.data.setStock)
        : Math.max(0, existing.stock + (parsed.data.delta || 0));

    const actualDelta = nextStock - existing.stock;
    if (actualDelta === 0) {
      return NextResponse.json({ product: existing, unchanged: true });
    }

    const [product, log] = await prisma.$transaction([
      prisma.product.update({
        where: { id: params.id },
        data: { stock: nextStock }
      }),
      prisma.historyLog.create({
        data: {
          productId: existing.id,
          sku: existing.sku,
          name: existing.name,
          type: actualDelta > 0 ? "Stock In" : "Stock Out",
          delta: actualDelta > 0 ? `+${actualDelta}` : `${actualDelta}`,
          note: `${existing.stock} → ${nextStock}`,
          userId: session.userId,
          actor: session.name
        }
      })
    ]);

    return NextResponse.json({ product, log });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Stock update failed" }, { status: 500 });
  }
}
