const origin='https://valentinvolkov.github.io';
const send=(d,s=200)=>Response.json(d,{status:s,headers:{'Access-Control-Allow-Origin':origin,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
export default {async fetch(r,env){
 const p=new URL(r.url).pathname;
 if(p==='/health')return send({ok:true});
 if(r.method!=='POST'||!['/account','/me','/pull','/reply'].includes(p))return send({},404);
 if(p==='/me'||p==='/account'){
  if(r.headers.get('origin')!==origin||Number(r.headers.get('content-length')||9999999)>(p==='/account'?7100000:80))return send({},403);
 }else{
  if(Number(r.headers.get('content-length')||9999999)>7500000)return send({},413);
  const ts=r.headers.get('x-time'),nonce=r.headers.get('x-nonce'),sig=r.headers.get('x-signature');
  if(!/^\d{10}$/.test(ts)||Math.abs(Date.now()/1000-Number(ts))>90||!/^[a-f0-9]{32}$/.test(nonce)||!/^[a-f0-9]{128}$/.test(sig))return send({},403);
  const bytes=h=>Uint8Array.from(h.match(/../g),v=>parseInt(v,16));
  const key=await crypto.subtle.importKey('raw',bytes('040200468943d871aa4445b3e06863473f98821eba4735512e99a7554bb24d362f17909da7027d85013623be1d643ae7a7fddda49620d61b58b183eccc29f30e68'),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  const data=new TextEncoder().encode([p,ts,nonce,await r.clone().text()].join('\n'));
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,bytes(sig),data))return send({},403);
 }
 return env.LINK.get(env.LINK.idFromName('orders')).fetch(r);
}};
export class Link {
 constructor(){this.nonces=new Map();this.waiting=new Map();this.limits=new Map()}
 async fetch(r){
  const path=new URL(r.url).pathname;
  if(path!=='/me'&&path!=='/account'){
   const nonce=r.headers.get('x-nonce');
   for(const [k,v] of this.nonces)if(v<Date.now())this.nonces.delete(k);
   if(this.nonces.has(nonce))return send({},403);
   this.nonces.set(nonce,Date.now()+185000);
  }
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
  let args={};if(path==='/account'){try{args=await r.json()}catch{return send({},400)}if(!args||typeof args.token!=='string')return send({},400)}
  const token=path==='/account'?args.token:await r.text();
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
   const payload={...args,id,token};this.waiting.set(id,{finish,payload,sent:!!this.poll});
   this.poll?.(send(payload));
  });
 }
}
