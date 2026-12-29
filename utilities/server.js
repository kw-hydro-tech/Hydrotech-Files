// Hydro-Tech Utilities server. No dependencies: Node 18+ only.
// Serves the designer and keeps API keys and outside data requests on the server side.
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const MAPS_KEY = process.env.GOOGLE_MAPS_KEY || "";
const ESRI_KEY = process.env.ESRI_API_KEY || "";
const REGRID_TOKEN = process.env.REGRID_TOKEN || "";
const APP_PASSWORD = process.env.APP_PASSWORD || "";
const NAIP_URL = (process.env.NAIP_URL || "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer").replace(/\/$/, "");
const OVERPASS_URL = process.env.OVERPASS_URL || "https://overpass-api.de/api/interpreter";
const REGRID_URL = process.env.REGRID_URL || "https://app.regrid.com/api/v2/parcels/point";
const PUBLIC = path.join(__dirname, "public");
const UA = "HydroTechUtilities/1.0";

// Small in-memory cache so repeat views of the same property don't refetch.
const cache = new Map();
function cacheGet(k) { const v = cache.get(k); if (!v) return null; if (Date.now() - v.t > 6 * 3600e3) { cache.delete(k); return null; } return v; }
function cachePut(k, v) { cache.set(k, Object.assign({ t: Date.now() }, v)); if (cache.size > 300) cache.delete(cache.keys().next().value); }

function send(res, code, body, type = "application/json", extra = {}) {
  res.writeHead(code, Object.assign({ "Content-Type": type, "Cache-Control": "no-store" }, extra));
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : NaN; };

function authorized(req) {
  if (!APP_PASSWORD) return true;
  const h = req.headers.authorization || "";
  if (!h.startsWith("Basic ")) return false;
  const pass = Buffer.from(h.slice(6), "base64").toString().split(":").slice(1).join(":");
  return pass === APP_PASSWORD;
}

async function upstream(url, opts = {}, ms = 25000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, Object.assign({ signal: ac.signal, headers: { "User-Agent": UA } }, opts));
    return r;
  } finally { clearTimeout(t); }
}

// --- Aerial imagery (USDA NAIP via USGS, public domain, has near-infrared) ---
// bbox in Web Mercator meters. bands=cir -> NIR,Red,Green ; bands=rgb -> natural color.
async function naip(q, res) {
  const b = ["xmin", "ymin", "xmax", "ymax"].map((k) => num(q.get(k)));
  const size = Math.min(1024, Math.max(64, num(q.get("size")) || 512));
  const bands = q.get("bands") === "rgb" ? "0,1,2" : "3,0,1";
  if (b.some(isNaN) || b[2] <= b[0] || b[3] <= b[1] || b[2] - b[0] > 3000) return send(res, 400, { error: "bad bbox" });
  const key = `naip:${b.map((v) => v.toFixed(1)).join(",")}:${size}:${bands}`;
  const hit = cacheGet(key);
  if (hit) return send(res, 200, hit.buf, "image/png", { "Cache-Control": "private, max-age=3600" });
  const u = new URL(NAIP_URL + "/exportImage");
  u.search = new URLSearchParams({
    bbox: b.join(","), bboxSR: "3857", imageSR: "3857", size: `${size},${size}`,
    format: "png", pixelType: "U8", bandIds: bands, interpolation: "RSP_BilinearInterpolation", f: "image",
  }).toString();
  // The free USGS server sometimes times out; try up to 3 times.
  let r, type = "";
  for (let i = 0; i < 3; i++) {
    try { r = await upstream(u, {}, 20000); type = r.headers.get("content-type") || ""; if (r.ok && type.startsWith("image/")) break; } catch (e) { r = null; }
    await new Promise((ok) => setTimeout(ok, 800 * (i + 1)));
  }
  if (!r || !r.ok || !type.startsWith("image/")) return send(res, 502, { error: "NAIP imagery unavailable", status: r ? r.status : 0 });
  const buf = Buffer.from(await r.arrayBuffer());
  cachePut(key, { buf });
  send(res, 200, buf, "image/png", { "Cache-Control": "private, max-age=3600" });
}

