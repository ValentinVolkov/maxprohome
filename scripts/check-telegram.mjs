import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const html=fs.readFileSync('cabinet/index.html','utf8')
const route=html.slice(html.indexOf('async function route()'),html.indexOf("$('#new').onclick=start"))
const login=html.slice(html.indexOf('function login('),html.indexOf('function passwordPanel'))
const base={URLSearchParams,location:{hash:''},window:{Telegram:{WebApp:{initData:'fixture'}}},authStore:'mr-mini-v2',signedLaunch:null,sdkReady:Promise.resolve(),launching:false,root:{},setTimeout:()=>{},key:'',signIn:op=>op,mine:()=>'existing',login:()=>'missing'}
const run=extra=>vm.runInNewContext(route+';route()', {...base,...extra})
assert.equal(await run({}),'telegram')
assert.equal(await run({window:{}}),'missing')
assert.equal(await run({window:{},signedLaunch:'fixture'}),'telegram')
const sessionStorage={getItem:k=>({'mr-launch':'fixture','mr-bound':'session'})[k]}
assert.equal(await run({sessionStorage,key:'session'}),'existing')
assert.equal(await run({sessionStorage,key:'different'}),'telegram')
let events=[],button={isConnected:true},nodes={'#viaTG':button}
const ctx={...base,grantId:"fixture",tg:"https://t.me/example?start=",clearGrant(){},document:{hidden:false},sessionStorage:{getItem:()=>JSON.stringify({secret:'a'.repeat(64),until:Date.now()+150000})},crypto,btoa,TextEncoder,$:id=>nodes[id]??={},emailLogin(){},add:()=>({}),request:async(op,args)=>{events.push(args.action);return {session:'b'.repeat(64)}},remember:()=>events.push('remember'),mine:()=>events.push('mine')}
vm.runInNewContext(login+';login()',ctx)
for(let i=0;i<50&&!events.length;i++)await new Promise(r=>setTimeout(r,10))
assert.deepEqual(events,['poll','remember','mine'])
console.log('Telegram SDK, signed launch, session binding and resumed confirmation OK')
