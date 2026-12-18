// Замінює window.claude для окремого сайту: база даних, користувач, звернення до ШІ.
(()=>{
const store=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch{}return null};
let uid=store("botyk:uid");if(!uid){uid=(crypto.randomUUID?crypto.randomUUID():String(Math.random()).slice(2)+Date.now()).replace(/-/g,"");store("botyk:uid",uid)}
let adm="";try{adm=sessionStorage.getItem("botyk:adm")||""}catch{}
async function call(body,retry){
const h={"content-type":"application/json"};if(adm)h["x-admin-key"]=adm;
let r;try{r=await fetch("/api/db",{method:"POST",headers:h,body:JSON.stringify(body)})}catch{throw new Error("offline")}
const d=await r.json().catch(()=>({}));
if(r.status===403&&d.error==="admin_only"&&!retry){const c=window.prompt("Код автора (для подарунків під ялинкою):");if(c){adm=c;try{sessionStorage.setItem("botyk:adm",c)}catch{}return call(body,true)}}
if(!r.ok)throw new Error(d.error||"HTTP "+r.status);return d}
/* опитування: усі підписки одним запитом */
const subs=new Map();let sid=0,timer=0,busy=false,fast=0;
async function tick(){clearTimeout(timer);if(busy)return;if(document.hidden||!subs.size){timer=setTimeout(tick,8000);return}
busy=true;const list=[...subs.entries()];
try{const r=await call({op:"batch",queries:list.map(([,s])=>s.q)});list.forEach(([k,s],i)=>{const x=r.results[i];if(!subs.has(k))return;if(!x||x.error){s.err?.(new Error(x?.error||"error"));return}const sig=JSON.stringify(x);if(sig!==s.last){s.last=sig;s.cb(x)}})}catch(e){list.forEach(([,s])=>s.err?.(e))}
busy=false;timer=setTimeout(tick,fast>Date.now()?2500:8000)}
const kick=()=>{clearTimeout(timer);timer=setTimeout(tick,250)};
document.addEventListener("visibilitychange",()=>{if(!document.hidden)kick()});
function sub(q,cb,err,isChat){const k=++sid;subs.set(k,{q,cb,err,last:""});if(isChat)fast=Date.now()+36e5;kick();return()=>{subs.delete(k)}}
const lastSeg=p=>p.split("/").pop();
function snap(path,id,data){return{id,exists:data!=null,data:()=>data==null?undefined:data,ref:docRef(path)}}
function docRef(path){const id=lastSeg(path);return{id,path,
get:async()=>snap(path,id,(await call({op:"get",path})).data),
set:async d=>{await call({op:"set",path,data:d});kick()},
update:async d=>{await call({op:"update",path,data:d});kick()},
delete:async()=>{await call({op:"delete",path});kick()},
onSnapshot:(cb,err)=>sub({op:"get",path},x=>cb(snap(path,id,x.data)),err)}}
function coll(path,w=[],ord=null,lim=0){const q=()=>({op:"query",coll:path,where:w,orderBy:ord,limit:lim});
const mk=x=>({docs:x.docs.map(d=>snap(path+"/"+d.id,d.id,d.data))});
return{where:(f,o,v)=>coll(path,[...w,[f,o,v]],ord,lim),orderBy:(f,d)=>coll(path,w,[f,d||"asc"],lim),limit:n=>coll(path,w,ord,n),
doc:i=>docRef(path+"/"+i),
add:async d=>{const r=await call({op:"add",coll:path,data:d});kick();return docRef(path+"/"+r.id)},
get:async()=>mk(await call(q())),
onSnapshot:(cb,err)=>sub(q(),x=>cb(mk(x)),err,/^chats\//.test(path))}}
const db={collection:p=>coll(p),doc:docRef};
const user={id:async()=>uid,me:async()=>null,isOwner:async()=>false,canEdit:async()=>false,can:async()=>null};
/* ШІ */
async function imgData(file){const url=URL.createObjectURL(file),im=new Image();await new Promise((r,j)=>{im.onload=r;im.onerror=j;im.src=url});const k=Math.min(1,1400/Math.max(im.width,im.height)),c=document.createElement("canvas");c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);c.getContext("2d").drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(url);return c.toDataURL("image/jpeg",.85).split(",")[1]}
async function ask(input,o={}){let image=null;const f=Array.isArray(o.images)?o.images[0]:o.images;if(f){try{image=await imgData(f)}catch{throw{code:"image_rejected"}}}
let r;try{r=await fetch("/api/chat",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({prompt:typeof input==="string"?input:JSON.stringify(input),image})})}catch{throw{code:"upstream_error",message:"немає зв'язку"}}
if(!r.ok){const d=await r.json().catch(()=>({}));throw{code:r.status===429?"rate_limited":"upstream_error",message:"HTTP "+r.status+" "+(d.error||"")}}
const d=await r.json().catch(()=>({}));if(!d.text)throw{code:"empty_completion"};o.onText?.({text:d.text,delta:d.text});return{text:d.text,truncated:false}}
const sample=(i,o)=>ask(i,o);
sample.json=async(i,o)=>{const r=await ask(i,o),m=r.text.match(/\{[\s\S]*\}/);try{return JSON.parse(m?m[0]:r.text)}catch{throw{code:"invalid_json",text:r.text}}};
sample.limits=async()=>({images:true});
const localOnly=/\.github\.io$/.test(location.hostname);
window.claude=localOnly?{use:async()=>null}:{use:async n=>n==="db"?db:n==="user"?user:n==="sample"?sample:null};
})();
