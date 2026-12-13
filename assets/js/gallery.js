(()=>{'use strict';const $=id=>document.getElementById(id),d=$('galleryDialog'),v=$('photoViewport'),im=$('galleryPhoto'),fs=$('galleryScreen'),zi=$('zoomIn'),zo=$('zoomOut'),zr=$('zoomReset');let z=1,x=0,y=0,points=new Map(),pinch=0,startZ=1;function paint(){let bx=v.clientWidth*(z-1)/2,by=v.clientHeight*(z-1)/2;x=Math.max(-bx,Math.min(bx,x));y=Math.max(-by,Math.min(by,y));im.style.transform=`translate(${x}px,${y}px) scale(${z})`;zr.textContent=Math.round(z*100)+'%';zi.disabled=z>=4;zo.disabled=z<=1}function scale(n){z=Math.max(1,Math.min(4,n));paint()}function reset(){z=1;x=y=0;paint()}zi.onclick=()=>scale(z+.5);zo.onclick=()=>scale(z-.5);zr.onclick=reset;v.addEventListener('wheel',e=>{e.preventDefault();scale(z*(e.deltaY<0?1.15:1/1.15))},{passive:false});v.addEventListener('dblclick',()=>z>1?reset():scale(2));v.addEventListener('pointerdown',e=>{v.setPointerCapture(e.pointerId);points.set(e.pointerId,[e.clientX,e.clientY]);if(points.size===2){let [a,b]=points.values();pinch=Math.hypot(a[0]-b[0],a[1]-b[1]);startZ=z}});v.addEventListener('pointermove',e=>{let old=points.get(e.pointerId);if(!old)return;points.set(e.pointerId,[e.clientX,e.clientY]);if(points.size===2&&pinch>0){let [a,b]=points.values();scale(startZ*Math.hypot(a[0]-b[0],a[1]-b[1])/pinch)}else if(z>1){x+=e.clientX-old[0];y+=e.clientY-old[1];paint()}});for(let event of ['pointerup','pointercancel','lostpointercapture'])v.addEventListener(event,e=>{points.delete(e.pointerId);pinch=0});const strip=$('galleryThumbs'),root=document.documentElement;
let timer,hover=false;
function reveal(){
 if(!d.classList.contains('expanded'))return;
 d.classList.add('show-strip');clearTimeout(timer);
 const active=strip.querySelector('[aria-pressed=true]');
 if(active&&!hover)strip.scrollLeft=active.offsetLeft-(strip.clientWidth-active.offsetWidth)/2;
 timer=setTimeout(()=>{if(!hover)d.classList.remove('show-strip')},2400);
}
strip.addEventListener('pointerenter',e=>{hover=e.pointerType==='mouse';reveal()});
strip.addEventListener('pointerleave',()=>{hover=false;reveal()});
strip.addEventListener('focusin',reveal);
strip.addEventListener('touchmove',()=>{clearTimeout(timer)},{passive:true});strip.addEventListener('touchend',()=>{clearTimeout(timer);timer=setTimeout(()=>d.classList.remove('show-strip'),2500)});
d.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&e.clientY>innerHeight-115&&!hover)reveal()});
d.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse'&&!e.target.closest('#galleryThumbs'))reveal()});
let owns=false;
function screenState(on){
 reset();d.classList.toggle('expanded',on);root.classList.toggle('photo-expanded',on);
 fs.setAttribute('aria-pressed',String(on));hover=false;
 if(on){$('exitPhotoScreen').focus({preventScroll:true});reveal()}
 else{clearTimeout(timer);d.classList.remove('show-strip');if(d.open)fs.focus({preventScroll:true})}
}
const current=()=>document.fullscreenElement||document.webkitFullscreenElement;
async function exitScreen(){
 const leave=owns&&current()===root;owns=false;screenState(false);
 if(leave)try{await (document.exitFullscreen||document.webkitExitFullscreen).call(document)}catch{}
}
$('exitPhotoScreen').onclick=exitScreen;
d.addEventListener('cancel',e=>{if(d.classList.contains('expanded')){e.preventDefault();exitScreen()}});
fs.onclick=async()=>{
 if(d.classList.contains('expanded'))return exitScreen();
 screenState(true);
 const request=root.requestFullscreen||root.webkitRequestFullscreen;
 if(!current()&&request){
   owns=true;
   try{await request.call(root,{navigationUI:'hide'})}catch{owns=false}
 }
};
function changed(){if(owns&&!current()){owns=false;screenState(false)}}
for(const event of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(event,changed);
d.addEventListener('close',()=>{exitScreen();reset();points.clear()});
new MutationObserver(()=>{reset();reveal()}).observe(im,{attributes:true,attributeFilter:['src']});new ResizeObserver(paint).observe(v);reset()})();
