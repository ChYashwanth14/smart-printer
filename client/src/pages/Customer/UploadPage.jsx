// client/src/pages/Customer/UploadPage.jsx
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, CheckCircle2, Copy, FileText, LoaderCircle, Printer, Trash2, UploadCloud,
} from "lucide-react";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { api } from "../../services/api";

// Use the worker from the same installed package, with no external CDN.
async function loadPdfReader() {
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  return pdf;
}

const MAX_FILES = 10;
const MAX_BYTES = 50 * 1024 * 1024;
const formats = [".pdf", ".docx", ".jpg", ".jpeg", ".png"];
const defaults = { colorMode: "bw", sides: "single", paperSize: "A4", copies: "1" };
const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";
const primary = "flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-4 font-semibold text-white enabled:hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-400";
const secondary = "inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-blue-700 enabled:hover:bg-blue-50 disabled:opacity-50";

function fileKey(file) {
  return JSON.stringify([file.name, file.size, file.lastModified]);
}

function validCopies(value) {
  return /^([1-9][0-9]?|100)$/.test(value);
}

function formatSize(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(2) + " MB";
}

function quantity(n, unit) {
  return n.toLocaleString("en-IN") + " " + unit + (n === 1 ? "" : "s");
}

function newItem(file) {
  const pdf = /\.pdf$/i.test(file.name);
  const image = /\.(png|jpe?g)$/i.test(file.name);
  return {
    id: fileKey(file), file, settings: { ...defaults },
    pdf, counting: pdf, countError: "", pageCount: image ? 1 : null,
    // Ranges belong to one document and are never copied with Apply to All.
    pageMode: "all", range: "",
  };
}

// Parse 1-based PDF page numbers as intervals without expanding large ranges.
function pageSelection(item) {
  if (item.pageMode === "all") return { count: item.pageCount, label: "All pages" };
  const input = item.range.trim().replace(/[–—]/g, "-");
  if (!input) return { error: "Enter page numbers or choose All pages." };
  if (input.length > 500) return { error: "Use at most 500 characters." };
  let count = 0;
  let previous = 0;
  const labels = [];
  for (const part of input.split(",")) {
    const match = part.trim().match(/^([1-9]\d*)(?:\s*-\s*([1-9]\d*))?$/);
    if (!match) return { error: "Use positive page numbers separated by commas or a dash." };
    const start = Number(match[1]);
    const end = Number(match[2] ?? match[1]);
    if (start > item.pageCount || end > item.pageCount) {
      return { error: `This PDF only has ${quantity(item.pageCount, "page")}.` };
    }
    if (end < start) return { error: "Start each range with the smaller number." };
    if (start <= previous) return { error: "List pages in ascending order without repeats or overlaps." };
    count += end - start + 1;
    previous = end;
    labels.push(start === end ? String(start) : `${start}–${end}`);
  }
  return { count, label: "Pages " + labels.join(", ") };
}

function printPlan(item) {
  if (item.counting || item.countError || !validCopies(item.settings.copies)) return null;
  const pages = pageSelection(item);
  if (pages.error) return null;
  // Word files have no reliable page count until they are laid out for printing.
  if (pages.count === null) return { ...pages, printed: null, sheets: null };
  const copies = Number(item.settings.copies);
  const perCopy = item.settings.sides === "double" ? Math.ceil(pages.count / 2) : pages.count;
  return { ...pages, printed: pages.count * copies, sheets: perCopy * copies };
}

function PrintTotals({ items }) {
  const plans = items.map(printPlan);
  if (!plans.length || plans.some((plan) => !plan)) return null;
  const known = plans.filter((plan) => plan.printed !== null);
  const incomplete = known.length < plans.length;
  const printed = known.reduce((sum, plan) => sum + plan.printed, 0);
  const sheets = known.reduce((sum, plan) => sum + plan.sheets, 0);
  return (
    <div aria-live="polite" className="rounded-xl border border-blue-100 bg-blue-50 p-4">
      <h3 className="font-semibold text-blue-950">
        {incomplete ? (known.length ? "Subtotal excluding Word files" : "Page count unavailable") : "Print estimate"}
      </h3>
      {known.length > 0 && (
        <>
          <p className="mt-1 text-lg font-bold text-blue-900">
            {quantity(printed, "printed page")} · {quantity(sheets, "sheet")}
          </p>
          <p className="mt-1 text-sm text-blue-900">
            Includes all copies. Each copy starts on a fresh sheet.
          </p>
        </>
      )}
      {incomplete && <p className="mt-2 text-sm text-blue-900">Convert DOCX files to PDF to include them in the estimate.</p>}
    </div>
  );
}

