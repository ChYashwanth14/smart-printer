
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import {
  Printer,
  MapPin,
  AlertCircle,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";

import { api } from "../../services/api";

function ShopPage() {
  const { slug } = useParams();

  const [shop, setShop] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    const fetchShop = async () => {
      try {
        setLoading(true);
        setError("");
        setShop(null);

        const response = await api.get(
          `/shops/${encodeURIComponent(slug)}`,
          {
            signal: controller.signal,
          }
        );

        setShop(response.data.data.shop);

      } catch (err) {
        if (err.code !== "ERR_CANCELED") {
          setError(
            err.response?.data?.message ||
            "Unable to load shop information."
          );
        }

      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchShop();

    return () => controller.abort();
  }, [slug]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <LoaderCircle
            className="mx-auto mb-4 animate-spin text-blue-600"
            size={36}
          />
          <p className="text-slate-600">
            Loading shop information...
          </p>
        </div>
      </div>
    );
  }

  if (error || !shop) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-5">
        <div className="max-w-md rounded-2xl bg-white p-8 text-center shadow-sm">
          <AlertCircle
            className="mx-auto mb-4 text-red-500"
            size={42}
          />

          <h1 className="text-xl font-bold text-slate-900">
            Shop unavailable
          </h1>

          <p className="mt-3 text-sm text-slate-600">
            {error || "This shop could not be found."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-5 py-4">

          <div className="rounded-xl bg-blue-600 p-2 text-white">
            <Printer size={24} />
          </div>

          <div>
            <h1 className="text-lg font-bold text-slate-900">
              PrintNear
            </h1>

            <p className="text-xs text-slate-500">
              Smart Document Printing
            </p>
          </div>

        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-12">

        <p className="mb-3 text-sm font-semibold uppercase tracking-wider text-blue-600">
          Welcome to
        </p>

        <h2 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          {shop.shopName}
        </h2>

        <p className="mt-4 leading-7 text-slate-600">
          Upload your documents and manage your printing
          requirements directly through this shop's portal.
        </p>

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">

          <div className="flex items-center gap-4">

            <div className="rounded-xl bg-blue-50 p-3 text-blue-600">
              <Printer size={28} />
            </div>

            <div>
              <h3 className="font-semibold text-slate-900">
                {shop.shopName}
              </h3>

              <p className="text-sm text-slate-500">
                Registered PrintNear shop
              </p>
            </div>

          </div>

          <div className="mt-6 flex items-start gap-3 border-t border-slate-100 pt-5">

            <MapPin
              size={19}
              className="mt-1 shrink-0 text-slate-400"
            />

            <p className="text-sm text-slate-600">
              {shop.address}
            </p>

          </div>

          <div className="mt-7 rounded-xl bg-blue-50 p-5">

            <div className="flex items-center gap-2 font-semibold text-blue-900">
              <ShieldCheck size={20} />
              Shop successfully identified
            </div>

            <p className="mt-2 text-sm leading-6 text-blue-800">
              You are connected to {shop.shopName}.
              Document uploading and printing options
              will be available in the next development phase.
            </p>

          </div>

          <Link
            to={`/shop/${slug}/upload`}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-4 font-semibold text-white transition hover:bg-blue-700"
          >
            <Printer size={20} />
            Upload Documents
          </Link>

        </section>

        <p className="mt-8 text-center text-xs text-slate-400">
          Powered by PrintNear
        </p>

      </main>
    </div>
  );
}

export default ShopPage;
