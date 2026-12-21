(() => {
  "use strict";
  const URL="https://otjybdiyoqnsynjbofuj.supabase.co";
  const KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFub24iLCJpYXQiOjE3OTI0ODk1OTgsImV4cCI6MjEwODA2NTU5OH0.itwB7UrJNSNIGj2VN82PniqX9fccquf0d9fBwGB05Jc";
  const $=id=>document.getElementById(id);
  const key=()=>sessionStorage.getItem("crestAdminKey")||"";
  async function rpc(name,args){
    const r=await fetch(URL+"/rest/v1/rpc/"+name,{method:"POST",headers:{"Content-Type":"application/json",apikey:KEY,Authorization:"Bearer "+KEY},body:JSON.stringify(args||{})});
    const raw=await r.text();let data=null;try{data=raw?JSON.parse(raw):null;}catch(_){}
    if(!r.ok)throw new Error((data&&(data.message||data.details))||"Request failed ("+r.status+").");
    return data;
  }
  const esc=v=>String(v==null?"":v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function install(){
    const anchor=$("crestTeacherApprovalCentre");
    if(!anchor||$("crestTeacherClassRequests")||!key()||document.body.classList.contains("locked"))return;
    const section=document.createElement("section");section.id="crestTeacherClassRequests";
    section.style.cssText="margin:0 0 24px;padding:20px;background:#0b112c;border:1px solid rgba(56,189,248,.2);border-radius:18px;color:#e2e8f0";
    section.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><h2 style="margin:0 0 5px;color:#fff;font-size:17px">Teacher Class & Subject Requests</h2><p style="margin:0;color:#94a3b8;font-size:12px">Review each requested form-subject combination separately.</p></div><button id="tcrRefresh" type="button" class="secondary">Refresh requests</button></div><div id="tcrRows" style="display:grid;gap:10px;margin-top:14px"><div style="padding:16px;text-align:center;color:#94a3b8">Loading requests…</div></div><div id="tcrNotice" style="font-size:11px;margin-top:10px" aria-live="polite"></div>';
    anchor.insertAdjacentElement("afterend",section);
    $("tcrRefresh").addEventListener("click",load);
    $("tcrRows").addEventListener("click",async event=>{
      const button=event.target.closest("button[data-action]");if(!button)return;
      const action=button.dataset.action;button.disabled=true;
      let note="";
      if(action==="reject")note=prompt("Reason for rejecting this class-subject request (optional):")||"";
      try{
        await rpc("admin_teacher_class_request_decide",{p_key:key(),p_request_id:button.dataset.id,p_action:action,p_note:note});
        $("tcrNotice").textContent="Request "+(action==="approve"?"approved.":"rejected.")+" Teacher access will update automatically.";
        await load();
      }catch(error){$("tcrNotice").textContent=error.message;}
      finally{button.disabled=false;}
    });
    load();
  }
  async function load(){
    const root=$("tcrRows");if(!root)return;root.textContent="Loading requests…";
    try{
      const items=await rpc("admin_teacher_class_requests",{p_key:key()});
      if(!Array.isArray(items)||!items.length){root.innerHTML='<div style="padding:16px;text-align:center;color:#94a3b8;border:1px dashed #36516f;border-radius:12px">There are no pending class-subject requests.</div>';return;}
      root.innerHTML=items.map(x=>'<article style="padding:14px;border:1px solid rgba(56,189,248,.16);background:#080e23;border-radius:13px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><strong style="color:#fff;font-size:13px">'+esc(x.teacher_name)+'</strong><div style="color:#7dd3fc;font-size:11px;margin-top:4px">'+esc(x.teacher_email)+'</div><div style="color:#dbeafe;font-size:12px;margin-top:7px">'+esc(x.form)+' · '+esc(x.subject)+'</div><div style="color:#94a3b8;font-size:10px;margin-top:4px">Requested '+new Date(x.created_at).toLocaleString()+'</div></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" data-action="approve" data-id="'+esc(x.id)+'">Approve</button><button type="button" class="secondary" data-action="reject" data-id="'+esc(x.id)+'">Reject</button></div></article>').join("");
    }catch(error){root.textContent="Could not load requests: "+error.message+" · Run the teacher dashboard SQL update in Supabase first.";}
  }
  function boot(){install();}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);else boot();
  new MutationObserver(boot).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});
})();