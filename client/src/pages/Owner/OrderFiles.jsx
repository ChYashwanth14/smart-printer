import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "./ownerPrint.css";
import ConfirmDialog from "../../components/ConfirmDialog.jsx";

async function read(url,signal){
  const res = await fetch(url,{signal,cache:"no-store"});
  if(!res.ok) throw Error(res.status===401?"Sign in again.":"File or order unavailable. Refresh and try again.");
  return res;
}

function pageList(file){
  if(!Number.isInteger(file.selectedPages)||file.selectedPages<1||file.selectedPages>20)
    throw Error("Preview supports up to 20 selected pages. Use the original for larger jobs.");
  const pages=[];
  for(const part of (file.range || ("1-"+file.pageCount)).split(",")){
    const [a,b=a]=part.split("-").map(Number);
    if(!Number.isInteger(a)||!Number.isInteger(b)||a<1||b>file.pageCount||b<a||b-a>=20)
      throw Error("Please check this range.");
    for(let n=a;n<=b;n++) pages.push(n);
  }
  if(pages.length!==file.selectedPages) throw Error("Page count mismatch.");
  return pages;
}

const sizes={A4:["210mm","297mm"],A3:["297mm","420mm"],Letter:["8.5in","11in"]};

function Preview({file,url,close}){
  const box=useRef(null);
  const [error,fail]=useState("");
  const [ready,setReady]=useState(false);
  const [w,h]=sizes[file.paperSize];
  useEffect(()=>{
    const controller=new AbortController();
    const signal=controller.signal;
    let task;
    const container=box.current;
    container.replaceChildren();
    async function draw(){
      const pages=pageList(file);
      const bytes=await (await read(url,signal)).arrayBuffer();
      signal.throwIfAborted();
      let pdf;
      if(file.extension==="pdf"){
        const reader=await import("pdfjs-dist");
        signal.throwIfAborted();
        reader.GlobalWorkerOptions.workerSrc=worker;
        task=reader.getDocument({data:new Uint8Array(bytes),isEvalSupported:false});
        pdf=await task.promise;
        if(pdf.numPages!==file.pageCount) throw Error("Source page count changed.");
      }
      for(const number of pages){
        signal.throwIfAborted();
        const canvas=document.createElement("canvas");
        const ctx=canvas.getContext("2d",{alpha:false});
        const limit=Math.min(2400,Math.floor(Math.sqrt(36000000/pages.length)));
        if(pdf){
          const page=await pdf.getPage(number);
          const view=page.getViewport({scale:1});
          const viewport=page.getViewport({scale:limit/Math.max(view.width,view.height)});
          canvas.width=Math.ceil(viewport.width);
          canvas.height=Math.ceil(viewport.height);
          await page.render({canvasContext:ctx,viewport}).promise;
          page.cleanup();
        } else {
          const bitmap=await createImageBitmap(new Blob([bytes],{type:file.extension==="png"?"image/png":"image/jpeg"}));
          const scale=Math.min(1,limit/Math.max(bitmap.width,bitmap.height));
          canvas.width=Math.ceil(bitmap.width*scale);
          canvas.height=Math.ceil(bitmap.height*scale);
          ctx.fillStyle="white";
          ctx.fillRect(0,0,canvas.width,canvas.height);
          ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
          bitmap.close();
        }
        signal.throwIfAborted();
        if(file.colorMode==="bw"){
          const image=ctx.getImageData(0,0,canvas.width,canvas.height);
          const data=image.data;
          for(let k=0;k<data.length;k+=4)
            data[k]=data[k+1]=data[k+2]=0.2126*data[k]+0.7152*data[k+1]+0.0722*data[k+2];
          ctx.putImageData(image,0,0);
        }
        const sheet=document.createElement("figure");
        const label=document.createElement("figcaption");
        label.textContent="Original page "+number;
        sheet.append(label,canvas);
        container.append(sheet);
      }
      setReady(true);
    }
    draw().catch(e=>{if(!signal.aborted) fail(e.message || "Unable to render this file.");})
      .finally(()=>task?.destroy().catch(()=>{}));
    return ()=>{controller.abort(); void task?.destroy().catch(()=>{});};
  },[file,url]);
  return createPortal(<div id="pn-preview" role="dialog" aria-modal="true" aria-label="Print preview"
      onKeyDown={e=>{if(e.key==="Escape") close();}}>
    <div className="sticky top-0 border-b border-slate-200 bg-white p-4">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3">
        <button autoFocus className="font-semibold text-blue-700" onClick={close}>Close</button>
        <strong className="min-w-0 flex-1 break-all">{file.name}</strong>
        <button className="rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white disabled:opacity-40"
          disabled={!ready} onClick={()=>window.print()}>Print / Save PDF</button>
      </div>
      <p className="mx-auto mt-2 max-w-4xl text-sm">One set · {file.paperSize} · {file.range || "All pages"} · {file.colorMode==="bw"?"Black & white":"Colour"}. In the printer dialog choose All pages, {file.copies} {file.copies===1?"copy":"copies"} and {file.sides==="double"?"double-sided":"single-sided"}.</p>
      {!ready && <p role="status" className="mx-auto max-w-4xl text-blue-800">{error||"Preparing selected pages…"}</p>}
    </div>
    <style>{'@page {size:'+w+' '+h+'; margin:0}'}</style>
    <div className="pn-pages" style={{"--pw":w,"--ph":h}} ref={box}/>
  </div>,document.body);
}

