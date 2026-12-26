"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ProductModal from "./ProductModal";
import type { HistoryItem, ProductItem, SessionUser } from "./types";

interface Props {
  user: SessionUser;
  initialProducts: ProductItem[];
  initialLogs: HistoryItem[];
}

const STOP_WORDS = new Set(["a", "an", "the", "of", "for", "in", "on", "to", "with", "and", "or", "color", "colour"]);
const ALL_STATUSES = ["In Stock", "Low Stock", "Out of Stock"];
const HUBS = ["Unit A · North", "Unit B · Central", "Unit C · East"];

function getStatus(p: ProductItem) {
  if (p.stock <= 0) return "Out of Stock";
  if (p.stock < p.minStock) return "Low Stock";
  return "In Stock";
}

function lev(a: string, b: string) {
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const m: number[][] = [];
  for (let i = 0; i <= b.length; i++) m[i] = [i];
  for (let j = 0; j <= a.length; j++) m[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      m[i][j] = b[i - 1] === a[j - 1] ? m[i - 1][j - 1] : Math.min(m[i - 1][j - 1] + 1, m[i][j - 1] + 1, m[i - 1][j] + 1);
    }
  }
  return m[b.length][a.length];
}

function scoreProduct(p: ProductItem, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const hay = `${p.name} ${p.brand} ${p.sku} ${p.category} ${p.unit} ${p.supplier} ${p.tags}`.toLowerCase();
  const words = hay.split(/[^a-z0-9]+/).filter(Boolean);
  const raw = q.split(/[^a-z0-9]+/).filter(Boolean);
  const toks = raw.filter((t) => !STOP_WORDS.has(t));
  const use = toks.length ? toks : raw;
  let score = 0;
  let hits = 0;
  if (hay.includes(q)) score += 100;
  if (p.name.toLowerCase().includes(q)) score += 80;
  for (const tok of use) {
    if (hay.includes(tok)) {
      score += 30;
      if (p.name.toLowerCase().includes(tok)) score += 20;
      if (p.brand.toLowerCase().includes(tok)) score += 15;
      hits++;
    } else if (tok.length >= 3 && words.some((w) => Math.abs(w.length - tok.length) <= 2 && lev(tok, w) <= (tok.length <= 4 ? 1 : 2))) {
      score += 14;
      hits++;
    }
  }
  if (hits === use.length && use.length > 0) score += 25;
  return score;
}

function Barcode({ sku }: { sku: string }) {
  let x = 8;
  const rects: Array<{ x: number; w: number }> = [];
  const seed = sku.split("").reduce((a, c) => a + c.charCodeAt(0) * 13, 7);
  for (let i = 0; i < 32; i++) {
    const w = (seed + i * 7) % 3 === 0 ? 3.5 : (seed + i * 3) % 2 === 0 ? 2 : 1.2;
    if (i % 2 === 0) rects.push({ x, w });
    x += w + ((i + seed) % 3) + 1.2;
  }
  return (
    <svg viewBox={`0 0 ${Math.ceil(x + 8)} 60`} className="w-full max-w-[210px] h-12 bg-white rounded-lg p-1">
      {rects.map((r, i) => (
        <rect key={i} x={r.x} y={6} width={r.w} height={36} fill="#080808" />
      ))}
      <text x={(x + 8) / 2} y={54} fontSize="10" textAnchor="middle" fill="#080808" letterSpacing="3">
        {sku}
      </text>
    </svg>
  );
}

