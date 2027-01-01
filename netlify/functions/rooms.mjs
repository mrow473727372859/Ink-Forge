import {getStore} from '@netlify/blobs';
import {createHash,randomBytes,webcrypto} from 'node:crypto';
const W=900,H=600,MAX=8,MAX_BYTES=2400000;
const token=()=>randomBytes(24).toString('hex');
const isToken=s=>typeof s==='string'&&/^[a-f0-9]{48}$/.test(s);
const hash=s=>createHash('sha256').update(s).digest('hex');
const adjectives=['Azure','Silver','Indigo','Jade','Crimson','Misty','Copper','Coral','Velvet','Slate','Cobalt','Lilac','Cedar','Maple','Arctic','Amber'];
const nouns=['Fox','Otter','Panda','Raven','Heron','Wolf','Moth','Gecko','Owl','Hare','Lynx','Finch','Koi','Wren','Bat','Crane'];
const alias=id=>adjectives[parseInt(id[0],16)]+nouns[parseInt(id[1],16)]+'-'+id.slice(2,6).toUpperCase();
async function identity(body){
 const {profile,...payload}=body;
 if(!profile||typeof profile.key!=='string'||!/^04[a-f0-9]{128}$/.test(profile.key)||typeof profile.signature!=='string'||!/^[a-f0-9]{128}$/.test(profile.signature)||!Number.isSafeInteger(profile.ts)||Math.abs(Date.now()-profile.ts)>120000)return null;
 try{const raw=Buffer.from(profile.key,'hex'),key=await webcrypto.subtle.importKey('raw',raw,{name:'ECDSA',namedCurve:'P-256'},false,['verify']); const ok=await webcrypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,Buffer.from(profile.signature,'hex'),new TextEncoder().encode(JSON.stringify(payload)+'\n'+profile.ts));return ok?createHash('sha256').update(raw).digest('hex'):null}catch{return null}
}
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
export default async req=>{
 try{
  if(req.method!=='POST')return reply({error:'Method not allowed'},405);
  if(Number(req.headers.get('content-length'))>MAX_BYTES)return reply({error:'Layer too large'},413);
  const raw=await req.text();
  if(raw.length>MAX_BYTES)return reply({error:'Layer too large'},413);
  let body;try{body=JSON.parse(raw)}catch{return reply({error:'Invalid request'},400)}
  if(!body||typeof body!=='object')return reply({error:'Invalid request'},400);
  const store=getStore({name:'inkforge-room-artwork-v1',consistency:'strong'});
  if(body.action==='directory'){
   if(!await identity(body))return reply({error:'Create a profile to browse public rooms'},401);
   const {blobs}=await store.list({prefix:'public/'});
   const rooms=(await Promise.all(blobs.slice(0,40).map(async b=>{
    const entry=await store.get(b.key,{type:'json'});
    if(!entry||!isToken(entry.room)||entry.expires<Date.now()){await store.delete(b.key);return null}
    return {room:entry.room,expires:entry.expires,name:'Canvas '+entry.room.slice(0,4).toUpperCase()};
   }))).filter(Boolean).sort((a,b)=>b.expires-a.expires).slice(0,20);
   return reply({rooms});
  }
  if(body.action==='create'){
   const isPublic=body.public===true;
   if(isPublic&&!await identity(body))return reply({error:'Create a profile before starting a public room'},401);
   const room=token(), owner=token(),expires=Date.now()+2*60*60*1000;
   await store.setJSON(room+'/room',{owner:hash(owner),expires,public:isPublic});
   if(isPublic)await store.setJSON('public/'+room,{room,expires});
   return reply({room,owner,expires});
  }
  if(!isToken(body.room))return reply({error:'Invalid invite link'},400);
  const prefix=body.room+'/', meta=await store.get(prefix+'room',{type:'json'});
  if(!meta||meta.expires<Date.now())return reply({error:'Room closed or expired'},410);
  const publicId=meta.public?await identity(body):null;
  if(meta.public&&!publicId&&body.action!=='close')return reply({error:'A public profile is required to enter this room'},401);
  if(body.action==='close'){
   if(!isToken(body.owner)||hash(body.owner)!==meta.owner)return reply({error:'Only the room creator can close it'},403);
   await store.delete(prefix+'room');
   if(meta.public)await store.delete('public/'+body.room); // Disable all future access before clearing drawings.
   const {blobs}=await store.list({prefix:prefix+'layers/'});
   await Promise.all(blobs.map(b=>store.delete(b.key)));
   return reply({closed:true});
  }
  if(body.action==='save'){
   if(!isToken(body.actor))return reply({error:'Invalid participant'},400);
   const id=publicId||hash(body.actor);
   if(meta.public&&await store.get(prefix+'blocked/'+id)!==null)return reply({error:'Your layer has been removed by the host'},403);
   const key=prefix+'layers/'+id;
   if(typeof body.png!=='string'||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(body.png))return reply({error:'Invalid drawing'},400);
   const png=Buffer.from(body.png.slice(22),'base64');
   if(png.length<33||png.length>1700000||png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||png.subarray(12,16).toString()!=='IHDR'||png.readUInt32BE(16)!==W||png.readUInt32BE(20)!==H)return reply({error:'Invalid canvas size or image'},400);
   const {blobs}=await store.list({prefix:prefix+'layers/'});
   if(blobs.length>=MAX&&!blobs.some(b=>b.key===key))return reply({error:'Room is full'},409);
   const result=await store.set(key,body.png);
   return reply({id,etag:result.etag||null});
  }
  if(body.action==='remove'){
   if(!meta.public||!isToken(body.owner)||hash(body.owner)!==meta.owner||typeof body.id!=='string'||!/^[a-f0-9]{64}$/.test(body.id))return reply({error:'Only the public room host can remove layers'},403);
   if(body.id===publicId)return reply({error:'You cannot remove your own layer'},400);
   await store.set(prefix+'blocked/'+body.id,'removed');await store.delete(prefix+'layers/'+body.id);
   return reply({removed:true});
  }
  if(body.action==='sync'){
   if(!isToken(body.actor))return reply({error:'Invalid participant'},400);
   const own=publicId||hash(body.actor),known=body.known&&typeof body.known==='object'?body.known:{};
   const {blobs}=await store.list({prefix:prefix+'layers/'});
   if(meta.public&&await store.get(prefix+'blocked/'+own)!==null)return reply({error:'Your layer was removed by the host'},403);
   const entries=blobs.slice(0,MAX).map(b=>({...b,id:b.key.split('/').pop()}));
   const changed=entries.filter(b=>b.id!==own&&known[b.id]!==b.etag).slice(0,1);
   const layers=(await Promise.all(changed.map(async b=>({id:b.id,etag:b.etag,png:await store.get(b.key)})))).filter(b=>b.png!==null);
   const mine=entries.find(b=>b.id===own);
   return reply({public:!!meta.public,names:meta.public?Object.fromEntries(entries.map(b=>[b.id,alias(b.id)])):{},expires:meta.expires,ids:entries.map(b=>b.id),layers,mine:body.restore&&mine?await store.get(mine.key):null,own});
  }
  return reply({error:'Unknown action'},400);
 }catch(e){console.error('Room operation failed',e?.name,e?.message);return reply({error:'Room server unavailable. Try again shortly.'},503)}
};
