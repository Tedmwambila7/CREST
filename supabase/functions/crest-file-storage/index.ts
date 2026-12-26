import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const clean=(s:string)=>s.replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,120);
const buckets=new Set(["crest-learning-materials","crest-lesson-media","crest-student-submissions","crest-private-records"]);
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"POST required."},405);
 try{
  const url=Deno.env.get("SUPABASE_URL")||"",key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
  if(!url||!key)return json({error:"Storage service is not configured."},503);
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  let b:Record<string,unknown>={},file:File|null=null;
  if((req.headers.get("content-type")||"").includes("multipart/form-data")){
   const f=await req.formData();b=Object.fromEntries([...f.entries()].filter(([k])=>k!=="file"));
   const v=f.get("file");if(v instanceof File)file=v;
  }else b=await req.json();
  const earlyAction=String(b.action||"");
  if(earlyAction==="registration-photo-upload"){
   const registrationId=String(b.registration_id||""),registrationPhone=String(b.phone||"").replace(/[^0-9+]/g,"");
   if(!file)return json({error:"Choose a profile picture first."},400);
   if(!/^[0-9a-f-]{36}$/i.test(registrationId)||!/^\\+?[0-9]{9,15}$/.test(registrationPhone))return json({error:"Registration details are invalid."},400);
   if(!["image/jpeg","image/png","image/webp"].includes(file.type))return json({error:"Use a JPG, PNG or WEBP image."},400);
   if(file.size>5*1024*1024)return json({error:"Profile pictures must be 5 MB or smaller."},400);
   const {data:registration,error:registrationError}=await db.from("crest_student_registrations").select("id,phone,profile_photo_path").eq("id",registrationId).eq("phone",registrationPhone).eq("status","pending").maybeSingle();
   if(registrationError||!registration)return json({error:"This registration request is not pending. Submit your registration again or contact the administrator."},403);
   const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
   const path="students/"+registrationPhone+"/profile/"+crypto.randomUUID()+"."+ext;
   const profileBucket="crest-private-records";
   const {error:uploadError}=await db.storage.from(profileBucket).upload(path,file,{contentType:file.type,cacheControl:"3600",upsert:false});
   if(uploadError)return json({error:uploadError.message},400);
   const {error:updateError}=await db.from("crest_student_registrations").update({profile_photo_path:path}).eq("id",registrationId).eq("status","pending");
   if(updateError){await db.storage.from(profileBucket).remove([path]);return json({error:"Could not save the profile picture."},400);}
   const oldPath=String(registration.profile_photo_path||"");
   if(oldPath&&oldPath!==path)await db.storage.from(profileBucket).remove([oldPath]);
   return json({ok:true,path,message:"Profile picture uploaded securely."});
  }
  const role=String(b.role||""),token=String(b.session_token||"");
  let person:Record<string,unknown>={};
  if(role==="admin"){
   const {data,error}=await db.rpc("admin_check",{p_key:String(b.admin_key||"")});
   if(error||data!==true)return json({error:"Administrator session is invalid. Sign in again."},401);
  }else if(role==="student"){
   const {data,error}=await db.rpc("student_me",{p_token:token});
   if(error||!data?.phone)return json({error:"Student session is invalid. Sign in again."},401);person=data;
  }else if(role==="teacher"){
   const {data,error}=await db.rpc("teacher_me",{p_token:token});
   if(error||!data?.id)return json({error:"Teacher session is invalid. Sign in again."},401);person=data;
  }else return json({error:"This account type cannot access school storage."},403);
  const admin=role==="admin",phone=String(person.phone||""),teacherId=String(person.id||"");
  const forms=Array.isArray(person.forms)?person.forms.map(String):[];
  const action=String(b.action||""),bucket=String(b.bucket||"");
  if(action==="profile-get"){
   const profileBucket="crest-private-records";let path="";
   if(role==="student"){const {data,error}=await db.from("crest_students").select("profile_photo_path").eq("phone",phone).maybeSingle();if(error)return json({error:"Could not load profile."},400);path=String(data?.profile_photo_path||"");}
   else if(role==="teacher"){const {data,error}=await db.from("crest_teacher_accounts").select("profile_photo_path").eq("id",teacherId).maybeSingle();if(error)return json({error:"Could not load profile."},400);path=String(data?.profile_photo_path||"");}
   else {const {data,error}=await db.from("crest_settings").select("value").eq("key","admin_profile_photo_path").maybeSingle();if(error)return json({error:"Could not load profile."},400);path=String(data?.value||"");}
   if(!path)return json({ok:true,path:null,signedUrl:null});
   const allowed=role==="student"?path.startsWith("students/"+phone+"/profile/"):role==="teacher"?path.startsWith("pending/teachers/"+teacherId+"/profile/"):path.startsWith("admin/profile/");
   if(!allowed)return json({error:"Profile photo path is invalid."},403);
   const {data,error}=await db.storage.from(profileBucket).createSignedUrl(path,3600);
   if(error||!data?.signedUrl)return json({error:error?.message||"Could not create profile photo link."},400);
   return json({ok:true,path,signedUrl:data.signedUrl,expiresIn:3600});
  }
  if(action==="profile-upload"){
   if(!file)return json({error:"Choose a profile picture first."},400);
   if(!["image/jpeg","image/png","image/webp"].includes(file.type))return json({error:"Use a JPG, PNG or WEBP image."},400);
   if(file.size>5*1024*1024)return json({error:"Profile pictures must be 5 MB or smaller."},400);
   const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
   const folder=role==="student"?"students/"+phone+"/profile":role==="teacher"?"pending/teachers/"+teacherId+"/profile":"admin/profile";
   const path=folder+"/"+crypto.randomUUID()+"."+ext,profileBucket="crest-private-records";
   const {error:uploadError}=await db.storage.from(profileBucket).upload(path,file,{contentType:file.type,cacheControl:"3600",upsert:false});
   if(uploadError)return json({error:uploadError.message},400);
   let oldPath="";
   if(role==="student"){
    const {data,error}=await db.from("crest_students").select("profile_photo_path").eq("phone",phone).maybeSingle();
    if(error){await db.storage.from(profileBucket).remove([path]);return json({error:"Could not update student profile."},400);}
    oldPath=String(data?.profile_photo_path||"");
    const {error:updateError}=await db.from("crest_students").update({profile_photo_path:path}).eq("phone",phone);
    if(updateError){await db.storage.from(profileBucket).remove([path]);return json({error:updateError.message},400);}
   }else if(role==="teacher"){
    const {data,error}=await db.from("crest_teacher_accounts").select("profile_photo_path").eq("id",teacherId).maybeSingle();
    if(error){await db.storage.from(profileBucket).remove([path]);return json({error:"Could not update teacher profile."},400);}
    oldPath=String(data?.profile_photo_path||"");
    const {error:updateError}=await db.from("crest_teacher_accounts").update({profile_photo_path:path}).eq("id",teacherId);
    if(updateError){await db.storage.from(profileBucket).remove([path]);return json({error:updateError.message},400);}
   }else{
    const {data}=await db.from("crest_settings").select("value").eq("key","admin_profile_photo_path").maybeSingle();
    oldPath=String(data?.value||"");
    const {error:updateError}=await db.from("crest_settings").upsert({key:"admin_profile_photo_path",value:path},{onConflict:"key"});
    if(updateError){await db.storage.from(profileBucket).remove([path]);return json({error:updateError.message},400);}
   }
   if(oldPath&&oldPath!==path)await db.storage.from(profileBucket).remove([oldPath]);
   const {data,error}=await db.storage.from(profileBucket).createSignedUrl(path,3600);
   if(error||!data?.signedUrl)return json({ok:true,path,signedUrl:null});
   return json({ok:true,path,signedUrl:data.signedUrl,expiresIn:3600});
  }
  if(!buckets.has(bucket))return json({error:"Unknown storage area."},400);
  const canRead=async(path:string)=>{
   if(admin)return true;
   if(role==="student")return path.startsWith("students/"+phone+"/")||(["crest-learning-materials","crest-lesson-media"].includes(bucket)&&path.startsWith("published/"));
   if(role==="teacher"){
    if(path.startsWith("pending/teachers/"+teacherId+"/"))return true;
    if(["crest-learning-materials","crest-lesson-media"].includes(bucket)&&path.startsWith("published/"))return true;
    const m=path.match(/^students\/([^/]+)\//);
    if(m&&bucket==="crest-student-submissions"){
     const {data}=await db.from("crest_students").select("form").eq("phone",m[1]).maybeSingle();
     return !!data&&forms.includes(String(data.form||""));
    }
   }
   return false;
  };
  if(action==="resource-upload-url"||action==="large-upload-url"){
   if(!admin)return json({error:"Only administrators can upload learning resources."},403);
   if(bucket!=="crest-lesson-media")return json({error:"Learning resources must use the approved CREST resource bucket."},400);
   const size=Number(b.size||0);
   if(!Number.isFinite(size)||size<=0||size>200*1024*1024)return json({error:"Files must be between 1 byte and 200 MB."},400);
   const originalName=String(b.name||"resource").trim();
   if(!originalName||originalName.length>180||/[\\/]/.test(originalName))return json({error:"The file name is invalid."},400);
   const safeName=clean(originalName);
   const folderRaw=String(b.folder||"").trim();
   const folderParts=folderRaw?folderRaw.split("/"): [];
   if(folderParts.length>8||folderParts.some((part)=>!part||part==="."||part===".."||part.length>100))return json({error:"The selected folder path is invalid."},400);
   const safeFolder=folderParts.map((part)=>clean(part)).filter(Boolean).join("/");
   const path="published/large-resources/"+(safeFolder?safeFolder+"/":"")+crypto.randomUUID()+"-"+(safeName||"resource");
   if(path.length>900)return json({error:"The selected folder path is too long."},400);
   const {data,error}=await db.storage.from(bucket).createSignedUploadUrl(path);
   if(error||!data?.token)return json({error:error?.message||"Could not create a secure upload ticket."},400);
   return json({ok:true,bucket,path,token:data.token,expiresIn:7200});
  }
  if(action==="upload"){
   if(!file)return json({error:"Choose a file first."},400);
   if(role==="teacher"&&!["crest-learning-materials","crest-lesson-media"].includes(bucket))return json({error:"Teachers can upload learning materials and lesson media only."},403);
   if(role==="student"&&bucket!=="crest-student-submissions")return json({error:"Students can upload their own submissions only."},403);
   const folder=admin?((["crest-learning-materials","crest-lesson-media"].includes(bucket))?"published":"admin"):role==="teacher"?"pending/teachers/"+teacherId:"students/"+phone;
   const path=folder+"/"+crypto.randomUUID()+"-"+clean(file.name||"upload");
   const {data,error}=await db.storage.from(bucket).upload(path,file,{contentType:file.type||"application/octet-stream",upsert:false});
   if(error)return json({error:error.message},400);
   return json({ok:true,bucket,path:data.path,name:file.name,size:file.size});
  }
  if(action==="list"){
   const prefix=String(b.prefix||"");
   if(admin){const {data,error}=await db.storage.from(bucket).list(prefix,{limit:100,sortBy:{column:"created_at",order:"desc"}});if(error)return json({error:error.message},400);return json({ok:true,files:data||[]});}
   const prefixes:string[]=[];
   if(role==="student"){if(bucket==="crest-student-submissions")prefixes.push("students/"+phone);if(["crest-learning-materials","crest-lesson-media"].includes(bucket))prefixes.push("published");}
   if(role==="teacher"){
    if(["crest-learning-materials","crest-lesson-media"].includes(bucket))prefixes.push("pending/teachers/"+teacherId,"published");
    if(bucket==="crest-student-submissions"){const {data}=await db.from("crest_students").select("phone").in("form",forms);for(const s of data||[])prefixes.push("students/"+s.phone);}
   }
   const files:unknown[]=[];for(const p of prefixes){const {data}=await db.storage.from(bucket).list(p,{limit:100,sortBy:{column:"created_at",order:"desc"}});if(data)files.push(...data.map(x=>({...x,folder:p})));}
   return json({ok:true,files});
  }
  if(action==="signed-url"){
   const path=String(b.path||"");if(!path||!(await canRead(path)))return json({error:"You do not have permission to open this file."},403);
   const expiresIn=bucket==="crest-lesson-media"?21600:300;
   const {data,error}=await db.storage.from(bucket).createSignedUrl(path,expiresIn);if(error||!data?.signedUrl)return json({error:error?.message||"Could not create link."},400);
   return json({ok:true,signedUrl:data.signedUrl,expiresIn});
  }
  if(action==="publish"){
   if(!admin)return json({error:"Only administrators can publish school files."},403);
   if(!["crest-learning-materials","crest-lesson-media"].includes(bucket))return json({error:"This bucket cannot be published."},400);
   const source=String(b.path||"");if(!source.startsWith("pending/teachers/"))return json({error:"Only pending teacher uploads can be published."},400);
   const dest="published/"+crypto.randomUUID()+"-"+clean(source.split("/").pop()||"resource");
   const {error}=await db.storage.from(bucket).move(source,dest);if(error)return json({error:error.message},400);
   return json({ok:true,path:dest,status:"published"});
  }
  if(action==="delete"){
   if(!admin)return json({error:"Only administrators can delete stored files."},403);
   const path=String(b.path||"");if(!path)return json({error:"File path required."},400);
   const {error}=await db.storage.from(bucket).remove([path]);if(error)return json({error:error.message},400);return json({ok:true});
  }
  return json({error:"Unsupported storage action."},400);
 }catch(e){console.error("crest-file-storage",e);return json({error:"CREST storage request failed."},500);}
});