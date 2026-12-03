import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source=readFileSync(new URL("../market.js",import.meta.url),"utf8");
import { aggregateCandles, calculateEMA, calculateRSI } from "../market.js";

test("10-minute aggregation preserves OHLCV and aligns to UTC epoch buckets", () => {
  const rows = [
    {time:60,open:10,high:12,low:9,close:11,volume:2,quoteVolume:20},
    {time:120,open:11,high:15,low:10,close:14,volume:3,quoteVolume:40},
    {time:600,open:14,high:16,low:13,close:15,volume:1,quoteVolume:15}
  ];
  const result = aggregateCandles(rows,600);
  assert.equal(result.length,2);
  assert.deepEqual(result[0],{time:0,open:10,high:15,low:9,close:14,volume:5,quoteVolume:60});
  assert.equal(result[1].time,600);
  assert.equal(result[1].close,15);
});

test("aggregation sorts input and ignores malformed candles", () => {
  const result = aggregateCandles([
    {time:120,open:2,high:3,low:1,close:2.5,volume:1},
    {time:60,open:1,high:2,low:0.5,close:2,volume:2},
    {time:180,open:NaN,high:2,low:1,close:2,volume:1}
  ],600);
  assert.equal(result.length,1);
  assert.equal(result[0].open,1);
  assert.equal(result[0].close,2.5);
  assert.equal(result[0].volume,3);
});

test("EMA returns aligned values after the warm-up period", () => {
  const result=calculateEMA([1,2,3,4],3);
  assert.equal(result.length,2);
  assert.ok(Math.abs(result[0]-2.25)<1e-10);
  assert.ok(Math.abs(result[1]-3.125)<1e-10);
});

test("RSI returns null before enough observations and 100 for a monotonic rise", () => {
  assert.equal(calculateRSI([1,2],2),null);
  assert.equal(calculateRSI([1,2,3,4,5],2),100);
});

test("RSI handles flat and monotonic falling markets without false overbought readings", () => {
  assert.equal(calculateRSI([5,5,5,5,5],2),50);
  assert.equal(calculateRSI([5,4,3,2,1],2),0);
});

test("10-minute bars aggregate two 5-minute OHLCV candles on UTC boundaries", () => {
  const result=aggregateCandles([
    {time:600,open:100,high:106,low:98,close:104,volume:2,quoteVolume:208},
    {time:900,open:104,high:110,low:102,close:108,volume:3,quoteVolume:324}
  ],600);
  assert.equal(result.length,1);
  assert.deepEqual(result[0],{time:600,open:100,high:110,low:98,close:108,volume:5,quoteVolume:532});
});

test("market chart uses the Pixelva dark-violet visual system",()=>{
 assert.match(source,/color:"#120e1a"/);
 assert.match(source,/textColor:"#c4b5d7"/);
 assert.match(source,/color:"#2a2036"/);
 assert.match(source,/upColor:"#34d399"/);
 assert.match(source,/color:"#a78bfa"/);
 assert.doesNotMatch(source,/background:\{type:lib\.ColorType\.Solid,color:"#ffffff"\}/);
});

test("market sync control uses the React button component styles", () => {
  assert.match(source, /class="button primary" id="mkt-sync"/);
  assert.doesNotMatch(source, /class="btn btn-primary" id="mkt-sync"/);
});

test("React market terminal inherits the dark-violet application surface", async () => {
  const css = readFileSync(new URL("../market.css", import.meta.url), "utf8");
  assert.match(css, /\.app-shell \.market-terminal\{color:#f4f0fb\}/);
  assert.match(css, /\.app-shell \.market-chart-panel[^}]*background:#171320/);
});

test("Lightweight Charts is bundled as an application dependency, not fetched from a runtime CDN",()=>{
 assert.match(source,/import\("lightweight-charts"\)/);
 assert.doesNotMatch(source,/https:\/\/cdn\.jsdelivr\.net\/npm\/lightweight-charts|https:\/\/esm\.sh\/lightweight-charts/);
});

test("market terminal requests workspace-persisted candles and labels history separately from exchange live feed",()=>{
 assert.match(source,/options\.loadPersisted/);
 assert.match(source,/Supabase history \+ /);
 assert.match(source,/Supabase persisted · exchange unavailable/);
});
