(function(){
'use strict';
const BUCKET='crest-lesson-media',MAX_BYTES=200*1024*1024,$=id=>document.getElementById(id);
let activeUpload=null;
function status(m,ok){$('clrStatus').textContent=m;$('clrStatus').style.color=ok?'#10b981':'#fb7185';}
function progress(name,pct,detail){$('clrProgressWrap').style.display='block';$('clrProgressName').textContent=name;$('clrPercent').textContent=Math.round(pct)+'%';$('clrBar').style.width=Math.max(0,Math.min(100,pct))+'%';$('clrProgressDetail').textContent=detail||'';}
function busy(v){$('clrDraft').disabled=v;$('clrPublish').disabled=v;$('clrCancel').disabled=!v;}
function mount(){
 const anchor=$('crestResourcesAdmin');if(!anchor||$('crestLargeResourceUpload'))return;
 const card=document.createElement('section');card.id='crestLargeResourceUpload';card.className='panel-card';card.style.cssText='margin:0 0 40px;border:1px solid rgba(56,189,248,.35)';
 card.innerHTML='<h3><i class="fa-solid fa-database" style="color:#38bdf8"></i> Large File Upload</h3>'+
 '<p style="color:var(--text-muted);font-size:13px">Use resumable Supabase Storage for large PDF books and ZIP resources. Maximum file size: 200 MB, subject to the project plan limit.</p>'+
 '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px">'+
 '<div class="form-group"><label>Section</label><select id="clrLevel"><option value="Junior">Junior</option><option value="Senior">Senior</option></select></div>'+
 '<div class="form-group"><label>Subject</label><input id="clrSubject" placeholder="Mathematics"></div>'+
 '<div class="form-group"><label>Topic</label><input id="clrTopic" placeholder="Algebra"></div>'+
 '<div class="form-group"><label>Resource title</label><input id="clrTitle" placeholder="Large revision book"></div></div>'+
 '<div style="margin:12px 0"><label for="clrFile" style="display:block;margin-bottom:7px;font-weight:700">Choose a large file</label>'+
 '<input id="clrFile" type="file" accept=".pdf,.zip,application/pdf,application/zip,application/x-zip-compressed" style="width:100%;padding:10px;border:1px solid var(--border-color);border-radius:10px">'+
 '<small id="clrFileName" style="display:block;color:var(--text-muted);margin-top:6px">PDF or ZIP · Up to 200 MB.</small></div>'+
 '<div style="display:flex;gap:10px;flex-wrap:wrap;margin:12px 0"><button id="clrDraft" class="add-part-btn" type="button">Upload as draft</button>'+
 '<button id="clrPublish" class="add-part-btn" type="button">Upload &amp; publish</button><button id="clrCancel" class="mini-btn" type="button" disabled>Cancel upload</button></div>'+
 '<div id="clrProgressWrap" style="display:none;margin:14px 0"><div style="display:flex;justify-content:space-between;gap:10px;font-size:12px;margin-bottom:6px"><strong id="clrProgressName">Preparing…</strong><strong id="clrPercent">0%</strong></div>'+
 '<div style="height:10px;background:rgba(148,163,184,.2);border-radius:99px;overflow:hidden"><div id="clrBar" style="height:100%;width:0%;background:linear-gradient(90deg,#0284c7,#38bdf8);transition:width .15s"></div></div>'+
 '<small id="clrProgressDetail" style="display:block;color:var(--text-muted);margin-top:6px">Preparing secure upload…</small></div>'+
 '<div id="clrStatus" role="status" style="font-size:12px;color:var(--text-muted);margin-top:8px"></div>';
 anchor.insertAdjacentElement('afterend',card);
 $('clrFile').addEventListener('change',()=>{const f=$('clrFile').files[0];$('clrFileName').textContent=f?'Selected: '+f.name+' · '+(f.size/1048576).toFixed(2)+' MB':'PDF or ZIP · Up to 200 MB.';if(f&&!$('clrTitle').value.trim())$('clrTitle').value=f.name.replace(/\.[^.]+$/,'');});
 $('clrDraft').addEventListener('click',()=>start(false));$('clrPublish').addEventListener('click',()=>start(true));$('clrCancel').addEventListener('click',()=>{if(activeUpload)activeUpload.abort(true);});
}
async function loadTus(){
 if(window.tus&&window.tus.Upload)return;
 await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/tus-js-client@4.3.1/dist/tus.min.js';s.onload=resolve;s.onerror=()=>reject(new Error('Could not load resumable upload library. Check your connection.'));document.head.appendChild(s);});
 if(!window.tus||!window.tus.Upload)throw new Error('Resumable upload library did not initialize.');
}
async function edgeAction(action,extra){
 const endpoint=SUPABASE_URL.replace(/\/+$/,'')+'/functions/v1/crest-file-storage';
 const response=await fetch(endpoint,{method:'POST',headers:{apikey:SUPABASE_KEY,'Content-Type':'application/json'},body:JSON.stringify(Object.assign({role:'admin',admin_key:adminKey(),action,bucket:BUCKET},extra||{}))});
 const data=await response.json().catch(()=>({}));if(!response.ok||data.error)throw new Error(data.error||'Secure storage request failed ('+response.status+').');return data;
}
async function start(published){
 if(activeUpload)return;
 const file=$('clrFile').files[0],level=$('clrLevel').value,subject=$('clrSubject').value.trim(),topic=$('clrTopic').value.trim(),title=$('clrTitle').value.trim();
 if(!file)return status('Choose a PDF or ZIP file first.',false);
 if(file.size>MAX_BYTES)return status('This file exceeds the 200 MB bucket limit.',false);
 if(!/\.pdf$/i.test(file.name)&&!/^application\/pdf$/i.test(file.type)&&!/\.(zip)$/i.test(file.name)&&!['application/zip','application/x-zip-compressed'].includes(file.type))return status('Only PDF and ZIP files are supported here.',false);
 if(!subject||!title)return status('Enter the subject and resource title.',false);
 busy(true);status('Checking the existing library for duplicates…',true);
 let signed=null,uploaded=false;
 try{
  const existing=await rpc('crest_resource_admin_list',{p_key:adminKey()})||[];
  const duplicate=existing.find(x=>String(x.file_name||'').toLowerCase()===file.name.toLowerCase()&&String(x.level||'').toLowerCase()===level.toLowerCase()&&String(x.subject||'').toLowerCase()===subject.toLowerCase());
  if(duplicate){status('Skipped: this filename already exists for '+level+' · '+subject+'.',false);return;}
  await loadTus();progress(file.name,0,'Requesting secure upload token…');signed=await edgeAction('large-upload-url',{name:file.name});
  const ref=new URL(SUPABASE_URL).hostname.split('.')[0],endpoint='https://'+ref+'.storage.supabase.co/storage/v1/upload/resumable';
  status('Starting resumable upload to Supabase Storage…',true);
  await new Promise((resolve,reject)=>{
   const upload=new window.tus.Upload(file,{endpoint,retryDelays:[0,3000,5000,10000,20000],headers:{apikey:SUPABASE_KEY,'x-signature':signed.token},uploadDataDuringCreation:true,removeFingerprintOnSuccess:true,chunkSize:6*1024*1024,
    metadata:{bucketName:BUCKET,objectName:signed.path,contentType:file.type||(/\.zip$/i.test(file.name)?'application/zip':'application/pdf'),cacheControl:'3600'},
    onProgress:(sent,total)=>progress(file.name,total?sent/total*100:0,(sent/1048576).toFixed(1)+' / '+(total/1048576).toFixed(1)+' MB uploaded'),
    onError:reject,onSuccess:()=>{uploaded=true;resolve();}
   });activeUpload=upload;upload.start();
  });
  progress(file.name,100,'Transfer complete. Saving to CREST library…');
  const resource={id:'resource-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),title,subject,topic,level,file_url:'',storage_bucket:BUCKET,storage_path:signed.path,file_name:file.name,file_type:file.type||(/\.zip$/i.test(file.name)?'application/zip':'application/pdf'),file_size:file.size,published};
  await rpc('crest_resource_admin_save',{p_key:adminKey(),p_resource:resource});
  $('clrFile').value='';$('clrFileName').textContent='PDF or ZIP · Up to 200 MB.';progress(file.name,100,'Upload complete.');
  status(published?'Large resource uploaded and published for '+level+' students.':'Large resource uploaded as a draft.',true);
  if(typeof window.crestResourceAdminLoad==='function')await window.crestResourceAdminLoad();
 }catch(e){status('Large upload failed: '+(e&&e.message?e.message:String(e)),false);if(signed&&uploaded){try{await edgeAction('delete',{path:signed.path});}catch(cleanupError){console.warn('Could not clean up unlisted large upload.',cleanupError);}}}
 finally{activeUpload=null;busy(false);}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();