import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

const EXACT_DB = [
  { keys: ["moto g85", "g85", "motorola"], title: "Moto G85 5G", url: "https://fdn2.gsmarena.com/vv/bigpic/motorola-moto-g85.jpg", white: true },
  { keys: ["iphone 16", "iphone", "apple iphone"], title: "iPhone 16 Pro", url: "https://upload.wikimedia.org/wikipedia/commons/2/2f/IPhone_16_Pro_-_black.jpg", white: false },
  { keys: ["bose", "quietcomfort", "earbuds"], title: "Bose QC Ultra", url: "https://www.boseindia.com/cdn/shop/files/SF_QCUEB_black_gallery_1_816x612_x2_43bfe95e-7681-4203-81b5-335694519a63.png?v=1746359549", white: true },
  { keys: ["airpods max", "airpods"], title: "AirPods Max", url: "https://upload.wikimedia.org/wikipedia/commons/a/a5/Apple_AirPods_Max_7.jpg", white: false },
  { keys: ["sony", "xm5", "wh-1000xm5"], title: "Sony WH-1000XM5", url: "https://images.unsplash.com/photo-1662948261149-3f0a0ab0181b?fm=jpg&q=80&w=900&auto=format&fit=crop", white: false },
  { keys: ["smeg coffee", "bcc02", "coffee"], title: "SMEG BCC02", url: "https://assets.4flow.cloud/BCC02BLMEU.jpg", white: true },
  { keys: ["smeg kettle", "klf03", "kettle"], title: "SMEG KLF03", url: "https://m.media-amazon.com/images/I/51xVSua0E1S.jpg", white: true },
  { keys: ["asian paints", "paint", "pink box"], title: "Asian Paints", url: "https://banner2.cleanpng.com/20190422/ho/kisspng-asian-paints-primer-putty-goel-paints-asian-paints-interior-wall-primer-coverage-image-1713897030344.webp", white: true }
];

export async function GET(req: Request) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();
  if (!q) return NextResponse.json({ results: [] });

  const ql = q.toLowerCase();
  const tokens = ql.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
  const results: Array<{ title: string; url: string; white: boolean }> = [];

  for (const item of EXACT_DB) {
    if (item.keys.some((k) => ql.includes(k) || k.includes(ql))) {
      results.push({ title: item.title, url: item.url, white: item.white });
    }
  }

  try {
    const wpUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=6&prop=pageimages&pithumbsize=500&format=json`;
    const res = await fetch(wpUrl, { next: { revalidate: 300 } });
    if (res.ok) {
      const data = await res.json();
      const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
      for (const pg of pages as Array<{ title: string; thumbnail?: { source: string } }>) {
        if (!pg.thumbnail?.source) continue;
        const tl = pg.title.toLowerCase();
        if (tokens.some((t) => tl.includes(t))) {
          results.push({ title: pg.title, url: pg.thumbnail.source, white: false });
        }
      }
    }
  } catch {
    // fallback to exact DB results only
  }

  const seen = new Set<string>();
  const deduped = results.filter((r) => {
    if (seen.has(r.url)) return false;
    seen.add(r.url);
    return true;
  });

  return NextResponse.json({ results: deduped });
}
