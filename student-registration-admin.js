(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const forms=["Form 1","Form 2","Form 3","Form 4"];
  // This file loads outside admin.html's private inline-script scope.
  const API_URL="https://otjybdiyoqnsynjbofuj.supabase.co";
  const API_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im90anliZGl5b3Fuc3luamJvZnVqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI0ODk1OTgsImV4cCI6MjEwODA2NTU5OH0.itwB7UrJNSNIGj2VN82PniqX9fccquf0d9fBwGB05Jc";
  const adminKey=()=>{const saved=sessionStorage.getItem("crestAdminKey")||"";const splitAt=saved.indexOf("|");if(splitAt<0)return saved;const canonical=saved.slice(0,splitAt).toLowerCase().replace(/\s+/g," ").trim()+saved.slice(splitAt);if(canonical!==saved)sessionStorage.setItem("crestAdminKey",canonical);return canonical;};
  async function rpc(name,args){
    const base=API_URL;
    const key=API_KEY;
    const headers={"Content-Type":"application/json",apikey:key,Authorization:"Bearer "+key};
    const controller=new AbortController();
    const timeout=window.setTimeout(()=>controller.abort(),15000);
    let r;
    try{r=await fetch(base+"/rest/v1/rpc/"+name,{method:"POST",headers,body:JSON.stringify(args||{}),signal:controller.signal});}
    catch(e){if(e&&e.name==="AbortError")throw Error("Supabase did not respond within 15 seconds. Check your internet connection and try again.");throw Error("Could not contact Supabase: "+(e?.message||"Network error"));}
    finally{window.clearTimeout(timeout);}
    const raw=await r.text();let d=null;try{d=raw?JSON.parse(raw):null}catch(_){}
    if(!r.ok)throw Error(d?.message||d?.details||d?.hint||("Request failed ("+r.status+")."));
    return d;
  }
  function notice(msg,good=true){const n=$("crestPendingNotice");if(!n)return;n.textContent=msg;n.style.display="block";n.style.color=good?"#34d399":"#f87171";}
  function el(tag,txt){const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n;}
  function safeDate(v){const d=new Date(v);return Number.isNaN(d.getTime())?"Date unavailable":d.toLocaleString();}
  function cardFor(r){
    const card=el("article");card.style.cssText="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;padding:16px;border:1px solid var(--border-color);border-radius:15px;background:var(--card-bg,rgba(15,23,42,.35));";
    const top=el("div");top.style.cssText="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap";
    const who=el("div");const name=el("strong",r.name||"Unnamed student");name.style.cssText="display:block;font-size:16px";const sub=el("span",(r.phone||"No phone number")+" · Submitted "+safeDate(r.created_at));sub.style.cssText="display:block;color:var(--text-muted);font-size:12px;margin-top:5px";who.append(name,sub);
    const status=el("span","PENDING APPROVAL");status.style.cssText="background:rgba(234,179,8,.13);color:#eab308;border:1px solid rgba(234,179,8,.35);padding:5px 9px;border-radius:20px;font-size:10px;font-weight:800;letter-spacing:.04em";top.append(who,status);
    const details=el("div");details.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px";
    [["Full name",r.name],["Phone number",r.phone],["Email address",r.email||"Not provided"],["Registration date",safeDate(r.created_at)]].forEach(([k,v])=>{const d=el("div");d.style.cssText="padding:9px 11px;border-radius:9px;background:rgba(148,163,184,.07)";const l=el("small",k);l.style.cssText="display:block;color:var(--text-muted);font-size:11px";const val=el("span",v||"Not provided");val.style.cssText="display:block;font-weight:600;margin-top:3px;overflow-wrap:anywhere";d.append(l,val);details.append(d);});
    const controls=el("div");controls.style.cssText="display:flex;gap:9px;align-items:center;flex-wrap:wrap";
    const form=document.createElement("select");form.style.cssText="flex:1 1 150px;min-width:145px;padding:10px;border-radius:9px;background:#0f172a;color:#fff;border:1px solid var(--border-color)";form.append(new Option("Assign class before approval…",""));forms.forEach(f=>form.add(new Option(f,f)));
    const approve=el("button","Approve account");approve.type="button";approve.className="mini-btn blue";
    const reject=el("button","Reject");reject.type="button";reject.className="mini-btn";
    approve.addEventListener("click",async()=>{if(!form.value){notice("Choose the student's class before approving.",false);return;}approve.disabled=reject.disabled=true;approve.textContent="Approving…";try{await rpc("admin_review_student_registration",{p_key:adminKey(),p_registration_id:r.id,p_action:"approve",p_form:form.value});notice((r.name||"Student")+" approved and assigned to "+form.value+".");await load();}catch(e){notice("Approval failed: "+e.message,false);}finally{approve.disabled=reject.disabled=false;approve.textContent="Approve account";}});
    reject.addEventListener("click",async()=>{if(!confirm("Reject the registration request from "+(r.name||"this student")+"?"))return;approve.disabled=reject.disabled=true;try{await rpc("admin_review_student_registration",{p_key:adminKey(),p_registration_id:r.id,p_action:"reject",p_form:null});notice("Registration request rejected.");await load();}catch(e){notice("Rejection failed: "+e.message,false);}finally{approve.disabled=reject.disabled=false;}});
    controls.append(form,approve,reject);card.append(top,details,controls);return card;
  }
  let loading=false;
  async function load(){
    const root=$("crestPendingRegistrations");if(!root)return;if(loading){notice("A request is already being checked. Please wait a moment.",false);return;}
    if(sessionStorage.getItem("crestAdminOK")!=="1"||!adminKey()){root.textContent="Sign in as administrator to review student requests.";return;}
    loading=true;
    root.textContent="Connecting to CREST student registrations…";notice("Checking pending student requests…");
    try{const rows=await rpc("admin_pending_student_registrations",{p_key:adminKey()});root.textContent="";
      const list=Array.isArray(rows)?rows:[];if(!list.length){root.append(el("p","No student registration requests are waiting for approval."));notice("Student request list loaded. No pending requests were returned.");return;}
      const count=el("p",list.length+" student registration request"+(list.length===1?"":"s")+" awaiting review");count.style.cssText="margin:0 0 4px;color:var(--text-muted);font-size:12px";root.append(count);list.forEach(r=>root.append(cardFor(r)));notice(list.length+" student request(s) loaded successfully.");
    }catch(e){root.textContent="Could not load student requests: "+e.message;notice("Student approval list could not be loaded: "+e.message,false);}
    finally{loading=false;}
  }
  function boot(){
    const root=$("crestPendingRegistrations");
    if(!root)return;
    if(sessionStorage.getItem("crestAdminOK")==="1"&&adminKey()) load();
    else root.textContent="Sign in as administrator to review student requests.";
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
  window.crestLoadPendingRegistrations=load;
  // Admin signs in after this script has loaded. Load the queue as soon as the gate unlocks.
  if(document.body){
    const gateObserver=new MutationObserver(()=>{
      if(!document.body.classList.contains("locked")&&sessionStorage.getItem("crestAdminOK")==="1"&&adminKey())load();
    });
    gateObserver.observe(document.body,{attributes:true,attributeFilter:["class"]});
  }
  // Refresh periodically while the admin console is visible.
  window.setInterval(()=>{if(document.visibilityState==="visible"&&document.body&&!document.body.classList.contains("locked")&&sessionStorage.getItem("crestAdminOK")==="1")load();},30000);
  // The approval panel is already in admin.html. Do not observe every DOM
  // mutation: load() changes this panel and would otherwise trigger itself forever.
  // If another page inserts the panel later, wait only until its first appearance.
  if(!$("crestPendingRegistrations")&&document.body){
    const observer=new MutationObserver(()=>{
      if($("crestPendingRegistrations")){
        observer.disconnect();
        boot();
      }
    });
    observer.observe(document.body,{childList:true,subtree:true});
  }
})();