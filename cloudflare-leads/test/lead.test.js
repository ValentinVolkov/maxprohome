import test from "node:test";
import assert from "node:assert/strict";
import worker, {ready,validateFileBytes} from "../src/index.js";

const env = {EMAIL: {send: async () => ({messageId:"fake-id"})},
  LEAD_RECIPIENT:"recipient@example.invalid",LEAD_SENDER:"sender@example.invalid",
  TURNSTILE_SECRET:"demo"};
test("health never discloses addresses",async()=>{
  const r=await worker.fetch(new Request("https://worker.test/health"),env);
  assert.equal(r.status,200);
  assert.deepEqual(await r.json(),{status:"ok",configured:true});
  assert.ok(!JSON.stringify([...r.headers]).includes("recipient@example.invalid"));
});
test("no secrets = not configured",async()=>assert.equal(ready({EMAIL:env.EMAIL}),false));
test("foreign origins are denied",async()=>{
  const r=await worker.fetch(new Request("https://worker.test/api/lead",{
    method:"POST",headers:{origin:"https://evil.example","content-type":"multipart/form-data; boundary=broken"}
  }),env);
  assert.equal(r.status,403);
});
test("unconfigured lead never sends mail",async()=>{
  const r=await worker.fetch(new Request("https://worker.test/api/lead",{
    method:"POST",headers:{origin:"https://valentinvolkov.github.io","content-type":"multipart/form-data; boundary=broken"}
  }),{});
  assert.equal(r.status,503);
});
test("magic bytes checked",()=>{
  assert.equal(validateFileBytes("x.pdf",new Uint8Array([37,80,68,70,45,49,46,52])),true);
  assert.equal(validateFileBytes("x.pdf",new Uint8Array([0,1,2,3,4,5,6,7])),false);
  assert.equal(validateFileBytes("x.jpg",new Uint8Array([255,216,255,1,1,1,1,1])),true);
  assert.equal(validateFileBytes("x.exe",new Uint8Array([255,216,255,1,1,1,1,1])),false);
});
