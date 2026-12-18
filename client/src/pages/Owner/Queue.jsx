import {useEffect,useRef,useState} from "react";
import {useNavigate} from "react-router-dom";
import {Bell,BellOff,RefreshCw,Search} from "lucide-react";
import OrderFiles from "./OrderFiles.jsx";
import ConfirmDialog from "../../components/ConfirmDialog.jsx";

const labels={all:"All orders",new:"New",printing:"Printing",ready:"Ready",completed:"Completed",cancelled:"Cancelled",pending:"Unpaid"};
const colors={new:"bg-blue-50 text-blue-800",printing:"bg-amber-50 text-amber-900",ready:"bg-teal-50 text-teal-800",completed:"bg-slate-100 text-slate-700",cancelled:"bg-red-50 text-red-800"};
const nextAction={new:"start",printing:"complete",ready:"complete"};
const btn="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold hover:border-blue-500 disabled:opacity-50";
const stamp=t=>new Date(t).toLocaleString("en-IN",{day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit"});
const endpoint="/api/auth/orders";

async function request(path,options){
  const r=await fetch(endpoint+path,{cache:"no-store",...options});
  const json=await r.json().catch(()=>null);
  if(!r.ok||!json)throw Object.assign(new Error(json?.message||"Could not reach the shop server."),{status:r.status});
  return json;
}
function chime(ctx){
  if(!ctx || ctx.state!=="running") return;
  const osc=ctx.createOscillator(),gain=ctx.createGain();
  osc.connect(gain);gain.connect(ctx.destination);
  osc.frequency.value=740;
  osc.frequency.setValueAtTime(988,ctx.currentTime+0.12);
  gain.gain.value=.09;
  gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.48);
  osc.start();osc.stop(ctx.currentTime+.5);
}
function retention(o,time){
  const minutes=Math.ceil((Date.parse(o.expiresAt)-time)/60000);
  return minutes<=0?"File access expired":"File access ends in "+Math.floor(minutes/60)+"h "+minutes%60+"m · "+stamp(o.expiresAt);
}

export default function Queue({signingOut}){
  const go=useNavigate();
  const [data,setData]=useState(null);
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState({status:"all",q:"",page:1});
  const [tick,reload]=useState(0);
  const [pending,setPending]=useState("");
  const [problem,setProblem]=useState("");
  const [message,setMessage]=useState("");
  const [confirmation,setConfirmation]=useState(null);
  const [view,setView]=useState("live");
  const [preset,setPreset]=useState("today");
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [report,setReport]=useState(null);
  const [sound,setSound]=useState(false);
  const [clock,setClock]=useState(Date.now);
  const audio=useRef(null), recent=useRef(null), saving=useRef(false);
  const shop=useRef(null);
  const params=new URLSearchParams({...filter,view,preset:from||to?"":preset,from,to}).toString();
  const current=data?.key===params;
  const locked=signingOut||!!pending||!current||!!problem;
  function sync(){reload(x=>x+1);}

  useEffect(()=>{
    const t=setTimeout(()=>setFilter(f=>f.q===query.trim()?f:{...f,q:query.trim(),page:1}),300);
    return ()=>clearTimeout(t);
  },[query]);
  useEffect(()=>{
    if(view!=="reports")return;
    const controller=new AbortController();
    const search=new URLSearchParams({preset:from||to?"":preset,from,to}).toString();
    fetch("/api/auth/orders/report?"+search,{cache:"no-store",signal:controller.signal})
      .then(async response=>{const data=await response.json().catch(()=>null);if(!response.ok)throw Object.assign(new Error(data?.message||"Unable to load report."),{status:response.status});return data;})
      .then(setReport)
      .catch(error=>{if(!controller.signal.aborted)setProblem(error.status===401?"Please sign in again.":error.message);});
    return ()=>controller.abort();
  },[view,preset,from,to]);
  useEffect(()=>{
    if(!message)return;
    const timer=setTimeout(()=>setMessage(""),5000);
    return ()=>clearTimeout(timer);
  },[message]);
  useEffect(()=>()=>{audio.current?.close();},[]);
  useEffect(()=>{
    if(signingOut||pending) return;
    const controller=new AbortController();
    let running=false;
    async function load(){
      if(running||saving.current) return;
      running=true;
      try{
        const d=await request("?"+params,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
        if(controller.signal.aborted||saving.current) return;
        if(shop.current && shop.current!==d.shopId){window.location.reload();return;}
        shop.current=d.shopId;
        if(recent.current && d.recent.some(id=>!recent.current.has(id)) && filter.status!=="new"){
          setMessage("New order received. Select New to see the queue.");
          chime(audio.current);
        }
        if(!recent.current)recent.current=new Set();
        d.recent.forEach(id=>recent.current.add(id));
        if(recent.current.size>1000)recent.current=new Set(d.recent);
        const at=Date.now();
        setClock(at);
        setData({...d,key:params,at});
        setProblem("");
        if(!d.items.length && filter.page>1)setFilter(f=>({...f,page:1}));
      }catch(e){
        if(controller.signal.aborted)return;
        if(e.status===401){go("/owner/login",{replace:true});return;}
        if(e.status===403){setProblem("Change the temporary password before using the owner portal.");return;}
        setProblem("Updates paused. Check your connection or click Refresh.");
      }finally{running=false;}
    }
    load();
    const interval=setInterval(()=>{setClock(Date.now());if(!document.hidden)load();},10000);
    function visible(){if(!document.hidden)load();}
    document.addEventListener("visibilitychange",visible);
    return ()=>{controller.abort();clearInterval(interval);document.removeEventListener("visibilitychange",visible);};
  },[params,filter.page,filter.status,tick,go,pending,signingOut]);

  async function toggleSound(){
    if(audio.current){audio.current.close();audio.current=null;setSound(false);return;}
    try{
      const ctx=new AudioContext();
      await ctx.resume();audio.current=ctx;chime(ctx);setSound(true);
    }catch{setMessage("Sound unavailable. Check browser audio permissions.");}
  }
  async function update(o,action){
    if(saving.current||locked)return;
    if(action==="cancel"||action==="pay"||action==="complete"||action==="complete_paid"||action==="complete_pending"){
      const label=o.customerFolderName||o.orderId;
      setConfirmation({
        order:o,
        action,
        title:action==="cancel"?"Cancel order":action==="pay"?"Record payment":"Complete order",
        description:action==="cancel"
          ? `Cancel ${label}? This closes file access immediately and cannot be undone.${o.paymentStatus==="received"?" Payment was received; handle any refund separately.":""}`
          : action==="pay"
            ? `Record payment received for ${label}? This changes payment status only.`
            : `Confirm collection for ${label}? File access ends in 48 hours.${o.paymentStatus==="pending"?" Payment will remain pending.":""}`,
        confirmLabel:action==="cancel"?"Cancel Order":action==="pay"?"Record Payment":action==="complete_paid"?"Complete & Mark Paid":action==="complete_pending"?"Complete — Payment Pending":"Complete Order",
        danger:action==="cancel",
      });
      return;
    }
    await performUpdate(o,action);
  }

  async function performUpdate(o,action){
    saving.current=true;
    setPending(o.orderId);setMessage("");
    try{
      await request("/"+o.orderId+"/change",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action,orderStatus:o.orderStatus,paymentStatus:o.paymentStatus}),signal:AbortSignal.timeout(15000)});
      setMessage(o.orderId+" · "+({pay:"Payment recorded",start:"Printing started",ready:"Existing ready order",complete:"Order completed",complete_paid:"Completed and marked paid",complete_pending:"Completed — payment pending",cancel:"Order cancelled"})[action]);
    }catch(e){
      if(e.status===401)go("/owner/login",{replace:true});
      else if(e.status===403)setProblem("Change the temporary password before using the owner portal.");
      else setProblem(e.status===409?e.message:"Update unconfirmed. Check the refreshed status before retrying.");
    }finally{saving.current=false;setPending("");sync();}
  }
  const time=data?data.now+clock-data.at:clock;
  const page=filter.page;
  const pages=data?Math.ceil(data.total/data.perPage):0;
  return <>
    <ConfirmDialog
      open={!!confirmation}
      title={confirmation?.title}
      description={confirmation?.description}
      confirmLabel={confirmation?.confirmLabel}
      cancelLabel="Keep Order"
      danger={confirmation?.danger}
      busy={!!pending}
      onCancel={()=>setConfirmation(null)}
      onConfirm={async()=>{
        const selected=confirmation;
        setConfirmation(null);
        await performUpdate(selected.order,selected.action);
      }}
    />
    <section>
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-sm font-bold tracking-wide text-blue-700">{data?.shopId}</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">{data?.shopName||"Shop dashboard"}</h1></div>
      <div className="flex gap-2">
        <button className={btn} onClick={toggleSound} aria-pressed={sound}>{sound?<Bell className="inline" size={16}/>:<BellOff className="inline" size={16}/>} Sound {sound?"on":"off"}</button>
        <button className={btn} disabled={!!pending} onClick={sync}><RefreshCw size={15} className="inline"/> Refresh</button>
      </div>
    </div>
    <p className="mt-3 text-xs text-slate-500">Updates every 10 seconds while visible {data && "· Last checked "+new Date(data.at).toLocaleTimeString()}</p>
    {problem && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-800">{problem}</p>}
    <div className="mt-5 flex gap-2">
      {[["live","Live Queue"],["history","Order History"],["reports","Reports"]].map(([key,label])=>
        <button key={key} type="button" onClick={()=>setView(key)} className={"rounded-xl px-4 py-2 text-sm font-semibold "+(view===key?"bg-blue-600 text-white":"border border-slate-300 bg-white")}>{label}</button>
      )}
    </div>
    {(view==="history"||view==="live") && <div className="mt-4 flex flex-wrap gap-3">
      <select aria-label="Order date range" value={preset} onChange={e=>{setPreset(e.target.value);setFrom("");setTo("");}} className={btn}>
        <option value="">Any date</option><option value="today">Today</option><option value="yesterday">Yesterday</option><option value="last7">Last 7 days</option><option value="thisMonth">This Month</option><option value="lastMonth">Last Month</option>
      </select>
      <label className="text-sm">From <input type="date" value={from} onChange={e=>setFrom(e.target.value)} className="ml-2 rounded-lg border px-3 py-2"/></label>
      <label className="text-sm">To <input type="date" value={to} onChange={e=>setTo(e.target.value)} className="ml-2 rounded-lg border px-3 py-2"/></label>
    </div>}
    {data?.daily && view!=="reports" && <div className="my-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
      {[["received","Orders today"],["new","Currently New"],["printing","Currently Printing"],["completed","Completed today"],["cancelled","Cancelled today"]].map(([key,label])=>
        <button key={key} type="button" onClick={()=>{setView(key==="completed"||key==="cancelled"?"history":"live");setFilter({...filter,status:key==="completed"? "completed":key==="cancelled"? "cancelled":key==="new"? "new":key==="printing"? "printing":"all",page:1});}}
          className="rounded-2xl border border-slate-200 bg-white p-4 text-left">
          <span className="block text-xs font-semibold text-slate-500">{label}</span>
          <strong className="mt-1 block text-2xl">{data.daily[key]||0}</strong>
        </button>
      )}
    </div>}
    {view==="reports" && <div className="my-5 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap gap-3">
        <select aria-label="Report date range" value={preset} onChange={e=>{setPreset(e.target.value);setFrom("");setTo("");}} className={btn}>
          <option value="today">Today</option><option value="yesterday">Yesterday</option><option value="last7">Last 7 days</option><option value="thisMonth">This Month</option><option value="lastMonth">Last Month</option>
        </select>
        <label className="text-sm">From <input type="date" value={from} onChange={e=>setFrom(e.target.value)} className="ml-2 rounded-lg border px-3 py-2"/></label>
        <label className="text-sm">To <input type="date" value={to} onChange={e=>setTo(e.target.value)} className="ml-2 rounded-lg border px-3 py-2"/></label>
      </div>
      {!report ? <p className="mt-5 text-sm text-slate-500">Loading report…</p> : <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[["Orders received",report.ordersReceived],["Completed",report.completedOrders],["Cancelled",report.cancelledOrders],["Outstanding",report.outstandingOrders],
          ["Printed pages",report.printedPages],["Sheets",report.sheets],["B&W pages",report.bwPages],["Colour pages",report.colorPages],
          ["Paid",report.paidCount],["Payment pending",report.pendingPaymentCount]].map(([label,value])=>
          <article key={label} className="rounded-xl bg-slate-50 p-4"><p className="text-sm text-slate-500">{label}</p><strong className="mt-1 block text-2xl">{value}</strong></article>
        )}
      </div>}
    </div>}
    {view!=="reports" && <>
    <div className="my-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {["new","printing","ready","completed"].map(s=><button key={s} onClick={()=>setFilter({...filter,status:s,page:1})}
        className={"rounded-2xl border bg-white p-4 text-left shadow-sm "+(filter.status===s?"border-blue-600":"border-slate-200")}>
        <span className="block text-sm font-medium text-slate-600">{labels[s]}</span>
        <strong className="mt-1 block text-3xl">{data?.counts[s]??0}</strong>
      </button>)}
    </div>
    <div className="mb-4 flex flex-wrap gap-2">
      <label className="flex min-w-0 flex-auto items-center gap-2 rounded-xl border border-slate-200 bg-white px-3">
        <Search size={18}/><input aria-label="Find order" placeholder="Token, order ID or name" type="search" maxLength={80} className="w-full min-w-0 py-3" value={query} onChange={e=>setQuery(e.target.value)}/>
      </label>
      <select aria-label="Order filter" value={filter.status} className={btn} onChange={e=>setFilter({...filter,status:e.target.value,page:1})}>
        {Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v} ({data?.counts[k]??0})</option>)}
      </select>
    </div>
    {message&&<div role="status" className="mb-4 flex justify-between gap-3 rounded-xl bg-blue-50 p-3 text-sm text-blue-900">{message}<button onClick={()=>setMessage("")}>Dismiss</button></div>}
    {!current&&!problem&&<p>Loading orders…</p>}
    {current&&!data.total&&<p className="py-6">No matching orders. <button className="text-blue-700" onClick={()=>{setQuery("");setFilter({q:"",page:1,status:"all"});}}>Clear filters</button></p>}
    {current && data.items.map(o=>{
      const s=o.orderStatus,paid=o.paymentStatus==="received",cancelled=s==="cancelled";
      const next=nextAction[s];
      const todayKey=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(data.now));
      const receivedKey=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(o.createdAt));
      const earlier=s==="new"||s==="printing"||s==="ready"?receivedKey!==todayKey:false;
      return <article key={o.orderId} className="mb-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            {o.dailyToken && <p className="mb-1 text-2xl font-bold text-blue-700">#{String(o.dailyToken).padStart(3,"0")}</p>}
            <h2 className="break-all text-xl font-bold">{o.customerFolderName||"Untitled order"}</h2>
          </div>
          <span className={"rounded-full px-3 py-1 text-sm font-semibold "+colors[s]}>{labels[s]}</span>
        </div>
        <p className="mt-1 text-sm text-slate-500"><span className="font-mono">{o.orderId}</span> · {stamp(o.createdAt)}</p>
        {earlier&&<p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">Earlier pending order — received before today</p>}
        <p className="mt-3 text-sm">{o.fileCount} {o.fileCount===1?"file":"files"} · {o.printedPages??"—"} printed pages · {o.sheets??"—"} sheets</p>
        <p className={"mt-2 text-sm font-semibold "+(paid?"text-emerald-700":"text-amber-800")}>{paid?"Paid":cancelled?"No payment recorded":"Payment pending"}</p>
        {cancelled && <p className="text-sm">File access closed.{paid?" Check refund separately.":""}</p>}
        {s==="completed"&&o.expiresAt&&<p className="mt-2 text-sm">{retention(o,time)}</p>}
        <OrderFiles orderId={o.orderId} orderStatus={s}/>
        {!cancelled && (next||!paid) && <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
          {s==="new"&&<button disabled={locked} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" onClick={()=>update(o,"start")}>Start printing</button>}
          {(s==="printing"||s==="ready")&&paid&&<button disabled={locked} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" onClick={()=>update(o,"complete")}>Complete Order</button>}
          {(s==="printing"||s==="ready")&&!paid&&<>
            <button disabled={locked} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" onClick={()=>update(o,"complete_paid")}>Complete &amp; Mark Paid</button>
            <button disabled={locked} className={btn} onClick={()=>update(o,"complete_pending")}>Complete — Payment Pending</button>
          </>}
          {!paid&&s==="new"&&<button disabled={locked} className={btn} onClick={()=>update(o,"pay")}>Payment Received</button>}
          {!paid&&(s==="printing"||s==="ready"||s==="completed")&&<button disabled={locked} className={btn} onClick={()=>update(o,"pay")}>Payment Received</button>}
          {next&&<button disabled={locked} className="ml-auto text-sm text-red-700" onClick={()=>update(o,"cancel")}>Cancel order</button>}
          {pending===o.orderId&&<span role="status">Saving…</span>}
        </div>}
      </article>;
    })}
    {current&&pages>1&&<footer className="flex items-center justify-between">
      <button className={btn} disabled={page<=1} onClick={()=>setFilter({...filter,page:page-1})}>Previous</button>
      <span>{page} / {pages}</span>
      <button className={btn} disabled={page>=pages} onClick={()=>setFilter({...filter,page:page+1})}>Next</button>
    </footer>}
    </>}
    </section>
  </>;
}
