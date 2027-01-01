'use strict';
const $=id=>document.getElementById(id),W=900,H=600;
const api='/.netlify/functions/rooms';
const roomToken=/^[a-f0-9]{48}$/;
const randomToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),v=>v.toString(16).padStart(2,'0')).join('');
let room='',actor='',owner='',active=false,closed=false,pollTimer=0,pollBusy=false,saveTimer=0,saving=false,dirty=false,ownId='',expires=0,isPublic=false,showOthers=true,roomNames={},hiddenLayers=new Set(),profileInfo=null;
const remote=new Map(),local=document.createElement('canvas');local.width=W;local.height=H;const ink=local.getContext('2d',{willReadFrequently:true}),display=$('combined'),out=display.getContext('2d'),paper=$('paper'),viewport=$('viewport');
let mode='brush',history=[],redo=[],stroke=null,pointers=new Map(),pinch=null,zoom=1,angle=0,panX=0,panY=0,scale=1,blocked=false;
const readSession=(key)=>{try{return sessionStorage.getItem(key)||''}catch{return ''}},writeSession=(k,v)=>{try{sessionStorage.setItem(k,v)}catch{}};
function status(text){$('connection').textContent=text}
async function call(action,extra={}){
 const payload=await InkforgeProfile.sign({action,room,actor,...extra});
 const response=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'});
 let data;try{data=await response.json()}catch{throw new Error('Room service is not available yet.')}
 if(!response.ok){const err=new Error(data.error||'Could not connect');err.code=response.status;throw err}return data;
}
function loadImage(url){return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('Could not load drawing'));image.src=url})}
function render(){
 out.fillStyle='#fff';out.fillRect(0,0,W,H);
 for(const id of [...new Set([...remote.keys(),ownId||'local'])].sort()){if(id===(ownId||'local'))out.drawImage(local,0,0);else if(showOthers&&!hiddenLayers.has(id))out.drawImage(remote.get(id).image,0,0)}
}
function syncView(){const rect=viewport.getBoundingClientRect();scale=Math.min(Math.max(1,rect.width-28)/W,Math.max(1,rect.height-28)/H);paper.style.width=W*scale+'px';paper.style.height=H*scale+'px';paper.style.transform='translate(-50%,-50%) translate('+panX+'px,'+panY+'px) rotate('+angle+'rad) scale('+zoom+')'}
function fit(){zoom=1;angle=panX=panY=0;syncView()}
function changeZoom(factor){zoom=Math.max(.35,Math.min(8,zoom*factor));syncView()}
function coords(e){const r=viewport.getBoundingClientRect(),x=e.clientX-r.left-r.width/2-panX,y=e.clientY-r.top-r.height/2-panY,c=Math.cos(angle),s=Math.sin(angle);return{x:(x*c+y*s)/(scale*zoom)+W/2,y:(-x*s+y*c)/(scale*zoom)+H/2,p:e.pointerType==='pen'&&e.pressure>0?Math.max(.15,e.pressure):1}}
function capture(){return ink.getImageData(0,0,W,H)}
function histButtons(){$('undo').disabled=history.length===0;$('redo').disabled=redo.length===0}
function mark(){dirty=true;clearTimeout(saveTimer);saveTimer=setTimeout(save,350)}
async function save(){
 if(!active||closed||saving||!dirty||stroke)return;
 saving=true;dirty=false;status('Syncing your layer…');
 try{const result=await call('save',{png:local.toDataURL('image/png')});ownId=result.id;render();status('Connected · shared canvas')}
 catch(e){dirty=true;status(e.message+' · unsynced');if(e.code===410||e.code===403){closed=true;stopPolling()} }
 finally{saving=false;if(dirty&&!closed&&active)saveTimer=setTimeout(save,1500)}
}
function stopPolling(){clearTimeout(pollTimer);pollTimer=0}
async function poll(restore=false){
 if(!active||closed||pollBusy)return;pollBusy=true;
 try{
  const known=Object.fromEntries([...remote].map(([id,v])=>[id,v.etag]));
  const data=await call('sync',{known,restore});ownId=data.own;expires=data.expires;roomNames=data.names||{};if(restore){isPublic=!!data.public;showOthers=!isPublic;hiddenLayers.clear();} 
  if(restore&&data.mine){const image=await loadImage(data.mine);ink.clearRect(0,0,W,H);ink.drawImage(image,0,0)}
  for(const id of remote.keys())if(!data.ids.includes(id))remote.delete(id);
  for(const layer of data.layers){try{const image=await loadImage(layer.png);remote.set(layer.id,{etag:layer.etag,image})}catch{}}
  render();$('contributors').textContent=(new Set([...data.ids,ownId])).size+' drawing layer(s) · '+(isPublic?'Public room':'Private room');if(isPublic)renderLayers();
  if(!dirty&&!saving)status('Connected · shared canvas');
 }catch(e){status(e.message);if(e.code===410||e.code===403){closed=true;stopPolling()}if(restore)throw e}
 finally{pollBusy=false;if(active&&!closed)pollTimer=setTimeout(()=>{if(document.hidden){pollTimer=setTimeout(()=>poll(),8000)}else poll()},4000)}
}
function parseInvite(value){value=value.trim();if(roomToken.test(value))return value;try{const u=new URL(value,location.href),fragment=u.hash.slice(1);if(u.origin===location.origin&&roomToken.test(fragment))return fragment}catch{}return ''}
async function enter(code,creator=''){
 room=code;owner=creator||readSession('inkforge-owner-'+room);actor=readSession('inkforge-actor-'+room)||randomToken();writeSession('inkforge-actor-'+room,actor);if(owner)writeSession('inkforge-owner-'+room,owner);
 active=true;closed=false;history=[];redo=[];ink.clearRect(0,0,W,H);remote.clear();dirty=false;ownId='';
 try{await poll(true)}catch(e){active=false;stopPolling();throw e}
 location.hash=room;$('lobby').hidden=true;$('workspace').hidden=false;$('close').hidden=!owner;$('otherLayers').hidden=!isPublic;$('layerButton').hidden=!isPublic;$('otherLayers').textContent=showOthers?'Hide other layers':'Show other layers';fit();histButtons();render();
}
function setBusy(v){$('create').disabled=v;$('createPublic').disabled=v;$('joinForm').querySelector('button').disabled=v}
$('create').onclick=async()=>{setBusy(true);$('lobbyStatus').textContent='Creating room…';try{const data=await call('create');await enter(data.room,data.owner)}catch(e){$('lobbyStatus').textContent=e.message}finally{setBusy(false)}};
$('joinForm').onsubmit=async e=>{e.preventDefault();const code=parseInvite($('invite').value);if(!code){$('lobbyStatus').textContent='Enter a valid Inkforge room invite.';return}setBusy(true);$('lobbyStatus').textContent='Joining…';try{await enter(code)}catch(e){$('lobbyStatus').textContent=e.message}finally{setBusy(false)}};
$('inviteBtn').onclick=async()=>{const url=new URL('rooms.html',location.href);url.hash=room;try{await navigator.clipboard.writeText(url.href);$('inviteBtn').textContent='Copied!';setTimeout(()=>$('inviteBtn').textContent='Copy invite',1500)}catch{prompt('Copy this private invite link:',url.href)}};
function exportArt(){render();const a=document.createElement('a');a.href=display.toDataURL('image/png');a.download='inkforge-shared-drawing.png';a.click()}
$('export').onclick=exportArt;
$('leave').onclick=async()=>{if(dirty){await save();if(dirty&&!confirm('Your recent changes have not synced. Leave anyway?'))return}active=false;stopPolling();clearTimeout(saveTimer);location.href='./'};
$('close').onclick=async()=>{if(!confirm('Close this room for everyone? Export your drawing first if you want to keep it.'))return;try{await call('close',{owner});closed=true;stopPolling();status('Room closed · export before leaving');$('close').hidden=true}catch(e){status(e.message)}};
function tool(value){mode=value;$('brush').setAttribute('aria-pressed',value==='brush');$('eraser').setAttribute('aria-pressed',value==='eraser')}
$('brush').onclick=()=>tool('brush');$('eraser').onclick=()=>tool('eraser');
for(const [id,suffix] of [['size',' px'],['opacity','%']])$(id).oninput=()=>$(id+'Val').textContent=$(id).value+suffix;
$('undo').onclick=()=>{if(!history.length||stroke)return;redo.push(capture());ink.putImageData(history.pop(),0,0);histButtons();render();mark()};
$('redo').onclick=()=>{if(!redo.length||stroke)return;history.push(capture());ink.putImageData(redo.pop(),0,0);histButtons();render();mark()};
function draw(a,b){ink.save();ink.globalCompositeOperation=mode==='eraser'?'destination-out':'source-over';ink.globalAlpha=Number($('opacity').value)/100;ink.strokeStyle=$('color').value;ink.fillStyle=$('color').value;ink.lineCap='round';ink.lineJoin='round';ink.lineWidth=Number($('size').value)*((a.p+b.p)/2);ink.beginPath();if(a.x===b.x&&a.y===b.y){ink.arc(a.x,a.y,ink.lineWidth/2,0,Math.PI*2);ink.fill()}else{ink.moveTo(a.x,a.y);ink.lineTo(b.x,b.y);ink.stroke()}ink.restore();render()}
function pair(){return [...pointers.values()].slice(0,2)}
function beginPinch(){if(stroke){ink.putImageData(stroke.before,0,0);stroke=null;render()}const [a,b]=pair();if(!a||!b)return;pinch={dist:Math.max(1,Math.hypot(b.x-a.x,b.y-a.y)),theta:Math.atan2(b.y-a.y,b.x-a.x),x:(a.x+b.x)/2,y:(a.y+b.y)/2,zoom,angle,panX,panY};blocked=true}
viewport.addEventListener('pointerdown',e=>{if(e.button!==0&&e.pointerType==='mouse')return;e.preventDefault();viewport.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===2){beginPinch();return}if(pointers.size!==1||blocked||closed)return;const p=coords(e);if(p.x<0||p.x>W||p.y<0||p.y>H)return;stroke={id:e.pointerId,last:p,before:capture()};draw(p,p)});
viewport.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pinch&&pointers.size>=2){const[a,b]=pair();zoom=Math.max(.35,Math.min(8,pinch.zoom*Math.hypot(b.x-a.x,b.y-a.y)/pinch.dist));angle=pinch.angle+Math.atan2(b.y-a.y,b.x-a.x)-pinch.theta;panX=pinch.panX+(a.x+b.x)/2-pinch.x;panY=pinch.panY+(a.y+b.y)/2-pinch.y;syncView();return}if(stroke?.id===e.pointerId){const p=coords(e);draw(stroke.last,p);stroke.last=p}});
function finish(e){pointers.delete(e.pointerId);if(stroke?.id===e.pointerId){history.push(stroke.before);if(history.length>20)history.shift();redo=[];stroke=null;histButtons();mark()}if(pointers.size<2)pinch=null;if(!pointers.size)blocked=false}
viewport.addEventListener('pointerup',finish);viewport.addEventListener('pointercancel',finish);viewport.addEventListener('lostpointercapture',finish);
$('plus').onclick=()=>changeZoom(1.2);$('minus').onclick=()=>changeZoom(1/1.2);$('fit').onclick=fit;viewport.addEventListener('wheel',e=>{e.preventDefault();changeZoom(Math.exp(-e.deltaY*.002))},{passive:false});
new ResizeObserver(()=>{if(active)syncView()}).observe(viewport);
window.addEventListener('beforeunload',e=>{if(dirty||saving){e.preventDefault();e.returnValue=''}});
window.addEventListener('online',()=>{if(active&&!closed){stopPolling();poll();save()}});
try{document.documentElement.dataset.theme=localStorage.getItem('inkforge-room-theme')||'light'}catch{}
$('theme').onclick=()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=next;try{localStorage.setItem('inkforge-room-theme',next)}catch{}};
function renderLayers(){
 const list=$('layerList');list.replaceChildren();
 const ids=Object.keys(roomNames).filter(id=>id!==ownId);
 if(!ids.length){list.textContent='No other drawing layers yet.';return}
 for(const id of ids){const row=document.createElement('div');row.className='layer-row';const label=document.createElement('span');label.textContent=roomNames[id];const toggle=document.createElement('button');toggle.textContent=hiddenLayers.has(id)?'Show':'Hide';toggle.onclick=()=>{if(hiddenLayers.has(id))hiddenLayers.delete(id);else hiddenLayers.add(id);render();renderLayers()};row.append(label,toggle);
 if(owner){const remove=document.createElement('button');remove.textContent='Remove';remove.onclick=async()=>{if(!confirm('Remove this layer from the public room?'))return;try{await call('remove',{owner,id});remote.delete(id);delete roomNames[id];render();renderLayers()}catch(e){status(e.message)}};row.append(remove)}
 list.append(row)}
}
$('otherLayers').onclick=()=>{showOthers=!showOthers;$('otherLayers').textContent=showOthers?'Hide other layers':'Show other layers';render()};
$('layerButton').onclick=()=>{$('publicLayerPanel').hidden=!$('publicLayerPanel').hidden};
async function refreshDirectory(){
 if(!profileInfo)return;
 $('publicStatus').textContent='Loading public rooms…';$('refreshPublic').disabled=true;
 try{const data=await call('directory');const list=$('publicList');list.replaceChildren();
 if(!data.rooms.length){const empty=document.createElement('p');empty.className='public-empty';empty.textContent='No public rooms yet. Create one to get started.';list.append(empty)}
 for(const publicRoom of data.rooms){const row=document.createElement('div');row.className='public-room-row';const info=document.createElement('div'),title=document.createElement('strong'),time=document.createElement('small');title.textContent=publicRoom.name;time.textContent=Math.max(1,Math.ceil((publicRoom.expires-Date.now())/60000))+' min remaining';info.append(title,time);const join=document.createElement('button');join.textContent='Join';join.onclick=async()=>{setBusy(true);$('publicStatus').textContent='Joining public room…';try{await enter(publicRoom.room)}catch(e){$('publicStatus').textContent=e.message}finally{setBusy(false)}};row.append(info,join);list.append(row)}$('publicStatus').textContent='';
 }catch(e){$('publicStatus').textContent=e.message}finally{$('refreshPublic').disabled=false}
}
async function showProfile(){
 profileInfo=await InkforgeProfile.init();
 if(!profileInfo)return;
 $('profileName').textContent=profileInfo.name;$('profileAvatar').textContent=profileInfo.name.slice(0,2).toUpperCase();$('profileNote').textContent='Device-local artist profile';$('makeProfile').hidden=true;$('publicButtons').hidden=false;refreshDirectory();
}
$('makeProfile').onclick=async()=>{try{$('makeProfile').disabled=true;await InkforgeProfile.create();await showProfile()}catch(e){$('publicStatus').textContent='Could not create profile on this device.'}finally{$('makeProfile').disabled=false}};
$('refreshPublic').onclick=refreshDirectory;
$('createPublic').onclick=async()=>{if(!profileInfo)return;if(!confirm('Publish a new room? Anyone with a profile can join. Your private drawings will not be shared.'))return;setBusy(true);$('publicStatus').textContent='Creating a public room…';try{const data=await call('create',{public:true});await enter(data.room,data.owner)}catch(e){$('publicStatus').textContent=e.message}finally{setBusy(false)}};
if(location.hostname.endsWith('.github.io')){document.getElementById('lobbyStatus').textContent='The multiplayer server has not been migrated. Use the existing shared-room service.';document.getElementById('create').disabled=true;document.getElementById('joinForm').querySelector('button').disabled=true;document.getElementById('makeProfile').disabled=true;const link=document.createElement('a');link.href='https://inkforge-beta.netlify.app/rooms.html'+location.hash;link.textContent='Open existing multiplayer';link.className='back';document.getElementById('lobbyStatus').after(link)}else showProfile();
if(!location.hostname.endsWith('.github.io')&&roomToken.test(location.hash.slice(1))){$('invite').value=location.hash.slice(1);$('joinForm').requestSubmit()}