// Read one PDF at a time. Removing a file or changing shops stops its count.
function usePageCounts(items, setItems) {
  const file = items.find((row) => row.counting)?.file;
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    let task;
    function close() {
      if (!task) return;
      const active = task;
      task = null;
      void active.destroy().catch(() => {});
    }
    function finish(pageCount, countError = "") {
      if (cancelled) return;
      setItems((rows) => rows.map((row) => row.file === file
        ? { ...row, counting: false, pageCount, countError }
        : row));
    }
    async function count() {
      try {
        const { getDocument } = await loadPdfReader();
        if (cancelled) return;
        const data = new Uint8Array(await file.arrayBuffer());
        if (cancelled) return;
        task = getDocument({ data, isEvalSupported: false });
        const pdf = await task.promise;
        if (!Number.isSafeInteger(pdf.numPages) || pdf.numPages < 1) throw new Error("No pages");
        finish(pdf.numPages);
      } catch (err) {
        finish(null, err?.name === "PasswordException"
          ? "This PDF requires a password. Remove it and choose an unlocked copy."
          : "Could not read this PDF. Remove it and choose a readable PDF.");
      } finally {
        close();
      }
    }
    count();
    return () => {
      cancelled = true;
      close();
    };
  }, [file, setItems]);
}

function PagePicker({ item, onPageChange, index }) {
  if (item.counting) return (
    <p role="status" className="flex items-center gap-2 text-sm text-blue-700">
      <LoaderCircle className="animate-spin" size={16} /> Counting pages…
    </p>
  );
  if (item.countError) return <p role="alert" className="text-sm text-red-700">{item.countError}</p>;
  if (item.pageCount === null) return (
    <p className="text-sm text-slate-600">Whole Word document. For page selection, export it as a PDF first.</p>
  );
  if (!item.pdf || item.pageCount === 1) return null;
  const { error } = pageSelection(item);
  const tipId = "range-help-" + index;
  return (
    <div className="space-y-3">
      <Options
        label="Pages to print"
        value={item.pageMode}
        choices={[["all", "All pages"], ["custom", "Custom range"]]}
        onChange={(pageMode) => onPageChange({ pageMode })}
      />
      {item.pageMode === "custom" && (
        <div>
          <label className="block text-sm font-medium text-slate-700">
            Page numbers
            <input
              type="text"
              value={item.range}
              autoComplete="off"
              spellCheck={false}
              aria-label={`Page range for ${item.file.name}`}
              aria-describedby={tipId}
              aria-invalid={Boolean(error)}
              placeholder={item.pageCount >= 4 ? "1, 3-4" : "1-2"}
              onChange={(event) => onPageChange({ range: event.target.value })}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-normal focus:ring-2 focus:ring-blue-500"
            />
          </label>
          <p id={tipId} className={error ? "mt-2 text-sm text-red-700" : "mt-2 text-sm text-slate-600"}>
            {error || `Use page numbers 1 to ${item.pageCount} in PDF order.`}
          </p>
        </div>
      )}
    </div>
  );
}

