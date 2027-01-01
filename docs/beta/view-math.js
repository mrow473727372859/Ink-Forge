/* Pure coordinate transformations: camera rotation never changes artwork pixels. */
(function(root){
  function rotate(x,y,angle){
    const c=Math.cos(angle),s=Math.sin(angle);
    return {x:x*c-y*s,y:x*s+y*c};
  }
  function angleDelta(next,last){
    return Math.atan2(Math.sin(next-last),Math.cos(next-last));
  }
  function clampZoom(value){return Math.max(.05,Math.min(8,value))}
  function artworkPoint(screen,center,zoom,angle,width,height){
    const p=rotate((screen.x-center.x)/zoom,(screen.y-center.y)/zoom,-angle);
    return {x:p.x+width/2,y:p.y+height/2};
  }
  function anchoredCenter(screen,art,zoom,angle,width,height){
    const p=rotate((art.x-width/2)*zoom,(art.y-height/2)*zoom,angle);
    return {x:screen.x-p.x,y:screen.y-p.y};
  }
  function pair(a,b){
    const dx=b.x-a.x,dy=b.y-a.y;
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,dist:Math.max(1,Math.hypot(dx,dy)),angle:Math.atan2(dy,dx)};
  }
  const api={rotate,angleDelta,clampZoom,artworkPoint,anchoredCenter,pair};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.InkforgeViewMath=api;
})(typeof window!=='undefined'?window:globalThis);
