import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

const createSchema = z.object({
  name: z.string().min(1).max(120),
  brand: z.string().min(1).max(80),
  sku: z.string().max(40).optional(),
  category: z.string().min(1).max(40).default("Smartphones"),
  unit: z.string().min(1).max(60).default("Unit A · North"),
  price: z.coerce.number().int().min(0),
  oldPrice: z.coerce.number().int().min(0).nullable().optional(),
  stock: z.coerce.number().int().min(0).default(0),
  minStock: z.coerce.number().int().min(0).default(5),
  supplier: z.string().max(80).default("Direct"),
  img: z.string().max(2_000_000).default(""),
  whiteStage: z.boolean().default(true),
  tags: z.string().max(300).default("")
});

export async function GET() {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const products = await prisma.product.findMany({
    orderBy: { createdAt: "desc" }
  });
  return NextResponse.json({ products });
}

export async function POST(req: Request) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid product fields" }, { status: 400 });
    }

    const d = parsed.data;
    const sku =
      d.sku && d.sku.trim().length > 0
        ? d.sku.trim().toUpperCase()
        : `${d.brand.slice(0, 2).toUpperCase().replace(/[^A-Z]/g, "X")}-${Math.floor(1000 + Math.random() * 9000)}`;

    const product = await prisma.product.create({
      data: {
        sku,
        brand: d.brand.trim(),
        name: d.name.trim(),
        category: d.category,
        unit: d.unit,
        price: d.price,
        oldPrice: d.oldPrice ?? null,
        stock: d.stock,
        minStock: d.minStock,
        supplier: d.supplier || "Direct",
        img: d.img || "",
        whiteStage: d.whiteStage,
        tags: `${d.brand} ${d.name} ${d.category} ${sku} ${d.tags}`.toLowerCase()
      }
    });

    await prisma.historyLog.create({
      data: {
        productId: product.id,
        sku: product.sku,
        name: product.name,
        type: "Created",
        delta: `+${product.stock}`,
        note: product.unit,
        userId: session.userId,
        actor: session.name
      }
    });

    return NextResponse.json({ product }, { status: 201 });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "P2002") {
      return NextResponse.json({ error: "SKU already exists" }, { status: 409 });
    }
    console.error(err);
    return NextResponse.json({ error: "Could not save product" }, { status: 500 });
  }
}
