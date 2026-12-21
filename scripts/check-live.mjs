import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const origin='https://otdelki.net';
const api='https://maxremont-cabinet.studia182.workers.dev';
async function check(url,options={}){
  const res=await fetch(url,{signal:AbortSignal.timeout(30000),...options});
  assert.equal(res.status,200,url+' HTTP '+res.status);
  assert.equal(res.url,url,'Unexpected redirect from '+url);
  return res;
}
async function pages(){
  for(const path of ['/','/cabinet/']){
    const html=await (await check(origin+path)).text();
    assert(html.includes('href="'+origin+path+'"')&&html.includes('<title>Otdelki'),path+' wrong site');
  }
  const manifest=await (await check(origin+'/manifest.webmanifest')).json();
  assert.equal(new URL(manifest.start_url,origin).href,origin+'/cabinet/');
}
async function endpoint(path,options={}){
  const res=await check(api+path,{headers:{Origin:origin},...options});
  assert.equal(res.headers.get('access-control-allow-origin'),origin,path+' CORS');
  const data=await res.json();
  assert(path==='/account'?Array.isArray(data.closed):typeof data.rev==='number',path+' unexpected response');
}
const token=createHash('sha256').update('').digest('hex');
const jobs={pages:pages(),content:endpoint('/content'),calendar:endpoint('/account',{method:'POST',body:JSON.stringify({op:'availability',token})})};
for(const [i,result] of (await Promise.allSettled(Object.values(jobs))).entries()){
  const name=Object.keys(jobs)[i];
  if(result.status==='fulfilled')console.log(name,'OK');
  else {console.error(name,result.reason.message,result.reason.cause?.code||'');process.exitCode=1}
}