// --- Building outlines (OpenStreetMap via Overpass) ---
async function buildings(q, res) {
  const [s, w, n, e] = ["s", "w", "n", "e"].map((k) => num(q.get(k)));
  if ([s, w, n, e].some(isNaN) || n <= s || e <= w || n - s > 0.02 || e - w > 0.02) return send(res, 400, { error: "bad bbox" });
  const key = `bld:${[s, w, n, e].map((v) => v.toFixed(6)).join(",")}`;
  const hit = cacheGet(key);
  if (hit) return send(res, 200, hit.json);
  const query = `[out:json][timeout:20];(way["building"](${s},${w},${n},${e}););out geom;`;
  const r = await upstream(OVERPASS_URL, { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(query) });
  if (!r.ok) return send(res, 502, { error: "building data unavailable", status: r.status });
  const d = await r.json();
  const out = { source: "OpenStreetMap", buildings: (d.elements || []).filter((el) => el.geometry && el.geometry.length > 3).map((el) => el.geometry.map((g) => [g.lon, g.lat])) };
  cachePut(key, { json: out });
  send(res, 200, out);
}

// --- Property lines (Regrid, optional and paid) ---
function firstRing(g) {
  if (!g || typeof g !== "object") return null;
  if (g.type === "Polygon" && Array.isArray(g.coordinates)) return g.coordinates[0];
  if (g.type === "MultiPolygon" && Array.isArray(g.coordinates)) return g.coordinates.map((p) => p[0]).sort((a, b) => b.length - a.length)[0];
  for (const v of Object.values(g)) { const r = firstRing(v); if (r) return r; }
  return null;
}
async function parcel(q, res) {
  if (!REGRID_TOKEN) return send(res, 404, { error: "no parcel source configured" });
  const lat = num(q.get("lat")), lng = num(q.get("lng"));
  if (isNaN(lat) || isNaN(lng)) return send(res, 400, { error: "bad point" });
  const key = `par:${lat.toFixed(6)},${lng.toFixed(6)}`;
  const hit = cacheGet(key);
  if (hit) return send(res, 200, hit.json);
  const u = new URL(REGRID_URL);
  u.search = new URLSearchParams({ lat, lon: lng, token: REGRID_TOKEN, return_geometry: "true", limit: "1" }).toString();
  const r = await upstream(u);
  if (!r.ok) return send(res, 502, { error: "parcel lookup failed", status: r.status });
  const ring = firstRing(await r.json());
  if (!ring) return send(res, 404, { error: "no parcel found here" });
  const out = { source: "Regrid", ring };
  cachePut(key, { json: out });
  send(res, 200, out);
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".json": "application/json" };

http.createServer(async (req, res) => {
  try {
    if (!authorized(req)) return send(res, 401, "Sign in required", "text/plain", { "WWW-Authenticate": 'Basic realm="Hydro-Tech Utilities"' });
    const u = new URL(req.url, "http://x");
    const p = u.pathname;
    if (p === "/healthz") return send(res, 200, { ok: true });
    if (p === "/api/config") return send(res, 200, { mapsKey: MAPS_KEY, esriKey: ESRI_KEY, parcels: !!REGRID_TOKEN });
    if (p === "/api/naip") return await naip(u.searchParams, res);
    if (p === "/api/buildings") return await buildings(u.searchParams, res);
    if (p === "/api/parcel") return await parcel(u.searchParams, res);
    if (p.startsWith("/api/")) return send(res, 404, { error: "not found" });
    const f = path.normalize(path.join(PUBLIC, p === "/" ? "index.html" : p));
    if (!f.startsWith(PUBLIC) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, "Not found", "text/plain");
    send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || "application/octet-stream", { "Cache-Control": "no-cache" });
  } catch (e) {
    console.error(req.url, e.message);
    if (!res.headersSent) send(res, 502, { error: e.name === "AbortError" ? "upstream timed out" : "upstream error" });
  }
}).listen(PORT, () => console.log(`Hydro-Tech Utilities on :${PORT}`));
