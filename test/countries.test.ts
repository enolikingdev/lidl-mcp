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

test("parseHtmlReceiptLines handles Hungarian HTML receipts (forint amounts, qty sub-lines, discounts)", async () => {
  const { parseHtmlReceiptLines } = await import("../src/mappers.js");
  const html = `
<span class="purchase_list"><span id="purchase_list_line_0" class="article" data-unit-price="1250,00" data-tax-type="B" data-art-description="PÉLDA KALÁCS">P&Eacute;LDA KAL&Aacute;CS                  1&nbsp;250  B00</span>
<span id="purchase_list_line_1" class="article" data-art-quantity="2" data-unit-price="600,00" data-tax-type="C" data-art-description="TESZT KEKSZ 7X7">    2,000 db  *        600,00 Ft /db </span>
<span id="purchase_list_line_2" class="article" data-art-quantity="2" data-unit-price="600,00" data-tax-type="C" data-art-description="TESZT KEKSZ 7X7">TESZT KEKSZ 7X7               1&nbsp;200  C00</span>
<span id="purchase_list_line_3" class="article" data-art-quantity="0,5" data-unit-price="2000,00" data-tax-type="A" data-art-description="MINTA SAJT">    0,500 kg  *      2&nbsp;000,00 Ft /kg </span>
<span id="purchase_list_line_4" class="article" data-art-quantity="0,5" data-unit-price="2000,00" data-tax-type="A" data-art-description="MINTA SAJT">MINTA SAJT                    1&nbsp;000  A00</span>
<span id="purchase_list_line_5" class="article" data-unit-price="300,00" data-tax-type="C" data-art-description="PRÓBA ALMA(9)">PR&Oacute;BA ALMA(9)                   300  C00</span>
<span id="purchase_list_line_6" class="discount" data-promotion-id="x">LIDL PLUS KEDVEZM&Eacute;NY           -100 eC00</span>
<span id="purchase_list_line_7" class="article" data-art-quantity="1" data-unit-price="50,00" data-tax-type="E" data-art-description="Visszav.díj KF 1db">Visszav.d&iacute;j KF 1db               50 eE00</span>
<span id="purchase_list_line_8" class="article" data-art-quantity="-1,5" data-unit-price="3000,00" data-tax-type="C" data-art-description="MINTA SONKA">   -1,500 kg  *      3&nbsp;000,00 Ft /kg</span>
<span id="purchase_list_line_9" class="article" data-art-quantity="-1,5" data-unit-price="3000,00" data-tax-type="C" data-art-description="MINTA SONKA">MINTA SONKA                   -4&nbsp;500 sC00</span>
</span>
<span class="purchase_summary">
<span id="purchase_summary_1">R&Eacute;SZ&Ouml;SSZEG:                  -800 Ft </span>
</span>`;
  const parsed = parseHtmlReceiptLines(html);
  assert.deepEqual(parsed.lines, [
    { description: "PÉLDA KALÁCS", quantity: 1, unitPrice: 1250, price: 1250, taxGroup: "B" },
    { description: "TESZT KEKSZ 7X7", quantity: 2, unitPrice: 600, price: 1200, taxGroup: "C" },
    { description: "MINTA SAJT", quantity: 0.5, unitPrice: 2000, price: 1000, taxGroup: "A" },
    { description: "PRÓBA ALMA(9)", quantity: 1, unitPrice: 300, price: 300, taxGroup: "C", discount: 100 },
    { description: "Visszav.díj KF 1db", quantity: 1, unitPrice: 50, price: 50, taxGroup: "E" },
    { description: "MINTA SONKA", quantity: -1.5, unitPrice: 3000, price: -4500, taxGroup: "C" },
  ]);
  assert.equal(parsed.totalDiscount, 100);
});
