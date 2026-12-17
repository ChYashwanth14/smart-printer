import Queue from "./Queue.jsx";
import { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Printer } from "lucide-react";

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
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [show,setShow] = useState(false);

  async function submit(event){
    event.preventDefault();
    if(busy) return;
    setBusy(true); setError("");
    try {
      const body=login ? Object.fromEntries(new FormData(event.currentTarget)) : {};
      await api(login?"login":"logout",body);
      setShow(false);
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
      </form> : <Queue signingOut={busy} />}
    </main>
  </div>;
}
