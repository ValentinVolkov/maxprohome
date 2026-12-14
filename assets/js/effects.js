(()=>{'use strict';const c=document.querySelector('#fx'),b=document.querySelector('#fxToggle'),ctx=c.getContext('2d'),reduced=matchMedia('(prefers-reduced-motion: reduce)');if(!ctx)return;let on=false,w=0,h=0,raf=0,mx=.5,my=.5,last=0;function resize(){w=innerWidth;h=innerHeight;const d=Math.min(devicePixelRatio||1,1.5);c.width=w*d;c.height=h*d;ctx.setTransform(d,0,0,d,0,0)}function line(a,z,color='#66cfff35',width=1){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...z);ctx.stroke()}function label(s,x,y,col='#83cce288'){ctx.fillStyle=col;ctx.font='10px monospace';ctx.fillText(s,x,y)}function model(ox,oy,S,u,phase){const angle=.55+Math.sin(u*.12+phase)*.24;function p(x,y,z){return[ox+(x*Math.cos(angle)-y*Math.sin(angle))*S,oy+(x*Math.sin(angle)+y*Math.cos(angle))*S*.43-z*S*.83]}function e(a,b,col){line(p(...a),p(...b),col)}for(let z=0;z<=4;z++){for(let i=0;i<=4;i++){e([i,0,z],[i,3,z],'#70d9ff38');e([0,i*.75,z],[4,i*.75,z],'#70d9ff38')}}for(let x=0;x<=4;x++)for(let y=0;y<=3;y++)e([x,y,0],[x,y,4],'#70d9ff48');for(let z=0;z<4;z++){e([0,0,z],[1,0,z+1],'#9fb5ff75');e([4,3,z],[3,3,z+1],'#9fb5ff75')}let level=(u*.48+phase)%4;for(let i=0;i<=4;i++){e([i,0,level],[i,3,level],'#72faffb0');e([0,i*.75,level],[4,i*.75,level],'#72faffb0')}const a=p(0,0,0),d=p(4,0,0);line([a[0],a[1]+24],[d[0],d[1]+24],'#9beaff77');label('AXIS A / 01',a[0],a[1]+39);label('BIM / STRUCTURE',ox-S,oy-S*3.6)}function plan(x,y,S,u){ctx.save();ctx.translate(x,y);ctx.strokeStyle='#7edfff66';ctx.lineWidth=1;ctx.strokeRect(0,0,S*4,S*3);ctx.strokeRect(5,5,S*4-10,S*3-10);line([S*2,0],[S*2,S*3],'#7edfff66');line([0,S*1.5],[S*2,S*1.5],'#7edfff66');ctx.setLineDash([4,5]);line([-15,S*3+15],[S*4+15,S*3+15],'#7edfff66');line([S*4+15,-10],[S*4+15,S*3+10],'#7edfff66');ctx.setLineDash([]);ctx.strokeStyle='#8defff66';ctx.beginPath();ctx.arc(S*2,S*1.5,S*.6,0,Math.PI/2);ctx.stroke();label('PLAN / LEVEL 01',0,-12);label('SECTION A—A',0,S*3+30);const xx=(u*19)%(S*4);line([xx,0],[xx,S*3],'#7dfaff99');ctx.restore()}function draw(t){if(!on)return;raf=requestAnimationFrame(draw);if(t-last<32)return;last=t;const u=t/1000;ctx.clearRect(0,0,w,h);const step=w<650?28:40;for(let x=0;x<w;x+=step)line([x,0],[x,h],x%(step*5)===0?'#64baff22':'#64baff0d');for(let y=0;y<h;y+=step)line([0,y],[w,y],y%(step*5)===0?'#64baff22':'#64baff0d');const S=Math.min(w/8,h/6,110);model(w*.73+(mx-.5)*35,h*.75+(my-.5)*25,S,u,0);plan(w*.035,h*.13,Math.min(w/13,58),u);if(w>800)model(w*.12,h*.96,S*.55,u,2);const sy=(u*38)%h;const g=ctx.createLinearGradient(0,sy-55,0,sy);g.addColorStop(0,'transparent');g.addColorStop(1,'#58dfff18');ctx.fillStyle=g;ctx.fillRect(0,sy-55,w,55);line([0,sy],[w,sy],'#7aeaff60');for(let i=0;i<36;i++){const x=(i*173.7+u*(8+i%4))%w,y=(i*97.3-u*12%h+h)%h;ctx.fillStyle=`rgba(123,221,255,${.15+.35*(.5+.5*Math.sin(u+i))})`;ctx.fillRect(x,y,2,2)}label('MR / CAD VIEWPORT',20,h-22);label('GRID / '+String(Math.round(mx*w)).padStart(4,'0')+' : '+String(Math.round(my*h)).padStart(4,'0'),20,h-8)}function startEffects(){
 on=true
 document.body.classList.add('fx-on')
 cancelAnimationFrame(raf)
 resize()
 if(!reduced.matches)raf=requestAnimationFrame(draw)
}
function paint(active){
 document.body.classList.toggle('brush-on',active)
 b.setAttribute('aria-pressed',String(active))
 b.title=active?'Выключить кисть':'Включить кисть'
 document.querySelector('#fxLabel').textContent=b.title
}
b.onclick=()=>paint(!document.body.classList.contains('brush-on'))
addEventListener('resize',resize)
addEventListener('pointermove',e=>{mx=e.clientX/innerWidth;my=e.clientY/innerHeight},{passive:true})
reduced.addEventListener('change',startEffects)
startEffects()
paint(false)
})();

