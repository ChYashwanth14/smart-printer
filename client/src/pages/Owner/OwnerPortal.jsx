import OrderFiles from "./OrderFiles.jsx";
import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Printer, RefreshCw } from "lucide-react";

async function api(path,body) {
  const response = await fetch("/api/auth/"+path,body ? {
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
  } : {cache:"no-store"});
  const data = await response.json().catch(()=>null);
  if(!response.ok || !data) throw Object.assign(new Error(data?.message || "Check the backend connection."),{status:response.status});
  return data;
}

const button = "rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700 disabled:opacity-50";
const input = "mt-2 block w-full rounded-xl border border-slate-300 p-3 focus:outline-blue-600";

export default function OwnerPortal(){
  const go = useNavigate();
  const {pathname} = useLocation();
  const login = pathname.endsWith("/login");
  const [owner,setOwner] = useState(null);
  const [items,setItems] = useState(null);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [refresh,reload] = useState(0);
  const [show,setShow] = useState(false);

  useEffect(()=>{
    let live=true;
    setError(""); setItems(null); setOwner(null);
    async function load(){
      try {
        const user = await api("me");
        if(!live) return;
        setOwner(user);
        const data = await api("orders");
        if(live) setItems(data.items);
      } catch(e){
        if(!live) return;
        if(e.status===401){
          setOwner(null);
          if(!login) go("/owner/login",{replace:true});
        } else setError(e.message);
      }
    }
    if(!login) load();
    return ()=>{live=false;};
  },[go,login,refresh]);

  async function submit(event){
    event.preventDefault();
    if(busy) return;
    setBusy(true); setError("");
    try {
      const body=login ? Object.fromEntries(new FormData(event.currentTarget)) : {};
      await api(login?"login":"logout",body);
      setOwner(null); setItems(null);
      go(login?"/owner/dashboard":"/owner/login",{replace:true});
    } catch(e){ setError(e.message); }
    finally {setBusy(false);}
  }

  return <div className="min-h-screen bg-slate-50 text-slate-900">
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-4xl items-center gap-3 px-5 py-5">
        <Printer className="rounded-xl bg-blue-600 p-2 text-white" size={42}/>
        <div><strong className="text-lg">PrintNear</strong><p className="text-xs text-slate-500">Shop owner portal</p></div>
        {!login && <form className="ml-auto" onSubmit={submit}><button disabled={busy} className="font-medium text-blue-700">Sign out</button></form>}
      </div>
    </header>
    <main className="mx-auto max-w-4xl px-5 py-10">
      {error && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
      {login ? <form onSubmit={submit} className="mx-auto mt-8 max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
        <h1 className="text-3xl font-bold">Sign in to your shop</h1>
        <label className="block text-sm font-medium">Shop ID<input className={input} name="shopId" autoComplete="username" required maxLength={50} placeholder="SHOP001"/></label>
        <label className="block text-sm font-medium">Password<input className={input} type={show?"text":"password"} name="password" autoComplete="current-password" required maxLength={128}/></label>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/>Show password</label>
        <button className={button+" w-full"} disabled={busy}>{busy?"Signing in…":"Sign in"}</button>
      </form> : <>
        <p className="text-sm font-semibold text-blue-700">{owner?.shopId}</p>
        <h1 className="mt-1 text-3xl font-bold">{owner?.shopName || "Shop dashboard"}</h1>
        <div className="my-6 flex items-center justify-between">
          <h2 className="font-semibold">Recent orders</h2>
          <button disabled={busy} className="flex items-center gap-2 text-blue-700" onClick={()=>reload(n=>n+1)}><RefreshCw size={16}/>Refresh</button>
        </div>
        {!items && !error && <p>Loading orders…</p>}
        {items?.length===0 && <p>No orders yet.</p>}
        {items?.map(o=><article key={o.orderId} className="mb-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <h3 className="break-all text-lg font-semibold">{o.customerFolderName || "Untitled order"}</h3>
            <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold capitalize text-blue-800">{o.orderStatus}</span>
          </div>
          <p className="mt-2 font-mono text-sm">{o.orderId}</p>
          <p className="mt-3 text-sm text-slate-600">{o.printedPages??"—"} printed pages · {o.sheets??"—"} sheets · Payment {o.paymentStatus}</p>
          <p className="mt-2 text-xs text-slate-500">{new Date(o.createdAt).toLocaleString("en-IN")}</p>
          <OrderFiles orderId={o.orderId} />

        </article>)}
      </>}
    </main>
  </div>;
}
