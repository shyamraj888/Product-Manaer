import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

const EXACT_DB = [
  { keys: ["moto", "g85", "motorola", "phone", "mobile", "5g", "smartphone"], title: "Moto G85 5G", url: "https://fdn2.gsmarena.com/vv/bigpic/motorola-moto-g85.jpg", white: true },
  { keys: ["iphone", "16", "apple", "phone", "mobile", "smartphone", "pro"], title: "iPhone 16 Pro", url: "https://upload.wikimedia.org/wikipedia/commons/2/2f/IPhone_16_Pro_-_black.jpg", white: false },
  { keys: ["bose", "quietcomfort", "earbuds", "tws", "audio", "wireless"], title: "Bose QC Ultra", url: "https://www.boseindia.com/cdn/shop/files/SF_QCUEB_black_gallery_1_816x612_x2_43bfe95e-7681-4203-81b5-335694519a63.png?v=1746359549", white: true },
  { keys: ["airpods", "max", "apple", "headphones", "audio", "headset"], title: "AirPods Max", url: "https://upload.wikimedia.org/wikipedia/commons/a/a5/Apple_AirPods_Max_7.jpg", white: false },
  { keys: ["sony", "xm5", "wh-1000xm5", "headphones", "audio", "headset", "black"], title: "Sony WH-1000XM5", url: "https://images.unsplash.com/photo-1662948261149-3f0a0ab0181b?fm=jpg&q=80&w=900&auto=format&fit=crop", white: false },
  { keys: ["smeg", "coffee", "bcc02", "espresso", "machine", "kitchen"], title: "SMEG BCC02", url: "https://assets.4flow.cloud/BCC02BLMEU.jpg", white: true },
  { keys: ["smeg", "kettle", "klf03", "boiler", "tea", "kitchen"], title: "SMEG KLF03", url: "https://m.media-amazon.com/images/I/51xVSua0E1S.jpg", white: true },
  { keys: ["asian", "paints", "paint", "bucket", "box", "pink", "wall", "primer"], title: "Asian Paints", url: "https://banner2.cleanpng.com/20190422/ho/kisspng-asian-paints-primer-putty-goel-paints-asian-paints-interior-wall-primer-coverage-image-1713897030344.webp", white: true }
];

const BAD_WORDS = ["flag", "map", "coat of arms", "icon", "diagram", "chart", "stamp", "coin", "signature", "plaque", "building", "street", "logo", "emblem", "locator"];

interface Candidate {
  title: string;
  url: string;
  white: boolean;
  score: number;
}

function scoreTitle(title: string, tokens: string[], qLower: string): number {
  const tl = title.toLowerCase();
  if (BAD_WORDS.some((w) => tl.includes(w))) return -1;
  let score = 0;
  if (tl.includes(qLower)) score += 60;
  for (const t of tokens) {
    if (tl.includes(t)) score += 20;
    else if (t.length >= 4 && tl.includes(t.slice(0, t.length - 1))) score += 10;
  }
  return score;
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

  // 1. Exact/similar local curated database
  for (const item of EXACT_DB) {
    let score = 0;
    for (const t of tokens) {
      if (item.keys.some((k) => k === t)) score += 35;
      else if (item.keys.some((k) => k.includes(t) || t.includes(k))) score += 20;
      else if (item.title.toLowerCase().includes(t)) score += 18;
    }
    if (score > 0) {
      candidates.push({ title: item.title, url: item.url, white: item.white, score: score + 40 });
    }
  }

  // 2. Parallel Wikipedia Page Images + Wikimedia Commons search (up to 10 each)
  const wikiFetch = (async () => {
    try {
      const wpUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=10&prop=pageimages&pithumbsize=500&format=json`;
      const res = await fetch(wpUrl, { headers: { "User-Agent": "ProtechInventory/1.0" }, next: { revalidate: 300 } });
      if (!res.ok) return;
      const data = await res.json();
      const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
      for (const pg of pages as Array<{ title: string; thumbnail?: { source: string } }>) {
        if (!pg.thumbnail?.source) continue;
        const s = scoreTitle(pg.title, tokens, qLower);
        if (s < 0) continue;
        candidates.push({ title: pg.title, url: pg.thumbnail.source, white: false, score: s + 12 });
      }
    } catch {
      // ignore network error
    }
  })();

  const commonsFetch = (async () => {
    try {
      const cmUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=12&prop=imageinfo&iiprop=url|mime&iiurlwidth=480&format=json`;
      const res = await fetch(cmUrl, { headers: { "User-Agent": "ProtechInventory/1.0" }, next: { revalidate: 300 } });
      if (!res.ok) return;
      const data = await res.json();
      const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
      for (const pg of pages as Array<{ title: string; imageinfo?: Array<{ thumburl?: string; url?: string; mime?: string }> }>) {
        const info = pg.imageinfo?.[0];
        if (!info || !info.mime || !info.mime.startsWith("image/") || info.mime.includes("svg") || info.mime.includes("tiff")) continue;
        const cleanTitle = pg.title.replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "");
        const s = scoreTitle(cleanTitle, tokens, qLower);
        if (s < 0) continue;
        const url = info.thumburl || info.url;
        if (!url) continue;
        candidates.push({ title: cleanTitle.slice(0, 42), url, white: info.mime.includes("png"), score: s + 6 });
      }
    } catch {
      // ignore network error
    }
  })();

  await Promise.all([wikiFetch, commonsFetch]);

  // 3. Deduplicate, sort by similarity, and always return up to 6 closest options
  const seen = new Set<string>();
  const sorted = candidates
    .sort((a, b) => b.score - a.score)
    .filter((c) => {
      if (seen.has(c.url)) return false;
      seen.add(c.url);
      return true;
    });

  // If fewer than 6 results came back for a very niche query, try first keyword fallback
  if (sorted.length < 4 && tokens.length > 1) {
    try {
      const fbUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(tokens[0])}&gsrlimit=8&prop=imageinfo&iiprop=url|mime&iiurlwidth=480&format=json`;
      const res = await fetch(fbUrl, { headers: { "User-Agent": "ProtechInventory/1.0" }, next: { revalidate: 300 } });
      if (res.ok) {
        const data = await res.json();
        const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
        for (const pg of pages as Array<{ title: string; imageinfo?: Array<{ thumburl?: string; url?: string; mime?: string }> }>) {
          const info = pg.imageinfo?.[0];
          if (!info || !info.mime || !info.mime.startsWith("image/") || info.mime.includes("svg")) continue;
          const url = info.thumburl || info.url;
          if (!url || seen.has(url)) continue;
          const cleanTitle = pg.title.replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "");
          if (BAD_WORDS.some((w) => cleanTitle.toLowerCase().includes(w))) continue;
          seen.add(url);
          sorted.push({ title: cleanTitle.slice(0, 42), url, white: info.mime.includes("png"), score: 1 });
        }
      }
    } catch {
      // ignore
    }
  }

  return NextResponse.json({
    results: sorted.slice(0, 6).map(({ title, url, white }) => ({ title, url, white }))
  });
}