export default function DashboardClient({ user, initialProducts, initialLogs }: Props) {
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);

  const [products, setProducts] = useState<ProductItem[]>(initialProducts);
  const [logs, setLogs] = useState<HistoryItem[]>(initialLogs);
  const [view, setView] = useState<"catalog" | "detail" | "history" | "analytics">("catalog");
  const [detailId, setDetailId] = useState<string | null>(null);

  // Filters
  const [category, setCategory] = useState("ALL");
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [hubFilter, setHubFilter] = useState("ALL");
  const [priceMax, setPriceMax] = useState(() => Math.max(150000, ...initialProducts.map((p) => Math.ceil(p.price / 5000) * 5000)));
  const [brandQuery, setBrandQuery] = useState("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [savedOnly, setSavedOnly] = useState(false);

  // Accordions
  const [openAcc, setOpenAcc] = useState({ price: true, brand: true, status: true });

  // Bulk & modals
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkIds, setBulkIds] = useState<string[]>([]);
  const [adminOpen, setAdminOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  // History
  const [historyFilter, setHistoryFilter] = useState("ALL");
  const [historyQuery, setHistoryQuery] = useState("");

  // Add/Edit modal & toast
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductItem | null>(null);
  const [toast, setToast] = useState("");

  const maxAllowedPrice = useMemo(
    () => Math.max(150000, ...products.map((p) => Math.ceil(p.price / 5000) * 5000)),
    [products]
  );

  const allBrands = useMemo(() => {
    const q = brandQuery.trim().toLowerCase();
    return Array.from(new Set(products.map((p) => p.brand)))
      .sort()
      .filter((b) => b.toLowerCase().includes(q));
  }, [products, brandQuery]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 2200);
  }

  async function refreshHistory() {
    const res = await fetch("/api/history");
    if (res.ok) {
      const data = await res.json();
      setLogs(data.logs || []);
    }
  }

  /* Zero-reload surgical stock adjustment backed by MongoDB Atlas */
  async function adjustStock(id: string, delta: number) {
    const res = await fetch(`/api/products/${id}/stock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ delta })
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.product) {
      setProducts((prev) => prev.map((p) => (p.id === id ? data.product : p)));
    }
    if (data.log) {
      setLogs((prev) => [data.log, ...prev]);
    }
    if (data.unchanged) {
      notify(`${data.product.sku} at 0`);
    } else {
      notify(`${data.product.sku}: ${data.product.stock} pc`);
    }
  }

  async function toggleWatch(p: ProductItem) {
    const next = !p.watched;
    setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, watched: next } : x)));
    await fetch(`/api/products/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ watched: next })
    });
  }

  async function deleteProduct(p: ProductItem) {
    const res = await fetch(`/api/products/${p.id}`, { method: "DELETE" });
    if (!res.ok) return;
    setProducts((prev) => prev.filter((x) => x.id !== p.id));
    setDeleteConfirm(null);
    setView("catalog");
    refreshHistory();
    notify(`Removed ${p.sku}`);
  }

  async function transferHub(p: ProductItem) {
    const nextHub = HUBS[(HUBS.indexOf(p.unit) + 1) % HUBS.length];
    const res = await fetch(`/api/products/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ unit: nextHub })
    });
    if (!res.ok) return;
    const data = await res.json();
    setProducts((prev) => prev.map((x) => (x.id === p.id ? data.product : x)));
    refreshHistory();
    notify(`→ ${nextHub}`);
  }

  async function bulkRestock() {
    await Promise.all(bulkIds.map((id) => adjustStock(id, 10)));
    setBulkIds([]);
    setBulkMode(false);
    notify("Restocked +10");
  }

  async function restockAllLow() {
    const lowItems = products.filter((p) => getStatus(p) !== "In Stock");
    await Promise.all(lowItems.map((p) => adjustStock(p.id, 20)));
    setAdminOpen(false);
    notify(`Restocked ${lowItems.length}`);
  }

  function exportCSV() {
    const rows = [["SKU", "Brand", "Name", "Category", "Hub", "Supplier", "Price_INR", "Stock", "Min", "Status"]];
    filtered.forEach((p) => rows.push([p.sku, p.brand, p.name, p.category, p.unit, p.supplier, String(p.price), String(p.stock), String(p.minStock), getStatus(p)]));
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    a.download = "protech-inventory.csv";
    a.click();
    notify(`CSV · ${filtered.length}`);
  }

  function exportJSON() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ products, logs }, null, 2)], { type: "application/json" }));
    a.download = "protech-backup.json";
    a.click();
    setAdminOpen(false);
    notify("Backup saved");
  }

  function resetFilters() {
    setCategory("ALL");
    setSelectedBrands([]);
    setSelectedStatuses([]);
    setHubFilter("ALL");
    setPriceMax(maxAllowedPrice);
    setBrandQuery("");
    setSearch("");
    setSavedOnly(false);
    notify("Reset");
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const filtered = useMemo(() => {
    const q = search.trim();
    const scored = products
      .filter((p) => {
        if (category !== "ALL" && p.category !== category) return false;
        if (selectedBrands.length > 0 && !selectedBrands.includes(p.brand)) return false;
        if (selectedStatuses.length > 0 && !selectedStatuses.includes(getStatus(p))) return false;
        if (hubFilter !== "ALL" && p.unit !== hubFilter) return false;
        if (savedOnly && !p.watched) return false;
        if (p.price > priceMax) return false;
        return true;
      })
      .map((p) => ({ p, score: scoreProduct(p, q) }))
      .filter((x) => x.score > 0);

    if (q) {
      scored.sort((a, b) => b.score - a.score);
    } else if (sortBy === "price_desc") {
      scored.sort((a, b) => b.p.price - a.p.price);
    } else if (sortBy === "price_asc") {
      scored.sort((a, b) => a.p.price - b.p.price);
    } else if (sortBy === "stock_asc") {
      scored.sort((a, b) => a.p.stock - b.p.stock);
    } else if (sortBy === "stock_desc") {
      scored.sort((a, b) => b.p.stock - a.p.stock);
    } else if (sortBy === "rating") {
      scored.sort((a, b) => b.p.rating - a.p.rating);
    }
    return scored.map((x) => x.p);
  }, [products, category, selectedBrands, selectedStatuses, hubFilter, savedOnly, priceMax, search, sortBy]);

  const filteredLogs = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return logs.filter((l) => {
      if (historyFilter !== "ALL" && l.type !== historyFilter) return false;
      if (q && !`${l.sku} ${l.name} ${l.type}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [logs, historyFilter, historyQuery]);

  const totalValue = filtered.reduce((s, p) => s + p.price * p.stock, 0);
  const lowCount = products.filter((p) => getStatus(p) !== "In Stock").length;
  const savedCount = products.filter((p) => p.watched).length;
  const activeDetail = products.find((p) => p.id === detailId) || null;
  const healthyPct = products.length ? Math.round((products.filter((p) => getStatus(p) === "In Stock").length / products.length) * 100) : 0;

  return (
    <div className="min-h-screen">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/10" style={{ background: "rgba(20,22,27,0.84)", backdropFilter: "blur(16px)" }}>
        <div className="max-w-[1440px] mx-auto px-5 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-5 lg:gap-7">
            <button onClick={() => { resetFilters(); setView("catalog"); }} className="wordmark text-xl uppercase text-white">
              Protech
            </button>

            <button
              onClick={() => setView("catalog")}
              className={`h-9 px-4 rounded-full text-xs uppercase tracking-widest flex items-center gap-2 transition ${view === "catalog" || view === "detail" ? "bg-[#252933] text-[#dfe31d] border border-[#dfe31d]/45" : "glass text-white"}`}
            >
              Catalog
            </button>

            <nav className="hidden md:flex items-center gap-6 text-xs uppercase tracking-widest">
              <button onClick={() => { setSelectedStatuses([]); setView("catalog"); }} className={view === "catalog" && selectedStatuses.length === 0 ? "text-[#dfe31d]" : "text-[#b4bcc8] hover:text-white"}>Inventory</button>
              <button onClick={() => { setSelectedStatuses(["Low Stock", "Out of Stock"]); setView("catalog"); }} className={view === "catalog" && selectedStatuses.length > 0 ? "text-[#dfe31d]" : "text-[#b4bcc8] hover:text-white"}>Low ({lowCount})</button>
              <button onClick={() => setView("analytics")} className={view === "analytics" ? "text-[#dfe31d]" : "text-[#b4bcc8] hover:text-white"}>Analytics</button>
              <button onClick={() => { setHistoryFilter("ALL"); setHistoryQuery(""); refreshHistory(); setView("history"); }} className={view === "history" ? "text-[#dfe31d]" : "text-[#b4bcc8] hover:text-white"}>History</button>
            </nav>
          </div>

          <div className="flex items-center gap-2 text-xs uppercase">
            <button onClick={() => { setView("catalog"); setTimeout(() => searchRef.current?.focus(), 40); }} className="w-9 h-9 rounded-full glass hover:border-[#dfe31d]/50 text-white" title="Search">⌕</button>
            <button onClick={() => { setBulkMode((v) => !v); setBulkIds([]); }} className={`hidden sm:inline-flex items-center h-9 px-3 rounded-full border transition ${bulkMode ? "bg-[#252933] border-[#dfe31d]/55 text-[#dfe31d]" : "glass text-white"}`}>Select</button>
            <button onClick={exportCSV} className="hidden sm:inline-flex items-center h-9 px-3 rounded-full glass hover:border-[#dfe31d]/50 text-white">↓ CSV</button>
            <button onClick={() => { setSavedOnly((v) => !v); setView("catalog"); }} className={`h-9 px-3 rounded-full border transition ${savedOnly ? "bg-[#252933] border-[#dfe31d]/55 text-[#dfe31d]" : "glass text-white"}`}>♥ {savedCount}</button>
            <button onClick={() => setAdminOpen(true)} className="h-9 px-3 rounded-full glass hover:border-[#dfe31d]/50 text-white">Admin</button>
            <button onClick={handleLogout} className="hidden sm:inline-flex items-center h-9 px-3 rounded-full glass text-[#b4bcc8] hover:text-white">{user.name} · Out</button>
          </div>
        </div>
      </header>

      {/* CATALOG WITH FULL LEFT FILTER SIDEBAR */}
      {view === "catalog" && (
        <main className="max-w-[1440px] mx-auto px-5 lg:px-8 py-8 view-enter">
          <div className="flex flex-col lg:flex-row gap-8">
            {/* LEFT SIDEBAR */}
            <aside className="w-full lg:w-[245px] shrink-0 space-y-5">
              <div>
                <div className="flex items-end gap-3">
                  <h1 className="title-reveal text-5xl uppercase leading-none">Inventory</h1>
                  <span className="outline-num text-3xl leading-none">{String(filtered.length).padStart(2, "0")}</span>
                </div>
                <div className="text-xs uppercase text-[#8b8b94] mt-2">Home · Inventory</div>
              </div>

              <button onClick={resetFilters} className="text-xs uppercase text-white/85 hover:text-[#dfe31d] transition flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-white/10 inline-flex items-center justify-center">×</span>
                Reset filters
              </button>

              {/* Active Chips */}
              {(selectedBrands.length > 0 || selectedStatuses.length > 0 || hubFilter !== "ALL" || savedOnly) && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedBrands.map((b) => (
                    <button key={b} onClick={() => setSelectedBrands((prev) => prev.filter((x) => x !== b))} className="h-7 px-3 rounded-full glass border-[#dfe31d]/40 text-[11px] uppercase text-white hover:text-[#dfe31d]">{b} ×</button>
                  ))}
                  {selectedStatuses.map((s) => (
                    <button key={s} onClick={() => setSelectedStatuses((prev) => prev.filter((x) => x !== s))} className="h-7 px-3 rounded-full glass border-[#dfe31d]/40 text-[11px] uppercase text-white hover:text-[#dfe31d]">{s} ×</button>
                  ))}
                  {hubFilter !== "ALL" && (
                    <button onClick={() => setHubFilter("ALL")} className="h-7 px-3 rounded-full glass border-[#dfe31d]/40 text-[11px] uppercase text-white hover:text-[#dfe31d]">{hubFilter} ×</button>
                  )}
                  {savedOnly && (
                    <button onClick={() => setSavedOnly(false)} className="h-7 px-3 rounded-full glass border-[#dfe31d]/40 text-[11px] uppercase text-[#dfe31d]">Saved ×</button>
                  )}
                </div>
              )}

              {/* Price Slider */}
              <div className="border-t border-white/10 pt-4">
                <button onClick={() => setOpenAcc((a) => ({ ...a, price: !a.price }))} className="w-full flex justify-between items-center text-lg uppercase text-white">
                  <span>Price</span>
                  <span className="text-xs text-[#98a0ae]">{openAcc.price ? "−" : "+"}</span>
                </button>
                {openAcc.price && (
                  <div className="pt-3 space-y-2">
                    <div className="flex justify-between text-xs uppercase text-[#98a0ae]">
                      <span>Max</span>
                      <span className="text-[#dfe31d]">₹{priceMax.toLocaleString("en-IN")}</span>
                    </div>
                    <input type="range" min={1000} max={maxAllowedPrice} step={1000} value={priceMax} onChange={(e) => setPriceMax(Number(e.target.value))} className="w-full accent-[#dfe31d]" />
                  </div>
                )}
              </div>

              {/* Brand Filter */}
              <div className="border-t border-white/10 pt-4">
                <button onClick={() => setOpenAcc((a) => ({ ...a, brand: !a.brand }))} className="w-full flex justify-between items-center text-lg uppercase text-white">
                  <span>Brand</span>
                  <span className="text-xs text-[#98a0ae]">{openAcc.brand ? "−" : "+"}</span>
                </button>
                {openAcc.brand && (
                  <div className="pt-3 space-y-2.5">
                    <input value={brandQuery} onChange={(e) => setBrandQuery(e.target.value)} aria-label="Search brands" className="w-full h-8 px-3 rounded-full bg-black/30 border border-white/10 text-xs text-white outline-none focus:border-[#dfe31d]/60" />
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {allBrands.map((b) => {
                        const checked = selectedBrands.includes(b);
                        return (
                          <label key={b} className="flex items-center gap-2.5 text-xs uppercase text-white/90 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => setSelectedBrands((prev) => (checked ? prev.filter((x) => x !== b) : [...prev, b]))}
                              className="accent-[#dfe31d] w-4 h-4 rounded"
                            />
                            <span>{b}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Stock Status */}
              <div className="border-t border-white/10 pt-4">
                <button onClick={() => setOpenAcc((a) => ({ ...a, status: !a.status }))} className="w-full flex justify-between items-center text-lg uppercase text-white">
                  <span>Status</span>
                  <span className="text-xs text-[#98a0ae]">{openAcc.status ? "−" : "+"}</span>
                </button>
                {openAcc.status && (
                  <div className="pt-3 space-y-2">
                    {ALL_STATUSES.map((st) => {
                      const checked = selectedStatuses.includes(st);
                      return (
                        <label key={st} className="flex items-center gap-2.5 text-xs uppercase text-white/90 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => setSelectedStatuses((prev) => (checked ? prev.filter((x) => x !== st) : [...prev, st]))}
                            className="accent-[#dfe31d] w-4 h-4 rounded"
                          />
                          <span>{st}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Hub Filter */}
              <div className="border-t border-white/10 pt-4">
                <div className="text-xs uppercase text-[#98a0ae] mb-2">Hub</div>
                <select value={hubFilter} onChange={(e) => setHubFilter(e.target.value)} className="w-full h-9 px-3 rounded-full glass text-xs uppercase text-white outline-none">
                  <option value="ALL">All Hubs</option>
                  {HUBS.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </div>
            </aside>

            {/* RIGHT GRID */}
            <section className="flex-1 min-w-0 space-y-5">
              {/* Tabs + Search + Sort */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                <div className="flex items-center gap-5 overflow-x-auto">
                  {["ALL", "Smartphones", "Audio", "Kitchen", "Paints"].map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setCategory(cat)}
                      className={`text-xs uppercase tracking-widest pb-1.5 border-b-2 transition whitespace-nowrap ${category === cat ? "text-[#dfe31d] border-[#dfe31d]" : "text-[#98a0ae] border-transparent hover:text-white"}`}
                    >
                      {cat === "ALL" ? "All items" : cat}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    ref={searchRef}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label="Search"
                    className="h-9 w-44 sm:w-56 px-3.5 rounded-full glass text-xs text-white outline-none focus:border-[#dfe31d]/60"
                  />
                  <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="h-9 px-3 rounded-full glass text-xs uppercase text-white outline-none">
                    <option value="newest">Newest</option>
                    <option value="rating">Top rated</option>
                    <option value="price_desc">Price ↓</option>
                    <option value="price_asc">Price ↑</option>
                    <option value="stock_asc">Stock ↑</option>
                    <option value="stock_desc">Stock ↓</option>
                  </select>
                </div>
              </div>

              {/* Bulk Bar */}
              {bulkMode && bulkIds.length > 0 && (
                <div className="px-4 py-2.5 rounded-xl bg-[#252933] border border-[#dfe31d]/45 flex items-center justify-between text-xs uppercase">
                  <span className="text-[#dfe31d]">{bulkIds.length} selected</span>
                  <div className="flex gap-2">
                    <button onClick={bulkRestock} className="px-3 py-1 rounded-full bg-[#dfe31d] text-[#080808]">+10 Restock</button>
                    <button onClick={() => { setBulkMode(false); setBulkIds([]); }} className="px-2 py-1 text-white/80">Cancel</button>
                  </div>
                </div>
              )}

              {/* Telemetry Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="glass rounded-xl px-4 py-3 flex justify-between items-center">
                  <span className="text-xs uppercase text-[#98a0ae]">Units</span>
                  <span className="text-2xl text-white">{filtered.length}</span>
                </div>
                <div className="glass rounded-xl px-4 py-3 flex justify-between items-center">
                  <span className="text-xs uppercase text-[#98a0ae]">Value</span>
                  <span className="text-2xl text-white">₹{Math.round(totalValue).toLocaleString("en-IN")}</span>
                </div>
                <div className="glass rounded-xl px-4 py-3 flex justify-between items-center">
                  <span className="text-xs uppercase text-[#98a0ae]">Low</span>
                  <span className="text-2xl text-[#dfe31d]">{lowCount}</span>
                </div>
                <button onClick={() => { setEditing(null); setModalOpen(true); }} className="glass rounded-xl hover:border-[#dfe31d]/60 text-white hover:text-[#dfe31d] px-4 py-3 text-sm uppercase tracking-widest transition">
                  + Add Unit
                </button>
              </div>

              {/* Cards */}
              {filtered.length === 0 ? (
                <div className="glass rounded-2xl py-16 text-center space-y-3">
                  <div className="text-lg uppercase text-white">No matches</div>
                  <button onClick={resetFilters} className="px-4 py-2 rounded-full bg-[#252933] border border-[#dfe31d]/50 text-xs uppercase text-[#dfe31d]">Reset</button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                  {filtered.map((p) => {
                    const st = getStatus(p);
                    const pct = Math.min(100, Math.round((p.stock / Math.max(p.minStock * 3, 1)) * 100));
                    const isPicked = bulkIds.includes(p.id);
                    return (
                      <article
                        key={p.id}
                        className={`pt-card glass rounded-2xl p-3.5 flex flex-col gap-3 cursor-pointer ${isPicked ? "ring-2 ring-[#dfe31d]" : ""}`}
                        onClick={() => {
                          if (bulkMode) {
                            setBulkIds((prev) => (isPicked ? prev.filter((x) => x !== p.id) : [...prev, p.id]));
                            return;
                          }
                          setDetailId(p.id);
                          setDeleteConfirm(null);
                          setView("detail");
                        }}
                      >
                        <div className={`relative aspect-[1/0.94] rounded-xl overflow-hidden flex items-center justify-center ${p.whiteStage ? "img-stage-white" : "bg-black/25"}`}>
                          <span className={`absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[11px] uppercase backdrop-blur-md ${st === "Out of Stock" ? "bg-white/90 text-[#111]" : st === "Low Stock" ? "bg-[#17191f]/85 text-[#dfe31d] border border-[#dfe31d]/40" : "bg-[#17191f]/80 text-white border border-white/15"}`}>
                            {st === "In Stock" ? "OK" : st === "Low Stock" ? `Low · ${p.stock}` : "Out"}
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (bulkMode) {
                                setBulkIds((prev) => (isPicked ? prev.filter((x) => x !== p.id) : [...prev, p.id]));
                              } else {
                                toggleWatch(p);
                              }
                            }}
                            className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-full flex items-center justify-center text-xs ${bulkMode ? (isPicked ? "bg-[#dfe31d] text-[#080808]" : "bg-black/60 text-white border border-white/40") : p.watched ? "bg-[#dfe31d] text-[#080808]" : "bg-[#17191f]/80 text-white"}`}
                          >
                            {bulkMode ? (isPicked ? "✓" : "") : "♥"}
                          </button>
                          {p.img ? <img src={p.img} alt={p.name} className="w-full h-full object-contain transition duration-300 hover:scale-105" /> : <span className="text-xs uppercase text-[#98a0ae]">{p.sku}</span>}
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex justify-between text-[11px] uppercase text-[#98a0ae]">
                            <span>{p.brand} · {p.sku}</span>
                            <span><span className="text-[#dfe31d]">★</span> {p.rating.toFixed(1)}</span>
                          </div>
                          <div className="text-base uppercase text-white truncate">{p.name}</div>
                          <div className="flex items-center justify-between pt-0.5">
                            <span className="text-xl text-white">₹{p.price.toLocaleString("en-IN")}</span>
                            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                              <button onClick={() => adjustStock(p.id, -1)} className="w-7 h-7 rounded-full glass hover:border-[#dfe31d]/60 text-sm">-</button>
                              <span className={`min-w-[36px] text-center text-xs ${p.stock < p.minStock ? "text-[#dfe31d]" : "text-white"}`}>{p.stock}</span>
                              <button onClick={() => adjustStock(p.id, 1)} className="w-7 h-7 rounded-full glass hover:border-[#dfe31d]/60 text-sm">+</button>
                            </div>
                          </div>
                          <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                            <div className="h-full rounded-full transition-all duration-300" style={{ width: `${pct}%`, background: p.stock === 0 ? "#52525b" : "#dfe31d" }} />
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </main>
      )}

      {/* DETAIL WITH BARCODE + TRANSFER + EDIT + DELETE */}
      {view === "detail" && activeDetail && (
        <main className="max-w-6xl mx-auto px-5 py-8 space-y-6 view-enter">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs uppercase">
            <button onClick={() => setView("catalog")} className="text-[#b4bcc8] hover:text-white">← Back</button>
            <div className="flex gap-2">
              <button onClick={() => { setEditing(activeDetail); setModalOpen(true); }} className="h-8 px-4 rounded-full glass text-white">Edit</button>
              <button onClick={() => transferHub(activeDetail)} className="h-8 px-4 rounded-full glass text-[#dfe31d]">Transfer</button>
              {deleteConfirm === activeDetail.id ? (
                <>
                  <button onClick={() => deleteProduct(activeDetail)} className="h-8 px-4 rounded-full bg-[#dfe31d] text-[#080808]">Confirm</button>
                  <button onClick={() => setDeleteConfirm(null)} className="h-8 px-3 rounded-full glass text-white">Cancel</button>
                </>
              ) : (
                <button onClick={() => setDeleteConfirm(activeDetail.id)} className="h-8 px-4 rounded-full glass text-[#b4bcc8] hover:text-white">Delete</button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
            <div className="space-y-4">
              <div className={`rounded-2xl p-8 flex items-center justify-center min-h-[380px] ${activeDetail.whiteStage ? "img-stage-white" : "glass"}`}>
                {activeDetail.img ? <img src={activeDetail.img} alt={activeDetail.name} className="max-h-[340px] object-contain" /> : <span className="uppercase text-[#98a0ae]">{activeDetail.sku}</span>}
              </div>
              <div className="flex justify-end"><Barcode sku={activeDetail.sku} /></div>
            </div>

            <div className="space-y-5">
              <div>
                <div className="text-xs uppercase text-[#98a0ae]">{activeDetail.brand} · {activeDetail.sku} · {activeDetail.unit} · {activeDetail.supplier}</div>
                <h1 className="title-reveal text-4xl uppercase mt-1">{activeDetail.name}</h1>
              </div>

              <div className="flex items-end justify-between border-y border-white/10 py-4">
                <span className="text-4xl text-white">₹{activeDetail.price.toLocaleString("en-IN")}</span>
                <span className={`text-2xl ${activeDetail.stock < activeDetail.minStock ? "text-[#dfe31d]" : "text-white"}`}>
                  {activeDetail.stock} <span className="text-xs text-[#98a0ae]">/ min {activeDetail.minStock}</span>
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {[-10, -1, 1, 10].map((d) => (
                  <button key={d} onClick={() => adjustStock(activeDetail.id, d)} className="h-11 rounded-full glass hover:border-[#dfe31d]/60 text-sm">
                    {d > 0 ? `+${d}` : d}
                  </button>
                ))}
              </div>

              <button onClick={() => adjustStock(activeDetail.id, 25)} className="w-full h-12 rounded-full bg-[#252933] border border-[#dfe31d]/55 text-[#dfe31d] uppercase tracking-widest">
                Restock +25
              </button>

              <button onClick={() => { setHistoryFilter("ALL"); setHistoryQuery(activeDetail.sku); refreshHistory(); setView("history"); }} className="w-full h-11 rounded-full glass text-white uppercase text-xs tracking-widest">
                History
              </button>
            </div>
          </div>
        </main>
      )}

      {/* HISTORY */}
      {view === "history" && (
        <main className="max-w-6xl mx-auto px-5 py-8 space-y-5 view-enter">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-3">
              <h1 className="title-reveal text-5xl uppercase leading-none">History</h1>
              <span className="outline-num text-3xl leading-none">{String(filteredLogs.length).padStart(2, "0")}</span>
            </div>
            <div className="flex items-center gap-2">
              <select value={historyFilter} onChange={(e) => setHistoryFilter(e.target.value)} className="h-9 px-3 rounded-full glass text-xs uppercase text-white outline-none">
                <option value="ALL">All</option>
                <option value="Stock In">Stock In</option>
                <option value="Stock Out">Stock Out</option>
                <option value="Created">Created</option>
                <option value="Edited">Edited</option>
                <option value="Transfer">Transfer</option>
                <option value="Deleted">Deleted</option>
              </select>
              <input value={historyQuery} onChange={(e) => setHistoryQuery(e.target.value)} aria-label="Filter SKU" className="h-9 px-3 rounded-full glass text-xs text-white outline-none" />
              <button onClick={() => { setHistoryFilter("ALL"); setHistoryQuery(""); }} className="h-9 px-3 rounded-full glass text-xs uppercase">All</button>
            </div>
          </div>

          <div className="glass rounded-2xl overflow-hidden divide-y divide-white/5">
            {filteredLogs.length === 0 ? (
              <div className="p-10 text-center text-xs uppercase text-[#98a0ae]">No records</div>
            ) : (
              filteredLogs.map((l) => (
                <div
                  key={l.id}
                  onClick={() => {
                    const match = products.find((p) => p.sku === l.sku);
                    if (match) { setDetailId(match.id); setView("detail"); }
                  }}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-white/5 transition cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] uppercase border ${l.type === "Stock In" || l.type === "Created" ? "border-[#dfe31d]/40 text-[#dfe31d]" : "border-white/15 text-white/80"}`}>{l.type}</span>
                    <div className="min-w-0">
                      <div className="text-sm uppercase text-white truncate">{l.name}</div>
                      <div className="text-[11px] uppercase text-[#98a0ae]">{l.sku} · {l.actor}</div>
                    </div>
                  </div>
                  <div className={`text-lg ${l.delta.startsWith("+") ? "text-[#dfe31d]" : "text-white"}`}>{l.delta}</div>
                </div>
              ))
            )}
          </div>
        </main>
      )}

      {/* ANALYTICS WITH DONUT + CATEGORY + HUB BARS */}
      {view === "analytics" && (
        <main className="max-w-5xl mx-auto px-5 py-8 space-y-6 view-enter">
          <h1 className="title-reveal text-5xl uppercase leading-none">Analytics</h1>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="glass rounded-2xl p-6 flex flex-col items-center justify-center gap-3">
              <div className="relative w-36 h-36 flex items-center justify-center">
                <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                  <circle cx="70" cy="70" r="54" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="12" />
                  <circle
                    cx="70" cy="70" r="54" fill="none" stroke="#dfe31d" strokeWidth="12" strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 54}
                    strokeDashoffset={2 * Math.PI * 54 * (1 - healthyPct / 100)}
                  />
                </svg>
                <span className="absolute text-3xl text-white">{healthyPct}%</span>
              </div>
              <span className="text-xs uppercase text-[#98a0ae]">Health</span>
            </div>

            <div className="md:col-span-2 glass rounded-2xl p-6 space-y-4">
              {["Smartphones", "Audio", "Kitchen", "Paints"].map((cat) => {
                const val = products.filter((p) => p.category === cat).reduce((s, p) => s + p.price * p.stock, 0);
                const maxVal = Math.max(1, products.reduce((s, p) => s + p.price * p.stock, 0));
                return (
                  <div key={cat} className="space-y-1">
                    <div className="flex justify-between text-xs uppercase">
                      <span>{cat}</span>
                      <span className="text-[#dfe31d]">₹{Math.round(val).toLocaleString("en-IN")}</span>
                    </div>
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full rounded-full bg-[#dfe31d]" style={{ width: `${Math.round((val / maxVal) * 100)}%` }} />
                    </div>
                  </div>
                );
              })}

              <div className="border-t border-white/10 pt-4 space-y-2.5">
                {HUBS.map((h) => {
                  const qty = products.filter((p) => p.unit === h).reduce((s, p) => s + p.stock, 0);
                  const maxQ = Math.max(1, products.reduce((s, p) => s + p.stock, 0));
                  return (
                    <div key={h} className="space-y-1">
                      <div className="flex justify-between text-xs uppercase text-[#b4bcc8]">
                        <span>{h}</span>
                        <span>{qty} pc</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div className="h-full rounded-full bg-white" style={{ width: `${Math.round((qty / maxQ) * 100)}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </main>
      )}

      {/* ADMIN MODAL */}
      {adminOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(10,12,16,0.78)", backdropFilter: "blur(10px)" }} onClick={(e) => e.target === e.currentTarget && setAdminOpen(false)}>
          <div className="w-full max-w-xs rounded-2xl glass p-5 space-y-3 view-enter">
            <div className="flex justify-between items-center">
              <h2 className="text-xl uppercase text-white">Admin</h2>
              <button onClick={() => setAdminOpen(false)} className="w-7 h-7 rounded-full bg-white/10 text-white">×</button>
            </div>
            <button onClick={() => { setAdminOpen(false); setEditing(null); setModalOpen(true); }} className="w-full h-10 rounded-full bg-[#252933] border border-[#dfe31d]/50 text-[#dfe31d] text-xs uppercase">+ Add Unit</button>
            <button onClick={restockAllLow} className="w-full h-10 rounded-full glass text-white text-xs uppercase">Restock Low (+20)</button>
            <button onClick={() => { setAdminOpen(false); exportCSV(); }} className="w-full h-10 rounded-full glass text-white text-xs uppercase">↓ CSV</button>
            <button onClick={exportJSON} className="w-full h-10 rounded-full glass text-white text-xs uppercase">↓ JSON Backup</button>
            <button onClick={handleLogout} className="w-full h-10 rounded-full bg-black/30 text-[#b4bcc8] text-xs uppercase">Sign Out</button>
          </div>
        </div>
      )}

      <ProductModal
        open={modalOpen}
        editing={editing}
        onClose={() => setModalOpen(false)}
        onSaved={(prod, isEdit) => {
          setProducts((prev) => (isEdit ? prev.map((x) => (x.id === prod.id ? prod : x)) : [prod, ...prev]));
          refreshHistory();
          notify(isEdit ? "Updated" : "Saved");
        }}
      />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2 rounded-full bg-[#252933] border border-[#dfe31d]/50 text-[#dfe31d] text-xs uppercase shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
