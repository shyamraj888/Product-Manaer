"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ProductModal from "./ProductModal";
import type { HistoryItem, ProductItem, SessionUser } from "./types";

interface Props {
  user: SessionUser;
  initialCategories: string[];
  initialProducts: ProductItem[];
  initialLogs: HistoryItem[];
}

const STOP_WORDS = new Set(["a", "an", "the", "of", "for", "in", "on", "to", "with", "and", "or", "color", "colour"]);
const ALL_STATUSES = ["In Stock", "Low Stock", "Out of Stock"];
const HUBS = ["Unit A · North", "Unit B · Central", "Unit C · East"];

function getStatus(stock: number, minStock: number) {
  if (stock <= 0) return "Out of Stock";
  if (stock < minStock) return "Low Stock";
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

export default function DashboardClient({ user, initialCategories, initialProducts, initialLogs }: Props) {
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);

  const [categories, setCategories] = useState<string[]>(initialCategories);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [products, setProducts] = useState<ProductItem[]>(initialProducts);
  const [logs, setLogs] = useState<HistoryItem[]>(initialLogs);
  const [view, setView] = useState<"catalog" | "detail" | "history" | "analytics">("catalog");
  const [detailId, setDetailId] = useState<string | null>(null);

  // Instant local pending stock deltas (only committed to DB on Submit click!)
  const [pendingDeltas, setPendingDeltas] = useState<Record<string, number>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [editingStockId, setEditingStockId] = useState<string | null>(null);
  const [editingStockVal, setEditingStockVal] = useState("");
  const [scrollPct, setScrollPct] = useState(0);
  const syncSigRef = useRef("");
  const gridRef = useRef<HTMLDivElement>(null);

  // Filters
  const [category, setCategory] = useState("ALL");
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [hubFilter, setHubFilter] = useState("ALL");
  const [priceMax, setPriceMax] = useState(() => Math.max(150000, ...initialProducts.map((p) => Math.ceil(p.price / 5000) * 5000)));
  const [brandQuery, setBrandQuery] = useState("");
  const [search, setSearch] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [sortBy, setSortBy] = useState("newest");
  const [savedOnly, setSavedOnly] = useState(false);

  // Accordions
  const [openAcc, setOpenAcc] = useState({ price: true, brand: true, status: true });

  // Bulk & modals
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkIds, setBulkIds] = useState<string[]>([]);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);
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

  const imgBySku = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of products) {
      if (p.img) map[p.sku] = p.img;
    }
    return map;
  }, [products]);

  const allBrands = useMemo(() => {
    const q = brandQuery.trim().toLowerCase();
    return Array.from(new Set(products.map((p) => p.brand)))
      .sort()
      .filter((b) => b.toLowerCase().includes(q));
  }, [products, brandQuery]);

  const searchSuggestions = useMemo(() => {
    const q = search.trim();
    if (!q) return [];
    return products
      .map((p) => ({ p, score: scoreProduct(p, q) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((x) => x.p);
  }, [products, search]);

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

  /* Instant local + / - staging (zero lag, no DB call until Submit!) */
  function queueStockDelta(p: ProductItem, step: number) {
    setPendingDeltas((prev) => {
      const cur = prev[p.id] || 0;
      const next = Math.max(-p.stock, cur + step);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[p.id];
        return copy;
      }
      return { ...prev, [p.id]: next };
    });
  }

  function cancelPendingDelta(id: string) {
    setPendingDeltas((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  }

  /* Single fast OPTIMISTIC DB submit (UI updates instantaneously in <16ms!) */
  async function submitStockDelta(id: string) {
    const delta = pendingDeltas[id] || 0;
    if (delta === 0) return;
    const prevProduct = products.find((p) => p.id === id);
    if (!prevProduct) return;

    const nextStock = Math.max(0, prevProduct.stock + delta);
    const optimisticLog: HistoryItem = {
      id: `opt-${Date.now()}`,
      sku: prevProduct.sku,
      name: prevProduct.name,
      type: delta > 0 ? "Stock In" : "Stock Out",
      delta: delta > 0 ? `+${delta}` : `${delta}`,
      note: `${prevProduct.stock} → ${nextStock}`,
      actor: user.name,
      createdAt: new Date().toISOString()
    };

    // Update UI immediately — zero lag!
    setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, stock: nextStock } : p)));
    setLogs((prev) => [optimisticLog, ...prev]);
    cancelPendingDelta(id);
    notify(`${prevProduct.sku}: ${nextStock} pc`);

    setSubmittingId(id);
    try {
      const res = await fetch(`/api/products/${id}/stock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setStock: nextStock })
      });
      if (!res.ok) {
        setProducts((prev) => prev.map((p) => (p.id === id ? prevProduct : p)));
        setLogs((prev) => prev.filter((l) => l.id !== optimisticLog.id));
        notify("Sync failed — reverted");
        return;
      }
      const data = await res.json();
      if (data.product) setProducts((prev) => prev.map((p) => (p.id === id ? data.product : p)));
      if (data.log) setLogs((prev) => prev.map((l) => (l.id === optimisticLog.id ? data.log : l)));
      syncSigRef.current = "";
    } catch {
      setProducts((prev) => prev.map((p) => (p.id === id ? prevProduct : p)));
      setLogs((prev) => prev.filter((l) => l.id !== optimisticLog.id));
      notify("Offline — reverted");
    } finally {
      setSubmittingId(null);
    }
  }

  /* Click-to-edit exact stock number (e.g. 60 -> 0 in one shot!) */
  async function commitExactStock(p: ProductItem, rawValue: string) {
    setEditingStockId(null);
    const parsed = Math.max(0, Math.floor(Number(rawValue)));
    if (Number.isNaN(parsed) || parsed === p.stock) {
      cancelPendingDelta(p.id);
      return;
    }
    const delta = parsed - p.stock;
    setPendingDeltas((prev) => ({ ...prev, [p.id]: delta }));
  }

  /* Fast Real-Time Multi-Device Sync (polls tiny 40-byte signature every 2.5s) */
  useEffect(() => {
    let active = true;
    async function checkSync() {
      if (!active || document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`/api/sync?sig=${encodeURIComponent(syncSigRef.current)}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (data.sig) syncSigRef.current = data.sig;
        if (data.changed && active) {
          if (Array.isArray(data.products)) setProducts(data.products);
          if (Array.isArray(data.logs)) setLogs(data.logs);
          if (Array.isArray(data.categories) && data.categories.length > 0) setCategories(data.categories);
        }
      } catch {
        // ignore transient network blip
      }
    }
    const timer = setInterval(checkSync, 2500);
    window.addEventListener("focus", checkSync);
    document.addEventListener("visibilitychange", checkSync);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", checkSync);
      document.removeEventListener("visibilitychange", checkSync);
    };
  }, []);

  /* Scroll Progress Bar */
  useEffect(() => {
    function onScroll() {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      setScrollPct(h > 0 ? Math.min(100, Math.round((window.scrollY / h) * 100)) : 0);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  /* Smooth Scroll-Reveal on Product Cards */
  useEffect(() => {
    if (view !== "catalog" || !gridRef.current) return;
    const cards = Array.from(gridRef.current.querySelectorAll(".scroll-reveal"));
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("in-view");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "40px" }
    );
    cards.forEach((c) => io.observe(c));
    return () => io.disconnect();
  }, [view, products.length, category, search, selectedBrands.length, selectedStatuses.length, hubFilter, savedOnly]);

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
    const prevProducts = products;
    setProducts((prev) => prev.filter((x) => x.id !== p.id));
    setDeleteConfirm(null);
    setView("catalog");
    notify(`Removed ${p.sku}`);

    const res = await fetch(`/api/products/${p.id}`, { method: "DELETE" });
    if (!res.ok) {
      setProducts(prevProducts);
      notify("Delete failed — reverted");
      return;
    }
    syncSigRef.current = "";
    refreshHistory();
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
    await Promise.all(
      bulkIds.map((id) =>
        fetch(`/api/products/${id}/stock`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ delta: 10 })
        }).then((r) => r.json())
      )
    );
    const listRes = await fetch("/api/products");
    if (listRes.ok) {
      const d = await listRes.json();
      setProducts(d.products || []);
    }
    refreshHistory();
    setBulkIds([]);
    setBulkMode(false);
    notify("Restocked +10");
  }

  async function bulkDeleteSelected() {
    if (bulkIds.length === 0) return;
    const idsToDelete = [...bulkIds];
    const removedSet = new Set(idsToDelete);
    const prevProducts = products;

    // Instant optimistic removal
    setProducts((prev) => prev.filter((p) => !removedSet.has(p.id)));
    setBulkIds([]);
    setBulkDeleteConfirm(false);
    setBulkMode(false);
    notify(`Deleted ${idsToDelete.length}`);

    const res = await fetch("/api/products/bulk-delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: idsToDelete })
    });
    if (!res.ok) {
      setProducts(prevProducts);
      notify("Delete failed — reverted");
      return;
    }
    syncSigRef.current = "";
    refreshHistory();
  }

  async function restockAllLow() {
    const lowItems = products.filter((p) => getStatus(p.stock, p.minStock) !== "In Stock");
    await Promise.all(
      lowItems.map((p) =>
        fetch(`/api/products/${p.id}/stock`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ delta: 20 })
        })
      )
    );
    const listRes = await fetch("/api/products");
    if (listRes.ok) {
      const d = await listRes.json();
      setProducts(d.products || []);
    }
    refreshHistory();
    setAdminOpen(false);
    notify(`Restocked ${lowItems.length}`);
  }

  /* Category CRUD inside Admin panel */
  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    const name = newCategoryName.trim();
    if (!name) return;
    const res = await fetch("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name })
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || "Failed");
      return;
    }
    setCategories(data.categories || []);
    setNewCategoryName("");
    notify(`Added ${name}`);
  }

  async function handleRemoveCategory(name: string) {
    const res = await fetch(`/api/categories?name=${encodeURIComponent(name)}`, { method: "DELETE" });
    if (!res.ok) return;
    const data = await res.json();
    setCategories(data.categories || []);
    if (category === name) setCategory("ALL");
    notify(`Removed ${name}`);
  }

  function exportCSV() {
    const rows = [["SKU", "Brand", "Name", "Category", "Supplier", "Price_INR", "Stock", "Min", "Status"]];
    filtered.forEach((p) => rows.push([p.sku, p.brand, p.name, p.category, p.supplier, String(p.price), String(p.stock), String(p.minStock), getStatus(p.stock, p.minStock)]));
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    a.download = "productget-inventory.csv";
    a.click();
    notify(`CSV · ${filtered.length}`);
  }

  function exportJSON() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ products, categories, logs }, null, 2)], { type: "application/json" }));
    a.download = "productget-backup.json";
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
        if (selectedStatuses.length > 0 && !selectedStatuses.includes(getStatus(p.stock, p.minStock))) return false;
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
  const lowCount = products.filter((p) => getStatus(p.stock, p.minStock) !== "In Stock").length;
  const savedCount = products.filter((p) => p.watched).length;
  const activeDetail = products.find((p) => p.id === detailId) || null;
  const healthyPct = products.length ? Math.round((products.filter((p) => getStatus(p.stock, p.minStock) === "In Stock").length / products.length) * 100) : 0;

  return (
    <div className="min-h-screen">
      <div className="scroll-progress" style={{ width: `${scrollPct}%` }} />
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/10" style={{ background: "rgba(18,20,26,0.82)", backdropFilter: "blur(16px)" }}>
        <div className="max-w-[1440px] mx-auto px-5 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-5 lg:gap-7">
            <button onClick={() => { resetFilters(); setView("catalog"); }} className="wordmark text-xl uppercase text-white inline-flex items-baseline gap-0.5">
              <span>Product</span>
              <span className="text-[#dfe31d]">Get</span>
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
            <button onClick={() => { setView("catalog"); setTimeout(() => searchRef.current?.focus(), 40); }} className="w-10 h-10 rounded-full glass hover:border-white/40 text-white flex items-center justify-center transition" title="Search">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="7" />
                <path d="M21 21l-4.35-4.35" />
              </svg>
            </button>
            <button onClick={() => { setBulkMode((v) => !v); setBulkIds([]); setBulkDeleteConfirm(false); }} className={`hidden sm:inline-flex items-center h-10 px-3.5 rounded-full border transition ${bulkMode ? "bg-[#252933] border-[#dfe31d]/55 text-[#dfe31d]" : "glass text-white"}`}>Select</button>
            <button onClick={exportCSV} className="hidden sm:inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full glass hover:border-white/40 text-white">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 19h16"/></svg>
              CSV
            </button>
            <button onClick={() => { setSavedOnly((v) => !v); setView("catalog"); }} className={`h-10 px-3.5 rounded-full border flex items-center gap-1.5 transition ${savedOnly ? "bg-[#252933] border-[#dfe31d]/55 text-[#dfe31d]" : "glass text-white"}`}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill={savedOnly ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2"><path d="M12 20.5l-1.45-1.32C5.4 14.36 2 11.28 2 7.5A4.5 4.5 0 016.5 3c1.74 0 3.41.81 4.5 2.09A5.98 5.98 0 0115.5 3 4.5 4.5 0 0120 7.5c0 3.78-3.4 6.86-8.55 11.54L12 20.5z"/></svg>
              <span className="text-sm">{savedCount}</span>
            </button>
            <button onClick={() => setAdminOpen(true)} className="h-10 px-3.5 rounded-full glass hover:border-white/40 text-white flex items-center gap-1.5">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"/></svg>
              <span className="hidden sm:inline">Admin</span>
            </button>
            <button onClick={handleLogout} className="hidden sm:inline-flex items-center h-10 px-3.5 rounded-full glass text-[#b4bcc8] hover:text-white">{user.name} · Out</button>
          </div>
        </div>
      </header>

      {/* CATALOG */}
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

              {(selectedBrands.length > 0 || selectedStatuses.length > 0 || hubFilter !== "ALL" || savedOnly) && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedBrands.map((b) => (
                    <button key={b} onClick={() => setSelectedBrands((prev) => prev.filter((x) => x !== b))} className="h-7 px-3 rounded-full glass text-[11px] uppercase text-white">{b} ×</button>
                  ))}
                  {selectedStatuses.map((s) => (
                    <button key={s} onClick={() => setSelectedStatuses((prev) => prev.filter((x) => x !== s))} className="h-7 px-3 rounded-full glass text-[11px] uppercase text-white">{s} ×</button>
                  ))}
                  {hubFilter !== "ALL" && (
                    <button onClick={() => setHubFilter("ALL")} className="h-7 px-3 rounded-full glass text-[11px] uppercase text-white">{hubFilter} ×</button>
                  )}
                  {savedOnly && (
                    <button onClick={() => setSavedOnly(false)} className="h-7 px-3 rounded-full glass text-[11px] uppercase text-[#dfe31d]">Saved ×</button>
                  )}
                </div>
              )}

              <div className="border-t border-white/10 pt-4">
                <button onClick={() => setOpenAcc((a) => ({ ...a, price: !a.price }))} className="w-full flex justify-between items-center text-lg uppercase text-white hover:text-[#dfe31d] transition">
                  <span>Price</span>
                  <span className={`w-8 h-8 rounded-full glass border border-white/20 flex items-center justify-center transition-transform duration-200 ${openAcc.price ? "rotate-180" : ""}`}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6"/></svg>
                  </span>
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

              <div className="border-t border-white/10 pt-4">
                <button onClick={() => setOpenAcc((a) => ({ ...a, brand: !a.brand }))} className="w-full flex justify-between items-center text-lg uppercase text-white hover:text-[#dfe31d] transition">
                  <span>Brand</span>
                  <span className={`w-8 h-8 rounded-full glass border border-white/20 flex items-center justify-center transition-transform duration-200 ${openAcc.brand ? "rotate-180" : ""}`}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6"/></svg>
                  </span>
                </button>
                {openAcc.brand && (
                  <div className="pt-3 space-y-2.5">
                    <input value={brandQuery} onChange={(e) => setBrandQuery(e.target.value)} aria-label="Search brands" className="w-full h-8 px-3 rounded-full bg-black/30 border border-white/10 text-xs text-white outline-none focus:border-white/40" />
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {allBrands.map((b) => {
                        const checked = selectedBrands.includes(b);
                        return (
                          <label key={b} className="flex items-center gap-2.5 text-xs uppercase text-white/90 cursor-pointer">
                            <input type="checkbox" checked={checked} onChange={() => setSelectedBrands((prev) => (checked ? prev.filter((x) => x !== b) : [...prev, b]))} className="accent-[#dfe31d] w-4 h-4 rounded" />
                            <span>{b}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="border-t border-white/10 pt-4">
                <button onClick={() => setOpenAcc((a) => ({ ...a, status: !a.status }))} className="w-full flex justify-between items-center text-lg uppercase text-white hover:text-[#dfe31d] transition">
                  <span>Status</span>
                  <span className={`w-8 h-8 rounded-full glass border border-white/20 flex items-center justify-center transition-transform duration-200 ${openAcc.status ? "rotate-180" : ""}`}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6"/></svg>
                  </span>
                </button>
                {openAcc.status && (
                  <div className="pt-3 space-y-2">
                    {ALL_STATUSES.map((st) => {
                      const checked = selectedStatuses.includes(st);
                      return (
                        <label key={st} className="flex items-center gap-2.5 text-xs uppercase text-white/90 cursor-pointer">
                          <input type="checkbox" checked={checked} onChange={() => setSelectedStatuses((prev) => (checked ? prev.filter((x) => x !== st) : [...prev, st]))} className="accent-[#dfe31d] w-4 h-4 rounded" />
                          <span>{st}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </aside>

            {/* RIGHT GRID */}
            <section className="flex-1 min-w-0 space-y-5">
              {/* Tabs + Search with Live Suggestions + Sort */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                <div className="flex items-center gap-5 overflow-x-auto">
                  {["ALL", ...categories].map((cat) => (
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
                  {/* Search with autocomplete dropdown */}
                  <div className="relative">
                    <input
                      ref={searchRef}
                      value={search}
                      onFocus={() => setShowSuggestions(true)}
                      onBlur={() => setTimeout(() => setShowSuggestions(false), 160)}
                      onChange={(e) => { setSearch(e.target.value); setShowSuggestions(true); }}
                      aria-label="Search"
                      className="h-9 w-48 sm:w-60 px-3.5 rounded-full glass text-xs text-white outline-none focus:border-white/40"
                    />
                    {showSuggestions && searchSuggestions.length > 0 && (
                      <div className="absolute right-0 mt-2 w-72 rounded-2xl glass border border-white/15 shadow-2xl overflow-hidden z-40">
                        {searchSuggestions.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onMouseDown={() => {
                              setSearch(s.name);
                              setShowSuggestions(false);
                              setDetailId(s.id);
                              setView("detail");
                            }}
                            className="w-full px-3 py-2 flex items-center gap-3 hover:bg-white/10 transition text-left"
                          >
                            <div className="w-9 h-9 rounded-lg bg-white p-0.5 shrink-0 flex items-center justify-center overflow-hidden">
                              {s.img ? <img src={s.img} alt={s.name} className="w-full h-full object-contain" /> : <span className="text-[9px] text-black">{s.sku.slice(0, 4)}</span>}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs uppercase text-white truncate">{s.name}</div>
                              <div className="text-[10px] uppercase text-[#98a0ae]">{s.brand} · {s.sku}</div>
                            </div>
                            <span className="text-xs text-[#dfe31d]">₹{s.price.toLocaleString("en-IN")}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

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

              {/* Bulk Bar (with Select All + Multiple Delete!) */}
              {bulkMode && (
                <div className="px-4 py-2.5 rounded-xl bg-[#1d2028] border border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs uppercase">
                  <div className="flex items-center gap-3">
                    <span className="text-[#dfe31d]">{bulkIds.length} selected</span>
                    <button
                      onClick={() => setBulkIds(bulkIds.length === filtered.length ? [] : filtered.map((p) => p.id))}
                      className="text-white/80 hover:text-white underline"
                    >
                      {bulkIds.length === filtered.length ? "Clear all" : "Select all"}
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    {bulkIds.length > 0 && (
                      <>
                        <button onClick={bulkRestock} className="px-3 py-1 rounded-full glass text-white hover:border-[#dfe31d]/50">+10 Restock</button>
                        {bulkDeleteConfirm ? (
                          <>
                            <button onClick={bulkDeleteSelected} className="px-3 py-1 rounded-full bg-[#dfe31d] text-[#080808]">Confirm Delete ({bulkIds.length})</button>
                            <button onClick={() => setBulkDeleteConfirm(false)} className="px-2 py-1 text-white/80">No</button>
                          </>
                        ) : (
                          <button onClick={() => setBulkDeleteConfirm(true)} className="px-3 py-1 rounded-full bg-white/10 border border-white/20 text-white hover:border-[#dfe31d]/60">Delete Selected</button>
                        )}
                      </>
                    )}
                    <button onClick={() => { setBulkMode(false); setBulkIds([]); setBulkDeleteConfirm(false); }} className="px-2 py-1 text-[#98a0ae]">Done</button>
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
                <button onClick={() => { setEditing(null); setModalOpen(true); }} className="glass rounded-xl hover:border-white/35 text-white px-4 py-3 text-sm uppercase tracking-widest transition">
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
                <div ref={gridRef} className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                  {filtered.map((p, idx) => {
                    const delta = pendingDeltas[p.id] || 0;
                    const displayStock = p.stock + delta;
                    const st = getStatus(displayStock, p.minStock);
                    const pct = Math.min(100, Math.round((displayStock / Math.max(p.minStock * 3, 1)) * 100));
                    const isPicked = bulkIds.includes(p.id);
                    const isSubmitting = submittingId === p.id;
                    return (
                      <article
                        key={p.id}
                        style={{ transitionDelay: `${Math.min((idx % 6) * 45, 220)}ms` }}
                        className={`pt-card scroll-reveal glass rounded-2xl p-3.5 flex flex-col gap-3 cursor-pointer ${isPicked ? "ring-2 ring-[#dfe31d]" : ""}`}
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
                            {st === "In Stock" ? "OK" : st === "Low Stock" ? `Low · ${displayStock}` : "Out"}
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
                          <div className="flex items-center justify-between pt-0.5 gap-2">
                            <span className="text-xl text-white">₹{p.price.toLocaleString("en-IN")}</span>
                            <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                              <button onClick={() => queueStockDelta(p, -1)} className="w-8 h-8 rounded-full glass border border-white/20 hover:border-white/50 flex items-center justify-center transition" aria-label="Decrease">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M5 12h14"/></svg>
                              </button>
                              {editingStockId === p.id ? (
                                <input
                                  type="number"
                                  min={0}
                                  autoFocus
                                  value={editingStockVal}
                                  onChange={(e) => setEditingStockVal(e.target.value)}
                                  onBlur={() => commitExactStock(p, editingStockVal)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") commitExactStock(p, editingStockVal);
                                    if (e.key === "Escape") setEditingStockId(null);
                                  }}
                                  className="w-12 h-8 text-center rounded-lg bg-black/50 border border-[#dfe31d]/70 text-sm text-white outline-none"
                                />
                              ) : (
                                <button
                                  type="button"
                                  title="Click to type exact stock"
                                  onClick={() => { setEditingStockId(p.id); setEditingStockVal(String(displayStock)); }}
                                  className={`min-w-[36px] h-8 px-1 rounded-lg hover:bg-white/10 text-center text-sm transition ${delta !== 0 ? "text-[#dfe31d]" : displayStock < p.minStock ? "text-[#dfe31d]" : "text-white"}`}
                                >
                                  {displayStock}
                                </button>
                              )}
                              <button onClick={() => queueStockDelta(p, 1)} className="w-8 h-8 rounded-full glass border border-white/20 hover:border-white/50 flex items-center justify-center transition" aria-label="Increase">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
                              </button>
                            </div>
                          </div>

                          {/* Instant Submit row appears only when user taps + or - */}
                          {delta !== 0 && (
                            <div className="flex items-center gap-1.5 pt-1" onClick={(e) => e.stopPropagation()}>
                              <button
                                disabled={isSubmitting}
                                onClick={() => submitStockDelta(p.id)}
                                className="flex-1 h-7 rounded-full bg-[#dfe31d] text-[#080808] text-[11px] uppercase tracking-wider disabled:opacity-60"
                              >
                                {isSubmitting ? "..." : `Submit (${delta > 0 ? `+${delta}` : delta})`}
                              </button>
                              <button
                                onClick={() => cancelPendingDelta(p.id)}
                                className="h-7 px-2.5 rounded-full glass text-[11px] text-white/80"
                              >
                                ×
                              </button>
                            </div>
                          )}

                          <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                            <div className="h-full rounded-full transition-all duration-300" style={{ width: `${pct}%`, background: displayStock === 0 ? "#52525b" : "#dfe31d" }} />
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

      {/* DETAIL VIEW */}
      {view === "detail" && activeDetail && (() => {
        const delta = pendingDeltas[activeDetail.id] || 0;
        const displayStock = activeDetail.stock + delta;
        return (
          <main className="max-w-6xl mx-auto px-5 py-8 space-y-6 view-enter">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs uppercase">
              <button onClick={() => setView("catalog")} className="text-[#b4bcc8] hover:text-white">← Back</button>
              <div className="flex gap-2">
                <button onClick={() => { setEditing(activeDetail); setModalOpen(true); }} className="h-9 px-4 rounded-full glass text-white flex items-center gap-1.5">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                  Edit
                </button>
                {deleteConfirm === activeDetail.id ? (
                  <>
                    <button onClick={() => deleteProduct(activeDetail)} className="h-9 px-4 rounded-full bg-[#dfe31d] text-[#080808]">Confirm</button>
                    <button onClick={() => setDeleteConfirm(null)} className="h-9 px-3 rounded-full glass text-white">Cancel</button>
                  </>
                ) : (
                  <button onClick={() => setDeleteConfirm(activeDetail.id)} className="h-9 px-4 rounded-full glass text-[#b4bcc8] hover:text-white flex items-center gap-1.5">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>
                    Delete
                  </button>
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
                  <div className="text-xs uppercase text-[#98a0ae]">{activeDetail.brand} · {activeDetail.sku} · {activeDetail.supplier}</div>
                  <h1 className="title-reveal text-4xl uppercase mt-1">{activeDetail.name}</h1>
                </div>

                <div className="flex items-end justify-between border-y border-white/10 py-4">
                  <span className="text-4xl text-white">₹{activeDetail.price.toLocaleString("en-IN")}</span>
                  {editingStockId === activeDetail.id ? (
                    <input
                      type="number"
                      min={0}
                      autoFocus
                      value={editingStockVal}
                      onChange={(e) => setEditingStockVal(e.target.value)}
                      onBlur={() => commitExactStock(activeDetail, editingStockVal)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitExactStock(activeDetail, editingStockVal);
                        if (e.key === "Escape") setEditingStockId(null);
                      }}
                      className="w-24 h-10 text-center rounded-xl bg-black/50 border border-[#dfe31d]/70 text-2xl text-white outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      title="Click to type exact stock"
                      onClick={() => { setEditingStockId(activeDetail.id); setEditingStockVal(String(displayStock)); }}
                      className={`text-2xl px-2 py-0.5 rounded-lg hover:bg-white/10 transition ${delta !== 0 || displayStock < activeDetail.minStock ? "text-[#dfe31d]" : "text-white"}`}
                    >
                      {displayStock} <span className="text-xs text-[#98a0ae]">/ min {activeDetail.minStock}</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {[-10, -1, 1, 10].map((d) => (
                    <button key={d} onClick={() => queueStockDelta(activeDetail, d)} className="h-11 rounded-full glass hover:border-white/40 text-sm">
                      {d > 0 ? `+${d}` : d}
                    </button>
                  ))}
                </div>

                {delta !== 0 && (
                  <div className="flex gap-2">
                    <button
                      disabled={submittingId === activeDetail.id}
                      onClick={() => submitStockDelta(activeDetail.id)}
                      className="flex-1 h-12 rounded-full bg-[#dfe31d] text-[#080808] uppercase tracking-widest text-sm"
                    >
                      {submittingId === activeDetail.id ? "..." : `Submit Change (${delta > 0 ? `+${delta}` : delta})`}
                    </button>
                    <button onClick={() => cancelPendingDelta(activeDetail.id)} className="px-5 h-12 rounded-full glass text-white uppercase text-xs">Cancel</button>
                  </div>
                )}

                <button onClick={() => queueStockDelta(activeDetail, 25)} className="w-full h-11 rounded-full glass border-[#dfe31d]/45 text-[#dfe31d] uppercase tracking-widest text-xs">
                  Stage +25
                </button>

                <button onClick={() => { setHistoryFilter("ALL"); setHistoryQuery(activeDetail.sku); refreshHistory(); setView("history"); }} className="w-full h-11 rounded-full glass text-white uppercase text-xs tracking-widest">
                  History
                </button>
              </div>
            </div>
          </main>
        );
      })()}

      {/* HISTORY WITH PRODUCT THUMBNAIL BEFORE NAME */}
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
              filteredLogs.map((l) => {
                const thumb = imgBySku[l.sku];
                return (
                  <div
                    key={l.id}
                    onClick={() => {
                      const match = products.find((p) => p.sku === l.sku);
                      if (match) { setDetailId(match.id); setView("detail"); }
                    }}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-white/5 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] uppercase border shrink-0 ${l.type === "Stock In" || l.type === "Created" ? "border-[#dfe31d]/40 text-[#dfe31d]" : "border-white/15 text-white/80"}`}>{l.type}</span>
                      <div className="w-9 h-9 rounded-lg bg-white/95 p-0.5 shrink-0 flex items-center justify-center overflow-hidden">
                        {thumb ? (
                          <img src={thumb} alt={l.name} className="w-full h-full object-contain" />
                        ) : (
                          <span className="text-[9px] text-black uppercase">{l.sku.slice(0, 4)}</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm uppercase text-white truncate">{l.name}</div>
                        <div className="text-[11px] uppercase text-[#98a0ae]">{l.sku} · {l.actor}</div>
                      </div>
                    </div>
                    <div className={`text-lg shrink-0 ${l.delta.startsWith("+") ? "text-[#dfe31d]" : "text-white"}`}>{l.delta}</div>
                  </div>
                );
              })
            )}
          </div>
        </main>
      )}

      {/* ANALYTICS */}
      {view === "analytics" && (
        <main className="max-w-5xl mx-auto px-5 py-8 space-y-6 view-enter">
          <h1 className="title-reveal text-5xl uppercase leading-none">Analytics</h1>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="glass rounded-2xl p-6 flex flex-col items-center justify-center gap-3">
              <div className="relative w-36 h-36 flex items-center justify-center">
                <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                  <circle cx="70" cy="70" r="54" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="12" />
                  <circle cx="70" cy="70" r="54" fill="none" stroke="#dfe31d" strokeWidth="12" strokeLinecap="round" strokeDasharray={2 * Math.PI * 54} strokeDashoffset={2 * Math.PI * 54 * (1 - healthyPct / 100)} />
                </svg>
                <span className="absolute text-3xl text-white">{healthyPct}%</span>
              </div>
              <span className="text-xs uppercase text-[#98a0ae]">Health</span>
            </div>

            <div className="md:col-span-2 glass rounded-2xl p-6 space-y-4">
              {categories.map((cat) => {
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
            </div>
          </div>
        </main>
      )}

      {/* ADMIN MODAL (Includes Manage Categories!) */}
      {adminOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(10,12,16,0.78)", backdropFilter: "blur(10px)" }} onClick={(e) => e.target === e.currentTarget && setAdminOpen(false)}>
          <div className="w-full max-w-sm rounded-2xl glass p-5 space-y-4 view-enter">
            <div className="flex justify-between items-center">
              <h2 className="text-xl uppercase text-white">Admin</h2>
              <button onClick={() => setAdminOpen(false)} className="w-7 h-7 rounded-full bg-white/10 text-white">×</button>
            </div>

            {/* Categories Manager */}
            <div className="space-y-2 border-b border-white/10 pb-4">
              <div className="text-[11px] uppercase text-[#98a0ae]">Categories</div>
              <form onSubmit={handleAddCategory} className="flex gap-2">
                <input
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  aria-label="New category"
                  className="flex-1 h-9 px-3 rounded-full bg-black/30 border border-white/10 text-xs text-white outline-none focus:border-white/40"
                />
                <button type="submit" className="h-9 px-4 rounded-full bg-[#252933] border border-[#dfe31d]/50 text-[#dfe31d] text-xs uppercase">Add</button>
              </form>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {categories.map((cat) => (
                  <span key={cat} className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] uppercase text-white flex items-center gap-1.5">
                    {cat}
                    <button onClick={() => handleRemoveCategory(cat)} className="text-[#98a0ae] hover:text-[#dfe31d]">×</button>
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <button onClick={() => { setAdminOpen(false); setEditing(null); setModalOpen(true); }} className="w-full h-10 rounded-full bg-[#252933] border border-[#dfe31d]/50 text-[#dfe31d] text-xs uppercase">+ Add Unit</button>
              <button onClick={restockAllLow} className="w-full h-10 rounded-full glass text-white text-xs uppercase">Restock Low (+20)</button>
              <button onClick={() => { setAdminOpen(false); exportCSV(); }} className="w-full h-10 rounded-full glass text-white text-xs uppercase">↓ CSV</button>
              <button onClick={exportJSON} className="w-full h-10 rounded-full glass text-white text-xs uppercase">↓ JSON Backup</button>
              <button onClick={handleLogout} className="w-full h-10 rounded-full bg-black/30 text-[#b4bcc8] text-xs uppercase">Sign Out</button>
            </div>
          </div>
        </div>
      )}

      <ProductModal
        open={modalOpen}
        editing={editing}
        categories={categories}
        brands={Array.from(new Set(products.map((p) => p.brand))).sort()}
        onCategoriesChange={setCategories}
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
