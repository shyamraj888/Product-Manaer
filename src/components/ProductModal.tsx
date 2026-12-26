"use client";

import { useEffect, useRef, useState } from "react";
import type { ProductItem } from "./types";

interface Props {
  open: boolean;
  editing: ProductItem | null;
  categories: string[];
  brands: string[];
  onCategoriesChange: (next: string[]) => void;
  onClose: () => void;
  onSaved: (product: ProductItem, isEdit: boolean) => void;
}

export default function ProductModal({ open, editing, categories, brands, onCategoriesChange, onClose, onSaved }: Props) {
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [addingBrand, setAddingBrand] = useState(false);
  const [sku, setSku] = useState("");
  const [category, setCategory] = useState("Smartphones");
  const [addingCat, setAddingCat] = useState(false);
  const [newCat, setNewCat] = useState("");
  const [unit, setUnit] = useState("Unit A · North");
  const [price, setPrice] = useState("0");
  const [stock, setStock] = useState("1");
  const [minStock, setMinStock] = useState("5");
  const [supplier, setSupplier] = useState("");
  const [tags, setTags] = useState("");

  const [imgTab, setImgTab] = useState<"web" | "camera">("web");
  const [webQuery, setWebQuery] = useState("");
  const [webResults, setWebResults] = useState<Array<{ title: string; url: string; white: boolean }>>([]);
  const [webStatus, setWebStatus] = useState("");
  const [imgUrl, setImgUrl] = useState("");
  const [whiteStage, setWhiteStage] = useState(true);

  const [enhanceVal, setEnhanceVal] = useState(65);
  const [showEnhanced, setShowEnhanced] = useState(true);
  const rawImgRef = useRef<HTMLImageElement | null>(null);
  const originalUrlRef = useRef("");
  const enhancedUrlRef = useRef("");

  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    setWebResults([]);
    setWebStatus("");
    rawImgRef.current = null;
    if (editing) {
      setName(editing.name);
      setBrand(editing.brand);
      setAddingBrand(false);
      setSku(editing.sku);
      setCategory(editing.category);
      setAddingCat(false);
      setNewCat("");
      setUnit(editing.unit);
      setPrice(String(editing.price));
      setStock(String(editing.stock));
      setMinStock(String(editing.minStock));
      setSupplier(editing.supplier);
      setTags(editing.tags);
      setImgUrl(editing.img);
      setWhiteStage(editing.whiteStage);
      setWebQuery(editing.name);
    } else {
      setName("");
      setBrand(brands[0] || "");
      setAddingBrand(brands.length === 0);
      setSku("");
      setCategory(categories[0] || "Smartphones");
      setAddingCat(false);
      setNewCat("");
      setUnit("Unit A · North");
      setPrice("0");
      setStock("1");
      setMinStock("5");
      setSupplier("");
      setTags("");
      setImgUrl("");
      setWhiteStage(true);
      setWebQuery("");
    }
  }, [open, editing]);

  useEffect(() => {
    if (!open) return;
    function onPaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items || [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (!file) continue;
          const reader = new FileReader();
          reader.onload = () => processCameraImage(String(reader.result));
          reader.readAsDataURL(file);
          break;
        }
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function applyEnhance(img: HTMLImageElement, strength: number) {
    const maxDim = 900;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, w, h);
    originalUrlRef.current = canvas.toDataURL("image/jpeg", 0.9);

    const s = strength / 100;
    if (s <= 0.01) {
      enhancedUrlRef.current = originalUrlRef.current;
      return;
    }

    const imageData = ctx.getImageData(0, 0, w, h);
    const d = imageData.data;
    const copy = new Uint8ClampedArray(d);
    const contrast = 1 + s * 0.22;
    const brightness = s * 8;
    const sat = 1 + s * 0.24;

    for (let i = 0; i < copy.length; i += 4) {
      let r = (copy[i] - 128) * contrast + 128 + brightness;
      let g = (copy[i + 1] - 128) * contrast + 128 + brightness;
      let b = (copy[i + 2] - 128) * contrast + 128 + brightness;
      const avg = (r + g + b) / 3;
      copy[i] = Math.min(255, Math.max(0, avg + (r - avg) * sat));
      copy[i + 1] = Math.min(255, Math.max(0, avg + (g - avg) * sat));
      copy[i + 2] = Math.min(255, Math.max(0, avg + (b - avg) * sat));
    }

    const amt = s * 0.5;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          const blur = (copy[idx - 4 + c] + copy[idx + 4 + c] + copy[idx - w * 4 + c] + copy[idx + w * 4 + c]) * 0.25;
          d[idx + c] = Math.min(255, Math.max(0, copy[idx + c] + (copy[idx + c] - blur) * amt * 2));
        }
        d[idx + 3] = copy[idx + 3];
      }
    }
    ctx.putImageData(imageData, 0, 0);
    enhancedUrlRef.current = canvas.toDataURL("image/jpeg", 0.9);
  }

  function processCameraImage(dataUrl: string) {
    const im = new Image();
    im.onload = () => {
      rawImgRef.current = im;
      setShowEnhanced(true);
      applyEnhance(im, enhanceVal);
      setImgUrl(enhancedUrlRef.current);
      setWhiteStage(false);
    };
    im.src = dataUrl;
  }

  async function handleInlineAddCategory() {
    const trimmed = newCat.trim();
    if (!trimmed) return;
    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed })
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not add category");
        return;
      }
      onCategoriesChange(data.categories || []);
      setCategory(trimmed);
      setNewCat("");
      setAddingCat(false);
      setError("");
    } catch {
      setError("Network error");
    }
  }

  async function handleWebSearch() {
    const q = (webQuery || `${brand} ${name}`).trim();
    if (!q) return;
    setWebQuery(q);
    setWebStatus("...");
    try {
      const res = await fetch(`/api/images/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      setWebResults(data.results || []);
      setWebStatus((data.results || []).length === 0 ? "No match" : "");
    } catch {
      setWebStatus("Error");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !brand.trim()) {
      setError("Name & Brand required");
      return;
    }
    setSaving(true);
    setError("");

    const payload = {
      name: name.trim(),
      brand: brand.trim(),
      sku: sku.trim(),
      category,
      unit,
      price: Number(price) || 0,
      stock: Number(stock) || 0,
      minStock: Number(minStock) || 0,
      supplier: supplier.trim() || "Direct",
      tags: tags.trim(),
      img: imgUrl.trim(),
      whiteStage
    };

    try {
      const res = await fetch(editing ? `/api/products/${editing.id}` : "/api/products", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed");
        setSaving(false);
        return;
      }
      onSaved(data.product, Boolean(editing));
      onClose();
    } catch {
      setError("Network error");
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto"
      style={{ background: "rgba(10,12,16,0.78)", backdropFilter: "blur(10px)" }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-xl rounded-2xl glass p-5 space-y-3.5 view-enter">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl uppercase text-white">{editing ? "Edit Unit" : "Add Unit"}</h2>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-full bg-white/10 text-white hover:bg-white/20">×</button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <span className="text-[11px] uppercase text-[#98a0ae]">Name *</span>
              <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full h-10 px-3.5 rounded-xl bg-black/30 border border-white/10 text-white outline-none focus:border-[#dfe31d]/60" />
            </label>
            <label className="space-y-1 block">
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase text-[#98a0ae]">Company / Brand *</span>
                {brands.length > 0 && (
                  <button type="button" onClick={() => { setAddingBrand((v) => !v); if (!addingBrand) setBrand(""); }} className="text-[10px] uppercase text-[#dfe31d]">
                    {addingBrand ? "Select existing" : "+ New"}
                  </button>
                )}
              </div>
              {addingBrand || brands.length === 0 ? (
                <input required value={brand} onChange={(e) => setBrand(e.target.value)} className="w-full h-10 px-3.5 rounded-xl bg-black/30 border border-white/10 text-white outline-none focus:border-[#dfe31d]/60" />
              ) : (
                <select
                  value={brand}
                  onChange={(e) => {
                    if (e.target.value === "__NEW__") {
                      setAddingBrand(true);
                      setBrand("");
                    } else {
                      setBrand(e.target.value);
                    }
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-black/30 border border-white/10 text-white outline-none focus:border-[#dfe31d]/60"
                >
                  {brands.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                  <option value="__NEW__">+ Add new brand</option>
                </select>
              )}
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1 block">
              <span className="text-[11px] uppercase text-[#98a0ae]">SKU</span>
              <input value={sku} onChange={(e) => setSku(e.target.value)} className="w-full h-10 px-3.5 rounded-xl bg-black/30 border border-white/10 text-white outline-none focus:border-[#dfe31d]/60" />
            </label>
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase text-[#98a0ae]">Category</span>
                <button type="button" onClick={() => setAddingCat((v) => !v)} className="text-[10px] uppercase text-[#dfe31d]">
                  {addingCat ? "Cancel" : "+ New"}
                </button>
              </div>
              {addingCat ? (
                <div className="flex gap-1.5">
                  <input value={newCat} onChange={(e) => setNewCat(e.target.value)} className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-black/30 border border-white/10 text-white outline-none focus:border-[#dfe31d]/60" />
                  <button type="button" onClick={handleInlineAddCategory} className="h-10 px-3 rounded-xl bg-[#252933] border border-[#dfe31d]/50 text-[#dfe31d] text-xs uppercase">Add</button>
                </div>
              ) : (
                <select
                  value={category}
                  onChange={(e) => {
                    if (e.target.value === "__NEW__") setAddingCat(true);
                    else setCategory(e.target.value);
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-black/30 border border-white/10 text-white outline-none"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                  <option value="__NEW__">+ Add new category</option>
                </select>
              )}
            </div>
            <label className="space-y-1 block">
              <span className="text-[11px] uppercase text-[#98a0ae]">Hub</span>
              <select value={unit} onChange={(e) => setUnit(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-black/30 border border-white/10 text-white outline-none">
                <option>Unit A · North</option>
                <option>Unit B · Central</option>
                <option>Unit C · East</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="space-y-1 block">
              <span className="text-[11px] uppercase text-[#98a0ae]">Price (₹)</span>
              <input type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} className="w-full h-10 px-3.5 rounded-xl bg-black/30 border border-white/10 text-white outline-none" />
            </label>
            <label className="space-y-1 block">
              <span className="text-[11px] uppercase text-[#98a0ae]">Stock</span>
              <input type="number" min="0" value={stock} onChange={(e) => setStock(e.target.value)} className="w-full h-10 px-3.5 rounded-xl bg-black/30 border border-white/10 text-white outline-none" />
            </label>
            <label className="space-y-1 block">
              <span className="text-[11px] uppercase text-[#98a0ae]">Min</span>
              <input type="number" min="0" value={minStock} onChange={(e) => setMinStock(e.target.value)} className="w-full h-10 px-3.5 rounded-xl bg-black/30 border border-white/10 text-white outline-none" />
            </label>
            <label className="space-y-1 block">
              <span className="text-[11px] uppercase text-[#98a0ae]">Supplier</span>
              <input value={supplier} onChange={(e) => setSupplier(e.target.value)} className="w-full h-10 px-3.5 rounded-xl bg-black/30 border border-white/10 text-white outline-none" />
            </label>
          </div>

          <label className="space-y-1 block">
            <span className="text-[11px] uppercase text-[#98a0ae]">Tags</span>
            <input value={tags} onChange={(e) => setTags(e.target.value)} className="w-full h-10 px-3.5 rounded-xl bg-black/30 border border-white/10 text-white outline-none" />
          </label>

          <div className="rounded-xl bg-black/25 border border-white/10 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] uppercase text-[#98a0ae]">Image</span>
              <div className="flex gap-1 bg-black/30 p-0.5 rounded-full border border-white/10">
                <button type="button" onClick={() => setImgTab("web")} className={`px-3 py-1 rounded-full text-[11px] uppercase ${imgTab === "web" ? "bg-[#2a2f3a] text-[#dfe31d]" : "text-[#98a0ae]"}`}>Web</button>
                <button type="button" onClick={() => setImgTab("camera")} className={`px-3 py-1 rounded-full text-[11px] uppercase ${imgTab === "camera" ? "bg-[#2a2f3a] text-[#dfe31d]" : "text-[#98a0ae]"}`}>Camera</button>
              </div>
            </div>

            {imgTab === "web" ? (
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input value={webQuery} onChange={(e) => setWebQuery(e.target.value)} className="flex-1 h-9 px-3 rounded-full bg-black/30 border border-white/10 text-xs text-white outline-none" />
                  <button type="button" onClick={handleWebSearch} className="h-9 px-4 rounded-full bg-[#2a2f3a] border border-[#dfe31d]/45 text-[#dfe31d] text-xs uppercase">Find</button>
                  <a
                    href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent((webQuery || `${brand} ${name}`).trim() + " product png")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3 rounded-full bg-white/5 border border-white/15 hover:border-[#dfe31d]/50 text-xs uppercase text-white flex items-center whitespace-nowrap"
                  >
                    Google ↗
                  </a>
                </div>
                {webStatus && <div className="text-[11px] uppercase text-[#98a0ae]">{webStatus}</div>}
                {webResults.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 max-h-40 overflow-y-auto">
                    {webResults.map((r) => (
                      <button
                        type="button"
                        key={r.url}
                        title={r.title}
                        onClick={() => { setImgUrl(r.url); setWhiteStage(r.white); }}
                        className={`h-20 rounded-lg bg-white p-1 border-2 flex flex-col items-center justify-center overflow-hidden ${imgUrl === r.url ? "border-[#dfe31d]" : "border-transparent hover:border-slate-300"}`}
                      >
                        <img src={r.url} alt={r.title} className="w-full h-14 object-contain" />
                        <span className="text-[9px] text-black truncate w-full text-center">{r.title}</span>
                      </button>
                    ))}
                  </div>
                )}
                <input value={imgUrl} onChange={(e) => setImgUrl(e.target.value)} type="url" className="w-full h-9 px-3 rounded-full bg-black/30 border border-white/10 text-xs text-white outline-none" />
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <label className="h-9 px-4 rounded-full bg-[#2a2f3a] border border-[#dfe31d]/45 text-[#dfe31d] text-xs uppercase flex items-center cursor-pointer">
                    Upload
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const r = new FileReader();
                        r.onload = () => processCameraImage(String(r.result));
                        r.readAsDataURL(f);
                      }}
                    />
                  </label>
                  {rawImgRef.current && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = !showEnhanced;
                        setShowEnhanced(next);
                        setImgUrl(next ? enhancedUrlRef.current : originalUrlRef.current);
                      }}
                      className="h-9 px-3 rounded-full bg-white/10 text-xs uppercase text-[#dfe31d]"
                    >
                      {showEnhanced ? "Enhanced" : "Original"}
                    </button>
                  )}
                </div>
                {rawImgRef.current && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] uppercase text-[#98a0ae]">
                      <span>Enhance</span>
                      <span className="text-[#dfe31d]">{enhanceVal}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={enhanceVal}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setEnhanceVal(v);
                        if (rawImgRef.current) {
                          applyEnhance(rawImgRef.current, v);
                          setImgUrl(showEnhanced ? enhancedUrlRef.current : originalUrlRef.current);
                        }
                      }}
                      className="w-full"
                    />
                  </div>
                )}
              </div>
            )}

            {imgUrl && (
              <div className="flex items-center gap-3 pt-2 border-t border-white/10">
                <img src={imgUrl} alt="" className="w-12 h-12 rounded-lg object-contain bg-white p-0.5 border border-[#dfe31d]/60" />
                <span className="flex-1 text-xs uppercase text-[#dfe31d] truncate">Ready</span>
                <button type="button" onClick={() => setImgUrl("")} className="px-2.5 py-1 rounded-full bg-white/10 text-xs text-white">×</button>
              </div>
            )}
          </div>

          {error && <div className="text-xs uppercase text-[#dfe31d]">{error}</div>}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 h-10 rounded-full bg-white/5 uppercase text-white">Cancel</button>
            <button type="submit" disabled={saving} className="flex-1 h-10 rounded-full bg-[#2a2f3a] border border-[#dfe31d]/55 uppercase text-[#dfe31d]">
              {saving ? "..." : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
