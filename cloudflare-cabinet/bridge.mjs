const origin='https://valentinvolkov.github.io';
const send=(d,s=200)=>Response.json(d,{status:s,headers:{'Access-Control-Allow-Origin':origin,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
export default {async fetch(r,env){
 const p=new URL(r.url).pathname;
 if(p==='/health')return send({ok:true});
 if(r.method!=='POST'||!['/me','/pull','/reply'].includes(p))return send({},404);
 if(p==='/me'){
  if(r.headers.get('origin')!==origin||Number(r.headers.get('content-length')||999)>80)return send({},403);
 }else{
  const sum=await crypto.subtle.digest('SHA-256',new TextEncoder().encode((r.headers.get('x-relay')||'')+'\n'));
  if([...new Uint8Array(sum)].map(x=>x.toString(16).padStart(2,'0')).join('')!=='029afab372354134d3cd7fb593463bf6df977d5c78e3d17960b6094a2ff5bd43')return send({},403);
 }
 return env.LINK.get(env.LINK.idFromName('orders')).fetch(r);
}};
export class Link {
 constructor(){this.waiting=new Map();this.limits=new Map()}
 async fetch(r){
  const path=new URL(r.url).pathname;
  if(path==='/reply'){
   const {id,data}=await r.json();this.waiting.get(id)?.finish(send(data||{},data?200:401));return send({});
  }
  if(path==='/pull'){
   const task=[...this.waiting.values()].find(x=>!x.sent);
   if(task){task.sent=true;return send(task.payload)}
   this.poll?.(send({}));
   return new Promise(resolve=>{let timer=setTimeout(()=>end(send({})),20000);
    const end=response=>{clearTimeout(timer);this.poll=null;resolve(response)};this.poll=end});
  }
  const token=await r.text();
  if(!/^[a-f0-9]{64}$/.test(token))return send({},401);
  const ip=r.headers.get('cf-connecting-ip'),now=Date.now();
  for(const [k,v] of this.limits)if(v.until<now)this.limits.delete(k);
  let v=this.limits.get(ip)||{until:now+60000,count:0};
  if(++v.count>25||this.waiting.size>=25||this.limits.size>2000)return send({},429);
  this.limits.set(ip,v);
  const id=crypto.randomUUID();
  return new Promise(resolve=>{
   let timer=setTimeout(()=>finish(send({},503)),9500);
   const finish=response=>{clearTimeout(timer);this.waiting.delete(id);resolve(response)};
   const payload={id,token};this.waiting.set(id,{finish,payload,sent:!!this.poll});
   this.poll?.(send(payload));
  });
 }
}
