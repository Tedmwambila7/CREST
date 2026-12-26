(function(){
'use strict';
const BUCKET='crest-lesson-media',MAX_BYTES=200*1024*1024,$=id=>document.getElementById(id);
let activeUpload=null;
function showProgress(name,pct,detail){
 const p=$('largeBookProgress');p.style.display='block';$('largeBookProgressName').textContent=name;$('largeBookPercent').textContent=Math.round(pct)+'%';$('largeBookProgressFill').style.width=Math.max(0,Math.min(100,pct))+'%';$('largeBookProgressDetail').textContent=detail||'';
}
function setBusy(v){$('largeBookUploadBtn').disabled=v;$('largeBookCancelBtn').disabled=!v;}
function mount(){
 const normal=$('normalUploadProgress');if(!normal||$('largeBookUploadBtn'))return;
 const wrap=document.createElement('div');wrap.style.cssText='margin-top:12px;padding:12px;border:1px solid rgba(56,189,248,.35);border-radius:12px;background:rgba(14,165,233,.06)';
 wrap.innerHTML='<button type="button" class="action-btn" id="largeBookUploadBtn" style="background:linear-gradient(90deg,#075985,#0284c7);margin-top:0"><i class="fa-solid fa-database"></i> Large File Upload (Supabase)</button>'+
 '<input type="file" id="largeBookFile" accept=".pdf,.zip,application/pdf,application/zip,application/x-zip-compressed" style="display:none">'+
 '<p style="font-size:11px;color:var(--text-muted);margin:8px 0 0">For large PDF books and ZIP files · Up to 200 MB · Uses resumable upload and the same book catalogue.</p>'+
 '<div id="largeBookProgress" style="display:none;margin-top:12px"><div style="display:flex;justify-content:space-between;gap:10px;font-size:12px;margin-bottom:6px"><strong id="largeBookProgressName">Preparing…</strong><strong id="largeBookPercent">0%</strong></div>'+
 '<div style="height:10px;background:rgba(148,163,184,.25);border-radius:99px;overflow:hidden"><div id="largeBookProgressFill" style="height:100%;width:0%;background:linear-gradient(90deg,#0ea5e9,#38bdf8);transition:width .15s"></div></div>'+
 '<small id="largeBookProgressDetail" style="display:block;color:var(--text-muted);margin-top:6px"></small>'+
 '<button type="button" class="mini-btn" id="largeBookCancelBtn" disabled style="margin-top:8px">Cancel upload</button></div>';
 normal.insertAdjacentElement('afterend',wrap);
 $('largeBookUploadBtn').addEventListener('click',()=>$('largeBookFile').click());
 $('largeBookFile').addEventListener('change',()=>{const f=$('largeBookFile').files[0];if(f)uploadBook(f);});
 $('largeBookCancelBtn').addEventListener('click',()=>{if(activeUpload)activeUpload.abort(true);});
}
async function loadTus(){
 if(window.tus&&window.tus.Upload)return;
 await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/tus-js-client@4.3.1/dist/tus.min.js';s.onload=resolve;s.onerror=()=>reject(new Error('Could not load resumable upload support. Check your internet connection.'));document.head.appendChild(s);});
 if(!window.tus||!window.tus.Upload)throw new Error('Resumable upload library did not initialize.');
}
async function readBookCatalogStrict(){
 if(typeof rpc!=='function'||typeof adminKey!=='function'||!adminKey())throw new Error('Your administrator session is not ready. Please sign in again.');
 const books=await rpc('get_books',{p_key:adminKey()});
 if(!Array.isArray(books))throw new Error('The existing book catalogue could not be verified. No upload will be added, to protect your current library.');
 return books;
}
async function edgeAction(action,extra){
 const endpoint=SUPABASE_URL.replace(/\/+$/,'')+'/functions/v1/crest-file-storage';
 const response=await fetch(endpoint,{method:'POST',headers:{apikey:SUPABASE_KEY,'Content-Type':'application/json'},body:JSON.stringify(Object.assign({role:'admin',admin_key:adminKey(),action,bucket:BUCKET},extra||{}))});
 const data=await response.json().catch(()=>({}));if(!response.ok||data.error)throw new Error(data.error||'Secure storage request failed ('+response.status+').');return data;
}
async function uploadBook(file){
 if(activeUpload)return;
 const level=$('bookLevel').value,className=$('bookClass').value,subject=$('bookSubject').value,type=(file.name.toLowerCase().includes('mock')||file.name.toLowerCase().includes('msce')?'Past Paper':(/\.zip$/i.test(file.name)?'Book':(typeof detectTypeFromFile==='function'?detectTypeFromFile(file):'Book')))||$('bookType').value;
 const title=$('bookTitle').value.trim()||file.name.replace(/\.[^.]+$/,'');
 if(file.size>MAX_BYTES){showStatus('Large file exceeds the 200 MB storage limit.','danger');return;}
 if(!/\.pdf$/i.test(file.name)&&!/^application\/pdf$/i.test(file.type)&&!/\.(zip)$/i.test(file.name)&&!['application/zip','application/x-zip-compressed'].includes(file.type)){showStatus('Large File Upload supports PDF and ZIP files only.','danger');return;}
 const candidate={title,fileName:file.name,level,className,subject,type};
 let signed=null,uploaded=false;
 setBusy(true);showStatus('Checking the book catalogue for duplicates…','success');
 try{
  const catalog=await readBookCatalogStrict();
  if(bookAlreadyExists(catalog,candidate)){showStatus('Skipped: this book already exists in the selected level, class, subject and category.','success');return;}
  await loadTus();showProgress(file.name,0,'Requesting a secure upload token…');
  signed=await edgeAction('large-upload-url',{name:file.name});
  const uploadToken=typeof signed.token==='string'?signed.token.trim():'';
  if(!signed.path||!signed.path.startsWith('published/large-resources/')||signed.bucket!==BUCKET)throw new Error('Supabase returned an invalid upload destination. Please retry.');
  if(!uploadToken||uploadToken.split('.').length!==3||uploadToken.split('.').some(part=>!part))throw new Error('Supabase returned an invalid signed upload token. Please retry; no file data was sent.');
  const ref=new URL(SUPABASE_URL).hostname.split('.')[0],endpoint='https://'+ref+'.storage.supabase.co/storage/v1/upload/resumable';
  showStatus('Uploading '+file.name+' to Supabase Storage…','success');
  await new Promise((resolve,reject)=>{
   const up=new window.tus.Upload(file,{endpoint,retryDelays:[0,3000,5000,10000,20000],headers:{apikey:SUPABASE_KEY,'x-signature':uploadToken},onBeforeRequest:req=>{req.setHeader('apikey',SUPABASE_KEY);req.setHeader('x-signature',uploadToken);},uploadDataDuringCreation:false,removeFingerprintOnSuccess:true,chunkSize:6*1024*1024,
    metadata:{bucketName:BUCKET,objectName:signed.path,contentType:file.type||(/\.zip$/i.test(file.name)?'application/zip':'application/pdf'),cacheControl:'3600'},
    onProgress:(sent,total)=>showProgress(file.name,total?sent/total*100:0,(sent/1048576).toFixed(1)+' / '+(total/1048576).toFixed(1)+' MB uploaded'),
    onError:reject,onSuccess:()=>{uploaded=true;resolve();}
   });activeUpload=up;up.start();
  });
  showProgress(file.name,100,'File transfer complete. Saving book catalogue record…');
  const node={title,fileName:file.name,fileSize:file.size,level,className,subject,type,syllabus:$('bookSyllabus').value,description:$('bookDesc').value.trim()||'Premium study reference framework.',link:'',storageBucket:BUCKET,storagePath:signed.path,timestamp:new Date().toISOString()};
  const live=await readBookCatalogStrict();if(bookAlreadyExists(live,node)){await edgeAction('delete',{path:signed.path});showStatus('A matching book was added by another upload session; the extra copy was skipped.','success');return;}
  live.push(node);await saveBooks(live);showProgress(file.name,100,'Upload complete.');showStatus('Large book uploaded successfully to the CREST library.','success');$('largeBookFile').value='';await loadBookList();
 }catch(e){showStatus('Large File Upload failed: '+(e&&e.message?e.message:String(e)),'danger');if(signed&&uploaded){try{await edgeAction('delete',{path:signed.path});}catch(cleanupError){console.warn('Could not clean up unlisted large book.',cleanupError);}}}
 finally{activeUpload=null;setBusy(false);}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();