;(()=>{const n=document.getElementById('nav'),b=document.getElementById('menuToggle');
let last=scrollY,y=0;
function close(){if(n?.classList.contains('open')){n.classList.remove('open');b.setAttribute('aria-expanded','false');b.setAttribute('aria-label','Открыть меню')}}
window.addEventListener('scroll',()=>{if(scrollY>last)close();last=scrollY},{passive:true});
document.addEventListener('wheel',e=>{if(e.deltaY>0)close()},{passive:true});
document.addEventListener('touchstart',e=>{y=e.touches[0].clientY},{passive:true});
document.addEventListener('touchmove',e=>{if(y-e.touches[0].clientY>10)close()},{passive:true});
})();
;(()=>{
 const b=document.getElementById('fxToggle'),toggle=b.onclick;
 let drag=null,fly=null,raf=0,skip=false,drops=[],last=0,canvas,ctx;
 b.style.touchAction='none'
 b.onclick=e=>{if(skip&&e.detail){skip=false;return}toggle(e)}
 function splash(x,y,vx,vy,n){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
  for(let i=0;i<n;i++)drops.push({x,y,vx:vx*.3+Math.random()*180-90,vy:vy*.22-120*Math.random(),r:2+Math.random()*5,t:1})
  drops=drops.slice(-180)
 }
 function move(p){b.style.transform='translate3d('+p.x+'px,'+p.y+'px,0) rotate('+p.r+'deg)'}
 function dock(){fly=drag=null;b.style.transform='';b.style.zIndex='';b.style.position='';b.style.left='';b.style.top='';b.style.right='';b.style.bottom='';b.parentElement.style.minHeight=''}
 function tick(t){
  const dt=Math.min(.032,(t-last)/1000||.016);last=t
  if(fly){
   let p=fly;p.vy+=1550*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.r+=p.vx*dt*.5
   const w=innerWidth-56,h=innerHeight-56
   if(p.x<0||p.x>w){p.x=Math.max(0,Math.min(w,p.x));p.vx*=-.66}
   if(p.y<0){p.y=0;p.vy=Math.abs(p.vy)*.6}
   if(p.y>=h){p.y=h;p.vy*=-.52;p.vx*=.8;if(Math.abs(p.vy)>60)splash(p.x+28,h+35,p.vx,-550,16)}
   if(Math.abs(p.vy)>70)splash(p.x+24,p.y+18,p.vx,p.vy,2)
   move(p);if(t-p.start>2200||p.y>=h-1&&Math.abs(p.vy)<30)dock()
  }
  ctx.clearRect(0,0,canvas.width,canvas.height)
  for(const d of drops){
   d.vy+=1100*dt;d.x+=d.vx*dt;d.y=Math.min(innerHeight-4,d.y+d.vy*dt);d.t-=dt
   ctx.globalAlpha=Math.max(0,d.t);ctx.fillStyle=d.r>5?'#41cfff':'#74ffe5'
   ctx.beginPath();ctx.ellipse(d.x,d.y,d.r,d.y>=innerHeight-4?2:d.r*1.6,0,0,Math.PI*2);ctx.fill()
  }
  drops=drops.filter(d=>d.t>0)
  if(drag||fly||drops.length)raf=requestAnimationFrame(tick)
  else{canvas.remove();raf=0}
 }
 b.addEventListener('pointerdown',e=>{
  if(e.button||!e.isPrimary||drag)return
  const box=b.getBoundingClientRect();fly=null;skip=false
  drag={id:e.pointerId,x:box.left,y:box.top,ox:e.clientX,oy:e.clientY,vx:0,vy:0,r:0,time:e.timeStamp}
  b.setPointerCapture(e.pointerId)
 })
 b.addEventListener('pointermove',e=>{
  const p=drag;if(!p||e.pointerId!==p.id)return
  if(!skip&&Math.hypot(e.clientX-p.ox,e.clientY-p.oy)<6)return
  if(!skip){
   skip=true;b.parentElement.style.minHeight=b.parentElement.offsetHeight+'px'
   Object.assign(b.style,{position:'fixed',top:'0',left:'0',bottom:'auto',right:'auto',zIndex:'9999'})
   if(!raf){canvas=document.createElement('canvas');canvas.style='position:fixed;inset:0;pointer-events:none;z-index:9998';canvas.width=innerWidth;canvas.height=innerHeight;document.body.append(canvas);ctx=canvas.getContext('2d');raf=requestAnimationFrame(tick)}
  }
  const dt=Math.max(.009,(e.timeStamp-p.time)/1000),x=e.clientX-28,y=e.clientY-28
  p.vx=Math.max(-1700,Math.min(1700,(x-p.x)/dt));p.vy=Math.max(-1700,Math.min(1700,(y-p.y)/dt))
  p.x=x;p.y=y;p.time=e.timeStamp;p.r=p.vx*.04;move(p);splash(x+20,y+18,p.vx,p.vy,3)
 })
 b.addEventListener('pointerup',e=>{if(!drag)return;if(skip){fly=drag;fly.start=performance.now();if(e.timeStamp-drag.time>100)fly.vx=fly.vy=0}else dock();drag=null})
 b.addEventListener('pointercancel',dock);addEventListener('resize',dock)
})();