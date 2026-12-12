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
