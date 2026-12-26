import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

const updateSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  brand: z.string().min(1).max(80).optional(),
  category: z.string().min(1).max(40).optional(),
  unit: z.string().min(1).max(60).optional(),
  price: z.coerce.number().int().min(0).optional(),
  stock: z.coerce.number().int().min(0).optional(),
  minStock: z.coerce.number().int().min(0).optional(),
  supplier: z.string().max(80).optional(),
  img: z.string().max(2_000_000).optional(),
  whiteStage: z.boolean().optional(),
  tags: z.string().max(300).optional(),
  watched: z.boolean().optional()
});

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const product = await prisma.product.findUnique({ where: { id: params.id } });
  if (!product) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ product });
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid fields" }, { status: 400 });

    const before = await prisma.product.findUnique({ where: { id: params.id } });
    if (!before) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const product = await prisma.product.update({
      where: { id: params.id },
      data: parsed.data
    });

    const isWatchOnly =
      Object.keys(parsed.data).length === 1 && typeof parsed.data.watched === "boolean";

    if (!isWatchOnly) {
      const movedHub = parsed.data.unit && parsed.data.unit !== before.unit;
      await prisma.historyLog.create({
        data: {
          productId: product.id,
          sku: product.sku,
          name: product.name,
          type: movedHub ? "Transfer" : "Edited",
          delta: movedHub ? "⇄" : "EDIT",
          note: movedHub ? `${before.unit} → ${product.unit}` : `₹${product.price.toLocaleString("en-IN")}`,
          userId: session.userId,
          actor: session.name
        }
      });
    }

    return NextResponse.json({ product });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Update failed" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const existing = await prisma.product.findUnique({ where: { id: params.id } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    await prisma.historyLog.create({
      data: {
        sku: existing.sku,
        name: existing.name,
        type: "Deleted",
        delta: `-${existing.stock}`,
        note: "Removed",
        userId: session.userId,
        actor: session.name
      }
    });

    await prisma.product.delete({ where: { id: params.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Delete failed" }, { status: 500 });
  }
}
