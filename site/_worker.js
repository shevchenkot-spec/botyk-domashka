// Ботик Домашка: сервер для Cloudflare Pages (файл _worker.js).
// Потрібно: секрет ANTHROPIC_API_KEY, секрет ADMIN_CODE (код автора для подарунків), прив'язка D1 з іменем DB.
const json=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{"content-type":"application/json","cache-control":"no-store"}});
const COLL=/^(leaders|players|friends|gifts|party|roster|del|admins|chats\/[0-9a-f_]{3,200}\/m|data\/users\/[A-Za-z0-9_-]{1,80})$/;
const ID=/^[A-Za-z0-9_.-]{1,300}$/;
const MAX_DOC=6000,MAX_COLL=20000;
class Err extends Error{constructor(code,status=400){super(code);this.status=status}}
async function same(a,b){const e=new TextEncoder(),h=async x=>new Uint8Array(await crypto.subtle.digest("SHA-256",e.encode(x)));const[x,y]=await Promise.all([h(a),h(b)]);let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0}
function splitDoc(path){const p=String(path||"").split("/"),id=p.pop(),c=p.join("/");if(!COLL.test(c)||!ID.test(id))throw new Err("bad_path");return[c,id]}
function checkColl(c){c=String(c||"");if(!COLL.test(c))throw new Err("bad_path");return c}
function cleanData(d){if(!d||typeof d!=="object"||Array.isArray(d))throw new Err("bad_data");const s=JSON.stringify(d);if(s.length>MAX_DOC)throw new Err("too_big");return JSON.parse(s)}
function needAdmin(c,admin){if((c==="gifts"||c==="admins")&&!admin)throw new Err("admin_only",403)}
async function run(o,env,admin){
const db=env.DB;if(!db)throw new Err("no_db",500);
switch(o.op){
case"get":{const[c,i]=splitDoc(o.path);const r=await db.prepare("SELECT data FROM docs WHERE coll=?1 AND id=?2").bind(c,i).first();return{data:r?JSON.parse(r.data):null}}
case"query":{const c=checkColl(o.coll);const r=await db.prepare("SELECT id,data FROM docs WHERE coll=?1 LIMIT 5000").bind(c).all();let rows=(r.results||[]).map(x=>({id:x.id,data:JSON.parse(x.data)}));
for(const w of Array.isArray(o.where)?o.where.slice(0,4):[]){const[f,op,v]=w;if(typeof f!=="string")continue;rows=rows.filter(x=>op==="in"?Array.isArray(v)&&v.includes(x.data[f]):x.data[f]===v)}
if(Array.isArray(o.orderBy)&&typeof o.orderBy[0]==="string"){const f=o.orderBy[0],k=o.orderBy[1]==="desc"?-1:1;rows.sort((a,b)=>{const x=a.data[f],y=b.data[f];return x===y?0:(x>y?1:-1)*k})}
const lim=Math.min(Math.max(parseInt(o.limit)||100,1),500);return{docs:rows.slice(0,lim)}}
case"set":case"update":case"add":{let c,i;if(o.op==="add"){c=checkColl(o.coll);i="a"+crypto.randomUUID().replace(/-/g,"").slice(0,16)}else[c,i]=splitDoc(o.path);needAdmin(c,admin);const data=cleanData(o.data);
const old=await db.prepare("SELECT data FROM docs WHERE coll=?1 AND id=?2").bind(c,i).first();
if(o.op==="update"){if(!old)throw new Err("not_found",404);Object.assign(data,{...JSON.parse(old.data),...data});}
if(!old){const n=await db.prepare("SELECT COUNT(*) AS n FROM docs WHERE coll=?1").bind(c).first();if((n?.n||0)>=MAX_COLL)throw new Err("full",507)}
const s=JSON.stringify(data);if(s.length>MAX_DOC)throw new Err("too_big");
await db.prepare("INSERT OR REPLACE INTO docs(coll,id,data) VALUES(?1,?2,?3)").bind(c,i,s).run();return{id:i}}
case"delete":{const[c,i]=splitDoc(o.path);needAdmin(c,admin);await db.prepare("DELETE FROM docs WHERE coll=?1 AND id=?2").bind(c,i).run();return{}}
default:throw new Err("bad_op")}}
async function rate(env,ip){const db=env.DB;if(!db)return true;const m=Math.floor(Date.now()/60000),day=Math.floor(Date.now()/864e5);
await db.prepare("DELETE FROM rl WHERE (ip!='*day' AND m<?1) OR (ip='*day' AND m<?2)").bind(m-5,day-2).run();
const a=await db.prepare("INSERT INTO rl(ip,m,n) VALUES(?1,?2,1) ON CONFLICT(ip,m) DO UPDATE SET n=n+1 RETURNING n").bind(ip,m).first();
const b=await db.prepare("INSERT INTO rl(ip,m,n) VALUES('*day',?1,1) ON CONFLICT(ip,m) DO UPDATE SET n=n+1 RETURNING n").bind(day).first();
return(a?.n||0)<=(parseInt(env.RATE_PER_MIN)||12)&&(b?.n||0)<=(parseInt(env.DAILY_LIMIT)||2000)}
export default{async fetch(request,env){
const url=new URL(request.url);
if(!url.pathname.startsWith("/api/"))return env.ASSETS.fetch(request);
if(request.method!=="POST")return json({error:"method"},405);
const origin=request.headers.get("origin");if(origin&&origin!==url.origin)return json({error:"forbidden"},403);
let b;try{b=await request.json()}catch{return json({error:"bad json"},400)}
if(url.pathname==="/api/db"){
const key=request.headers.get("x-admin-key")||"";const admin=!!env.ADMIN_CODE&&key.length>0&&await same(key,env.ADMIN_CODE);
try{if(b.op==="batch"){const qs=Array.isArray(b.queries)?b.queries.slice(0,12):[];const out=[];for(const q of qs){try{out.push(await run(q,env,admin))}catch(e){out.push({error:e.message||"error"})}}return json({results:out})}
return json(await run(b,env,admin))}catch(e){return json({error:e.message||"error"},e.status||500)}}
if(url.pathname==="/api/chat"){
if(!env.ANTHROPIC_API_KEY)return json({error:"no key"},500);
const ip=request.headers.get("cf-connecting-ip")||"local";try{if(!await rate(env,ip))return json({error:"rate"},429)}catch{return json({error:"db"},500)}
const prompt=String(b.prompt||"");if(!prompt||prompt.length>30000)return json({error:"bad prompt"},400);
const content=[];if(typeof b.image==="string"&&b.image.length<6e6)content.push({type:"image",source:{type:"base64",media_type:"image/jpeg",data:b.image}});
content.push({type:"text",text:prompt});
const r=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"x-api-key":env.ANTHROPIC_API_KEY,"anthropic-version":"2023-06-01","content-type":"application/json"},body:JSON.stringify({model:env.MODEL||"claude-sonnet-5-5",max_tokens:1500,messages:[{role:"user",content}]})});
if(!r.ok){const t=await r.text().catch(()=>"");return json({error:"upstream",status:r.status,detail:t.slice(0,300)},r.status===429?429:502)}
const d=await r.json();return json({text:(d.content||[]).filter(x=>x.type==="text").map(x=>x.text).join("")})}
return json({error:"not found"},404)}};
