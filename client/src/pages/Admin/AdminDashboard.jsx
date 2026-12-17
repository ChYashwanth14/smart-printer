import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Building2, Download, Plus, RefreshCw, Store, Users } from "lucide-react";

async function request(path, options) {
  const response = await fetch(`/api/admin${path}`, {
    cache: "no-store",
    ...options,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw Object.assign(
      new Error(data?.message || "Could not reach the administrator service."),
      { status: response.status }
    );
  }
  return data;
}

const formatBytes = (bytes) => {
  if (!Number.isFinite(bytes) || bytes < 1) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1000)));
  return `${(bytes / 1000 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
};

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [counts, setCounts] = useState(null);
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [registering, setRegistering] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [dashboard, shopData] = await Promise.all([
        request("/dashboard"),
        request("/shops"),
      ]);
      setCounts(dashboard.counts);
      setShops(shopData.shops);
    } catch (caught) {
      if (caught.status === 401) {
        navigate("/admin/login", { replace: true });
        return;
      }
      setError(caught.message);
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function register(event) {
    event.preventDefault();
    if (busy) return;
    setBusy("register");
    setError("");
    setMessage("");
    try {
      const form = new FormData(event.currentTarget);
      const body = Object.fromEntries(form);
      body.retentionHours = Number(body.retentionHours);
      body.storageLimitBytes = Number(body.storageLimitBytes);
      const result = await request("/shops", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      event.currentTarget.reset();
      setRegistering(false);
      setMessage(`Registered ${result.shop.shopName}. Shop ID: ${result.shop.shopId}`);
      await load();
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy("");
    }
  }

  async function toggleShop(shop) {
    setBusy(shop.shopId);
    setError("");
    setMessage("");
    try {
      await request(`/shops/${encodeURIComponent(shop.shopId)}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !shop.isActive }),
      });
      setMessage(`${shop.shopName} ${shop.isActive ? "deactivated" : "activated"}.`);
      await load();
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy("");
    }
  }

  const cards = [
    { label: "Registered shops", value: counts?.shops ?? 0, icon: Building2 },
    { label: "Active shops", value: counts?.activeShops ?? 0, icon: Store },
    { label: "Active orders", value: counts?.activeOrders ?? 0, icon: Users },
    { label: "All orders", value: counts?.orders ?? 0, icon: Users },
  ];

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-slate-500">Platform overview</p>
          <h1 className="mt-1 text-3xl font-bold">Administrator dashboard</h1>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 font-semibold hover:border-slate-500"
          >
            <RefreshCw size={17} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => setRegistering(!registering)}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white"
          >
            <Plus size={17} /> Register shop
          </button>
        </div>
      </div>

      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
      {message && <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-4 text-emerald-800">{message}</p>}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(({ label, value, icon: Icon }) => (
          <article key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <Icon size={20} className="text-slate-500" />
              <strong className="text-3xl">{value}</strong>
            </div>
            <p className="mt-3 text-sm font-medium text-slate-600">{label}</p>
          </article>
        ))}
      </div>

      {registering && (
        <form onSubmit={register} className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold">Register printing shop</h2>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <label className="text-sm font-semibold">
              Shop name
              <input name="shopName" required maxLength={120} className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>
            <label className="text-sm font-semibold">
              Owner name
              <input name="ownerName" required maxLength={100} className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>
            <label className="text-sm font-semibold md:col-span-2">
              Address
              <textarea name="address" required maxLength={300} rows={2} className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>
            <label className="text-sm font-semibold">
              Owner password
              <input name="ownerPassword" type="password" required minLength={12} maxLength={128} autoComplete="new-password" className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>
            <label className="text-sm font-semibold">
              Storage limit (bytes)
              <input name="storageLimitBytes" type="number" min="1" defaultValue="3000000000" required className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>
            <label className="text-sm font-semibold">
              Retention hours
              <input name="retentionHours" type="number" min="1" max="720" defaultValue="48" required className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>
          </div>
          <div className="mt-5 flex justify-end gap-3">
            <button type="button" onClick={() => setRegistering(false)} className="rounded-xl border border-slate-300 px-4 py-3 font-semibold">Cancel</button>
            <button disabled={busy === "register"} className="rounded-xl bg-slate-900 px-5 py-3 font-semibold text-white disabled:opacity-50">
              {busy === "register" ? "Registering…" : "Register shop"}
            </button>
          </div>
        </form>
      )}

      <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="font-bold">Registered shops</h2>
        </div>
        {loading ? (
          <p className="p-5 text-slate-500">Loading shops…</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {shops.map((shop) => (
              <article key={shop._id} className="grid gap-4 p-5 lg:grid-cols-[minmax(180px,1fr)_minmax(280px,1.4fr)_auto] lg:items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <strong className="break-words">{shop.shopName}</strong>
                    <span className={`rounded-full px-2 py-1 text-xs font-semibold ${shop.isActive ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                      {shop.isActive ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-500">{shop.shopId} · {shop.ownerName || "Owner missing"}</p>
                  <p className="mt-1 text-sm text-slate-600">{shop.orderCount} orders · {formatBytes(shop.storageUsedBytes)} / {formatBytes(shop.storageLimitBytes)}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Customer URL</p>
                  <a href={shop.customerUrl} target="_blank" rel="noreferrer" className="mt-1 block break-all text-sm font-medium text-blue-700 underline">
                    {shop.customerUrl}
                  </a>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={`/api/admin/shops/${encodeURIComponent(shop.slug)}/qr`}
                    download={`${shop.slug}-qr.svg`}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                  >
                    <Download size={16} /> QR
                  </a>
                  <button
                    disabled={busy === shop.shopId}
                    onClick={() => toggleShop(shop)}
                    className={`rounded-xl px-3 py-2 text-sm font-semibold ${shop.isActive ? "text-red-700" : "bg-emerald-600 text-white"}`}
                  >
                    {busy === shop.shopId ? "Saving…" : shop.isActive ? "Deactivate" : "Activate"}
                  </button>
                </div>
              </article>
            ))}
            {!shops.length && <p className="p-5 text-slate-500">No registered shops.</p>}
          </div>
        )}
      </div>
    </section>
  );
}
