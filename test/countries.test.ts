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

test("currency fallback follows the country when upstream omits it", async () => {
  const { mapReceipt, mapOfferProduct, mapShopSearchProduct } = await import("../src/mappers.js");
  assert.equal(resolveCountry("hu").currencyCode, "HUF");
  assert.equal(resolveCountry("nl").currencySymbol, "€");

  // Receipt detail payloads carry no currency field.
  assert.equal(mapReceipt({ id: "t1", totalAmount: 12345 }, "hu").currency, "Ft");
  assert.equal(mapReceipt({ id: "t1", totalAmount: 12.5 }, "de").currency, "€");
  // An explicit upstream currency still wins.
  assert.equal(mapReceipt({ id: "t1", currency: { symbol: "Ft" } }, "nl").currency, "Ft");

  assert.equal(
    mapOfferProduct({ id: "o1", mainPrice: { price: 399 } }, undefined, "hu").price?.currency,
    "Ft"
  );
  assert.equal(
    mapShopSearchProduct({ gridbox: { data: { erpNumber: "1", price: { price: 1999 } } } }, undefined, "hu")
      .price?.currency,
    "Ft"
  );
});
