(function(){
  'use strict';
  function $(id){return document.getElementById(id);}
  function setBusy(v){if($('largeBookUploadBtn'))$('largeBookUploadBtn').disabled=v;if($('largeBookCancelBtn'))$('largeBookCancelBtn').disabled=!v;}
  function progress(name,pct,detail){
    if(!$('largeBookProgress'))return;
    $('largeBookProgress').style.display='block';
    $('largeBookProgressName').textContent=name;
    $('largeBookPercent').textContent=Math.round(pct)+'%';
    $('largeBookProgressFill').style.width=Math.max(0,Math.min(100,pct))+'%';
    $('largeBookProgressDetail').textContent=detail||'';
  }
  function mount(){
    if(!$('normalUploadProgress')||$('largeBookUploadBtn'))return;
    var wrap=document.createElement('div');
    wrap.id='largeBookUploadPanel';
    wrap.style.cssText='margin-top:18px;padding:16px;border:1px solid rgba(56,189,248,.3);border-radius:14px;background:rgba(14,165,233,.06)';
    wrap.innerHTML=
      '<button type="button" class="action-btn" id="largeBookUploadBtn" style="background:linear-gradient(90deg,#075985,#0284c7);margin-top:0"><i class="fa-solid fa-database"></i> Large File Upload (Supabase)</button>'+
      '<input type="file" id="largeBookFile" accept=".pdf,.zip,application/pdf,application/zip,application/x-zip-compressed" style="display:none">'+
      '<p style="font-size:11px;color:var(--text-muted);margin:8px 0 0">PDF and ZIP files · Up to 200 MB · Secure resumable upload · Same book catalogue</p>'+
      '<div id="largeBookProgress" style="display:none;margin-top:12px"><div style="display:flex;justify-content:space-between;gap:10px;font-size:12px;margin-bottom:6px"><strong id="largeBookProgressName">Preparing…</strong><strong id="largeBookPercent">0%</strong></div>'+
      '<div style="height:10px;background:rgba(148,163,184,.25);border-radius:99px;overflow:hidden"><div id="largeBookProgressFill" style="height:100%;width:0%;background:linear-gradient(90deg,#0ea5e9,#38bdf8);transition:width .15s"></div></div>'+
      '<small id="largeBookProgressDetail" style="display:block;color:var(--text-muted);margin-top:6px"></small>'+
      '<button type="button" class="mini-btn" id="largeBookCancelBtn" disabled style="margin-top:8px">Cancel upload</button></div>';
    $('normalUploadProgress').parentNode.insertBefore(wrap,$('normalUploadProgress').nextSibling);
    $('largeBookUploadBtn').addEventListener('click',function(){$('largeBookFile').click();});
    $('largeBookFile').addEventListener('change',function(){var f=$('largeBookFile').files[0];if(f)uploadBook(f);});
    $('largeBookCancelBtn').addEventListener('click',function(){
      if(window.CrestUploadManager&&window.CrestUploadManager.cancel)window.CrestUploadManager.cancel();
      if($('largeBookProgressDetail'))$('largeBookProgressDetail').textContent='Cancellation requested. Any incomplete upload can be retried.';
    });
  }
  async function uploadBook(file){
    if(!window.CrestUploadManager){showStatus('The new upload manager did not load. Refresh the administrator page.','danger');return;}
    if(file.size>window.CrestUploadManager.maxBytes){showStatus('The file exceeds the 200 MB limit.','danger');return;}
    if(!/\.pdf$/i.test(file.name)&&!/\.zip$/i.test(file.name)){showStatus('Large File Upload accepts PDF and ZIP files.','danger');return;}
    var level=$('bookLevel').value,className=$('bookClass').value,subject=$('bookSubject').value,type=$('bookType').value;
    var title=file.name.replace(/\.[^/.]+$/,'');
    var candidate={title:title,fileName:file.name,level:level,className:className,subject:subject,type:type};
    setBusy(true);showStatus('Checking the existing book catalogue…','success');
    var stored=null;
    try{
      var catalog=await rpc('get_books',{p_key:adminKey()});
      if(!Array.isArray(catalog))throw new Error('The existing catalogue could not be verified.');
      if(bookAlreadyExists(catalog,candidate)){showStatus('Skipped: this book already exists in the selected level, class, subject and category.','success');return;}
      progress(file.name,0,'Requesting a secure upload ticket…');
      showStatus('Uploading '+file.name+' to CREST secure storage…','success');
      stored=await window.CrestUploadManager.upload(file,function(p,l,t,s){
        progress(file.name,p,(l/1048576).toFixed(1)+' / '+(t/1048576).toFixed(1)+' MB · '+s+' MB/s');
      });
      var live=await rpc('get_books',{p_key:adminKey()});
      if(!Array.isArray(live))throw new Error('The catalogue could not be rechecked after upload.');
      if(bookAlreadyExists(live,candidate)){
        await window.CrestUploadManager.remove(stored.storagePath);stored=null;
        showStatus('A matching book was added by another upload. The extra copy was removed.','success');return;
      }
      var node={title:title,fileName:file.name,fileSize:file.size,level:level,className:className,subject:subject,type:type,syllabus:$('bookSyllabus').value,description:$('bookDesc').value.trim()||'CREST learning resource.',link:'',storageBucket:stored.storageBucket,storagePath:stored.storagePath,timestamp:new Date().toISOString()};
      await saveBooks(live.concat([node]));stored=null;
      progress(file.name,100,'Upload complete and saved to the book catalogue.');
      showStatus('Large file uploaded successfully and added to the CREST library.','success');
      $('largeBookFile').value='';
      await loadBookList();
    }catch(e){
      if(stored&&stored.storagePath){try{await window.CrestUploadManager.remove(stored.storagePath);}catch(cleanup){console.warn('Could not remove incomplete catalogue upload.',cleanup);}}
      showStatus('Large File Upload failed: '+(e.message||String(e)),'danger');
    }finally{setBusy(false);}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();