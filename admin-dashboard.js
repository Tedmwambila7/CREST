/* CREST Academy admin dashboard navigation and overview */
(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 function targetFor(key){
  const map={
   exams:'crestExamSubmissions', timetable:'crestTimetableAdmin', work:'workSection',
   teacherApprovals:'crestTeacherApprovalCentre', studentApprovals:'crestStudentApprovals', chat:'adminChatMessagesLog',
   voice:'crestVoiceLessonAdmin', video:'crestVideoLessonAdmin', monitor:'crestStudentMonitor'
  };
  if(key==='top')return $('crestAdminHero')||document.querySelector('body>header');
  // Student and teacher records live in one dynamically-created account panel.
  if(key==='students'||key==='teachers')return $('crestAccountManagement');
  if(key==='resources'){const n=$('bookTitle');return n?n.closest('.admin-grid'):null;}
  if(key==='teacherApprovals')return $('crestTeacherClassRequests')||$('crestTeacherApprovalCentre');
  if(key==='studentApprovals')return $('crestStudentApprovals');
  if(key==='chat'){const n=$('adminChatMessagesLog');return n?n.closest('.catalog-section')||n:null;}
  return $(map[key]||key);
 }
 function go(key){
  const node=targetFor(key);if(!node)return;
  if(key==='students'||key==='teachers'){
   const tab=document.querySelector('#crestAccountManagement [data-cam-tab="'+key+'"]');if(tab)tab.click();
  }
  const keep=new Set([$('adminGate'),$('crestAdminSidebar'),document.querySelector('body>header')]);
  if(key==='top')[$('crestAdminHero'),$('crestAdminOverview'),$('crestAdminQuick')].forEach(x=>{if(x)keep.add(x);});
  else{let page=node;while(page&&page.parentElement!==document.body)page=page.parentElement;if(page)keep.add(page);}
  Array.from(document.body.children).forEach(child=>{
   if(['SCRIPT','STYLE','LINK'].includes(child.tagName)||keep.has(child)||child.matches('.modal-bg,.record-modal,#quModal,#quickUploadBtn'))return;
   child.hidden=true;
  });
  keep.forEach(child=>{if(child&&child!==$('adminGate'))child.hidden=false;});
  document.querySelectorAll('#crestAdminSidebar a').forEach(a=>a.classList.toggle('active',a.dataset.go===key));
  node.scrollIntoView({behavior:'smooth',block:'start'});
 }

 function initAccountManagement(){
  const host=$('crestAdminQuick');if(!host||$('crestAccountManagement'))return;
  const wrap=document.createElement('section');wrap.id='crestAccountManagement';
  wrap.innerHTML='<div class="cam-head"><div><h3>Account Management</h3><p>View and update student and teacher account details.</p></div><button type="button" id="camRefresh">Refresh lists</button></div>'+
   '<div class="cam-tabs"><button type="button" class="active" data-cam-tab="students"><i class="fa-solid fa-user-graduate"></i> Student List</button><button type="button" data-cam-tab="teachers"><i class="fa-solid fa-chalkboard-user"></i> Teachers</button></div>'+
   '<div id="camStudents" class="cam-panel"><div class="cam-toolbar"><strong>Registered students</strong><input id="camStudentSearch" type="search" placeholder="Search name or phone number"></div><div id="camStudentRows" class="cam-rows">Loading students…</div></div>'+
   '<div id="camTeachers" class="cam-panel" hidden><div class="cam-toolbar"><strong>Teacher accounts</strong><input id="camTeacherSearch" type="search" placeholder="Search name or email"></div><div id="camTeacherRows" class="cam-rows">Loading teachers…</div></div>';
  host.insertAdjacentElement('afterend',wrap);
  const URL='https://otjybdiyoqnsynjbofuj.supabase.co';
  const KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im90anliZGl5b3Fuc3luamJvZnVqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI0ODk1OTgsImV4cCI6MjEwODA2NTU5OH0.itwB7UrJNSNIGj2VN82PniqX9fccquf0d9fBwGB05Jc';
  const adminKey=()=>sessionStorage.getItem('crestAdminKey')||'';
  window.crestAdminMonitorRpc=async(name,args)=>rpc(name,args);
  const rpc=async(name,args)=>{const res=await fetch(URL+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:JSON.stringify(args)});const raw=await res.text();let data=null;try{data=raw?JSON.parse(raw):null;}catch(e){}if(!res.ok)throw new Error(data&&(data.message||data.details)||'Request failed ('+res.status+').');return data;};
  let students=[],teachers=[];
  const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const notice=(node,msg,bad)=>{node.textContent=msg;node.className='cam-notice '+(bad?'bad':'good');};
  const load=async()=>{
   $('camStudentRows').textContent='Loading students…';$('camTeacherRows').textContent='Loading teachers…';
   try{const result=await Promise.all([rpc('admin_students',{p_key:adminKey()}),rpc('admin_teachers',{p_key:adminKey()})]);students=Array.isArray(result[0])?result[0]:[];teachers=Array.isArray(result[1])?result[1]:[];drawStudents();drawTeachers();}
   catch(e){$('camStudentRows').textContent='Could not load accounts: '+e.message;$('camTeacherRows').textContent='Could not load accounts: '+e.message;}
  };
  const drawStudents=()=>{
   const q=($('camStudentSearch').value||'').toLowerCase();const rows=students.filter(x=>(x.name+' '+x.phone+' '+(x.email||'')+' '+(x.class_name||'')).toLowerCase().includes(q));const root=$('camStudentRows');root.textContent='';
   if(!rows.length){root.textContent='No student accounts found.';return;}
   rows.forEach(x=>{const card=document.createElement('article');card.className='cam-account';card.innerHTML='<div class="cam-account-title"><strong>'+esc(x.name)+'</strong><span>'+esc(x.phone)+'</span></div><div class="cam-fields"><label>Full name<input data-field="name" value="'+esc(x.name)+'"></label><label>Phone / login ID<input value="'+esc(x.phone)+'" disabled title="Phone is the student login ID and cannot be changed here."></label><label>Email address<input data-field="email" type="email" value="'+esc(x.email||'')+'" placeholder="Optional contact email"></label><label>Class / Form<select data-field="class_name"><option value="">Not assigned</option><option value="Form 1" '+(x.class_name==="Form 1"?"selected":"")+'>Form 1</option><option value="Form 2" '+(x.class_name==="Form 2"?"selected":"")+'>Form 2</option><option value="Form 3" '+(x.class_name==="Form 3"?"selected":"")+'>Form 3</option><option value="Form 4" '+(x.class_name==="Form 4"?"selected":"")+'>Form 4</option></select></label></div><div class="cam-actions"><button type="button" data-save>Save details</button><button type="button" data-save-class>Save class</button><button type="button" class="secondary" data-reset>Reset password</button></div><div class="cam-notice" aria-live="polite"></div>';card.querySelector('[data-save]').addEventListener('click',async ev=>{const btn=ev.currentTarget;btn.disabled=true;try{await rpc('admin_update_student',{p_key:adminKey(),p_phone:x.phone,p_name:card.querySelector('[data-field=name]').value.trim(),p_email:card.querySelector('[data-field=email]').value.trim()});notice(card.querySelector('.cam-notice'),'Student details updated.',false);await load();}catch(e){notice(card.querySelector('.cam-notice'),e.message,true);}finally{btn.disabled=false;}});card.querySelector('[data-save-class]').addEventListener('click',async ev=>{const btn=ev.currentTarget;btn.disabled=true;try{await rpc('admin_set_student_class',{p_key:adminKey(),p_phone:x.phone,p_class_name:card.querySelector('[data-field=class_name]').value});notice(card.querySelector('.cam-notice'),'Student class assignment updated.',false);await load();}catch(e){notice(card.querySelector('.cam-notice'),e.message,true);}finally{btn.disabled=false;}});card.querySelector('[data-reset]').addEventListener('click',async ev=>{const password=prompt('Enter a new student password (at least 6 characters):');if(!password)return;if(password.length<6){alert('Password must be at least 6 characters.');return;}const btn=ev.currentTarget;btn.disabled=true;try{await rpc('admin_reset_password',{p_key:adminKey(),p_phone:x.phone,p_password:password});notice(card.querySelector('.cam-notice'),'Password reset. The student must sign in again.',false);}catch(e){notice(card.querySelector('.cam-notice'),e.message,true);}finally{btn.disabled=false;}});root.appendChild(card);});
  };
  const drawTeachers=()=>{
   const q=($('camTeacherSearch').value||'').toLowerCase();const rows=teachers.filter(x=>(x.full_name+' '+x.email).toLowerCase().includes(q));const root=$('camTeacherRows');root.textContent='';
   if(!rows.length){root.textContent='No teacher accounts found.';return;}
   rows.forEach(x=>{const card=document.createElement('article');card.className='cam-account';card.innerHTML='<div class="cam-account-title"><strong>'+esc(x.full_name)+'</strong><span class="'+(x.is_active?'cam-active':'cam-inactive')+'">'+(x.is_active?'ACTIVE':'INACTIVE')+'</span></div><div class="cam-fields"><label>Full name<input data-field="name" value="'+esc(x.full_name)+'"></label><label>Email address<input data-field="email" type="email" value="'+esc(x.email)+'"></label><label>Subject<input data-field="subject" value="'+esc(x.subject||'')+'"></label></div><div class="cam-actions"><button type="button" data-save>Save details</button><button type="button" class="secondary" data-reset>Reset password</button></div><div class="cam-notice" aria-live="polite"></div>';card.querySelector('[data-save]').addEventListener('click',async ev=>{const btn=ev.currentTarget;btn.disabled=true;try{await rpc('admin_update_teacher',{p_key:adminKey(),p_teacher_id:x.id,p_full_name:card.querySelector('[data-field=name]').value.trim(),p_email:card.querySelector('[data-field=email]').value.trim(),p_subject:card.querySelector('[data-field=subject]').value.trim()});notice(card.querySelector('.cam-notice'),'Teacher details updated.',false);await load();}catch(e){notice(card.querySelector('.cam-notice'),e.message,true);}finally{btn.disabled=false;}});card.querySelector('[data-reset]').addEventListener('click',async ev=>{const password=prompt('Enter a new teacher password (at least 8 characters):');if(!password)return;if(password.length<8){alert('Password must be at least 8 characters.');return;}const btn=ev.currentTarget;btn.disabled=true;try{await rpc('admin_reset_teacher_password',{p_key:adminKey(),p_teacher_id:x.id,p_password:password});notice(card.querySelector('.cam-notice'),'Password reset. The teacher must sign in again.',false);}catch(e){notice(card.querySelector('.cam-notice'),e.message,true);}finally{btn.disabled=false;}});root.appendChild(card);});
  };
  wrap.querySelectorAll('[data-cam-tab]').forEach(btn=>btn.addEventListener('click',()=>{wrap.querySelectorAll('[data-cam-tab]').forEach(b=>b.classList.toggle('active',b===btn));$('camStudents').hidden=btn.dataset.camTab!=='students';$('camTeachers').hidden=btn.dataset.camTab!=='teachers';}));
  $('camRefresh').addEventListener('click',load);$('camStudentSearch').addEventListener('input',drawStudents);$('camTeacherSearch').addEventListener('input',drawTeachers);
  load();
 }
 function initStudentMonitor(){
  const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const fmt=v=>v?new Date(v).toLocaleString():'Never';
  let data=null,tab='students';
  const render=()=>{
   if(!data)return;const s=data.summary||{};
   $('crestMonitorStats').innerHTML=[['Students',s.students,'fa-user-graduate'],['Active recently',s.online,'fa-signal'],['Logins today',s.logins_today,'fa-right-to-bracket'],['Video plays',s.video_views,'fa-circle-play'],['Videos completed',s.video_completions,'fa-circle-check'],['Exercises opened',s.exercise_opens,'fa-book-open'],['Exercises submitted',s.exercise_submissions,'fa-file-arrow-up'],['Exam attempts',s.exam_attempts,'fa-clipboard-check']].map(x=>'<article><i class="fa-solid '+x[2]+'"></i><strong>'+Number(x[1]||0)+'</strong><span>'+x[0]+'</span></article>').join('');
   const q=$('crestMonitorSearch').value.toLowerCase(),today=$('crestMonitorWindow').value==='today',since=today?new Date().setHours(0,0,0,0):0;
   const students=(data.students||[]).filter(x=>(x.name+' '+x.phone+' '+x.class_name).toLowerCase().includes(q)&&(!today||(x.last_login&&new Date(x.last_login).getTime()>=since)));
   $('crestMonitorStudents').innerHTML=students.length?'<div class="crest-monitor-table-wrap"><table><thead><tr><th>Student</th><th>Class</th><th>Logins</th><th>Last login</th><th>Last active</th><th>Video plays</th><th>Completed</th><th>Exercises opened</th><th>Exercises submitted</th><th>Exam attempts</th></tr></thead><tbody>'+students.map(x=>'<tr><td><b>'+esc(x.name)+'</b><small>'+esc(x.phone)+'</small></td><td>'+esc(x.class_name||'—')+'</td><td>'+Number(x.login_count||0)+'</td><td>'+esc(fmt(x.last_login))+'</td><td>'+esc(fmt(x.last_seen))+'</td><td>'+Number(x.video_views||0)+'</td><td>'+Number(x.videos_completed||0)+'</td><td>'+Number(x.exercises_opened||0)+'</td><td>'+Number(x.exercises_submitted||0)+'</td><td>'+Number(x.exam_attempts||0)+'</td></tr>').join('')+'</tbody></table></div>':'<p class="crest-monitor-empty">No matching students found.</p>';
   const videos=(data.videos||[]).filter(x=>(x.title+' '+x.subject).toLowerCase().includes(q));
   $('crestMonitorVideos').innerHTML=videos.length?'<div class="crest-monitor-table-wrap"><table><thead><tr><th>Lesson</th><th>Views</th><th>Unique students</th><th>Completed</th></tr></thead><tbody>'+videos.map(x=>'<tr><td>'+esc(x.title)+'</td><td>'+Number(x.views||0)+'</td><td>'+Number(x.unique_students||0)+'</td><td>'+Number(x.completions||0)+'</td></tr>').join('')+'</tbody></table></div>':'<p class="crest-monitor-empty">No video activity recorded.</p>';
   const events=(data.recent||[]).filter(x=>(x.student_name+' '+x.student_phone+' '+x.event_type+' '+(x.item_title||'')).toLowerCase().includes(q)&&(!today||new Date(x.created_at).getTime()>=since));
   $('crestMonitorRecent').innerHTML=events.length?'<div class="crest-monitor-table-wrap"><table><thead><tr><th>Student</th><th>Activity</th><th>Lesson / item</th><th>Time</th></tr></thead><tbody>'+events.map(x=>'<tr><td>'+esc(x.student_name||x.student_phone)+'</td><td>'+esc((x.event_type||'').replace(/_/g,' '))+'</td><td>'+esc(x.item_title||'—')+'</td><td>'+esc(fmt(x.created_at))+'</td></tr>').join('')+'</tbody></table></div>':'<p class="crest-monitor-empty">No matching activity.</p>';
   $('crestMonitorUpdated').textContent='Updated '+new Date().toLocaleTimeString();
  };
  const load=async()=>{const b=$('crestMonitorRefresh');b.disabled=true;try{data=await window.crestAdminMonitorRpc('admin_student_monitor',{p_key:sessionStorage.getItem('crestAdminKey')||''});render();}catch(e){$('crestMonitorStats').textContent='Unable to load monitor: '+e.message;}finally{b.disabled=false;}};
  $('crestMonitorRefresh').addEventListener('click',load);$('crestMonitorSearch').addEventListener('input',render);$('crestMonitorWindow').addEventListener('change',render);
  document.querySelectorAll('[data-monitor-tab]').forEach(b=>b.addEventListener('click',()=>{tab=b.dataset.monitorTab;document.querySelectorAll('[data-monitor-tab]').forEach(x=>x.classList.toggle('active',x===b));['students','videos','recent'].forEach(k=>$('crestMonitor'+k[0].toUpperCase()+k.slice(1)).hidden=k!==tab);}));
  load();window.setInterval(()=>{if(!document.hidden&&!$('crestStudentMonitor').hidden)load();},30000);
 }
 function updateApprovalBadges(){
  const studentHost=$('crestPendingRegistrations'),teacherHost=$('tcrRows');
  const studentCount=studentHost?Array.from(studentHost.children).filter(n=>n.tagName!=='P'&&!/loading|no pending|no registration|could not load/i.test(n.textContent||'')).length:0;
  const teacherCount=teacherHost?teacherHost.querySelectorAll('article').length:0;
  [['studentApprovals',studentCount],['teacherApprovals',teacherCount]].forEach(([key,count])=>{
   document.querySelectorAll('#crestAdminSidebar [data-go="'+key+'"] .crest-nav-count').forEach(b=>{
    b.textContent=String(count);
    // Keep the teacher counter visible even when there are no pending requests.
    b.hidden=(key==='studentApprovals'&&count===0);
    b.setAttribute('aria-label',count+' pending '+(key==='teacherApprovals'?'teacher':'student')+' approval requests');
   });
  });
 }
 function watchApprovalQueues(){
  const watch=id=>{const node=$(id);if(node)new MutationObserver(updateApprovalBadges).observe(node,{childList:true,subtree:true,characterData:true});};
  watch('crestPendingRegistrations');watch('tcrRows');
  const start=()=>{watch('crestPendingRegistrations');watch('tcrRows');updateApprovalBadges();};
  window.setTimeout(start,1200);window.setInterval(updateApprovalBadges,15000);
 }
 function init(){
  if($('crestAdminSidebar'))return;
  const side=document.createElement('aside');side.id='crestAdminSidebar';
  side.innerHTML='<div class="brand"><div class="crest-mark"><i class="fa-solid fa-book-open"></i></div><strong>CREST Academy</strong><small>Administrator Portal</small>'+
   '<a href="file-storage.html?v=20261230sidebar2" id="crestSecureFilesSidebarButton" style="display:flex!important;visibility:visible!important;opacity:1!important;position:relative!important;z-index:99999!important;width:100%!important;box-sizing:border-box!important;align-items:center!important;justify-content:flex-start!important;gap:10px!important;margin:16px 0 0!important;padding:13px 12px!important;border:3px solid #fff1a6!important;border-radius:12px!important;background:#facc15!important;color:#102347!important;text-decoration:none!important;font:900 13px Poppins,sans-serif!important;line-height:1.25!important;box-shadow:0 5px 18px rgba(250,204,21,.35)!important;"><i class="fa-solid fa-cloud-arrow-up" style="display:inline-block!important;color:#102347!important;font-size:20px!important;width:22px!important;text-align:center!important;"></i><span style="display:inline!important;color:#102347!important;white-space:normal!important;">SECURE FILE CENTRE</span></a></div>'+
   '<div class="nav-label">School management</div>'+
   '<a href="#top" data-go="top" class="active"><i class="fa-solid fa-house"></i><span>Dashboard</span></a>'+
   '<a href="#students" data-go="students"><i class="fa-solid fa-user-graduate"></i><span>Student Accounts</span></a>'+
   '<a href="#teachers" data-go="teachers"><i class="fa-solid fa-chalkboard-user"></i><span>Teacher Accounts</span></a>'+
   '<a href="#studentApprovals" data-go="studentApprovals"><i class="fa-solid fa-user-check"></i><span>Student Approvals</span><b class="crest-nav-count" hidden>0</b></a>'+
   '<a href="#teacherApprovals" data-go="teacherApprovals"><i class="fa-solid fa-clipboard-check"></i><span>Teacher Approvals</span><b class="crest-nav-count" hidden>0</b></a>'+
   '<a href="#timetable" data-go="timetable"><i class="fa-solid fa-calendar-days"></i><span>Timetable</span></a>'+
   '<a href="#resources" data-go="resources"><i class="fa-solid fa-folder-open"></i><span>Learning Resources</span></a>'+
   '<div class="nav-label">Academic control</div>'+
   '<a href="#work" data-go="work"><i class="fa-solid fa-clipboard-list"></i><span>Assignments & Results</span></a>'+
   '<a href="#exams" data-go="exams"><i class="fa-solid fa-file-circle-check"></i><span>Examinations</span></a>'+
   '<a href="#voice" data-go="voice"><i class="fa-solid fa-microphone-lines"></i><span>Voice Lessons</span></a>'+
   '<a href="#video" data-go="video"><i class="fa-solid fa-video"></i><span>Video Lessons</span></a>'+
   '<a href="#monitor" data-go="monitor"><i class="fa-solid fa-chart-line"></i><span>Monitor</span></a>'+
   '<a href="#chat" data-go="chat"><i class="fa-solid fa-comments"></i><span>Messages</span></a>'+
   '<div class="nav-label">Account</div>'+
   '<button type="button" id="crestAdminLogout"><i class="fa-solid fa-right-from-bracket"></i><span>Sign out</span></button>'+
   '<div class="sidebar-foot">Learn · Practise · Excel<br>CREST Academy school control</div>';
  document.body.insertBefore(side,document.body.firstChild);
  const header=document.querySelector('body>header');
  const hero=document.createElement('section');hero.id='crestAdminHero';hero.innerHTML='<h2>Welcome to CREST Academy Administration</h2><p>One place to manage learners, teachers, teaching, examinations and the school timetable.</p>';
  if(header)header.insertAdjacentElement('afterend',hero);
  const overview=document.createElement('section');overview.id='crestAdminOverview';
  overview.innerHTML='<div class="crest-admin-stat"><div class="ico"><i class="fa-solid fa-user-graduate"></i></div><div><strong>Student Management</strong><span>Register and manage learners</span></div></div>'+
   '<div class="crest-admin-stat"><div class="ico"><i class="fa-solid fa-chalkboard-user"></i></div><div><strong>Teacher Management</strong><span>Create accounts and assign classes</span></div></div>'+
   '<div class="crest-admin-stat"><div class="ico"><i class="fa-solid fa-calendar-check"></i></div><div><strong>School Timetable</strong><span>Set and publish class schedules</span></div></div>'+
   '<div class="crest-admin-stat"><div class="ico"><i class="fa-solid fa-shield-halved"></i></div><div><strong>Academic Oversight</strong><span>Monitor learning and assessment</span></div></div>';
  if(hero)hero.insertAdjacentElement('afterend',overview);
  const quick=document.createElement('section');quick.id='crestAdminQuick';
  quick.innerHTML='<h3><i class="fa-solid fa-bolt" style="color:#f59e0b"></i> Quick Actions</h3><div class="actions">'+
   '<a href="#students" data-go="students"><i class="fa-solid fa-user-plus"></i>Register Student</a>'+
   '<a href="#teachers" data-go="teachers"><i class="fa-solid fa-user-tie"></i>Manage Teachers</a>'+
   '<a href="#resources" data-go="resources"><i class="fa-solid fa-cloud-arrow-up"></i>Upload Resource</a>'+
   '<a href="#timetable" data-go="timetable"><i class="fa-solid fa-calendar-plus"></i>Set Timetable</a>'+
   '<a href="#exams" data-go="exams"><i class="fa-solid fa-file-circle-check"></i>Examination Centre</a></div>';
  overview.insertAdjacentElement('afterend',quick);
  const monitor=document.createElement('section');monitor.id='crestStudentMonitor';monitor.className='crest-monitor';
  monitor.innerHTML='<div class="crest-monitor-head"><div><h2><i class="fa-solid fa-chart-line"></i> Student Activity Monitor</h2><p>Track sign-ins, video engagement and recorded academic activity.</p></div><button type="button" id="crestMonitorRefresh">Refresh</button></div><div class="crest-monitor-stats" id="crestMonitorStats">Loading monitor…</div><div class="crest-monitor-tabs"><button type="button" class="active" data-monitor-tab="students">Students</button><button type="button" data-monitor-tab="videos">Video lessons</button><button type="button" data-monitor-tab="recent">Recent activity</button></div><div class="crest-monitor-toolbar"><input id="crestMonitorSearch" type="search" placeholder="Search student or lesson"><select id="crestMonitorWindow"><option value="all">All activity</option><option value="today">Today</option></select><small id="crestMonitorUpdated"></small></div><div id="crestMonitorStudents" class="crest-monitor-content">Loading…</div><div id="crestMonitorVideos" class="crest-monitor-content" hidden></div><div id="crestMonitorRecent" class="crest-monitor-content" hidden></div>';
  quick.insertAdjacentElement('afterend',monitor);
  document.querySelectorAll('[data-go]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();go(a.dataset.go)}));
  // Bring the existing student approval queue into the first admin screen.
  const studentApprovals=$('crestStudentApprovals');
  if(studentApprovals)quick.insertAdjacentElement('afterend',studentApprovals);
  initAccountManagement();
  initStudentMonitor();
  watchApprovalQueues();
  $('crestAdminLogout').addEventListener('click',()=>{if(window.adminSignOut)window.adminSignOut();else{sessionStorage.removeItem('crestAdminOK');sessionStorage.removeItem('crestAdminKey');location.reload();}});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
