import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertCircle, CheckCircle2, Copy, RotateCcw } from "lucide-react";
import ConfirmDialog from "../../components/ConfirmDialog.jsx";

const steps = ["new", "printing", "completed"];
const labels = { new: "New", printing: "Printing", completed: "Completed", cancelled: "Cancelled" };

async function trackingRequest(token, options) {
  const response = await fetch(`/api/orders/track/${encodeURIComponent(token)}${options?.cancel ? "/cancel" : ""}`, {
    cache: "no-store",
    ...options?.fetch,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.message || "Unable to load this order.");
  return data;
}

export default function TrackingPage() {
  const { token } = useParams();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => {
    if (!message) return undefined;
    const timer = window.setTimeout(() => setMessage(""), 5000);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    const controller = new AbortController();
    let running = false;
    async function load() {
      if (running) return;
      running = true;
      try {
        const response = await fetch(`/api/orders/track/${encodeURIComponent(token)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) throw new Error(data?.message || "Tracking link is invalid.");
        setOrder(data);
        setError("");
      } catch (caught) {
        if (!controller.signal.aborted) setError(caught.message);
      } finally {
        running = false;
      }
    }
    load();
    const interval = setInterval(() => {
      if (!document.hidden) load();
    }, 10000);
    function visible() {
      if (!document.hidden) load();
    }
    document.addEventListener("visibilitychange", visible);
    return () => {
      controller.abort();
      clearInterval(interval);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [token]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/track/${encodeURIComponent(token)}`);
      setMessage("Tracking link copied.");
    } catch {
      setMessage("Copy unavailable. Save this page address.");
    }
  }

  async function cancelOrder() {
    setBusy(true);
    setConfirmCancel(false);
    setError("");
    setMessage("");
    try {
      const data = await trackingRequest(token, {
        cancel: true,
        fetch: {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirm: true }),
        },
      });
      setMessage(data.message);
      setOrder((current) => current ? { ...current, orderStatus: "cancelled" } : current);
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !order) {
    return (
      <>
        <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5">
          <section role="alert" className="max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
            <AlertCircle className="mx-auto text-red-600" size={38} />
            <h1 className="mt-3 text-xl font-bold">Unable to track order</h1>
            <p className="mt-2 text-sm text-slate-600">{error}</p>
          </section>
        </main>
      </>
    );
  }
  if (!order) {
    return <main className="flex min-h-screen items-center justify-center text-slate-600">Loading order…</main>;
  }

  const activeIndex = order.orderStatus === "ready" ? 1 : steps.indexOf(order.orderStatus);
  const cancelled = order.orderStatus === "cancelled";
  return (
    <>
      <ConfirmDialog
        open={confirmCancel}
        title="Cancel this order?"
        description="This stops the shop from processing the order and cannot be undone."
        confirmLabel="Cancel Order"
        cancelLabel="Keep Order"
        danger
        busy={busy}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={cancelOrder}
      />
      <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-5">
      <section className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-blue-700">{order.shopName}</p>
            <h1 className="mt-1 break-all text-2xl font-bold">{order.orderId}</h1>
            {order.dailyToken && <p className="mt-2 text-3xl font-bold text-blue-700">#{String(order.dailyToken).padStart(3,"0")}</p>}
          </div>
          <button type="button" onClick={copyLink} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold">
            <Copy size={16} /> Copy tracking link
          </button>
        </div>

        {order.orderStatus === "ready" && (
          <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-4 font-semibold text-emerald-800">
            <CheckCircle2 className="mr-2 inline" size={20} /> Ready for collection
          </p>
        )}
        {message && <p role="status" className="mt-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-900">{message}</p>}
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}

        <div className="mt-7" aria-label="Order progress">
          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {steps.map((step, index) => {
              const complete = !cancelled && activeIndex >= index;
              return (
                <li key={step} className={`rounded-xl border p-3 text-center text-sm font-semibold ${complete ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-500"}`}>
                  <span className="mx-auto mb-2 flex h-7 w-7 items-center justify-center rounded-full bg-current/10">{index + 1}</span>
                  {labels[step]}
                </li>
              );
            })}
          </ol>
          {cancelled && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800">Cancelled</p>}
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <p className="text-sm text-slate-600">Payment status</p>
          <strong className={order.paymentStatus === "received" ? "text-emerald-700" : "text-amber-800"}>
            {order.paymentStatus === "received" ? "Paid" : "Payment pending"}
          </strong>
        </div>

        <h2 className="mt-7 text-lg font-bold">Documents</h2>
        <div className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
          {order.files.map((file, index) => (
            <article key={`${file.name}-${index}`} className="py-4">
              <p className="break-all font-semibold">{file.name}</p>
              <p className="mt-1 text-sm text-slate-600">
                {file.colorMode === "bw" ? "Black & white" : "Colour"} · {file.sides === "double" ? "Double-sided" : "Single-sided"} · {file.paperSize} · {file.copies} {file.copies === 1 ? "copy" : "copies"}
              </p>
              <p className="mt-1 text-sm text-slate-600">{file.range ? `Pages ${file.range}` : "All pages"}</p>
            </article>
          ))}
        </div>

        {order.orderStatus === "new" && (
          <button type="button" disabled={busy} onClick={() => setConfirmCancel(true)} className="mt-6 w-full rounded-xl border border-red-300 px-4 py-3 font-semibold text-red-700 disabled:opacity-50">
            {busy ? "Cancelling…" : "Cancel order"}
          </button>
        )}
        {cancelled && order.slug && (
          <Link to={`/shop/${encodeURIComponent(order.slug)}/upload`} className="mt-6 flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white">
            <RotateCcw size={18} /> Create replacement order
          </Link>
        )}
      </section>
      </main>
    </>
  );
}
