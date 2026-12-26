import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

const EXACT_DB = [
  { keys: ["moto g85", "g85", "motorola g85", "moto g85 5g"], title: "Moto G85 5G", url: "https://fdn2.gsmarena.com/vv/bigpic/motorola-moto-g85.jpg", white: true },
  { keys: ["iphone 16 pro", "iphone 16", "iphone"], title: "iPhone 16 Pro", url: "https://upload.wikimedia.org/wikipedia/commons/2/2f/IPhone_16_Pro_-_black.jpg", white: false },
  { keys: ["bose quietcomfort ultra", "quietcomfort ultra", "bose qc ultra", "bose earbuds"], title: "Bose QC Ultra", url: "https://www.boseindia.com/cdn/shop/files/SF_QCUEB_black_gallery_1_816x612_x2_43bfe95e-7681-4203-81b5-335694519a63.png?v=1746359549", white: true },
  { keys: ["airpods max", "apple airpods max"], title: "AirPods Max", url: "https://upload.wikimedia.org/wikipedia/commons/a/a5/Apple_AirPods_Max_7.jpg", white: false },
  { keys: ["sony wh-1000xm5", "wh-1000xm5", "xm5", "sony xm5"], title: "Sony WH-1000XM5", url: "https://images.unsplash.com/photo-1662948261149-3f0a0ab0181b?fm=jpg&q=80&w=900&auto=format&fit=crop", white: false },
  { keys: ["smeg bcc02", "bcc02", "smeg coffee"], title: "SMEG BCC02", url: "https://assets.4flow.cloud/BCC02BLMEU.jpg", white: true },
  { keys: ["smeg klf03", "klf03", "smeg kettle"], title: "SMEG KLF03", url: "https://m.media-amazon.com/images/I/51xVSua0E1S.jpg", white: true },
  { keys: ["asian paints", "asian paint"], title: "Asian Paints", url: "https://banner2.cleanpng.com/20190422/ho/kisspng-asian-paints-primer-putty-goel-paints-asian-paints-interior-wall-primer-coverage-image-1713897030344.webp", white: true }
];

const BAD_WORDS = [
  "flag", "map", "coat of arms", "icon", "diagram", "chart", "stamp", "coin",
  "signature", "plaque", "building", "street", "logo", "emblem", "locator",
  "river", "mountain", "airport", "portrait", "painting", "grave", "statue",
  "poster", "screenshot", "wikipedia", "wikimedia", "banner", "template"
];

interface Candidate {
  title: string;
  url: string;
  white: boolean;
  score: number;
}

export async function GET(req: Request) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();
  if (!q) return NextResponse.json({ results: [] });

  const qLower = q.toLowerCase();
  const tokens = qLower.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
  const candidates: Candidate[] = [];

  // 1. Optional real Google Image Search via Serper.dev (set SERPER_API_KEY in Vercel env for exact Google results!)
  if (process.env.SERPER_API_KEY) {
    try {
      const res = await fetch("https://google.serper.dev/images", {
        method: "POST",
        headers: {
          "X-API-KEY": process.env.SERPER_API_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ q: `${q} product`, num: 6 })
      });
      if (res.ok) {
        const data = await res.json();
        const imgs = (data.images || []) as Array<{ title?: string; imageUrl?: string; thumbnailUrl?: string }>;
        return NextResponse.json({
          source: "google",
          results: imgs
            .filter((im) => im.imageUrl || im.thumbnailUrl)
            .slice(0, 6)
            .map((im) => ({
              title: (im.title || q).slice(0, 42),
              url: im.imageUrl || im.thumbnailUrl || "",
              white: true
            }))
        });
      }
    } catch {
      // fall through to strict local/wiki search
    }
  }

  // 2. Strict local exact product DB match
  for (const item of EXACT_DB) {
    const exactHit = item.keys.some((k) => qLower === k || qLower.includes(k) || k.includes(qLower));
    const titleLower = item.title.toLowerCase();
    const matchedTokens = tokens.filter((t) => titleLower.includes(t) || item.keys.some((k) => k.includes(t)));
    if (exactHit || (tokens.length > 0 && matchedTokens.length >= Math.max(1, Math.ceil(tokens.length * 0.6)))) {
      candidates.push({
        title: item.title,
        url: item.url,
        white: item.white,
        score: exactHit ? 100 : 60 + matchedTokens.length * 10
      });
    }
  }

  // 3. Strict Wikipedia Page Images (only keeps pages matching >= 60% of tokens!)
  const minMatch = tokens.length <= 2 ? tokens.length : Math.ceil(tokens.length * 0.6);
  try {
    const wpUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=8&prop=pageimages&pithumbsize=500&format=json`;
    const res = await fetch(wpUrl, { headers: { "User-Agent": "ProtechInventory/1.0" }, next: { revalidate: 300 } });
    if (res.ok) {
      const data = await res.json();
      const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
      for (const pg of pages as Array<{ title: string; thumbnail?: { source: string } }>) {
        if (!pg.thumbnail?.source) continue;
        const tl = pg.title.toLowerCase();
        if (BAD_WORDS.some((w) => tl.includes(w))) continue;
        const overlap = tokens.filter((t) => tl.includes(t)).length;
        if (overlap >= minMatch && overlap > 0) {
          candidates.push({ title: pg.title, url: pg.thumbnail.source, white: false, score: 40 + overlap * 15 });
        }
      }
    }
  } catch {
    // ignore
  }

  // 4. Strict Wikimedia Commons match (requires >= 60% token match, zero random fallbacks!)
  try {
    const cmUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=12&prop=imageinfo&iiprop=url|mime&iiurlwidth=480&format=json`;
    const res = await fetch(cmUrl, { headers: { "User-Agent": "ProtechInventory/1.0" }, next: { revalidate: 300 } });
    if (res.ok) {
      const data = await res.json();
      const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
      for (const pg of pages as Array<{ title: string; imageinfo?: Array<{ thumburl?: string; url?: string; mime?: string }> }>) {
        const info = pg.imageinfo?.[0];
        if (!info || !info.mime || !info.mime.startsWith("image/") || info.mime.includes("svg") || info.mime.includes("tiff")) continue;
        const cleanTitle = pg.title.replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "");
        const tl = cleanTitle.toLowerCase();
        if (BAD_WORDS.some((w) => tl.includes(w))) continue;
        const overlap = tokens.filter((t) => tl.includes(t)).length;
        if (overlap < minMatch || overlap === 0) continue;
        const url = info.thumburl || info.url;
        if (!url) continue;
        candidates.push({ title: cleanTitle.slice(0, 42), url, white: info.mime.includes("png"), score: 30 + overlap * 12 });
      }
    }
  } catch {
    // ignore
  }

  const seen = new Set<string>();
  const strictResults = candidates
    .sort((a, b) => b.score - a.score)
    .filter((c) => {
      if (seen.has(c.url)) return false;
      seen.add(c.url);
      return true;
    })
    .slice(0, 6)
    .map(({ title, url, white }) => ({ title, url, white }));

  return NextResponse.json({ results: strictResults });
}
