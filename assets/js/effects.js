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