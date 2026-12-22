(function(){
 'use strict';
 function wireCards(){
  const destinations={
   'Student Management':function(){return document.getElementById('crestAccountManagement')||document.getElementById('crestStudentApprovals')||document.getElementById('crestClassManagement');},
   'Teacher Management':function(){return document.getElementById('crestTeacherApprovalCentre');},
   'School Timetable':function(){return document.getElementById('crestTimetableAdmin');},
   'Academic Oversight':function(){return document.getElementById('workSection')||document.getElementById('crestExamSubmissions');}
  };
  document.querySelectorAll('#crestAdminOverview .crest-admin-stat').forEach(card=>{
   const heading=card.querySelector('strong');const label=heading&&heading.textContent.trim();const getTarget=destinations[label];
   if(!getTarget||card.dataset.crestWired==='1')return;
   card.dataset.crestWired='1';card.setAttribute('role','link');card.setAttribute('tabindex','0');
   card.setAttribute('aria-label','Open '+label);card.style.cursor='pointer';
   const open=()=>{
    const target=getTarget();
    if(!target){alert(label+' is not available yet. Please refresh the admin page and try again.');return;}
    target.scrollIntoView({behavior:'smooth',block:'start'});
    target.style.scrollMarginTop='100px';
    if(label==='Student Management'){
     const tab=document.querySelector('#crestAccountManagement [data-cam-tab="students"]');
     if(tab)tab.click();
    }
    if(label==='Teacher Management'){
     const tab=document.querySelector('#crestAccountManagement [data-cam-tab="teachers"]');
     if(tab)tab.click();
    }
   };
   card.addEventListener('click',open);
   card.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}});
  });
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',wireCards);else wireCards();
})();
