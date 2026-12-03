(() => {
  "use strict";
  const URL = "https://otjybdiyoqnsynjbofuj.supabase.co";
  const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im90anliZGl5b3Fuc3luamJvZnVqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI0ODk1OTgsImV4cCI6MjEwODA2NTU5OH0.itwB7UrJNSNIGj2VN82PniqX9fccquf0d9fBwGB05Jc";
  const $ = id => document.getElementById(id);
  const key = () => sessionStorage.getItem("crestAdminKey") || "";
  let rows = [], month = new Date().toISOString().slice(0,7);
  const factors = [
    ["availability","Availability & punctuality",15],
    ["communication","Student communication",15],
    ["lesson_delivery","Lesson delivery",20],
    ["student_support","Student support",10],
    ["resource_quality","Resource quality",15],
    ["assignment_marking","Assignments & marking",10],
    ["student_feedback","Student feedback",10],
    ["professional_conduct","Professional conduct",5]
  ];
  const money = n => "MK " + Number(n||0).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
  const esc = s => String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  async function rpc(name,args){
    const r=await fetch(URL+"/rest/v1/rpc/"+name,{method:"POST",headers:{"Content-Type":"application/json",apikey:KEY,Authorization:"Bearer "+KEY},body:JSON.stringify(args)});
    const raw=await r.text();let data=null;try{data=raw?JSON.parse(raw):null;}catch(_){}
    if(!r.ok)throw new Error((data&&(data.message||data.details))||"Request failed ("+r.status+").");
    return data;
  }
  function addStyles(){
    if($("crestPayrollStyles"))return;
    const s=document.createElement("style");s.id="crestPayrollStyles";s.textContent=`
      #crestPayroll{display:grid;gap:18px;margin:0 0 40px;color:#e2e8f0}
      #crestPayroll .pay-card{background:#0b112c;border:1px solid rgba(56,189,248,.18);border-radius:18px;padding:20px;min-width:0}
      #crestPayroll .pay-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
      #crestPayroll h2{font-size:19px;color:#fff;margin:0 0 5px}
      #crestPayroll h3{font-size:14px;color:#fff;margin:0 0 14px}
      #crestPayroll .muted{font-size:12px;color:#94a3b8;line-height:1.6}
      #crestPayroll button,#crestPayroll input,#crestPayroll select,#crestPayroll textarea{font:inherit}
      #crestPayroll button{border:0;border-radius:9px;padding:9px 13px;background:#0ea5e9;color:#06111f;font-weight:800;font-size:11px;cursor:pointer}
      #crestPayroll button.alt{background:#172b49;color:#dbeafe;border:1px solid #36516f}
      #crestPayroll button.good{background:#047857;color:white}
      #crestPayroll button:disabled{opacity:.5;cursor:not-allowed}
      #crestPayroll input,#crestPayroll select,#crestPayroll textarea{background:#12193d;border:1px solid rgba(255,255,255,.12);border-radius:9px;color:white;padding:9px 11px}
      #crestPayroll .pay-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
      #crestPayroll .pay-kpi{background:linear-gradient(145deg,#111a3c,#0a1028);border:1px solid rgba(56,189,248,.15);border-radius:15px;padding:16px}
      #crestPayroll .pay-kpi span{display:block;font-size:10px;color:#94a3b8;text-transform:uppercase;letter-spacing:.06em}
      #crestPayroll .pay-kpi strong{display:block;color:#fff;font-size:22px;margin-top:8px;overflow-wrap:anywhere}
      #crestPayroll .pay-grid{display:grid;grid-template-columns:1.2fr .8fr;gap:16px}
      #crestPayroll .pay-bars{display:grid;gap:11px}
      #crestPayroll .pay-bar-row{display:grid;grid-template-columns:minmax(90px,150px) 1fr auto;align-items:center;gap:10px;font-size:11px}
      #crestPayroll .pay-track{height:10px;border-radius:20px;background:#1b2850;overflow:hidden}
      #crestPayroll .pay-fill{height:100%;border-radius:20px;background:linear-gradient(90deg,#0284c7,#38bdf8)}
      #crestPayroll .pay-table-wrap{overflow:auto}
      #crestPayroll table{width:100%;border-collapse:collapse;min-width:780px;font-size:11px}
      #crestPayroll th,#crestPayroll td{text-align:left;padding:12px 9px;border-bottom:1px solid rgba(255,255,255,.07);white-space:nowrap}
      #crestPayroll th{color:#7dd3fc;font-size:10px;text-transform:uppercase;letter-spacing:.05em}
      #crestPayroll td{color:#dbeafe}
      #crestPayroll .status{padding:4px 8px;border-radius:20px;font-size:9px;font-weight:800}
      #crestPayroll .paid{background:rgba(16,185,129,.15);color:#6ee7b7}
      #crestPayroll .unpaid{background:rgba(245,158,11,.13);color:#fcd34d}
      #crestPayroll .pay-modal{position:fixed;inset:0;z-index:100000;background:rgba(2,4,14,.86);display:none;align-items:center;justify-content:center;padding:14px}
      #crestPayroll .pay-modal.open{display:flex}
      #crestPayroll .pay-modal-box{background:#0b112c;border:1px solid rgba(56,189,248,.25);border-radius:18px;padding:20px;width:100%;max-width:620px;max-height:90vh;overflow:auto}
      #crestPayroll .factor-row{display:grid;grid-template-columns:1fr 90px;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.06);font-size:11px}
      #crestPayroll .factor-row small{display:block;color:#94a3b8;margin-top:3px}
      #crestPayroll .pay-notice{font-size:12px;color:#6ee7b7;min-height:18px}
      @media(max-width:850px){#crestPayroll .pay-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}#crestPayroll .pay-grid{grid-template-columns:1fr}}
      @media(max-width:480px){#crestPayroll .pay-kpis{grid-template-columns:1fr 1fr}#crestPayroll .pay-kpi strong{font-size:17px}#crestPayroll .pay-bar-row{grid-template-columns:80px 1fr auto;font-size:10px}}
    `;document.head.appendChild(s);
  }
  function install(){
    if($("crestPayroll")||!key()||document.body.classList.contains("locked"))return;
    addStyles();
    const section=document.createElement("section");section.id="crestPayroll";
    section.innerHTML=`
      <div class="pay-card pay-head"><div><h2><i class="fa-solid fa-chart-line" style="color:#38bdf8"></i> Teacher Performance & Payroll</h2><div class="muted">Monthly teacher contribution, performance assessment and salary control · MK3 per approved MB</div></div><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input id="payMonth" type="month" value="${month}"><button id="payRefresh" class="alt">Refresh</button><button id="payExport" class="alt">Export CSV</button></div></div>
      <div class="pay-kpis">
        <div class="pay-kpi"><span>Total monthly payroll</span><strong id="payTotal">MK0.00</strong></div>
        <div class="pay-kpi"><span>Average teacher salary</span><strong id="payAverage">MK0.00</strong></div>
        <div class="pay-kpi"><span>Approved resource volume</span><strong id="payMB">0 MB</strong></div>
        <div class="pay-kpi"><span>Teachers on payroll</span><strong id="payCount">0</strong></div>
      </div>
      <div class="pay-grid">
        <div class="pay-card"><h3><i class="fa-solid fa-chart-column" style="color:#38bdf8"></i> Salary by teacher</h3><div id="paySalaryChart" class="pay-bars"><div class="muted">Loading payroll…</div></div></div>
        <div class="pay-card"><h3><i class="fa-solid fa-gauge-high" style="color:#38bdf8"></i> Performance distribution</h3><div id="payPerformanceChart" class="pay-bars"></div><p class="muted" style="margin-top:14px">Performance score is weighted across eight assessment areas. Teachers without a monthly assessment use the neutral 1.00× multiplier until reviewed.</p></div>
      </div>
      <div class="pay-card"><div class="pay-head"><div><h3 style="margin-bottom:4px">Teacher salary register</h3><div class="muted">Only approved teacher uploads count toward the MK3/MB benchmark. Pending and rejected files are excluded.</div></div></div><div class="pay-table-wrap" style="margin-top:12px"><table><thead><tr><th>Teacher</th><th>Approved files</th><th>MB uploaded</th><th>Base earnings</th><th>Score</th><th>Multiplier</th><th>Final salary</th><th>Payment</th><th>Actions</th></tr></thead><tbody id="payRows"><tr><td colspan="9">Loading…</td></tr></tbody></table></div><div id="payNotice" class="pay-notice" style="margin-top:12px"></div></div>
      <div class="pay-card"><h3><i class="fa-solid fa-receipt" style="color:#38bdf8"></i> Payment history</h3><div class="pay-table-wrap"><table><thead><tr><th>Teacher</th><th>Month</th><th>Amount paid</th><th>Paid date</th><th>Status</th></tr></thead><tbody id="payHistory"><tr><td colspan="5">No payments recorded for this month.</td></tr></tbody></table></div></div>
      <div class="pay-modal" id="payReviewModal"><div class="pay-modal-box"><div class="pay-head"><div><h2 id="payReviewTitle">Review teacher</h2><div class="muted">Score each area from 0 (poor) to 5 (excellent). Weighted score determines the salary multiplier.</div></div><button class="alt" id="payCloseReview">Close</button></div><div id="payFactors" style="margin-top:14px"></div><label class="muted" for="payAdminNote" style="display:block;margin:14px 0 6px">Admin assessment note / justification</label><textarea id="payAdminNote" rows="3" style="width:100%"></textarea><div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px"><button id="paySaveReview">Save performance assessment</button></div><div id="payReviewNotice" class="pay-notice" style="margin-top:10px"></div></div></div>`;
    const header=document.querySelector("body > header");if(header)header.insertAdjacentElement("afterend",section);else document.body.prepend(section);
    const nav=document.createElement("button");nav.className="add-part-btn";nav.type="button";nav.innerHTML='<i class="fa-solid fa-chart-line"></i> Teacher Performance & Payroll';nav.addEventListener("click",()=>section.scrollIntoView({behavior:"smooth"}));if(header)header.querySelector("div:last-child")?.appendChild(nav);
    $("payMonth").addEventListener("change",e=>{month=e.target.value||month;load().catch(showError);});
    $("payRefresh").addEventListener("click",()=>load().catch(showError));
    $("payExport").addEventListener("click",exportCsv);
    $("payCloseReview").addEventListener("click",()=>$("payReviewModal").classList.remove("open"));
    $("payRows").addEventListener("click",async e=>{
      const review=e.target.closest("[data-review]");const paid=e.target.closest("[data-paid]");
      if(review){openReview(rows.find(x=>x.teacher_id===review.dataset.review));return;}
      if(paid){const t=rows.find(x=>x.teacher_id===paid.dataset.paid);if(!t)return;if(!confirm("Record "+money(t.final_salary)+" as paid to "+t.full_name+" for "+month+"?"))return;paid.disabled=true;try{await rpc("admin_teacher_payroll_mark_paid",{p_key:key(),p_teacher_id:t.teacher_id,p_month:month+"-01"});await load();$("payNotice").textContent="Payment recorded for "+t.full_name+"."; }catch(err){showError(err);}finally{paid.disabled=false;}}
    });
    $("paySaveReview").addEventListener("click",saveReview);
    load().catch(showError);
  }
  function showError(e){const n=$("payNotice");if(n)n.textContent="Could not load payroll: "+e.message;}
  function render(){
    const active=rows.length,total=rows.reduce((s,r)=>s+Number(r.final_salary||0),0),avg=active?total/active:0,mb=rows.reduce((s,r)=>s+Number(r.uploaded_mb||0),0);
    $("payTotal").textContent=money(total);$("payAverage").textContent=money(avg);$("payMB").textContent=mb.toLocaleString("en-US",{maximumFractionDigits:2})+" MB";$("payCount").textContent=String(active);
    const max=Math.max(1,...rows.map(r=>Number(r.final_salary||0)));
    $("paySalaryChart").innerHTML=rows.length?rows.slice().sort((a,b)=>b.final_salary-a.final_salary).map(r=>'<div class="pay-bar-row"><span title="'+esc(r.full_name)+'">'+esc(r.full_name)+'</span><div class="pay-track"><div class="pay-fill" style="width:'+Math.max(1,Number(r.final_salary||0)/max*100)+'%"></div></div><b>'+money(r.final_salary)+'</b></div>').join(""):'<div class="muted">No teacher accounts yet.</div>';
    const groups=[["90–100",rows.filter(r=>r.performance_score>=90).length],["75–89",rows.filter(r=>r.performance_score>=75&&r.performance_score<90).length],["60–74",rows.filter(r=>r.performance_score>=60&&r.performance_score<75).length],["40–59",rows.filter(r=>r.performance_score>=40&&r.performance_score<60).length],["Below 40",rows.filter(r=>r.performance_score!==null&&r.performance_score<40).length],["Not assessed",rows.filter(r=>r.performance_score===null).length]];
    const gm=Math.max(1,...groups.map(g=>g[1]));
    $("payPerformanceChart").innerHTML=groups.map(g=>'<div class="pay-bar-row"><span>'+g[0]+'</span><div class="pay-track"><div class="pay-fill" style="width:'+Math.max(g[1]?2:0,g[1]/gm*100)+'%"></div></div><b>'+g[1]+'</b></div>').join("");
    $("payRows").innerHTML=rows.length?rows.map(r=>'<tr><td><b>'+esc(r.full_name)+'</b><br><span class="muted">'+esc(r.email)+'</span></td><td>'+r.resource_count+'</td><td>'+Number(r.uploaded_mb).toFixed(2)+'</td><td>'+money(r.base_earnings)+'</td><td>'+(r.performance_score===null?'Not assessed':Number(r.performance_score).toFixed(1)+'/100')+'</td><td>'+Number(r.multiplier).toFixed(2)+'×</td><td><b>'+money(r.final_salary)+'</b></td><td><span class="status '+(r.payment_status==='paid'?'paid':'unpaid')+'">'+r.payment_status.toUpperCase()+'</span></td><td><button class="alt" data-review="'+r.teacher_id+'">Assess</button> '+(r.payment_status==='paid'?'<button class="alt" disabled>Paid</button>':'<button class="good" data-paid="'+r.teacher_id+'">Mark paid</button>')+'</td></tr>').join(""):'<tr><td colspan="9" class="muted">No teacher accounts found.</td></tr>';
    const paid=rows.filter(r=>r.payment_status==="paid");
    $("payHistory").innerHTML=paid.length?paid.map(r=>'<tr><td>'+esc(r.full_name)+'</td><td>'+esc(month)+'</td><td>'+money(r.paid_amount??r.final_salary)+'</td><td>'+(r.paid_at?new Date(r.paid_at).toLocaleString():'—')+'</td><td><span class="status paid">PAID</span></td></tr>').join(""):'<tr><td colspan="5" class="muted">No payments recorded for this month.</td></tr>';
  }
  async function load(){
    $("payRows").innerHTML='<tr><td colspan="9">Loading payroll…</td></tr>';
    const data=await rpc("admin_teacher_payroll_data",{p_key:key(),p_month:month+"-01"});
    rows=Array.isArray(data?.teachers)?data.teachers:[];
    render();
  }
  function openReview(t){
    if(!t)return;window.__crestPayrollReviewTeacher=t;
    $("payReviewTitle").textContent="Performance assessment · "+t.full_name;
    $("payFactors").innerHTML=factors.map(([id,label,weight])=>'<label class="factor-row"><span>'+label+'<small>Weight: '+weight+'% · Score from 0 to 5</small></span><input type="number" min="0" max="5" step="0.5" data-factor="'+id+'" value="'+(t.scores?.[id]??3)+'"></label>').join("");
    $("payAdminNote").value=t.admin_note||"";$("payReviewNotice").textContent="";$("payReviewModal").classList.add("open");
  }
  async function saveReview(){
    const t=window.__crestPayrollReviewTeacher;if(!t)return;
    const args={p_key:key(),p_teacher_id:t.teacher_id,p_month:month+"-01",p_admin_note:$("payAdminNote").value};
    factors.forEach(([id])=>args["p_"+id]=$("payFactors").querySelector('[data-factor="'+id+'"]').value);
    const b=$("paySaveReview");b.disabled=true;
    try{await rpc("admin_teacher_payroll_save_review",args);$("payReviewNotice").textContent="Assessment saved."; $("payReviewModal").classList.remove("open");await load();$("payNotice").textContent="Performance assessment saved for "+t.full_name+".";}
    catch(e){$("payReviewNotice").textContent=e.message;}
    finally{b.disabled=false;}
  }
  function exportCsv(){
    const header=["Teacher","Email","Approved files","MB","Base earnings MWK","Performance score","Multiplier","Final salary MWK","Payment status"];
    const lines=[header,...rows.map(r=>[r.full_name,r.email,r.resource_count,r.uploaded_mb,r.base_earnings,r.performance_score??"",r.multiplier,r.final_salary,r.payment_status])];
    const csv=lines.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));a.download="crest-teacher-payroll-"+month+".csv";a.click();URL.revokeObjectURL(a.href);
  }
  async function boot(){
    if(!key()||document.body.classList.contains("locked"))return;
    try{if(await rpc("admin_check",{p_key:key()}))install();}catch(_){}
  }
  const observer=new MutationObserver(boot);observer.observe(document.body,{attributes:true,attributeFilter:["class"]});boot();
})();