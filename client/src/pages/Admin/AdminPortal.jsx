import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import AdminDashboard from "./AdminDashboard";

async function adminRequest(path, options) {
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

const field = "mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 focus:border-blue-600 focus:outline-none";

export default function AdminPortal() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const login = pathname.endsWith("/login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [show, setShow] = useState(false);

  async function authenticate(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      if (login) {
        const formData = new FormData(form);
        await adminRequest("/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.fromEntries(formData)),
        });
        form.reset();
        setShow(false);
        navigate("/admin/dashboard", { replace: true });
      } else {
        await adminRequest("/logout", { method: "POST" });
        navigate("/admin/login", { replace: true });
      }
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-4">
          <div className="rounded-xl bg-slate-900 p-2 text-white">
            <ShieldCheck size={24} />
          </div>
          <div>
            <strong className="block">PrintNear</strong>
            <span className="text-xs text-slate-500">Administrator portal</span>
          </div>
          {!login && (
            <form className="ml-auto" onSubmit={authenticate}>
              <button disabled={busy} className="font-semibold text-slate-700 hover:text-red-700">
                Sign out
              </button>
            </form>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-8">
        {error && (
          <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-red-800">
            {error}
          </p>
        )}
        {login ? (
          <form
            onSubmit={authenticate}
            className="mx-auto mt-10 max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"
          >
            <h1 className="text-3xl font-bold">Administrator sign in</h1>
            <p className="mt-2 text-sm text-slate-600">
              Separate access for platform administration.
            </p>
            <label className="mt-6 block text-sm font-semibold">
              Username
              <input className={field} name="username" autoComplete="username" required maxLength={80} />
            </label>
            <label className="mt-5 block text-sm font-semibold">
              Password
              <input
                className={field}
                name="password"
                type={show ? "text" : "password"}
                autoComplete="current-password"
                required
                maxLength={128}
              />
            </label>
            <label className="mt-3 flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={show} onChange={(event) => setShow(event.target.checked)} />
              Show password
            </label>
            <button
              disabled={busy}
              className="mt-6 w-full rounded-xl bg-slate-900 px-5 py-3 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>
        ) : (
          <AdminDashboard />
        )}
      </main>
    </div>
  );
}
