import Queue from "./Queue.jsx";
import { useEffect, useState } from "react";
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
  const [mustChangePassword,setMustChangePassword]=useState(false);
  const [passwordMessage,setPasswordMessage]=useState("");
  const [accountOpen,setAccountOpen]=useState(false);

  useEffect(()=>{
    if(login) return;
    const controller=new AbortController();
    async function checkSession(){
      try{
        const response=await fetch("/api/auth/me",{cache:"no-store",signal:controller.signal});
        const data=await response.json().catch(()=>null);
        if([401,403].includes(response.status)){
          go("/owner/login",{replace:true});
          return;
        }
        if(response.ok&&data)setMustChangePassword(Boolean(data.mustChangePassword));
      }catch(error){
        if(error.name!=="AbortError") setError("Connection lost. Reconnect before continuing.");
      }
    }
    checkSession();
    const interval=setInterval(()=>{if(!document.hidden)checkSession();},30000);
    function visible(){if(!document.hidden)checkSession();}
    document.addEventListener("visibilitychange",visible);
    return ()=>{controller.abort();clearInterval(interval);document.removeEventListener("visibilitychange",visible);};
  },[login,go]);

  async function submit(event){
    event.preventDefault();
    if(busy) return;
    const form=event.currentTarget;
    setBusy(true); setError("");
    try {
      const body=login ? Object.fromEntries(new FormData(form)) : {};
      await api(login?"login":"logout",body);
      setShow(false);
      if(login) form.reset();
      go(login?"/owner/dashboard":"/owner/login",{replace:true});
    } catch(e){ setError(e.message); }
    finally {setBusy(false);}
  }

  async function changePassword(event){
    event.preventDefault();
    if(busy)return;
    const form=event.currentTarget;
    setBusy(true);setError("");setPasswordMessage("");
    try{
      const body=Object.fromEntries(new FormData(event.currentTarget));
      if(body.newPassword!==body.confirmPassword)throw new Error("New password and confirmation do not match.");
      const data=await api("password/change",body);
      setPasswordMessage(data.message||"Password changed successfully.");
      setMustChangePassword(false);
      setAccountOpen(false);
      setShow(false);
      form.reset();
    }catch(e){
      if([401,403].includes(e.status)){
        setAccountOpen(false);
        setShow(false);
        form.reset();
        go("/owner/login",{replace:true});
      }else setError(e.message);
    }
    finally{setBusy(false);}
  }

  return <div className="min-h-screen bg-slate-50 text-slate-900">
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-4xl items-center gap-3 px-5 py-5">
        <Printer className="rounded-xl bg-blue-600 p-2 text-white" size={42}/>
        <div><strong className="text-lg">PrintNear</strong><p className="text-xs text-slate-500">Shop owner portal</p></div>
        {!login && <div className="ml-auto flex gap-3">
          <button type="button" onClick={()=>setAccountOpen(!accountOpen)} className="font-medium text-slate-700">Account</button>
          <form onSubmit={submit}><button disabled={busy} className="font-medium text-blue-700">Sign out</button></form>
        </div>}
      </div>
    </header>
    <main className="mx-auto max-w-4xl px-5 py-10">
      {error && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
      {accountOpen && !mustChangePassword && (
        <form onSubmit={changePassword} className="mb-6 space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold">Change password</h2>
          {passwordMessage&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{passwordMessage}</p>}
          <div className="grid gap-4 md:grid-cols-3">
            <label className="block text-sm font-medium">Current password<input className={input} name="currentPassword" type={show?"text":"password"} required minLength={12} maxLength={128} autoComplete="current-password"/></label>
            <label className="block text-sm font-medium">New password<input className={input} name="newPassword" type={show?"text":"password"} required minLength={12} maxLength={128} autoComplete="new-password"/></label>
            <label className="block text-sm font-medium">Confirm new password<input className={input} name="confirmPassword" type={show?"text":"password"} required minLength={12} maxLength={128} autoComplete="new-password"/></label>
          </div>
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/>Show passwords</label>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={()=>setAccountOpen(false)} className="rounded-xl border border-slate-300 px-4 py-3 font-semibold">Cancel</button>
            <button className={button} disabled={busy}>{busy?"Changing…":"Change password"}</button>
          </div>
        </form>
      )}
      {login ? <form onSubmit={submit} className="mx-auto mt-8 max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
        <h1 className="text-3xl font-bold">Sign in to your shop</h1>
        <label className="block text-sm font-medium">Shop ID<input className={input} name="shopId" autoComplete="username" required maxLength={50} placeholder="SHOP001"/></label>
        <label className="block text-sm font-medium">Password<input className={input} type={show?"text":"password"} name="password" autoComplete="current-password" required maxLength={128}/></label>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/>Show password</label>
        <button className={button+" w-full"} disabled={busy}>{busy?"Signing in…":"Sign in"}</button>
        <p className="text-center text-sm text-slate-600">Forgot your password? Contact the administrator to reset it.</p>
      </form> : mustChangePassword ? (
        <form onSubmit={changePassword} className="mx-auto max-w-md space-y-5 rounded-2xl border border-amber-200 bg-white p-7 shadow-sm">
          <h1 className="text-2xl font-bold">Change temporary password</h1>
          <p className="text-sm text-slate-600">Use the temporary password from the administrator as the current password.</p>
          {passwordMessage&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{passwordMessage}</p>}
          <label className="block text-sm font-medium">Current password<input className={input} name="currentPassword" type={show?"text":"password"} required minLength={12} maxLength={128} autoComplete="current-password"/></label>
          <label className="block text-sm font-medium">New password<input className={input} name="newPassword" type={show?"text":"password"} required minLength={12} maxLength={128} autoComplete="new-password"/></label>
          <label className="block text-sm font-medium">Confirm new password<input className={input} name="confirmPassword" type={show?"text":"password"} required minLength={12} maxLength={128} autoComplete="new-password"/></label>
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/>Show passwords</label>
          <button className={button+" w-full"} disabled={busy}>{busy?"Changing…":"Change password"}</button>
        </form>
      ) : <Queue signingOut={busy} />}
    </main>
  </div>;
}
