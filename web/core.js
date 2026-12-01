export const ASSET_CLASSES = new Set(["fx","commodity","equity","crypto","index","other"]);
export const REQUIRED_CSV_COLUMNS = ["symbol","asset_class","price","currency","observed_at","retrieved_at"];

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[char]);
}

export function parseCsvText(input, { maxRows = 1000 } = {}) {
  if (typeof input !== "string" || !input.trim()) throw new Error("CSV_EMPTY");
  const source = input.replace(/^\uFEFF/, "");
  const firstLine = source.split(/\r?\n/, 1)[0] || "";
  const delimiter = ([";",",","\t"].map((d) => [d,(firstLine.split(d).length-1)]).sort((a,b)=>b[1]-a[1])[0][0]);
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i=0; i<source.length; i++) {
    const char=source[i];
    if (char === '"' && quoted && source[i+1] === '"') { cell += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === delimiter && !quoted) { row.push(cell); cell=""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && source[i+1] === "\n") i++;
      row.push(cell);
      if (row.some((v)=>v.trim())) rows.push(row);
      row=[]; cell="";
    } else cell += char;
  }
  if (quoted) throw new Error("CSV_UNCLOSED_QUOTE");
  if (cell.length || row.length) { row.push(cell); if(row.some((v)=>v.trim())) rows.push(row); }
  if (rows.length < 2) throw new Error("CSV_EMPTY");
  const headers=rows.shift().map((v)=>v.trim().toLowerCase());
  if (new Set(headers).size !== headers.length) throw new Error("CSV_DUPLICATE_HEADER");
  const missing=REQUIRED_CSV_COLUMNS.filter((h)=>!headers.includes(h));
  if (missing.length) throw new Error("CSV_COLUMNS:"+missing.join(", "));
  if (rows.length > maxRows) throw new Error("CSV_LIMIT");
  return rows.map((cols,index)=>{
    const record={}; headers.forEach((h,i)=>record[h]=(cols[i]??"").trim());
    const iso=(value)=>{
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
      const parsed=new Date(value);
      return Number.isNaN(parsed.getTime())?null:parsed.toISOString();
    };
    const observed=iso(record.observed_at), retrieved=iso(record.retrieved_at);
    const price=record.price;
    if (!record.symbol || record.symbol.length>40 ||
        !ASSET_CLASSES.has(record.asset_class.toLowerCase()) ||
        !record.currency || record.currency.length<3 || record.currency.length>8 ||
        !/^(?:\d+)(?:\.\d+)?$/.test(price) ||
        price.split(".")[0].length>18 || (price.split(".")[1]||"").length>10 ||
        !Number.isFinite(Number(price)) || !observed || !retrieved) {
      throw new Error("CSV_ROW:"+(index+2));
    }
    return {
      symbol:record.symbol.toUpperCase(),
      asset_class:record.asset_class.toLowerCase(),
      price,
      currency:record.currency.toUpperCase(),
      observed_at:observed,
      retrieved_at:retrieved,
      source_uri:record.source_uri||null,
      license:record.license||null,
      checksum:record.checksum||null,
      metadata:{}
    };
  });
}

export function csvCell(value) {
  const raw=String(value??"");
  const text=/^[=+@\-\\t\\r]/.test(raw) ? "'"+raw : raw;
  return /[",\\r\\n]/.test(text) ? '"'+text.replace(/"/g,'""')+'"' : text;
}
