/* Device-local, self-certifying profiles. The private key never leaves this device. */
(()=>{
 const adjectives=['Azure','Silver','Indigo','Jade','Crimson','Misty','Copper','Coral','Velvet','Slate','Cobalt','Lilac','Cedar','Maple','Arctic','Amber'];
 const nouns=['Fox','Otter','Panda','Raven','Heron','Wolf','Moth','Gecko','Owl','Hare','Lynx','Finch','Koi','Wren','Bat','Crane'];
 const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
 const encode=new TextEncoder(), storage='inkforge-public-profile-v1';
 const alias=id=>adjectives[parseInt(id[0],16)]+nouns[parseInt(id[1],16)]+'-'+id.slice(2,6).toUpperCase();
 let cached=null;
 async function init(){
  if(cached)return cached;let stored;try{stored=JSON.parse(localStorage.getItem(storage)||'null')}catch{}
  if(!stored)return null;
  try{const key=await crypto.subtle.importKey('jwk',stored.privateKey,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);const raw=Uint8Array.from(stored.publicKey.match(/../g),v=>parseInt(v,16));if(raw.length!==65)throw Error('Invalid profile');const id=hex(await crypto.subtle.digest('SHA-256',raw));cached={key,publicKey:stored.publicKey,id,name:alias(id)};return cached}catch{return null}
 }
 async function create(){const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);const publicKey=hex(await crypto.subtle.exportKey('raw',pair.publicKey)),privateKey=await crypto.subtle.exportKey('jwk',pair.privateKey);localStorage.setItem(storage,JSON.stringify({privateKey,publicKey}));cached=null;return init()}
 async function sign(payload){const p=await init();if(!p)return payload;const ts=Date.now();const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},p.key,encode.encode(JSON.stringify(payload)+'\n'+ts));return {...payload,profile:{key:p.publicKey,ts,signature:hex(sig)}}}
 window.InkforgeProfile={init,create,sign,alias};
})();
