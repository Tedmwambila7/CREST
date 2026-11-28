(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const forms=["Form 1","Form 2","Form 3","Form 4"];
  const adminKey=()=>sessionStorage.getItem("crestAdminKey")||"";
  async function rpc(name,args){
    const r=await fetch(SUPABASE_URL.replace(/\/+$/,"")+"/rest/v1/rpc/"+name,{method:"POST",headers:{"Content-Type":"application/json",apikey:SUPABASE_KEY,Authorization:"Bearer "+SUPABASE_KEY},body:JSON.stringify(args||{})});
    const raw=await r.text();let d=null;try{d=raw?JSON.parse(raw):null}catch(_){}
    if(!r.ok)throw Error(d?.message||d?.details||"Request failed ("+r.status+").");
    return d;
  }
  function notice(msg,good=true){const n=$("crestPendingNotice");if(!n)return;n.textContent=msg;n.style.display="block";n.style.color=good?"#34d399":"#f87171";}
  function node(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
  async function load(){
    const root=$("crestPendingRegistrations");if(!root)return;
    if(sessionStorage.getItem("crestAdminOK")!=="1"||!adminKey()){root.textContent="Sign in as administrator to review requests.";return;}
    root.textContent="Loading requests…";
    try{
      const rows=await rpc("admin_pending_student_registrations",{p_key:adminKey()})||[];
      root.textContent="";
      if(!rows.length){root.appendChild(node("p","No student registration requests are waiting for approval."));return;}
      rows.forEach(r=>{
        const card=node("div");card.style.cssText="display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:14px;border:1px solid var(--border-color);border-radius:14px;margin-bottom:10px";
        const info=node("div");info.style.cssText="flex:1 1 190px;min-width:0";info.append(node("strong",r.name),node("small",r.phone+" · "+new Date(r.created_at).toLocaleString()));info.lastChild.style.cssText="display:block;color:var(--text-muted);margin-top:4px;font-size:11px";
        const form=document.createElement("select");form.style.cssText="flex:1 1 130px;min-width:120px;padding:10px;border-radius:9px;background:#0f172a;color:#fff;border:1px solid var(--border-color)";form.appendChild(new Option("Assign class…",""));forms.forEach(f=>form.appendChild(new Option(f,f)));
        const approve=node("button","Approve");approve.type="button";approve.className="mini-btn blue";
        const reject=node("button","Reject");reject.type="button";reject.className="mini-btn";
        approve.addEventListener("click",async()=>{if(!form.value){notice("Select the student's official class before approving.",false);return;}approve.disabled=true;reject.disabled=true;try{await rpc("admin_review_student_registration",{p_key:adminKey(),p_registration_id:r.id,p_action:"approve",p_form:form.value});notice(r.name+" approved and added to "+form.value+".");window.location.reload();}catch(e){notice(e.message,false);approve.disabled=false;reject.disabled=false;}});
        reject.addEventListener("click",async()=>{if(!window.confirm("Reject the registration request from "+r.name+"?"))return;approve.disabled=true;reject.disabled=true;try{await rpc("admin_review_student_registration",{p_key:adminKey(),p_registration_id:r.id,p_action:"reject",p_form:null});notice("Registration request rejected.");await load();}catch(e){notice(e.message,false);approve.disabled=false;reject.disabled=false;}});
        card.append(info,form,approve,reject);root.appendChild(card);
      });
    }catch(e){root.textContent="Could not load registration requests: "+e.message;}
  }
  function boot(){if($("crestPendingRegistrations")&&sessionStorage.getItem("crestAdminOK")==="1")load();}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);else boot();
  new MutationObserver(boot).observe(document.body,{attributes:true,attributeFilter:["class"]});
  window.crestLoadPendingRegistrations=load;
})();