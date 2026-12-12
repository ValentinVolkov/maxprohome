import test from "node:test";
import assert from "node:assert/strict";
import { validate, padded, flag, digest, section, ApiError } from "../src/index.js";

test("price editor accepts valid content and converts decimal comma", () => {
  assert.deepEqual(validate("prices",["Полы","Укладка плитки","м²","2 500,50","да"]), ["Полы","Укладка плитки","м²","2500.5","Да"]);
});
test("reject unsafe or incorrect price", () => {
  assert.throws(() => validate("prices", ["X","Y","м²","Infinity","Да"]), ApiError);
  assert.throws(() => validate("prices", ["X","Y","м²","-2","Да"]), ApiError);
});
test("service title is mandatory", () => {
  assert.throws(()=>validate("services",["1","","описание","Нет"]), ApiError);
});
test("text system key cannot change", () => {
  assert.throws(()=>validate("texts",["contact_title","Hello"],["hero_title","Old"]), ApiError);
});
test("flag only allows expected visibility values", () => {
  assert.equal(flag("нет"), "Нет");
  assert.throws(()=>flag("maybe"), ApiError);
});
test("padded row and stable revision checksum", async () => {
  assert.deepEqual(padded([12],3),["12","",""]);
  assert.equal(await digest(["12",""]),await digest(["12",""]));
  assert.notEqual(await digest(["12",""]),await digest(["13",""]));
});
test("unknown section returns 404", () => {
  assert.throws(()=>section("secrets"),(e)=>e instanceof ApiError && e.status===404);
});

test("health endpoint reveals no secrets or credentials", async () => {
  const { default: worker } = await import("../src/index.js");
  const env = { SHEET_ID: "test", GOOGLE_OAUTH_CLIENT_ID: "test", EDITOR_EMAILS: "editor@example.com" };
  const response = await worker.fetch(new Request("https://worker.example/health"), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok", configured: false });
});
test("API refuses unauthenticated requests", async () => {
  const { default: worker } = await import("../src/index.js");
  const env = {
    SHEET_ID: "test", GOOGLE_OAUTH_CLIENT_ID: "test",
    EDITOR_EMAILS: "editor@example.com", GAS_WEB_APP_URL: "https://script.google.com/macros/s/test/exec", GAS_BRIDGE_SECRET: "test-secret"
  };
  const response = await worker.fetch(new Request("https://worker.example/api/prices"), env);
  assert.equal(response.status, 401);
});
test("CORS denies a disallowed browser origin", async () => {
  const { default: worker } = await import("../src/index.js");
  const response = await worker.fetch(new Request("https://worker.example/api/prices", {
    method: "OPTIONS", headers: { Origin: "https://evil.example" }
  }), {});
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});
test("CORS allows approved origin for preflight only", async () => {
  const { default: worker } = await import("../src/index.js");
  const response = await worker.fetch(new Request("https://worker.example/api/prices", {
    method: "OPTIONS", headers: { Origin: "https://valentinvolkov.github.io" }
  }), {});
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://valentinvolkov.github.io");
});

test("health reports configuration when Apps Script bridge is configured", async () => {
  const { default: worker } = await import("../src/index.js");
  const env = {
    SHEET_ID: "test", GOOGLE_OAUTH_CLIENT_ID: "test", EDITOR_EMAILS: "editor@example.com",
    GAS_WEB_APP_URL: "https://script.google.com/macros/s/test/exec",
    GAS_BRIDGE_SECRET: "a-valid-test-secret-not-in-production"
  };
  const response = await worker.fetch(new Request("https://worker.example/health"), env);
  assert.deepEqual(await response.json(), { status: "ok", configured: true });
});
