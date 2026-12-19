import test from "node:test";
import assert from "node:assert/strict";
import { resolveCountry } from "../src/countries.js";
import {
  isDepositItem,
  normalizeProductName,
  scoreProductMatch,
  tokenizeForMatch,
} from "../src/services/planner.js";

test("resolveCountry returns the Hungarian preset", () => {
  const ctx = resolveCountry("hu");
  assert.equal(ctx.country, "hu");
  assert.equal(ctx.isoCountryCode, "HU");
  assert.equal(ctx.language, "hu");
  assert.equal(ctx.locale, "hu_HU");
  assert.equal(ctx.zoneId, "Europe/Budapest");
  assert.equal(ctx.shopBaseUrl, "https://www.lidl.hu");
});

test("planner handles Hungarian receipt lines", () => {
  assert.equal(normalizeProductName("Tejföl 20% 450 g"), "tejfol 20");
  assert.deepEqual(tokenizeForMatch("Tojás 10 db"), ["tojas"]);
  assert.equal(normalizeProductName("Pick szalámi 10 dkg"), "pick szalami");
  assert.equal(isDepositItem("Visszaváltási díj"), true);
  assert.equal(isDepositItem("Betétdíj"), true);
  assert.equal(isDepositItem("Trappista sajt"), false);
  assert.ok(scoreProductMatch("Trappista sajt", "Pilos trappista sajt 500 g") > 0.4);
});