function Options({ label, value, choices, onChange }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-medium text-slate-700">{label}</legend>
      <div className="grid grid-cols-2 gap-2">
        {choices.map(([id, text]) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            onClick={() => onChange(id)}
            className={`rounded-xl border px-2 py-3 text-sm font-medium ${
              value === id
                ? "border-blue-600 bg-blue-50 text-blue-800"
                : "border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function SettingsCard({ item, index, change, onPageChange, remove }) {
  const plan = printPlan(item);
  const { file, settings } = item;
  const valid = validCopies(settings.copies);
  return (
    <article className={card} aria-label={`Document ${index + 1}: ${file.name}`}>
      <div className="mb-5 flex items-center gap-3 border-b border-slate-100 pb-4">
        <FileText size={24} className="shrink-0 text-blue-600" />
        <div className="min-w-0 flex-1">
          <h3 className="break-all font-semibold">{file.name}</h3>
          <p className="text-xs text-slate-500">
            {formatSize(file.size)}{item.pageCount ? " · " + quantity(item.pageCount, "page") : ""}
          </p>
        </div>
        <button
          type="button"
          aria-label={`Remove ${file.name}`}
          onClick={remove}
          className="rounded-lg p-3 text-slate-500 hover:bg-red-50 hover:text-red-700"
        >
          <Trash2 size={18} />
        </button>
      </div>

      <div className="space-y-4">
        <PagePicker item={item} index={index} onPageChange={onPageChange} />
        <Options
          label="Colour mode"
          value={settings.colorMode}
          choices={[["bw", "Black & White"], ["color", "Colour"]]}
          onChange={(colorMode) => change({ colorMode })}
        />
        <Options
          label="Printing sides"
          value={settings.sides}
          choices={[["single", "Single-sided"], ["double", "Double-sided"]]}
          onChange={(sides) => change({ sides })}
        />
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-sm font-medium text-slate-700">
            Paper size
            <select
              aria-label={`Paper size for ${file.name}`}
              value={settings.paperSize}
              onChange={(event) => change({ paperSize: event.target.value })}
              className="mt-1 block h-10 rounded-lg border border-slate-300 bg-white px-3"
            >
              {["A4", "A3", "Letter"].map((size) => <option key={size}>{size}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium text-slate-700">
            Copies
            <input
              type="text"
              inputMode="numeric"
              aria-label={`Copies for ${file.name}`}
              aria-invalid={!valid}
              value={settings.copies}
              onChange={(event) => change({ copies: event.target.value })}
              className="mt-1 block w-24 rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
          {plan && plan.count !== null && (
            <div className="text-sm text-slate-600">
              <p>{quantity(plan.count, "page")} per copy</p>
              <p className="font-semibold text-blue-800">{quantity(plan.printed, "printed page")} · {quantity(plan.sheets, "sheet")}</p>
            </div>
          )}
        </div>
        {!valid && <p role="alert" className="text-sm text-red-700">Enter a whole number from 1 to 100.</p>}
      </div>
    </article>
  );
}

export default function UploadPage() {
  const { slug } = useParams();
  // Switching shop URLs starts a new selection.
  return <ShopUpload key={slug} slug={slug} />;
}

function ShopUpload({ slug }) {
  const navigate = useNavigate();
  const [shop, setShop] = useState(null);
  const [shopError, setShopError] = useState("");
  const [items, setItems] = useState([]);
  const [sourceId, setSourceId] = useState("");
  const source = items.find((row) => row.id === sourceId) ?? items[0];
  const [notice, setNotice] = useState("");
  const [step, setStep] = useState("edit");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [trackingMessage, setTrackingMessage] = useState("");
  const [orderName, setOrderName] = useState("");
  // Reuse the same random key on uncertain retries until the user edits the selection.
  const requestId = useRef("");
  const sending = useRef(false);
  const heading = useRef(null);
  usePageCounts(items, setItems);
  const canReview = items.length > 0 && items.every((item) => printPlan(item) !== null);

  useEffect(() => {
    const controller = new AbortController();
    api.get(`/shops/${encodeURIComponent(slug)}`, { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (data?.data?.shop) setShop(data.data.shop);
        else setShopError("Shop unavailable.");
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setShopError(err.response?.data?.message || "Unable to load this shop.");
        }
      });
    return () => controller.abort();
  }, [slug]);

  useEffect(() => {
    heading.current?.focus();
  }, [step]);

  function selectFiles(event) {
    const chosen = Array.from(event.target.files || []);
    event.target.value = "";
    const next = [...items];
    const warnings = [];
    for (const file of chosen) {
      const dot = file.name.lastIndexOf(".");
      if (dot < 1 || !formats.includes(file.name.slice(dot).toLowerCase())) {
        warnings.push(`${file.name} has an unsupported format.`);
      } else if (file.size === 0 || file.size > MAX_BYTES) {
        warnings.push(`${file.name} is empty or exceeds 50 MB.`);
      } else if (next.some((item) => item.id === fileKey(file))) {
        warnings.push(`${file.name} is already selected.`);
      } else if (next.length >= MAX_FILES) {
        warnings.push("Select up to 10 files.");
        break;
      } else {
        next.push(newItem(file));
      }
    }
    setItems(next);
    setNotice(warnings.join(" "));
  }

  function update(id, patch) {
    setNotice("");
    setItems((prev) => prev.map((item) => item.id === id
      ? { ...item, settings: { ...item.settings, ...patch } }
      : item));
  }

  function updatePages(id, patch) {
    setNotice("");
    setItems((prev) => prev.map((item) => item.id === id ? { ...item, ...patch } : item));
  }

  function applyToAll() {
    if (items.length < 2 || !source || !validCopies(source.settings.copies)) return;
    setItems((prev) => prev.map((item) => ({ ...item, settings: { ...source.settings } })));
    setNotice(`Applied colour, sides, paper size and copies from ${source.file.name}. Page ranges stayed separate.`);
  }

  function goTo(next) {
    if (next === "edit") requestId.current = "";
    setNotice("");
    setError("");
    setStep(next);
  }

  async function upload() {
    if (!["review", "unknown"].includes(step) || !canReview || sending.current) return;
    sending.current = true;
    setProgress(0);
    goTo("sending");
    try {
      if (!requestId.current) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        requestId.current = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      }
      const body = new FormData();
      body.append("order", JSON.stringify({
        requestId: requestId.current,
        customerFolderName: orderName.trim(),
        files: items.map(({ settings, pageMode, range }) => ({
          ...settings,
          copies: Number(settings.copies),
          pageMode,
          range: pageMode === "custom" ? range.trim() : "",
        })),
      }));
      items.forEach(({ file }) => body.append("documents", file));
      const response = await api.post(
        `/orders/${encodeURIComponent(slug)}`,
        body,
        {
          timeout: 300000,
          headers: { "Content-Type": undefined },
          onUploadProgress: ({ loaded, total }) => {
            if (total) setProgress(Math.min(100, Math.floor(100 * loaded / total)));
          },
        }
      );
      const result = response.data?.data;
      if (!response.data?.success || !result?.orderId || result.shopId !== shop.shopId ||
          result.documentCount !== items.length ||
          typeof result.trackingToken !== "string" ||
          !/^[A-Za-z0-9_-]{43,128}$/.test(result.trackingToken)) {
        throw new Error("Order unconfirmed");
      }
      setReceipt(result);
      setStep("done");
    } catch (err) {
      const code = err.response?.status;
      const rejected = [400, 404, 409, 413].includes(code);
      const message = err.response?.data?.message;
      setError(typeof message === "string" ? message :
        "Order unconfirmed. Retry here using the same reference. Avoid starting another order.");
      setStep(rejected ? "review" : "unknown");
    } finally {
      sending.current = false;
    }
  }

  if (shopError) return <main role="alert" className="p-8 text-center text-red-700">{shopError}</main>;
  if (!shop) return (
    <main role="status" className="flex min-h-screen items-center justify-center gap-2">
      <LoaderCircle className="animate-spin text-blue-600" /> Loading shop…
    </main>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-5 py-4">
          <div className="rounded-xl bg-blue-600 p-2 text-white"><Printer size={22} /></div>
          <div>
            <p className="text-lg font-bold">PrintNear</p>
            <p className="text-sm text-slate-600">{shop.shopName}</p>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-8 sm:px-5">
        {step !== "sending" && (
          <Link to={`/shop/${encodeURIComponent(slug)}`} className="inline-flex items-center gap-2 text-sm text-blue-700">
            <ArrowLeft size={16} /> Back to shop
          </Link>
        )}
        <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold tracking-tight outline-none">
          {{ edit: "Choose your documents", review: "Review your order", sending: "Uploading files",
             done: "Order confirmed", unknown: "Order awaiting confirmation" }[step]}
        </h1>

        {step === "edit" && (
          <>
            <label className="flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed border-blue-300 bg-white px-4 py-8 text-center hover:bg-blue-50 focus-within:ring-2 focus-within:ring-blue-500">
              <UploadCloud size={36} className="mb-3 text-blue-600" />
              <span className="font-semibold">{items.length ? "Add documents" : "Choose documents"}</span>
              <span className="mt-1 text-sm text-slate-600">PDF, DOCX, JPG, JPEG or PNG</span>
              <span className="mt-1 text-xs text-slate-500">Up to 10 files · 50 MB each</span>
              <input type="file" multiple accept={formats.join(",")} onChange={selectFiles} className="sr-only" />
            </label>
            {items.length > 0 && (
              <>
                <label className="block text-sm font-semibold text-slate-800">
                  Order name <span className="font-normal text-slate-500">(optional)</span>
                  <input
                    type="text" maxLength={80} autoComplete="off" value={orderName}
                    onChange={(event) => setOrderName(event.target.value)}
                    placeholder="Assignment or project"
                    className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-normal"
                  />
                  <span className="mt-1 block font-normal text-slate-600">Use a short label. No personal details needed.</span>
                </label>
                <h2 className="text-lg font-semibold">Printing preferences · {items.length} of {MAX_FILES} files</h2>
              </>
            )}
            {items.length > 1 && (
              <section aria-label="Shared printing preferences" className="rounded-2xl border border-blue-100 bg-blue-50 p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <label className="min-w-0 flex-1 text-sm font-semibold text-slate-800">
                    Copy settings from
                    <select
                      value={source.id}
                      onChange={(event) => {
                        setSourceId(event.target.value);
                        setNotice("");
                      }}
                      className="mt-2 block h-11 w-full min-w-0 truncate rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal focus:ring-2 focus:ring-blue-500"
                    >
                      {items.map((row, index) => (
                        <option key={row.id} value={row.id}>{index + 1}. {row.file.name}</option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white enabled:hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-400"
                    disabled={!validCopies(source.settings.copies)}
                    onClick={applyToAll}
                    aria-describedby="settings-preview"
                  >
                    <Copy size={16} aria-hidden="true" /> Apply to All
                  </button>
                </div>
                <p id="settings-preview" className="mt-3 text-sm text-slate-700">
                  {validCopies(source.settings.copies) ? (
                    <>
                      {source.settings.colorMode === "bw" ? "Black & White" : "Colour"} ·{" "}
                      {source.settings.sides === "single" ? "Single-sided" : "Double-sided"} ·{" "}
                      {source.settings.paperSize} ·{" "}
                      {source.settings.copies} {source.settings.copies === "1" ? "copy" : "copies"}
                    </>
                  ) : "Enter 1 to 100 copies for the selected file before applying its settings."}
                </p>
                <p className="mt-1 text-xs text-slate-600">Page ranges stay separate for each file.</p>
              </section>
            )}
            {notice && <p role="status" className="break-words rounded-xl bg-blue-50 p-4 text-sm text-blue-900">{notice}</p>}
            {items.map((item, index) => (
              <SettingsCard
                key={item.id}
                item={item}
                index={index}
                change={(patch) => update(item.id, patch)}
                onPageChange={(patch) => updatePages(item.id, patch)}
                remove={() => {
                  if (sourceId === item.id) setSourceId("");
                  setItems((prev) => prev.filter((row) => row.id !== item.id));
                  setNotice("");
                }}
              />
            ))}
            <PrintTotals items={items} />
            <button type="button" className={primary} disabled={!canReview} onClick={() => goTo("review")}>
              Review documents
            </button>
            <p className="text-center text-sm text-slate-600">Your files stay on this device until you select Place order.</p>
          </>
        )}

        {step !== "edit" && (
          <>
            {step === "done" && (
              <section role="status" className="rounded-2xl border border-green-200 bg-green-50 p-5 text-green-900">
                <h2 className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 size={22} /> Order received by {shop.shopName}
                </h2>
                <p className="mt-4 text-sm">Show this order ID at the shop</p>
                <p className="mt-1 break-all font-mono text-2xl font-bold tracking-wide">{receipt.orderId}</p>
                {receipt.dailyToken && (
                  <p className="mt-3 text-sm font-semibold">Today's shop token: <span className="text-3xl font-bold text-green-800">#{String(receipt.dailyToken).padStart(3,"0")}</span></p>
                )}
                <p className="mt-3 text-sm">Save the ID before leaving this page. Pay directly at the shop.</p>
                {receipt.printedPages != null && receipt.sheets != null && (
                  <p className="mt-2 text-sm font-semibold">
                    {quantity(receipt.printedPages, "printed page")} · {quantity(receipt.sheets, "sheet")}
                  </p>
                )}
                {receipt.printedPages == null && <p className="mt-2 text-sm">Word page counts need shop confirmation.</p>}
                {receipt.trackingToken && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white"
                      onClick={() => navigate(`/track/${encodeURIComponent(receipt.trackingToken)}`)}
                    >
                      <Printer size={17} /> Track order
                    </button>
                    <button
                      type="button"
                      className="inline-flex items-center gap-2 rounded-xl border border-green-300 bg-white px-4 py-3 text-sm font-semibold text-green-800"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(`${window.location.origin}/track/${encodeURIComponent(receipt.trackingToken)}`);
                          setTrackingMessage("Tracking link copied.");
                        } catch {
                          setTrackingMessage("Copy unavailable. Save the Track Order link.");
                        }
                      }}
                    >
                      <Copy size={17} /> Copy tracking link
                    </button>
                  </div>
                )}
                {trackingMessage && <p role="status" className="mt-2 text-sm">{trackingMessage}</p>}
              </section>
            )}
            <section className={card}>
              <h2 className="break-words font-semibold">{orderName.trim() || "Your selection"}</h2>
              <ul className="divide-y divide-slate-100">
                {items.map((item) => {
                  const { id, file, settings } = item;
                  const plan = printPlan(item);
                  return (
                  <li key={id} className="py-4">
                    <p className="break-all font-medium">{file.name}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      {settings.colorMode === "bw" ? "Black & White" : "Colour"} ·{" "}
                      {settings.sides === "single" ? "Single-sided" : "Double-sided"} ·{" "}
                      {settings.paperSize} ·{" "}
                      {settings.copies} {settings.copies === "1" ? "copy" : "copies"}
                    </p>
                    <p className="mt-1 break-words text-sm font-medium text-blue-800">
                      {plan.count === null ? "Whole Word document · page count unavailable"
                        : `${plan.label} · ${quantity(plan.printed, "printed page")} · ${quantity(plan.sheets, "sheet")}`}
                    </p>
                  </li>
                  );
                })}
              </ul>
              <p className="border-t border-slate-200 pt-4 text-sm font-medium">
                Total file size · {formatSize(items.reduce((sum, row) => sum + row.file.size, 0))}
              </p>
            </section>
            {step !== "done" && <PrintTotals items={items} />}
            {step === "review" && (
              <p className="text-sm text-slate-600">
                Place order sends the complete original files and these print instructions to {shop.shopName}.
                Page ranges tell the shop which pages to print.
              </p>
            )}
            {step === "unknown" && (
              <button type="button" className={primary} onClick={upload}>
                Retry same order
              </button>
            )}
            {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
            {step === "review" && (
              <>
                <button type="button" className={secondary} onClick={() => goTo("edit")}>
                  <ArrowLeft size={16} /> Edit selection
                </button>
                <button type="button" className={primary} onClick={upload} disabled={!canReview}>
                  <Printer size={20} /> Place order
                </button>
              </>
            )}
            {step === "sending" && (
              <div role="status" className="rounded-xl bg-blue-50 p-4 text-blue-900">
                <p>{progress === 100 ? "Checking your files and saving the order…" : `Uploading… ${progress}%`}</p>
                <progress aria-label="Upload progress" max={100} value={progress} className="w-full accent-blue-600" />
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
