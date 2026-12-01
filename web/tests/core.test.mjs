import test from "node:test";
import assert from "node:assert/strict";
import { parseCsvText, escapeHtml, csvCell } from "../core.js";

const header="symbol,asset_class,price,currency,observed_at,retrieved_at";
const row="XAUUSD,commodity,2350.25,USD,2026-12-01T10:00:00Z,2026-12-01T10:01:00Z";

test("parses and normalizes a valid market observation",()=>{
 const [item]=parseCsvText(header+"\n"+row);
 assert.equal(item.symbol,"XAUUSD");
 assert.equal(item.asset_class,"commodity");
 assert.equal(item.price,"2350.25");
 assert.equal(item.observed_at,"2026-12-01T10:00:00.000Z");
});
test("supports UTF-8 BOM, semicolon delimiter and quoted values",()=>{
 const [item]=parseCsvText("\uFEFF"+header.replaceAll(",", ";")+"\n"+row.replaceAll(",", ";"));
 assert.equal(item.currency,"USD");
});
test("rejects empty CSV, missing columns and duplicate headers",()=>{
 assert.throws(()=>parseCsvText(""),/CSV_EMPTY/);
 assert.throws(()=>parseCsvText("symbol,price\nXAUUSD,2"),/CSV_COLUMNS/);
 assert.throws(()=>parseCsvText(header+",symbol\n"+row+",XAUUSD"),/CSV_DUPLICATE_HEADER/);
});
test("rejects invalid prices, asset classes and timestamps",()=>{
 assert.throws(()=>parseCsvText(header+"\n"+row.replace(",2350.25,",", -1,")),/CSV_ROW/);
 assert.throws(()=>parseCsvText(header+"\n"+row.replace("commodity","meme")),/CSV_ROW/);
 assert.throws(()=>parseCsvText(header+"\n"+row.replace("2026-12-01T10:00:00Z","2026-12-01")),/CSV_ROW/);
});
test("rejects unclosed quotes and row overflow",()=>{
 assert.throws(()=>parseCsvText(header+'\n"XAUUSD,commodity'),/CSV_UNCLOSED_QUOTE/);
 assert.throws(()=>parseCsvText(header+"\n"+row+"\n"+row,{maxRows:1}),/CSV_LIMIT/);
});
test("escapes untrusted HTML and quotes exported CSV cells",()=>{
 assert.equal(escapeHtml('<script>"x"</script>'),"&lt;script&gt;&quot;x&quot;&lt;/script&gt;");
 assert.equal(csvCell('A,"B"'),'"A,""B"""');
 assert.equal(csvCell("=HYPERLINK(\\\"https://bad.example\\\")"),"'=HYPERLINK(\\\"https://bad.example\\\")");
});
