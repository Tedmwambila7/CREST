(function(){
  'use strict';
  function $(id){return document.getElementById(id);}
  var cancelled=false, running=false, activeDriveXhrs=new Set(), driveUploaded=0;
  function setBusy(v){running=v;if($('largeBookUploadBtn'))$('largeBookUploadBtn').disabled=v;if($('largeBookFolderBtn'))$('largeBookFolderBtn').disabled=v;if($('largeBookCancelBtn'))$('largeBookCancelBtn').disabled=!v;}
  function human(n){return (n/1048576).toFixed(1)+' MB';}
  function progress(name,pct,detail){
    if(!$('largeBookProgress'))return;
    $('largeBookProgress').style.display='block';
    $('largeBookProgressName').textContent=name;
    $('largeBookPercent').textContent=Math.round(Math.max(0,Math.min(100,pct)))+'%';
    $('largeBookProgressFill').style.width=Math.max(0,Math.min(100,pct))+'%';
    $('largeBookProgressDetail').textContent=detail||'';
  }
  function statusRow(file,state,detail){
    var host=$('largeBookFileStatuses');if(!host)return;
    var key=file.name+'|'+file.size+'|'+(file.webkitRelativePath||'');
    var row=host.querySelector('[data-file-key="'+CSS.escape(key)+'"]');
    if(!row){row=document.createElement('div');row.setAttribute('data-file-key',key);row.style.cssText='padding:8px 10px;border:1px solid rgba(148,163,184,.2);border-radius:9px;font-size:12px';host.appendChild(row);}
    row.textContent=(file.webkitRelativePath||file.name)+' — '+state+(detail?' · '+detail:'');
  }
  function driveEndpoint(){return SUPABASE_URL.replace(/\/+$/,'')+'/functions/v1/crest-drive-library';}
  async function uploadLargeToDrive(file,level,category,subject,onProgress){
    var mime=file.type||(file.name.toLowerCase().endsWith('.zip')?'application/zip':'application/pdf');
    var response=await fetch(driveEndpoint(),{method:'POST',headers:{apikey:SUPABASE_KEY,'Content-Type':'application/json'},body:JSON.stringify({role:'admin',admin_key:adminKey(),action:'upload-init',file_name:file.name,file_size:file.size,mime_type:mime,category:category==='Past Papers'?'Past Papers':'Books and Notes',level:level==='Junior'?'Junior Secondary':'Senior Secondary',class_name:'General',subject:subject||'Unclassified'})});
    var session=await response.json().catch(function(){return {};});
    if(!response.ok||!session.upload_url)throw new Error(session.error||'Could not prepare the private Google Drive upload.');
    await new Promise(function(resolve,reject){
      var xhr=new XMLHttpRequest();activeDriveXhrs.add(xhr);xhr.open('PUT',session.upload_url);xhr.setRequestHeader('Content-Type',mime);
      xhr.upload.onprogress=function(e){if(e.lengthComputable&&typeof onProgress==='function')onProgress(e.loaded/e.total*100,e.loaded,e.total);};
      xhr.onload=function(){activeDriveXhrs.delete(xhr);var saved={};try{saved=JSON.parse(xhr.responseText);}catch(_){}if(xhr.status<200||xhr.status>=300||!saved.id)return reject(new Error(saved.error?.message||'Google Drive did not complete the upload.'));resolve(saved);};
      xhr.onerror=function(){activeDriveXhrs.delete(xhr);reject(new Error('Network error while uploading to Google Drive. Retry this file.'));};
      xhr.onabort=function(){activeDriveXhrs.delete(xhr);reject(new Error('Upload cancelled.'));};
      xhr.send(file);
    });
    return {drive:true,name:file.name,folderPath:session.folder_path};
  }
  async function syncPrivateDrive(){
    var endpoint=driveEndpoint(),headers={apikey:SUPABASE_KEY,'Content-Type':'application/json'};
    var rootResponse=await fetch(endpoint,{method:'POST',headers:headers,body:JSON.stringify({role:'admin',admin_key:adminKey(),action:'folders',parent_id:'root'})});
    var rootData=await rootResponse.json().catch(function(){return {};});
    if(!rootResponse.ok)throw new Error(rootData.error||'Could not find the CREST Drive folder.');
    var root=(rootData.folders||[]).find(function(x){return x.name==='CREST Academy Learning Materials';});
    if(!root)throw new Error('The CREST Drive learning folder was not found after upload.');
    var syncResponse=await fetch(endpoint,{method:'POST',headers:headers,body:JSON.stringify({role:'admin',admin_key:adminKey(),action:'sync',root_folder_id:root.id})});
    var syncData=await syncResponse.json().catch(function(){return {};});
    if(!syncResponse.ok||!syncData.ok)throw new Error(syncData.error||'Drive upload succeeded, but student library synchronization failed.');
    return Number(syncData.synchronized||0);
  }
  function mount(){
    if(!$('normalUploadProgress')||$('largeBookUploadBtn'))return;
    var wrap=document.createElement('div');wrap.id='largeBookUploadPanel';
    wrap.style.cssText='margin-top:18px;padding:16px;border:1px solid rgba(56,189,248,.3);border-radius:14px;background:rgba(14,165,233,.06)';
    wrap.innerHTML=
      '<div style="display:flex;gap:8px;flex-wrap:wrap">'+
      '<button type="button" class="action-btn" id="largeBookUploadBtn" style="background:linear-gradient(90deg,#075985,#0284c7);margin-top:0"><i class="fa-solid fa-file-arrow-up"></i> Select PDF / ZIP Files</button>'+
      '<button type="button" class="action-btn" id="largeBookFolderBtn" style="background:linear-gradient(90deg,#334155,#475569);margin-top:0"><i class="fa-solid fa-folder-open"></i> Upload Folder</button></div>'+
      '<input type="file" id="largeBookFile" multiple accept=".pdf,.zip,application/pdf,application/zip,application/x-zip-compressed" style="display:none">'+
      '<input type="file" id="largeBookFolder" webkitdirectory directory multiple style="display:none">'+
      '<p style="font-size:11px;color:var(--text-muted);margin:8px 0 0">PDF and ZIP files · Up to 1 GB per file · Files over 45 MB go directly to private Google Drive; smaller files use the existing catalogue. Folder names are retained.</p>'+
      '<div id="largeBookProgress" style="display:none;margin-top:12px"><div style="display:flex;justify-content:space-between;gap:10px;font-size:12px;margin-bottom:6px"><strong id="largeBookProgressName">Preparing…</strong><strong id="largeBookPercent">0%</strong></div>'+
      '<div style="height:10px;background:rgba(148,163,184,.25);border-radius:99px;overflow:hidden"><div id="largeBookProgressFill" style="height:100%;width:0%;background:linear-gradient(90deg,#0ea5e9,#38bdf8);transition:width .15s"></div></div>'+
      '<small id="largeBookProgressDetail" style="display:block;color:var(--text-muted);margin-top:6px"></small>'+
      '<button type="button" class="mini-btn" id="largeBookCancelBtn" disabled style="margin-top:8px">Cancel uploads</button>'+
      '<div id="largeBookFileStatuses" style="display:grid;gap:6px;margin-top:10px"></div></div>';
    $('normalUploadProgress').parentNode.insertBefore(wrap,$('normalUploadProgress').nextSibling);
    $('largeBookUploadBtn').addEventListener('click',function(){$('largeBookFile').click();});
    $('largeBookFolderBtn').addEventListener('click',function(){$('largeBookFolder').click();});
    $('largeBookFile').addEventListener('change',function(){uploadBooks(Array.from($('largeBookFile').files||[]));});
    $('largeBookFolder').addEventListener('change',function(){uploadBooks(Array.from($('largeBookFolder').files||[]));});
    $('largeBookCancelBtn').addEventListener('click',function(){cancelled=true;if(window.CrestUploadManager)window.CrestUploadManager.cancel();activeDriveXhrs.forEach(function(x){try{x.abort();}catch(_){}});$('largeBookProgressDetail').textContent='Cancellation requested. Completed files remain saved; unfinished files can be retried.';});
  }
  async function uploadBooks(files){
    if(running)return;
    if(!window.CrestUploadManager){showStatus('The secure upload manager did not load. Refresh the administrator page.','danger');return;}
    if(!files.length){showStatus('Select files or choose a folder first.','danger');return;}
    var valid=[],invalid=[];
    files.forEach(function(f){
      var ok=/\.pdf$/i.test(f.name)||/\.zip$/i.test(f.name);
      if(!ok)invalid.push(f.name+' (only PDF and ZIP are accepted)');
      else if(f.size>1024*1024*1024)invalid.push(f.name+' (over 1 GB)');
      else if(!f.size)invalid.push(f.name+' (empty file)');
      else valid.push(f);
    });
    if(!valid.length){showStatus('No eligible files found. '+invalid.join('; '),'danger');return;}
    var totalBytes=valid.reduce(function(n,f){return n+f.size;},0),uploaded=0,skipped=0,failed=[];driveUploaded=0;
    var progressByFile=new Array(valid.length).fill(0),cursor=0,saveChain=Promise.resolve(),reserved=new Set();
    var level=$('bookLevel').value,className='All',category=$('bookCategory').value,type=category==='Past Papers'?'Past Paper':'Book';
    var known=localSubjects[level]||[],syllabus=$('bookSyllabus').value,description=$('bookDesc').value.trim();
    cancelled=false;setBusy(true);$('largeBookFileStatuses').innerHTML='';
    invalid.forEach(function(x){var p=document.createElement('div');p.textContent='Rejected: '+x;p.style.color='#fb7185';$('largeBookFileStatuses').appendChild(p);});
    progress('Starting upload…',0,'0% · '+valid.length+' file(s) selected · preparing secure upload');
    valid.forEach(function(file){statusRow(file,'PREPARING','Waiting for secure upload to start');});
    showStatus('Preparing '+valid.length+' selected file(s) for secure upload…','success');
    function refreshProgress(label){
      var sent=progressByFile.reduce(function(n,v){return n+v;},0);
      progress(label||'Uploading resources',totalBytes?sent/totalBytes*100:0,
        human(sent)+' / '+human(totalBytes)+' transferred · '+uploaded+' uploaded · '+skipped+' skipped · '+failed.length+' failed');
    }
    try{
      var catalog=await rpc('get_books',{p_key:adminKey()});
      if(!Array.isArray(catalog))throw new Error('The existing catalogue could not be verified. Upload stopped safely.');
      catalog.forEach(function(book){var key=bookDuplicateKey(book);if(key)reserved.add(key);});
      async function worker(){
        while(!cancelled){
          var i=cursor++;if(i>=valid.length)return;
          var file=valid[i],title=file.name.replace(/\\.[^/.]+$/,'');
          var parts=String(file.webkitRelativePath||file.name).split('/').filter(Boolean),folder=parts.length>2?parts[1]:'';
          var subject=file.detectedSubject||(folder&&matchSubjectName(folder,known))||matchSubjectName(file.name,known)||'Uncategorized';
          var subjectPath=parts.length>2?parts.slice(1,-1):[subject];
          file.crestUploadFolder='resources/'+level.toLowerCase()+'/'+(category==='Past Papers'?'past-papers':'books')+'/'+subjectPath.map(function(x){return x.toLowerCase().replace(/[^a-z0-9]+/g,'-');}).filter(Boolean).join('/');
          var candidate={title:title,fileName:file.name,level:level,className:className,subject:subject,type:type,category:category};
          var duplicate=bookDuplicateKey(candidate);
          if(duplicate&&reserved.has(duplicate)){
            skipped++;progressByFile[i]=file.size;statusRow(file,'SKIPPED','Already in catalogue or already queued in this batch');refreshProgress('Skipping duplicate files');continue;
          }
          if(duplicate)reserved.add(duplicate);
          var stored=null;
          if(file.size>45*1024*1024){
            try{
              statusRow(file,'UPLOADING','Uploading directly to private Google Drive');
              await uploadLargeToDrive(file,level,category,subject,function(p,loaded,total){
                progressByFile[i]=Math.min(file.size,Number(loaded)||0);
                refreshProgress('Uploading '+file.name+' to Google Drive · '+Math.round(p)+'%');
                statusRow(file,'UPLOADING',Math.round(p)+'% · '+human(loaded)+' / '+human(total)+' · Google Drive');
              });
              driveUploaded++;uploaded++;progressByFile[i]=file.size;
              statusRow(file,'COMPLETE','Uploaded privately to Google Drive; awaiting student-library sync');
              refreshProgress(file.name+' uploaded to Drive');
              continue;
            }catch(driveError){
              if(duplicate)reserved.delete(duplicate);
              failed.push(file.name+': '+(driveError.message||String(driveError)));
              statusRow(file,'FAILED',driveError.message||String(driveError));
              continue;
            }
          }
          statusRow(file,'UPLOADING','Starting secure resumable Supabase transfer');
          refreshProgress('Uploading '+file.name);
          try{
            stored=await window.CrestUploadManager.upload(file,function(p,loaded,total,speed){
              progressByFile[i]=Math.min(file.size,Number(loaded)||0);
              refreshProgress('Uploading '+file.name+' · '+Math.round(p)+'% · '+speed+' MB/s');
              statusRow(file,'UPLOADING',Math.round(p)+'% · '+human(loaded)+' / '+human(total));
            });
            var thisStored=stored;
            var saveTask=saveChain.catch(function(){}).then(async function(){
              var live=await rpc('get_books',{p_key:adminKey()});
              if(!Array.isArray(live))throw new Error('Could not recheck the catalogue after uploading this file.');
              if(bookAlreadyExists(live,candidate)){
                await window.CrestUploadManager.remove(thisStored.storagePath);
                return false;
              }
              var node={title:title,fileName:file.name,fileSize:file.size,level:level,className:className,subject:subject,type:type,category:category,syllabus:syllabus,description:description||'CREST learning resource.',link:'',storageBucket:thisStored.storageBucket,storagePath:thisStored.storagePath,timestamp:new Date().toISOString()};
              await saveBooks(live.concat([node]));
              catalog=live.concat([node]);
              return true;
            });
            saveChain=saveTask;
            var didSave=await saveTask;
            stored=null;
            if(didSave){uploaded++;statusRow(file,'COMPLETE','Uploaded and saved to catalogue');}
            else{skipped++;statusRow(file,'SKIPPED','Matching book already exists');}
            progressByFile[i]=file.size;
          }catch(e){
            if(stored&&stored.storagePath){try{await window.CrestUploadManager.remove(stored.storagePath);}catch(cleanup){console.warn('Quick Upload cleanup failed.',cleanup);}}
            if(duplicate)reserved.delete(duplicate);
            failed.push(file.name+': '+(e.message||String(e)));
            statusRow(file,'FAILED',e.message||String(e));
          }
          refreshProgress(file.name+' processed');
        }
      }
      await Promise.all(Array.from({length:Math.min(5,valid.length)},function(){return worker();}));
      if(driveUploaded){
        try{var syncedCount=await syncPrivateDrive();showStatus(driveUploaded+' large file(s) uploaded to private Google Drive and '+syncedCount+' file(s) synchronized to the student library.','success');}
        catch(syncError){failed.push('Student library sync: '+(syncError.message||String(syncError)));}
      }
      var message='Quick Upload finished: '+uploaded+' uploaded ('+driveUploaded+' to Google Drive), '+skipped+' duplicates skipped, '+failed.length+' failed.';
      if(cancelled)message='Upload cancelled. '+message;
      if(failed.length)message+=' '+failed.join(' | ');
      showStatus(message,failed.length?'danger':'success');
      if(uploaded)await loadBookList();
      if(!cancelled&&!failed.length)progress('All files processed',100,'Upload complete · '+uploaded+' uploaded · '+skipped+' skipped');
    }catch(e){showStatus('Quick Upload failed: '+(e.message||String(e)),'danger');}
    finally{setBusy(false);}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();