function Files({orderId,orderStatus}){
  const base="/api/auth/orders/"+encodeURIComponent(orderId)+"/files";
  const [files,setFiles]=useState([]);
  const [error,fail]=useState("");
  const [preview,select]=useState(null);
  const [busy,setBusy]=useState("");
  const [actionMessage,setActionMessage]=useState("");
  const [confirmFile,setConfirmFile]=useState(null);
  useEffect(()=>{
    if(!actionMessage)return;
    const timer=setTimeout(()=>setActionMessage(""),5000);
    return ()=>clearTimeout(timer);
  },[actionMessage]);
  useEffect(()=>{
    const controller=new AbortController();
    read(base,controller.signal).then(r=>r.json()).then(data=>setFiles(data.files))
      .catch(e=>{if(!controller.signal.aborted) fail(e.message);});
    return ()=>controller.abort();
  },[base]);
  async function removeFile(file){
    setConfirmFile(null);
    setBusy(String(file.index));setActionMessage("");
    try{
      const response=await fetch(base+"/"+file.index,{method:"DELETE",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({confirm:true})});
      const data=await response.json().catch(()=>null);
      if(!response.ok) throw Error(data?.message||"Unable to delete this document.");
      setActionMessage(data.message||"Document deletion is queued.");
      const refreshed=await read(base); setFiles(await refreshed.json().then(d=>d.files));
    }catch(e){setActionMessage(e.message||"Unable to delete this document.");}
    finally{setBusy("");}
  }
  return <>
    <ConfirmDialog
      open={!!confirmFile}
      title="Delete document?"
      description={confirmFile ? `Delete "${confirmFile.name}" from SmartPrinter storage?` : ""}
      confirmLabel="Delete Document"
      cancelLabel="Keep Document"
      danger
      busy={!!busy}
      onCancel={()=>setConfirmFile(null)}
      onConfirm={()=>confirmFile && removeFile(confirmFile)}
    />
    <div className="mt-3 divide-y divide-slate-200 border-t border-slate-200">
    {actionMessage&&<p role="status" className="py-3 text-sm text-blue-800">{actionMessage}</p>}
    {!files.length && <p className="py-3 text-sm">{error||"Loading documents…"}</p>}
    {files.map(f=><section key={f.index} className="pt-4 pb-2">
      <h4 className="break-all font-semibold">{f.name}</h4>
      <p className="my-2 text-sm text-slate-700">{f.colorMode==="bw"?"Black & white":"Colour"} · {f.sides==="double"?"Double-sided":"Single-sided"} · {f.paperSize} · {f.copies} {f.copies===1?"copy":"copies"}</p>
      <p className="text-sm text-slate-600">{f.range?"Pages "+f.range:"All pages"} · {f.sheets==null?"Sheet count unavailable":f.sheets+" sheets"}</p>
      {f.available && <div className="mt-3 flex flex-wrap items-center gap-4 text-sm font-semibold">
        {f.extension!=="docx" && f.selectedPages<=20 ?
          <button className="rounded-xl bg-blue-600 px-4 py-3 text-white" onClick={()=>select(f)}>Preview &amp; print</button> :
          <span>Open the original to print</span>}
        <a className="text-blue-700 underline" href={base+"/"+f.index} download>Download full original</a>
      </div>}
      {!f.available && <p className="mt-2 text-sm text-slate-600">
        {f.deletionState==="deleted"?"Deleted":
          f.deletionState==="deleting"?"Deletion in progress":
          f.deletionState==="retry"?"Deletion queued for retry":
          f.deletionState==="queued"?"Deletion queued":"Unavailable"}
      </p>}
      {f.available && ["completed","cancelled"].includes(orderStatus) && <button
        type="button" disabled={busy===String(f.index)}
        className="mt-3 text-sm font-semibold text-red-700 disabled:opacity-50"
        onClick={()=>setConfirmFile(f)}>
        {busy===String(f.index)?"Deleting…":"Delete document"}
      </button>}
    </section>)}
    {preview && <Preview file={preview} url={base+"/"+preview.index} close={()=>select(null)}/>}
    </div>
  </>;
}
export default function OrderFiles({orderId,orderStatus}){
  const [open,toggle]=useState(false);
  return <div className="mt-4">
    <button aria-expanded={open} className="font-semibold text-blue-700" onClick={()=>toggle(!open)}>{open?"Hide documents":"View documents"}</button>
    {open && <Files orderId={orderId} orderStatus={orderStatus}/>}
  </div>;
}
