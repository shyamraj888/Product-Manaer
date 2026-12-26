import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

const DEFAULT_CATEGORIES = ["Smartphones", "Audio", "Kitchen", "Paints"];

const catSchema = z.object({
  name: z.string().min(2).max(40)
});

async function ensureDefaults() {
  const count = await prisma.category.count();
  if (count === 0) {
    for (const name of DEFAULT_CATEGORIES) {
      await prisma.category.upsert({ where: { name }, update: {}, create: { name } });
    }
  }
}

export async function GET() {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await ensureDefaults();
  const categories = await prisma.category.findMany({ orderBy: { createdAt: "asc" } });
  return NextResponse.json({ categories: categories.map((c) => c.name) });
}

export async function POST(req: Request) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const parsed = catSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid category name" }, { status: 400 });

    const name = parsed.data.name.trim();
    const exists = await prisma.category.findUnique({ where: { name } });
    if (exists) return NextResponse.json({ error: "Category already exists" }, { status: 409 });

    await prisma.category.create({ data: { name } });
    const categories = await prisma.category.findMany({ orderBy: { createdAt: "asc" } });
    return NextResponse.json({ categories: categories.map((c) => c.name) }, { status: 201 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Could not add category" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const name = (searchParams.get("name") || "").trim();
  if (!name) return NextResponse.json({ error: "Missing category name" }, { status: 400 });

  await prisma.category.deleteMany({ where: { name } });
  const categories = await prisma.category.findMany({ orderBy: { createdAt: "asc" } });
  return NextResponse.json({ categories: categories.map((c) => c.name) });
}
