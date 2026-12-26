"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload = mode === "login" ? { email, password } : { name, email, password };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed");
        setLoading(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error");
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl glass p-7 space-y-6 view-enter">
        <div className="flex items-end justify-between">
          <div>
            <div className="wordmark text-2xl uppercase text-white inline-flex items-baseline gap-0.5">
              <span>Product</span>
              <span className="text-[#dfe31d]">Get</span>
            </div>
            <h1 className="title-reveal text-4xl uppercase leading-none mt-2">
              {mode === "login" ? "Sign In" : "Register"}
            </h1>
          </div>
          <span className="outline-num text-3xl leading-none">
            {mode === "login" ? "01" : "02"}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === "register" && (
            <label className="block space-y-1">
              <span className="text-xs uppercase text-[#98a0ae]">Name</span>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-11 px-4 rounded-xl bg-black/30 border border-white/10 text-white outline-none focus:border-[#dfe31d]/60"
              />
            </label>
          )}

          <label className="block space-y-1">
            <span className="text-xs uppercase text-[#98a0ae]">Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full h-11 px-4 rounded-xl bg-black/30 border border-white/10 text-white outline-none focus:border-[#dfe31d]/60"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs uppercase text-[#98a0ae]">Password</span>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full h-11 px-4 rounded-xl bg-black/30 border border-white/10 text-white outline-none focus:border-[#dfe31d]/60"
            />
          </label>

          {error && (
            <div className="text-xs uppercase text-[#dfe31d] px-3 py-2 rounded-xl bg-black/40 border border-[#dfe31d]/40">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-full bg-[#2a2f3a] border border-[#dfe31d]/55 text-[#dfe31d] uppercase tracking-widest hover:bg-[#323846] disabled:opacity-60 transition"
          >
            {loading ? "..." : mode === "login" ? "Enter" : "Create"}
          </button>
        </form>

        <div className="flex items-center justify-between text-xs uppercase text-[#98a0ae] pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => {
              setMode(mode === "login" ? "register" : "login");
              setError("");
            }}
            className="hover:text-white transition"
          >
            {mode === "login" ? "Create account" : "Back to login"}
          </button>
          <span className="text-[11px] opacity-70">admin@protech.in / admin123</span>
        </div>
      </div>
    </main>
  );
}
