import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Building2, Copy, Download, KeyRound, Pencil, Plus, RefreshCw, Search, Store, Users } from "lucide-react";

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
  const [editing, setEditing] = useState(null);
  const [shopQuery, setShopQuery] = useState("");
  const [shopStatus, setShopStatus] = useState("all");
  const [accountOpen, setAccountOpen] = useState(false);
  const [resetting, setResetting] = useState(null);
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [copyMessage, setCopyMessage] = useState("");

  useEffect(() => {
    if (!message) return undefined;
    const timer = window.setTimeout(() => setMessage(""), 5000);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (!copyMessage) return undefined;
    const timer = window.setTimeout(() => setCopyMessage(""), 3000);
    return () => window.clearTimeout(timer);
  }, [copyMessage]);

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

  useEffect(() => {
    function onVisible() {
      if (!document.hidden) load();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  async function copyShopUrl(url) {
    try {
      await navigator.clipboard.writeText(url);
      setCopyMessage("Customer URL copied.");
    } catch {
      setCopyMessage("Copy unavailable. Select and copy the URL.");
    }
  }

  async function register(event) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    setBusy("register");
    setError("");
    setMessage("");
    try {
      const formData = new FormData(event.currentTarget);
      const body = Object.fromEntries(formData);
      body.retentionHours = Number(body.retentionHours);
      body.storageLimitBytes = Number(body.storageLimitBytes);
      const result = await request("/shops", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      formElement.reset();
      setRegistering(false);
      setMessage(`Registered ${result.shop.shopName}. Shop ID: ${result.shop.shopId}`);
      await load();
    } catch (caught) {
      if (caught.status === 401) {
        navigate("/admin/login", { replace: true });
      } else {
        setError(caught.message);
      }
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
      if (caught.status === 401) navigate("/admin/login", { replace: true });
      else setError(caught.message);
    } finally {
      setBusy("");
    }
  }

  async function saveShop(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(editing.shopId);
    setError("");
    setMessage("");
    try {
      const form = new FormData(event.currentTarget);
      const body = Object.fromEntries(form);
      body.storageLimitGB = Number(body.storageLimitGB);
      body.retentionHours = Number(body.retentionHours);
      const result = await request(`/shops/${encodeURIComponent(editing.shopId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setEditing(null);
      setMessage(`Updated ${result.shop.shopName}.`);
      await load();
    } catch (caught) {
      if (caught.status === 401) navigate("/admin/login", { replace: true });
      else setError(caught.message);
    } finally {
      setBusy("");
    }
  }

  async function changeAccountPassword(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy("account");
    setError("");
    setMessage("");
    try {
      const body = Object.fromEntries(new FormData(event.currentTarget));
      const result = await request("/password/change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      form.reset();
      setAccountOpen(false);
      setShowPasswords(false);
      setMessage(result.message);
    } catch (caught) {
      if (caught.status === 401) {
        setAccountOpen(false);
        navigate("/admin/login", { replace: true });
      } else {
        setError(caught.message);
        form.reset();
        setShowPasswords(false);
      }
    } finally {
      setBusy("");
    }
  }

  async function resetOwnerPassword(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy("reset");
    setError("");
    setMessage("");
    setTemporaryPassword("");
    try {
      const body = Object.fromEntries(new FormData(event.currentTarget));
      const result = await request(`/shops/${encodeURIComponent(resetting.shopId)}/owner/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setTemporaryPassword(result.temporaryPassword);
      setMessage(result.message);
      form.reset();
    } catch (caught) {
      if (caught.status === 401) navigate("/admin/login", { replace: true });
      else setError(caught.message);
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
          <button
            type="button"
            onClick={() => setAccountOpen(!accountOpen)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 font-semibold"
          >
            <KeyRound size={17} /> Account
          </button>
        </div>
      </div>

      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
      {message && <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-4 text-emerald-800">{message}</p>}
      {copyMessage && <p role="status" className="mt-3 rounded-xl bg-blue-50 p-3 text-sm text-blue-800">{copyMessage}</p>}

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
      <label className="mt-3 flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={showPasswords} onChange={(event) => setShowPasswords(event.target.checked)} /> Show passwords
      </label>

      {accountOpen && (
        <form onSubmit={changeAccountPassword} className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold">Change administrator password</h2>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {[
              ["currentPassword", "Current password"],
              ["newPassword", "New password"],
              ["confirmPassword", "Confirm new password"],
            ].map(([name, label]) => (
              <label key={name} className="text-sm font-semibold">
                {label}
                <input name={name} type={showPasswords ? "text" : "password"} required minLength={12} maxLength={128} autoComplete="new-password" className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3" />
              </label>
            ))}
          </div>
          <div className="mt-5 flex justify-end gap-3">
            <button type="button" onClick={() => setAccountOpen(false)} className="rounded-xl border border-slate-300 px-4 py-3 font-semibold">Cancel</button>
            <button disabled={busy === "account"} className="rounded-xl bg-slate-900 px-5 py-3 font-semibold text-white disabled:opacity-50">
              {busy === "account" ? "Changing…" : "Change password"}
            </button>
          </div>
        </form>
      )}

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

      {editing && (
        <form onSubmit={saveShop} className="mt-6 rounded-2xl border border-blue-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold">Edit {editing.shopName}</h2>
          <p className="mt-1 text-sm text-slate-500">{editing.shopId} · {editing.slug}</p>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <label className="text-sm font-semibold">
              Shop name
              <input name="shopName" required maxLength={120} defaultValue={editing.shopName} className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>
            <label className="text-sm font-semibold">
              Owner name
              <input name="ownerName" required maxLength={100} defaultValue={editing.ownerName || ""} className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>
            <label className="text-sm font-semibold md:col-span-2">
              Address
              <textarea name="address" required maxLength={300} rows={2} defaultValue={editing.address} className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>
            <label className="text-sm font-semibold">
              Storage quota (GB)
              <input
                name="storageLimitGB"
                type="number"
                min={Math.max(0.1, (editing.storageUsedBytes || 0) / 1000 / 1000 / 1000)}
                max="1000"
                step="0.1"
                defaultValue={((editing.storageLimitBytes || 0) / 1000 / 1000 / 1000).toFixed(1)}
                required
                className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3"
              />
              <span className="mt-1 block text-xs font-normal text-slate-500">Current usage: {formatBytes(editing.storageUsedBytes)}</span>
            </label>
            <label className="text-sm font-semibold">
              Retention hours
              <input name="retentionHours" type="number" min="1" max="720" defaultValue={editing.retentionHours} required className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3" />
            </label>
          </div>
          <div className="mt-5 flex justify-end gap-3">
            <button type="button" onClick={() => setEditing(null)} className="rounded-xl border border-slate-300 px-4 py-3 font-semibold">Cancel</button>
            <button disabled={busy === editing.shopId} className="rounded-xl bg-slate-900 px-5 py-3 font-semibold text-white disabled:opacity-50">
              {busy === editing.shopId ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      )}

      {resetting && (
        <form onSubmit={resetOwnerPassword} className="mt-6 rounded-2xl border border-amber-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold">Reset owner password</h2>
          <p className="mt-1 text-sm text-slate-600">{resetting.shopName} · {resetting.shopId}</p>
          <label className="mt-5 block max-w-md text-sm font-semibold">
            Your administrator password
            <input name="administratorPassword" type="password" required maxLength={128} autoComplete="current-password" className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3" />
          </label>
          {temporaryPassword && (
            <div className="mt-4 rounded-xl bg-amber-50 p-4">
              <p className="text-sm font-semibold text-amber-900">Temporary password (copy once)</p>
              <code className="mt-1 block break-all text-lg">{temporaryPassword}</code>
              <p className="mt-2 text-xs text-amber-800">The owner must change this password at next login.</p>
            </div>
          )}
          <div className="mt-5 flex justify-end gap-3">
            <button type="button" onClick={() => { setResetting(null); setTemporaryPassword(""); }} className="rounded-xl border border-slate-300 px-4 py-3 font-semibold">Close</button>
            {!temporaryPassword && (
              <button disabled={busy === "reset"} className="rounded-xl bg-amber-700 px-5 py-3 font-semibold text-white disabled:opacity-50">
                {busy === "reset" ? "Resetting…" : "Generate temporary password"}
              </button>
            )}
          </div>
        </form>
      )}

      <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center">
          <h2 className="font-bold">Registered shops</h2>
          <label className="flex min-w-0 flex-1 items-center gap-2 sm:ml-auto sm:max-w-xs">
            <Search size={17} className="text-slate-400" />
            <input value={shopQuery} onChange={(event) => setShopQuery(event.target.value)} aria-label="Search shops" placeholder="Search name, ID or owner" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <select aria-label="Filter shop status" value={shopStatus} onChange={(event) => setShopStatus(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="all">All accounts</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="change">Password change required</option>
          </select>
        </div>
        {loading ? (
          <p className="p-5 text-slate-500">Loading shops…</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {shops
              .filter((shop) => {
                const query = shopQuery.trim().toLowerCase();
                const matches = !query || [shop.shopName, shop.shopId, shop.ownerName, shop.slug].some((value) =>
                  String(value || "").toLowerCase().includes(query)
                );
                const statusMatches =
                  shopStatus === "all" ||
                  (shopStatus === "active" && shop.isActive) ||
                  (shopStatus === "inactive" && !shop.isActive) ||
                  (shopStatus === "change" && shop.ownerMustChangePassword);
                return matches && statusMatches;
              })
              .map((shop) => (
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
                  <p className="mt-1 text-sm font-semibold text-emerald-700">{shop.completedOrderCount ?? 0} completed orders</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Registered {shop.registeredAt ? new Date(shop.registeredAt).toLocaleDateString() : "—"}
                    {shop.ownerMustChangePassword ? " · Owner password change required" : ""}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Customer URL</p>
                  <a href={shop.customerUrl} target="_blank" rel="noreferrer" className="mt-1 block break-all text-sm font-medium text-blue-700 underline">
                    {shop.customerUrl}
                  </a>
                  <button
                    type="button"
                    onClick={() => copyShopUrl(shop.customerUrl)}
                    className="mt-2 inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold"
                  >
                    <Copy size={14} /> Copy URL
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => { setResetting(shop); setTemporaryPassword(""); setError(""); setMessage(""); }}
                    className="inline-flex items-center gap-2 rounded-xl border border-amber-300 px-3 py-2 text-sm font-semibold text-amber-800"
                  >
                    <KeyRound size={16} /> Reset owner password
                  </button>
                  <button
                    type="button"
                    onClick={() => { setEditing(shop); setError(""); setMessage(""); }}
                    disabled={busy === shop.shopId}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                  >
                    <Pencil size={16} /> Edit
                  </button>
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
