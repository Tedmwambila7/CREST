(() => {
  "use strict";
  const URL = "https://otjybdiyoqnsynjbofuj.supabase.co";
  const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im90anliZGl5b3Fuc3luamJvZnVqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI0ODk1OTgsImV4cCI6MjEwODA2NTU5OH0.itwB7UrJNSNIGj2VN82PniqX9fccquf0d9fBwGB05Jc";
  const SESSION_KEY = "crestTeacherSession";
  const $ = id => document.getElementById(id);
  const esc = value => String(value == null ? "" : value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const money = value => "MK " + Number(value || 0).toLocaleString("en-MW",{minimumFractionDigits:2,maximumFractionDigits:2});
  const subjects = ["Mathematics","Additional Mathematics","Physics","Chemistry","Biology","English","Chichewa","Computer Studies","Agriculture","Geography","History","Business Studies","Life Skills"];
  const forms = ["Form 1","Form 2","Form 3","Form 4"];
  let token = "";
  async function rpc(name,args){
    const response=await fetch(URL+"/rest/v1/rpc/"+name,{method:"POST",headers:{"Content-Type":"application/json",apikey:KEY,Authorization:"Bearer "+KEY},body:JSON.stringify(args||{})});
    const raw=await response.text();let data=null;try{data=raw?JSON.parse(raw):null;}catch(_){}
    if(!response.ok)throw new Error((data&&(data.message||data.details||data.hint))||"Request failed ("+response.status+").");
    return data;
  }
  function mount(){
    if($("teacherAnalytics"))return;
    const welcome=document.querySelector("#teacherDashboard .welcome");
    if(!welcome)return;
    const root=document.createElement("section");root.id="teacherAnalytics";
    root.innerHTML=`
      <div class="ta2-head"><div><h2>Teaching overview</h2><div class="ta2-muted">Your classes, learners, teaching activity and earnings at a glance.</div></div><button type="button" class="ta2-btn" id="ta2Refresh">Refresh dashboard</button></div>
      <div class="ta2-kpis">
        <article class="ta2-kpi"><div class="ta2-label">Estimated total earnings</div><strong id="ta2TotalEarned">—</strong><small>Approved teaching uploads</small></article>
        <article class="ta2-kpi"><div class="ta2-label">This month's earnings</div><strong id="ta2MonthEarned">—</strong><small>Current month estimate</small></article>
        <article class="ta2-kpi"><div class="ta2-label">My students</div><strong id="ta2Students">—</strong><small>Across approved classes</small></article>
        <article class="ta2-kpi"><div class="ta2-label">Approved classes</div><strong id="ta2Classes">—</strong><small>Classes you can teach</small></article>
        <article class="ta2-kpi"><div class="ta2-label">Approved subjects</div><strong id="ta2SubjectCount">—</strong><small>Subjects you can teach</small></article>
        <article class="ta2-kpi"><div class="ta2-label">Pending approvals</div><strong id="ta2Pending">—</strong><small>Class and subject requests</small></article>
      </div>
      <div class="ta2-panels">
        <section class="ta2-panel"><h3>Monthly earnings</h3><div class="ta2-muted">Estimated earnings over the last six months.</div><div id="ta2EarningsChart" class="ta2-bars"><div class="ta2-empty">Loading chart…</div></div></section>
        <section class="ta2-panel"><h3>Teaching activity</h3><div class="ta2-muted">Approved lessons and assignments by month.</div><div id="ta2ActivityChart" class="ta2-bars"><div class="ta2-empty">Loading chart…</div></div><div class="ta2-chart-legend"><span><i class="ta2-dot"></i>Lessons</span><span><i class="ta2-dot" style="background:#34d399"></i>Assignments</span></div></section>
      </div>
      <div class="ta2-panels">
        <section class="ta2-panel"><h3>Student performance trend</h3><div class="ta2-muted">Average marks from assignment marking approved by the administrator.</div><div id="ta2PerformanceChart" class="ta2-bars"><div class="ta2-empty">Loading chart…</div></div></section>
        <section class="ta2-panel"><h3>Student enrolment trend</h3><div class="ta2-muted">New students assigned to your approved classes each month.</div><div id="ta2EnrolmentsChart" class="ta2-bars"><div class="ta2-empty">Loading chart…</div></div></section>
      </div>
      <section class="ta2-panel"><h3>Teaching activity summary</h3><div class="ta2-muted">Your current teaching workload.</div><div class="ta2-bars" id="ta2WorkSummary"><div class="ta2-empty">Loading summary…</div></div></section>
      <section class="ta2-panel">
        <div class="ta2-head"><div><h3>Request classes and subjects</h3><div class="ta2-muted">Select multiple forms and subjects. Every form-subject combination is sent separately for administrator approval.</div></div></div>
        <form id="ta2RequestForm">
          <div class="ta2-request-grid"><div><label for="ta2Forms">Choose classes / forms</label><div id="ta2Forms" class="ta2-check-grid">${forms.map(v=>'<label class="ta2-check"><input type="checkbox" data-form value="'+esc(v)+'"><span>'+esc(v)+'</span></label>').join("")}</div></div><div><label for="ta2Subjects">Choose subjects</label><div id="ta2SubjectChoices" class="ta2-check-grid">${subjects.map(v=>'<label class="ta2-check"><input type="checkbox" data-subject value="'+esc(v)+'"><span>'+esc(v)+'</span></label>').join("")}</div></div></div>
          <div class="ta2-muted" style="margin-top:8px">Select as many classes and subjects as you need. Each selected class is paired with each selected subject.</div>
          <button class="ta2-btn" id="ta2SubmitRequest" type="submit">Submit class requests</button><div id="ta2RequestMessage" class="ta2-message" aria-live="polite"></div>
        </form>
        <div style="margin-top:16px"><h3>Your class requests</h3><div id="ta2RequestList" class="ta2-request-list"><div class="ta2-empty">Loading requests…</div></div></div>
      </section>
      <div class="ta2-note">Earnings are estimates using CREST's current MK3-per-MB benchmark for approved teacher uploads. The administrator's payroll assessment and payment confirmation remain authoritative. No sample figures are shown.</div>
      <div id="ta2Error" class="ta2-message" role="status"></div>`;
    welcome.insertAdjacentElement("afterend",root);
    const grid=document.querySelector("#teacherDashboard .grid");
    const panels={};
    if(grid){
      panels.lessons=grid.querySelector("#lessonForm")?.closest(".panel");
      panels.assignments=grid.querySelector("#assignmentForm")?.closest(".panel");
      panels.timetable=grid.querySelector("#teacherTimetable")?.closest(".panel");
      panels.inbox=grid.querySelector("#teacherInbox")?.closest(".panel");
      panels.submissions=grid.querySelector("#teacherSubmissions")?.closest(".panel");
    }
    const requestPanel=root.querySelector("#ta2RequestForm")?.closest(".ta2-panel");
    if(requestPanel){
      const requestPage=document.createElement("section");requestPage.id="teacherClassRequests";requestPage.className="ta2-panel teacher-request-page";
      requestPage.appendChild(requestPanel);root.insertAdjacentElement("afterend",requestPage);
    }
    const nav=document.createElement("nav");nav.id="teacherWorkspaceNav";nav.setAttribute("aria-label","Teacher dashboard sections");
    nav.innerHTML=[["overview","Overview"],["lessons","Publish lessons"],["assignments","Assignments"],["timetable","Timetable"],["inbox","Student work"],["submissions","My submissions"],["requests","Class requests"]].map((x,i)=>'<button type="button" data-teacher-view="'+x[0]+'" class="'+(i===0?'active':'')+'">'+x[1]+'</button>').join("");
    welcome.insertAdjacentElement("afterend",nav);
    const views={overview:root,lessons:panels.lessons,assignments:panels.assignments,timetable:panels.timetable,inbox:panels.inbox,submissions:panels.submissions,requests:$("teacherClassRequests")};
    const showView=(name)=>{Object.entries(views).forEach(([key,node])=>{if(node)node.hidden=key!==name;});nav.querySelectorAll("button").forEach(btn=>btn.classList.toggle("active",btn.dataset.teacherView===name));};
    nav.addEventListener("click",event=>{const button=event.target.closest("[data-teacher-view]");if(button)showView(button.dataset.teacherView);});
    showView("overview");
    $("ta2Refresh").addEventListener("click",refresh);
    $("ta2RequestForm").addEventListener("submit",submitRequests);
  }
  function renderBars(targetId,items,valueKey,formatter){
    const root=$(targetId);if(!root)return;
    if(!Array.isArray(items)||!items.length){root.innerHTML='<div class="ta2-empty">No data available yet.</div>';return;}
    const max=Math.max(1,...items.map(x=>Number(x[valueKey]||0)));
    root.innerHTML=items.map(x=>{
      const value=Number(x[valueKey]||0),width=value>0?Math.max(2,value/max*100):0;
      return '<div class="ta2-bar-row"><span>'+esc(x.month||"—")+'</span><div class="ta2-track"><div class="ta2-fill" style="width:'+width+'%"></div></div><b class="ta2-value">'+esc(formatter?formatter(value):value)+'</b></div>';
    }).join("");
  }
  function renderActivity(items){
    const root=$("ta2ActivityChart");if(!root)return;
    if(!Array.isArray(items)||!items.length){root.innerHTML='<div class="ta2-empty">No activity recorded yet.</div>';return;}
    const max=Math.max(1,...items.flatMap(x=>[Number(x.lessons||0),Number(x.assignments||0)]));
    root.innerHTML=items.map(x=>'<div style="display:grid;gap:5px"><div class="ta2-bar-row"><span>'+esc(x.month)+'</span><div class="ta2-track"><div class="ta2-fill" style="width:'+Math.max(0,Number(x.lessons||0)/max*100)+'%"></div></div><b class="ta2-value">'+Number(x.lessons||0)+'</b></div><div class="ta2-bar-row"><span></span><div class="ta2-track"><div class="ta2-fill" style="background:linear-gradient(90deg,#059669,#34d399);width:'+Math.max(0,Number(x.assignments||0)/max*100)+'%"></div></div><b class="ta2-value">'+Number(x.assignments||0)+'</b></div></div>').join("");
  }
  function renderPerformance(items){
    const root=$("ta2PerformanceChart");if(!root)return;
    const rows=(items||[]).filter(x=>Number(x.average)>0);
    if(!rows.length){root.innerHTML='<div class="ta2-empty">No approved assignment marks are available yet.</div>';return;}
    root.innerHTML=rows.map(x=>'<div class="ta2-bar-row"><span>'+esc(x.month)+'</span><div class="ta2-track"><div class="ta2-fill" style="width:'+Math.min(100,Math.max(0,Number(x.average)))+'%"></div></div><b class="ta2-value">'+Number(x.average).toFixed(1)+'%</b></div>').join("");
  }
  async function loadRequests(){
    const items=await rpc("teacher_my_class_requests",{p_token:token});
    const root=$("ta2RequestList");if(!root)return;
    if(!Array.isArray(items)||!items.length){root.innerHTML='<div class="ta2-empty">You have not requested any classes yet.</div>';return;}
    root.innerHTML=items.map(x=>'<div class="ta2-request"><div><strong>'+esc(x.form)+' · '+esc(x.subject)+'</strong>'+(x.review_note?'<div class="ta2-muted">'+esc(x.review_note)+'</div>':'')+'</div><span class="ta2-status '+esc(x.status)+'">'+esc(String(x.status||"").replaceAll("_"," "))+'</span></div>').join("");
  }
  async function refresh(){
    const button=$("ta2Refresh");if(button)button.disabled=true;
    $("ta2Error").textContent="";
    try{
      const data=await rpc("teacher_dashboard_summary",{p_token:token});
      $("ta2TotalEarned").textContent=money(data.total_earnings_estimate);
      $("ta2MonthEarned").textContent=money(data.month_earnings_estimate);
      $("ta2Students").textContent=Number(data.students||0).toLocaleString();
      $("ta2Classes").textContent=Number(data.classes||0).toLocaleString();
      $("ta2SubjectCount").textContent=Number(data.subjects||0).toLocaleString();
      $("ta2Pending").textContent=Number(data.pending_requests||0).toLocaleString();
      renderBars("ta2EarningsChart",data.monthly,"earnings",money);
      renderActivity(data.monthly);
      renderPerformance(data.performance);
      renderBars("ta2EnrolmentsChart",data.enrolments,"students",value=>Number(value).toLocaleString());
      $("ta2WorkSummary").innerHTML=[
        ["Forwarded student work",data.forwarded_work],
        ["Published timetable periods",data.timetable_periods],
        ["Approved class-subject combinations",data.approved_combinations],
        ["Pending class requests",data.pending_requests]
      ].map(x=>'<div class="ta2-bar-row"><span style="grid-column:1/3">'+esc(x[0])+'</span><b class="ta2-value">'+Number(x[1]||0).toLocaleString()+'</b></div>').join("");
      await loadRequests();
    }catch(error){
      $("ta2Error").textContent="Dashboard data could not load: "+error.message+". Confirm that the teacher dashboard database update has been run in Supabase.";
      ["ta2EarningsChart","ta2ActivityChart","ta2PerformanceChart","ta2EnrolmentsChart","ta2WorkSummary","ta2RequestList"].forEach(id=>{const n=$(id);if(n)n.innerHTML='<div class="ta2-empty">Database setup is required to load this section.</div>';});
    }finally{if(button)button.disabled=false;}
  }
  async function submitRequests(event){
    event.preventDefault();
    const selectedForms=Array.from($("ta2Forms").querySelectorAll("input[data-form]:checked")).map(x=>x.value);
    const selectedSubjects=Array.from($("ta2SubjectChoices").querySelectorAll("input[data-subject]:checked")).map(x=>x.value);
    if(!selectedForms.length||!selectedSubjects.length){$("ta2RequestMessage").textContent="Choose at least one class and one subject.";return;}
    const requests=selectedForms.flatMap(form=>selectedSubjects.map(subject=>({form,subject})));
    const button=$("ta2SubmitRequest");button.disabled=true;$("ta2RequestMessage").textContent="Submitting requests…";
    try{
      const result=await rpc("teacher_submit_class_requests",{p_token:token,p_requests:requests});
      const submitted=Number(result&&result.submitted||0),skipped=Number(result&&result.skipped||0);
      $("ta2RequestMessage").textContent=submitted+" new class-subject request(s) submitted for admin review."+(skipped?" "+skipped+" already pending or approved; no duplicate request was created.":"");
      $("ta2RequestForm").reset();await refresh();
    }catch(error){$("ta2RequestMessage").textContent=error.message;}
    finally{button.disabled=false;}
  }
  async function boot(){
    const dashboard=$("teacherDashboard");if(!dashboard)return;
    let session=null;try{session=JSON.parse(localStorage.getItem(SESSION_KEY)||"null");}catch(_){}
    token=session&&session.token;if(!token)return;
    mount();await refresh();
    window.setInterval(()=>{if(document.visibilityState==="visible")refresh().catch(()=>{});},60000);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);else boot();
})();