(function () {
  'use strict';
  if (window.CrestUploadManager) return;
  var BUCKET='crest-lesson-media', MAX_BYTES=200*1024*1024, CHUNK_BYTES=6*1024*1024;
  var active=new Map(), tusLoading=null;
  function relativeFolder(file){if(file.crestUploadFolder)return String(file.crestUploadFolder).split('/').filter(Boolean).map(safeName).join('/');var p=String(file.webkitRelativePath||'').split('/').filter(Boolean);p.pop();return p.filter(function(x){return x!=='.'&&x!=='..';}).map(safeName).join('/');}
  function ticketKey(file){return 'crest-upload-ticket-v4:'+encodeURIComponent([file.webkitRelativePath||file.name,file.size,file.lastModified].join('|')).slice(0,220);}
  function safeName(name){return String(name||'resource').replace(/[\\/:*?"<>|]/g,'_').trim().slice(0,180)||'resource';}
  function mime(file){
    if(file.type)return file.type;
    var ext=(String(file.name).match(/\.([^.]+)$/)||[])[1];ext=String(ext||'').toLowerCase();
    return ({pdf:'application/pdf',zip:'application/zip',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm',mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',txt:'text/plain'})[ext]||'application/octet-stream';
  }
  function loadTus(){
    if(window.tus&&window.tus.Upload)return Promise.resolve();
    if(tusLoading)return tusLoading;
    tusLoading=new Promise(function(resolve,reject){
      var sources=[
        'https://cdn.jsdelivr.net/npm/tus-js-client@4.3.1/dist/tus.min.js',
        'https://unpkg.com/tus-js-client@4.3.1/dist/tus.min.js'
      ];
      function attempt(index){
        if(window.tus&&window.tus.Upload){resolve();return;}
        if(index>=sources.length){reject(new Error('Could not load resumable upload support from either download source. Check the connection and retry.'));return;}
        var s=document.createElement('script');s.src=sources[index];s.async=true;
        s.onload=function(){if(window.tus&&window.tus.Upload)resolve();else{ s.remove();attempt(index+1); }};
        s.onerror=function(){s.remove();attempt(index+1);};
        document.head.appendChild(s);
      }
      attempt(0);
    }).catch(function(error){tusLoading=null;throw error;});
    return tusLoading;
  }
  function waitForRetry(ms){return new Promise(function(resolve){setTimeout(resolve,ms);});}
  async function edge(action,extra){
    var url=SUPABASE_URL.replace(/\/+$/,'')+'/functions/v1/crest-file-storage';
    var body=JSON.stringify(Object.assign({role:'admin',admin_key:adminKey(),action:action,bucket:BUCKET},extra||{}));
    var delays=[1000,2500,5000];
    var lastError=null;
    for(var attempt=0;attempt<4;attempt++){
      var controller=typeof AbortController!=='undefined'?new AbortController():null;
      var timeout=controller?setTimeout(function(){controller.abort();},25000):null;
      try{
        var r=await fetch(url,{method:'POST',headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+SUPABASE_KEY,'Content-Type':'application/json'},body:body,signal:controller?controller.signal:undefined});
        if(timeout)clearTimeout(timeout);
        var raw=await r.text(),d={};
        try{d=raw?JSON.parse(raw):{};}catch(_){}
        if(r.ok&&!d.error)return d;
        var serverError=d.error||('Secure storage request failed (HTTP '+r.status+').');
        if(r.status===429||r.status>=500){
          lastError=new Error(serverError);
          if(attempt<3){await waitForRetry(delays[attempt]);continue;}
          break;
        }
        var permanentError=new Error(serverError);permanentError.permanent=true;throw permanentError;
      }catch(error){
        if(timeout)clearTimeout(timeout);
        if(error&&error.permanent)throw error;
        lastError=error;
        if(attempt<3){await waitForRetry(delays[attempt]);continue;}
      }
    }
    throw new Error('Could not reach the CREST secure upload service after 4 attempts. '+String(lastError&&lastError.message||'Network connection failed')+'. Your file has not started transferring; please retry when the connection is stable.');
  }
  async function ticket(file){
    var key=ticketKey(file);
    try{var old=JSON.parse(sessionStorage.getItem(key)||'null');if(old&&old.token&&old.path&&Date.now()-old.createdAt<90*60*1000)return old;}catch(_){}
    var d=await edge('resource-upload-url',{name:safeName(file.name),size:file.size,contentType:mime(file),folder:relativeFolder(file)});
    var token=String(d.token||'').trim();
    if(!d.path||d.bucket!==BUCKET||token.split('.').length!==3||token.split('.').some(function(x){return !x;}))throw new Error('CREST did not receive a valid signed upload ticket. No file data was sent.');
    var saved={token:token,path:d.path,bucket:d.bucket,createdAt:Date.now()};
    try{sessionStorage.setItem(key,JSON.stringify(saved));}catch(_){}
    return saved;
  }
  function explain(error){
    var x=error&&error.originalResponse;if(x&&typeof x.getUnderlyingObject==='function')x=x.getUnderlyingObject();
    var status=x&&x.status?'HTTP '+x.status+': ':'',body=x&&(x.responseText||x.response);
    if(typeof body==='string'){try{var j=JSON.parse(body);body=j.message||j.error||j.error_description||body;}catch(_){}}
    return status+(body||(error&&error.message)||'Upload failed. Check the connection and retry.');
  }
  function upload(file,onProgress){
    if(!(file instanceof File))return Promise.reject(new Error('Choose a valid file.'));
    if(!file.size)return Promise.reject(new Error('The selected file is empty.'));
    if(file.size>MAX_BYTES)return Promise.reject(new Error('The maximum file size is 200 MB.'));
    var key=ticketKey(file);if(active.has(key))return Promise.reject(new Error('This file is already uploading.'));
    var started=Date.now(),last=0,lastAt=Date.now();
    return loadTus().then(function(){return ticket(file);}).then(function(t){
      return new Promise(function(resolve,reject){
        var u=new window.tus.Upload(file,{
          endpoint:'https://'+new URL(SUPABASE_URL).hostname.split('.')[0]+'.storage.supabase.co/storage/v1/upload/resumable',
          retryDelays:[0,3000,5000,10000,20000,30000],
          headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+SUPABASE_KEY,'x-signature':t.token},
          fingerprint:function(file,options){return Promise.resolve('crest-resource-v3:'+file.name+':'+file.size+':'+file.lastModified+':'+options.metadata.objectName);},
          uploadDataDuringCreation:false,removeFingerprintOnSuccess:true,chunkSize:CHUNK_BYTES,
          metadata:{bucketName:BUCKET,objectName:t.path,contentType:mime(file),cacheControl:'3600'},
          onProgress:function(sent,total){
            var now=Date.now(),elapsed=Math.max(.25,(now-lastAt)/1000),speed=Math.max(0,(sent-last)/1048576/elapsed);last=sent;lastAt=now;
            if(typeof onProgress==='function')onProgress(total?sent/total*100:0,sent,total,speed.toFixed(2));
          },
          onError:function(e){active.delete(key);var message=explain(e);if(/invalid compact jws|invalid jwt|unauthorized|accessdenied|HTTP 401|HTTP 403/i.test(message)){try{sessionStorage.removeItem(key);}catch(_){}}reject(new Error(message));},
          onSuccess:function(){active.delete(key);try{sessionStorage.removeItem(key);}catch(_){}if(typeof onProgress==='function')onProgress(100,file.size,file.size,'0.00');resolve({storageBucket:BUCKET,storagePath:t.path,fileSize:file.size});}
        });
        active.set(key,u);
        u.findPreviousUploads().then(function(previous){if(previous&&previous.length)u.resumeFromPreviousUpload(previous[0]);u.start();}).catch(function(e){active.delete(key);reject(new Error(explain(e)));});
      });
    });
  }
  async function remove(path){if(path)await edge('delete',{path:path});}
  window.CrestUploadManager={upload:upload,remove:remove,cancel:function(){active.forEach(function(u){try{u.abort(true);}catch(_){}});active.clear();},maxBytes:MAX_BYTES,bucket:BUCKET};
  window.uploadNormalFileWithProgress=function(file,cb){return upload(file,function(p,l,t,s){if(typeof cb==='function')cb(p,l,t,s);});};
  window.quUploadLargeToSupabase=function(file,cb){return upload(file,function(p,l,t,s){if(typeof cb==='function')cb(p,(l/1048576).toFixed(1)+' / '+(t/1048576).toFixed(1)+' MB · '+s+' MB/s · Resumable');});};
  function deploymentProgress(label,pct,detail){
    var panel=document.getElementById('normalUploadProgress');
    var name=document.getElementById('normalUploadProgressLabel');
    var value=document.getElementById('normalUploadPercent');
    var fill=document.getElementById('normalUploadProgressFill');
    var info=document.getElementById('normalUploadProgressDetail');
    if(!panel||!name||!value||!fill||!info)return;
    var n=Math.max(0,Math.min(100,Math.round(Number(pct)||0)));
    panel.style.display='block';
    name.textContent=label;
    value.textContent=n+'%';
    fill.style.width=n+'%';
    info.textContent=detail||'';
  }
  window.executeResourceCloudDeploymentWithProgress=async function(){
    var files=Array.isArray(selectedFilesQueue)?selectedFilesQueue.slice():[],button=document.getElementById('submitBtn');
    if(!files.length){showStatus('Select one file or a folder before starting the upload.','danger');return;}
    if(files.some(function(f){return f.size>MAX_BYTES;})){showStatus('One or more files exceed 200 MB. No upload was started.','danger');return;}
    if(button)button.disabled=true;
    var totalBytes=files.reduce(function(sum,file){return sum+file.size;},0);
    var progressByFile=new Array(files.length).fill(0);
    var completedFiles=0;
    function refreshDeploymentProgress(label){
      var sent=progressByFile.reduce(function(sum,n){return sum+n;},0);
      var percent=totalBytes?sent/totalBytes*100:0;
      deploymentProgress(label||'Uploading resources',percent,
        (sent/1048576).toFixed(1)+' / '+(totalBytes/1048576).toFixed(1)+' MB transferred · '+completedFiles+' of '+files.length+' files processed');
    }
    deploymentProgress('Starting deployment…',0,'0% · '+files.length+' file(s) selected · checking catalogue and preparing secure upload');
    var uploaded=0,skipped=0,failed=[],cursor=0,saveChain=Promise.resolve(),reserved=new Set();
    try{
      var initial=await rpc('get_books',{p_key:adminKey()});
      if(!Array.isArray(initial))throw new Error('The existing book catalogue could not be verified. Upload stopped to protect it.');
      initial.forEach(function(book){var k=bookDuplicateKey(book);if(k)reserved.add(k);});
      var mode=document.getElementById('uploadMode').value,titleElement=document.getElementById('bookTitle'),titleInput=titleElement?String(titleElement.value||'').trim():'';
      var level=document.getElementById('bookLevel').value,className='All';
      var category=document.getElementById('bookCategory').value;
      var subject='Uncategorized',type=category==='Past Papers'?'Past Paper':'Book';
      var syllabus=document.getElementById('bookSyllabus').value,description=document.getElementById('bookDesc').value.trim();
      async function worker(){
        while(true){
          var i=cursor++;if(i>=files.length)return;
          var f=files[i],title=mode==='folder'?f.name.replace(/\.[^/.]+$/,''):(titleInput||f.name.replace(/\.[^/.]+$/,''));
          var subj=f.detectedSubject||subject,kind=type,cls='All';
          var candidate={title:title,fileName:f.name,level:level,className:cls,subject:subj,type:kind,category:category};
          var duplicate=bookDuplicateKey(candidate);
          if(duplicate&&reserved.has(duplicate)){
            skipped++;progressByFile[i]=f.size;completedFiles++;refreshDeploymentProgress('Skipping duplicate files');
            continue;
          }
          if(duplicate)reserved.add(duplicate);
          var stored=null;
          try{
            showStatus('Uploading '+f.name+' ('+(i+1)+' of '+files.length+') · up to five files can upload together.','success');
            deploymentProgress('Preparing '+f.name,progressByFile.reduce(function(sum,n){return sum+n;},0)/totalBytes*100,
              'Secure upload starting · file '+(i+1)+' of '+files.length);
            stored=await upload(f,function(p,l,t,s){
              progressByFile[i]=Math.min(f.size,Number(l)||0);
              refreshDeploymentProgress('Uploading '+f.name+' ('+(i+1)+' of '+files.length+')');
            });
            var node={title:title,fileName:f.name,fileSize:f.size,level:level,className:cls,subject:subj,type:kind,category:category,syllabus:syllabus,description:description||'CREST learning resource.',link:'',storageBucket:stored.storageBucket,storagePath:stored.storagePath,timestamp:new Date().toISOString()};
            var thisStored=stored;
            var saveTask=saveChain.catch(function(){}).then(async function(){
              var live=await rpc('get_books',{p_key:adminKey()});
              if(!Array.isArray(live))throw new Error('Could not verify the catalogue before saving this upload.');
              if(bookAlreadyExists(live,candidate)){
                await remove(thisStored.storagePath);
                return false;
              }
              await saveBooks(live.concat([node]));
              return true;
            });
            saveChain=saveTask;
            var didSave=await saveTask;
            stored=null;
            if(didSave)uploaded++;else skipped++;
            progressByFile[i]=f.size;completedFiles++;refreshDeploymentProgress('Processing uploaded resources');
          }catch(e){
            if(stored&&stored.storagePath){try{await remove(stored.storagePath);}catch(cleanup){console.warn('Upload cleanup failed.',cleanup);}}
            if(duplicate)reserved.delete(duplicate);
            failed.push(f.name+': '+(e.message||String(e)));
          }
        }
      }
      await Promise.all(Array.from({length:Math.min(5,files.length)},function(){return worker();}));
      showStatus('Upload finished: '+uploaded+' uploaded, '+skipped+' duplicates skipped, '+failed.length+' failed.'+(failed.length?'\n'+failed.join('\n'):''),failed.length?'danger':'success');
      if(uploaded){resetConsoleFormFields();await loadBookList();}
      if(!failed.length){
        deploymentProgress('Deployment complete',100,'100% · '+uploaded+' uploaded · '+skipped+' duplicates skipped');
      }else{
        refreshDeploymentProgress('Deployment finished with errors');
        var info=document.getElementById('normalUploadProgressDetail');
        if(info)info.textContent+=' · '+failed.length+' file(s) failed; see the status message for details.';
      }
    }catch(e){
      deploymentProgress('Deployment stopped',progressByFile.reduce(function(sum,n){return sum+n;},0)/totalBytes*100,'Upload could not continue: '+(e.message||String(e)));
      showStatus('Upload stopped safely: '+(e.message||String(e)),'danger');
    }
    finally{if(button)button.disabled=false;}
  };
})();