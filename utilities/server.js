// Irrigation Hub server. No dependencies: Node 18+ only.
// Serves the designer and keeps API keys and outside data requests on the server side.
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const MAPS_KEY = process.env.GOOGLE_MAPS_KEY || "";
const ESRI_KEY = process.env.ESRI_API_KEY || "";
const REGRID_TOKEN = process.env.REGRID_TOKEN || "";
const APP_PASSWORD = process.env.APP_PASSWORD || "";
const NAIP_URL = (process.env.NAIP_URL || "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer").replace(/\/$/, "");
const OVERPASS_URL = process.env.OVERPASS_URL || "https://overpass-api.de/api/interpreter";
const REGRID_URL = process.env.REGRID_URL || "https://app.regrid.com/api/v2/parcels/point";
const PUBLIC = path.join(__dirname, "public");
const UA = "IrrigationHub/1.0";
// After the move to Irrigation Hub: set HUB_URL (e.g. https://backflow-submit-production.up.railway.app) and every page
// on this site sends people to Design in the hub. The API stays up so the hub can still copy the data across.
const HUB_URL = (process.env.HUB_URL || "").replace(/\/$/, "");

// Small in-memory cache so repeat views of the same property don't refetch.
const cache = new Map();
function cacheGet(k) { const v = cache.get(k); if (!v) return null; if (Date.now() - v.t > 6 * 3600e3) { cache.delete(k); return null; } return v; }
function cachePut(k, v) { cache.set(k, Object.assign({ t: Date.now() }, v)); if (cache.size > 300) cache.delete(cache.keys().next().value); }

function send(res, code, body, type = "application/json", extra = {}) {
  res.writeHead(code, Object.assign({ "Content-Type": type, "Cache-Control": "no-store" }, extra));
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : NaN; };

const store = require("./store");
const COOKIE = "iu_session";
function cookies(req) { const o = {}; (req.headers.cookie || "").split(";").forEach((c) => { const i = c.indexOf("="); if (i > 0) o[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim()); }); return o; }
function currentUser(req) { return store.userFromToken(cookies(req)[COOKIE]); }
function setSession(req, res, user) {
  const secure = (req.headers["x-forwarded-proto"] || "").includes("https") ? "; Secure" : "";
  const v = user ? store.makeToken(user) : "";
  res.setHeader("Set-Cookie", `${COOKIE}=${v}; Path=/; HttpOnly; SameSite=Lax${secure}; Max-Age=${user ? store.DAYS * 86400 : 0}`);
}
const OFFICE_COOKIE = "iu_office";
function currentOffice(req, user) { if (!user) return null; const id = cookies(req)[OFFICE_COOKIE]; const list = store.officesFor(user); return list.find((o) => o.id === id) || (list.length === 1 ? list[0] : null); }
function setOffice(req, res, id) {
  const secure = (req.headers["x-forwarded-proto"] || "").includes("https") ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${OFFICE_COOKIE}=${id || ""}; Path=/; HttpOnly; SameSite=Lax${secure}; Max-Age=${id ? store.DAYS * 86400 : 0}`);
}
const uaShort = (ua) => { const b = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser"; const o = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : ""; return o ? `${b} on ${o}` : b; };
const jobLabel = (m) => [m.customer, m.street, m.city].filter(Boolean).join(", ") + (m.market ? ` · ${(store.offices().find((o) => o.id === m.market) || { name: m.market }).name}` : "") + (m.total ? ` $${Number(m.total).toFixed(2)}` : "");
function clientIp(req) { return String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim(); }
function readBody(req, limit = 12e6) {
  return new Promise((ok, bad) => {
    let n = 0; const chunks = [];
    req.on("data", (c) => { n += c.length; if (n > limit) { bad(Object.assign(new Error("That job is too large to save."), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { try { ok(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch (e) { bad(Object.assign(new Error("Bad request."), { code: 400 })); } });
    req.on("error", bad);
  });
}
// Changes must come from this site as JSON (blocks cross-site form posts).
function sameSite(req) {
  if (!(req.headers["content-type"] || "").includes("application/json")) return false;
  const o = req.headers.origin; if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch (e) { return false; }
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
// --- Address search: Esri (server key) first, then the free US Census geocoder ---
async function geocode(q, req, res) {
  const text = String(q.get("q") || "").trim().slice(0, 200);
  if (text.length < 3) return send(res, 400, { error: "Enter an address." });
  const key = "geo:" + text.toLowerCase(), hit = cacheGet(key);
  if (hit) { const { t, ...o } = hit; return send(res, 200, o); }
  let esriErr = "";
  if (ESRI_KEY) {
    try {
      const u = new URL("https://geocode-api.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates");
      u.search = new URLSearchParams({ f: "json", SingleLine: text, maxLocations: "1", countryCode: "USA", outFields: "StAddr,City,RegionAbbr,Postal", token: ESRI_KEY, ...(q.get("magicKey") ? { magicKey: q.get("magicKey") } : {}) }).toString();
      // Send this site as the referrer so a key limited to this site still works.
      const r = await upstream(u, { headers: { "User-Agent": UA, Referer: `https://${req.headers.host}/` } }, 12000);
      const d = await r.json();
      if (d.error) esriErr = `Esri: ${d.error.message || "error"}${d.error.code ? " (" + d.error.code + ")" : ""}${(d.error.details || []).length ? " " + d.error.details.join(" ") : ""}`;
      const c = (d.candidates || [])[0];
      if (c && c.score >= 80) {
        const a = c.attributes || {};
        const out = { lat: c.location.y, lng: c.location.x, label: c.address, source: "esri", addr: { street: a.StAddr || "", city: a.City || "", state: a.RegionAbbr || "", zip: String(a.Postal || "").slice(0, 5) } };
        cachePut(key, out); return send(res, 200, out);
      }
    } catch (e) { esriErr = "Esri did not answer."; }
    if (esriErr) console.warn("geocode:", esriErr);
  }
  try {
    const u = new URL("https://geocoding.geo.census.gov/geocoder/locations/onelineaddress");
    u.search = new URLSearchParams({ address: text, benchmark: "Public_AR_Current", format: "json" }).toString();
    const r = await upstream(u, {}, 15000), d = await r.json();
    const m = ((d.result || {}).addressMatches || [])[0];
    if (m) {
      const c = m.addressComponents || {}, street = String(m.matchedAddress || "").split(",")[0];
      const title = (x) => String(x || "").toLowerCase().replace(/\b\w/g, (l) => l.toUpperCase()).replace(/\b(Nw|Ne|Sw|Se)\b/g, (d) => d.toUpperCase());
      const out = { lat: m.coordinates.y, lng: m.coordinates.x, label: m.matchedAddress, source: "census", addr: { street: title(street), city: title(c.city), state: c.state || "", zip: c.zip || "" } };
      cachePut(key, out); return send(res, 200, out);
    }
  } catch (e) { console.warn("geocode: census", e.message); }
  return send(res, 404, { error: "Address not found. Check the street number and ZIP, or enter coordinates like 39.0488, -77.4201.", esri: esriErr });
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

async function api(req, res, p, q, user) {
  const m = req.method;
  const write = m !== "GET" && m !== "HEAD";
  if (write && !sameSite(req)) return send(res, 403, { error: "Bad request origin." });
  const err = (code, msg) => send(res, code, { error: msg });
  const admin = user && user.role === "admin";
  const ip = clientIp(req), log = (kind, action, who, detail) => store.audit(kind, action, who, detail, ip);
  try {
    // --- sign-in (no session needed) ---
    if (p === "/api/setup" && m === "GET") return send(res, 200, { needsSetup: store.needsSetup(), codeRequired: true, codeConfigured: !!APP_PASSWORD });
    if (p === "/api/setup" && m === "POST") {
      if (!store.needsSetup()) return err(409, "Setup is already done. Sign in instead.");
      if (!APP_PASSWORD) return err(403, "Set APP_PASSWORD in Railway first; it is the setup code for the first admin.");
      const b = await readBody(req);
      if (b.code !== APP_PASSWORD) return err(403, "The setup code is not right.");
      store.createUser({ u: b.u, name: b.name, role: "admin", password: b.password }, null);
      const u = store.findUser(b.u); u.lastLogin = new Date().toISOString(); log("signin", "Setup", u, "Created the first admin account"); log("change", "User added", u, `${u.name} (${u.u}), admin, during first-time setup`); setSession(req, res, u); return send(res, 200, { user: store.pub(u) });
    }
    if (p === "/api/login" && m === "POST") {
      const b = await readBody(req, 1e4);
      let u; try { u = store.login(b.u, b.password, ip); } catch (e) { const f = store.findUser(b.u || ""); log("signin", /Too many/.test(e.message) ? "Locked out" : "Failed sign-in", f || String(b.u || "").slice(0, 60), f ? (f.disabled ? "Account is disabled" : "Wrong password") : "Unknown username"); throw e; }
      log("signin", "Signed in", u, req.headers["user-agent"] ? uaShort(req.headers["user-agent"]) : ""); setSession(req, res, u); return send(res, 200, { user: store.pub(u) });
    }
    if (p === "/api/recover" && m === "POST") {
      if (!APP_PASSWORD) return err(403, "There is no setup code. Set APP_PASSWORD in Railway first, then try again.");
      const b = await readBody(req, 1e4);
      const a = crypto.createHash("sha256").update(String(b.code || "")).digest(), c = crypto.createHash("sha256").update(APP_PASSWORD).digest();
      let u; try { u = store.recoverAdmin(b.u, b.password, crypto.timingSafeEqual(a, c), ip); } catch (e) { log("signin", "Failed password reset", String(b.u || "").slice(0, 60), e.message); throw e; }
      log("signin", "Password reset with setup code", u, ""); log("change", "Password reset", u, "Reset with the setup code on the sign-in page");
      setSession(req, res, u); return send(res, 200, { user: store.pub(u) });
    }
    if (p === "/api/logout" && m === "POST") { if (user) log("signin", "Signed out", user, ""); setSession(req, res, null); return send(res, 200, { ok: true }); }
    if (!user) return err(401, "Please sign in.");

    // --- signed in ---
    if (p === "/api/me") return send(res, 200, { user: store.pub(user), persistent: store.PERSISTENT, office: currentOffice(req, user), offices: store.officesFor(user) });
    if (p === "/api/offices") return send(res, 200, { offices: store.officesFor(user), current: currentOffice(req, user), last: user.lastOffice || null, user: store.pub(user) });
    if (p === "/api/office" && m === "POST") {
      const b = await readBody(req, 1e3); const o = store.officesFor(user).find((x) => x.id === b.id);
      if (!o) return err(403, "You don't have access to that office.");
      setOffice(req, res, o.id); store.setLastOffice(user, o.id); log("signin", "Chose office", user, o.name); return send(res, 200, { office: o });
    }
    if (p === "/api/config") return send(res, 200, { mapsKey: MAPS_KEY, esriKey: ESRI_KEY, parcels: !!REGRID_TOKEN });
    if (p === "/api/naip") return await naip(q, res);
    if (p === "/api/buildings") return await buildings(q, res);
    if (p === "/api/parcel") return await parcel(q, res);
    if (p === "/api/geocode") return await geocode(q, req, res);

    if (p === "/api/settings" && m === "GET") return send(res, 200, store.getSettings());
    if (p === "/api/settings" && m === "PUT") { if (!admin) return err(403, "Only admins can change settings."); const before = JSON.parse(JSON.stringify(store.getSettings().markets || {})), beforeC = JSON.parse(JSON.stringify(store.getSettings().costs || {})); const out = store.putSettings(await readBody(req, 2e5), user.u);
      const diff = []; for (const k of new Set([...Object.keys(before), ...Object.keys(out.markets)])) { const a = before[k] || {}, c = out.markets[k] || {}; const f = [...new Set([...Object.keys(a), ...Object.keys(c)])].filter((x) => (a[x] || "") !== (c[x] || "")); if (f.length) diff.push(`${(store.offices().find((o) => o.id === k) || { name: k }).name}: ${f.map((x) => `${x} "${a[x] || ""}" → "${c[x] || ""}"`).join(", ")}`); }
      if (diff.length) log("change", "Company settings", user, diff.join("; "));
      const cd = []; for (const k of new Set([...Object.keys(beforeC), ...Object.keys(out.costs || {})])) { const a = beforeC[k] || {}, c = (out.costs || {})[k] || {}; const f = [...new Set([...Object.keys(a), ...Object.keys(c)])].filter((x) => a[x] !== c[x]); if (f.length) cd.push(`${(store.offices().find((o) => o.id === k) || { name: k }).name}: ${f.map((x) => `${x} ${a[x] ?? "default"} → ${c[x] ?? "default"}`).join(", ")}`); }
      if (cd.length) log("change", "Material costs", user, cd.join("; ")); return send(res, 200, out); }

    if (p === "/api/users" && m === "GET") { if (!admin) return err(403, "Only admins can see users."); return send(res, 200, { users: store.users() }); }
    if (p === "/api/users" && m === "POST") { if (!admin) return err(403, "Only admins can add users."); const nu = store.createUser(await readBody(req, 1e4), user.u); log("change", "User added", user, `${nu.name} (${nu.u}), ${nu.role}${nu.offices.length ? ", offices: " + nu.offices.join(", ") : ", all offices"}`); return send(res, 200, { user: nu }); }
    const um = p.match(/^\/api\/users\/([^/]+)$/);
    if (um && m === "PATCH") { const b = await readBody(req, 1e4), target = decodeURIComponent(um[1]), out = store.updateUser(target, b, user), self = out.u === user.u;
      const what = []; if (b.password != null) what.push(self ? "changed their own password" : "reset the password"); if (b.role != null) what.push("role → " + out.role); if (b.disabled != null) what.push(out.disabled ? "disabled the account" : "enabled the account"); if (b.offices != null) what.push("offices → " + (out.offices.length ? out.offices.join(", ") : "all")); if (b.name != null) what.push("name → " + out.name);
      if (what.length) log("change", b.password != null && self ? "Password changed" : "User updated", user, `${out.name} (${out.u}): ${what.join(", ")}`); if (out.u === user.u) setSession(req, res, store.findUser(user.u)); return send(res, 200, { user: out }); }
    if (um && m === "DELETE") { if (!admin) return err(403, "Only admins can remove users."); const gone = store.findUser(decodeURIComponent(um[1])); store.deleteUser(decodeURIComponent(um[1]), user); log("change", "User removed", user, gone ? `${gone.name} (${gone.u})` : um[1]); return send(res, 200, { ok: true }); }

    // Everything Irrigation Hub needs to take over: settings, people (no passwords), the activity log and every saved job.
    if (p === "/api/export" && m === "GET") {
      if (!admin) return err(403, "Only admins can export the data.");
      const files = store.jobFiles();
      log("change", "Exported all data", user, `${files.length} saved job${files.length === 1 ? "" : "s"}, for Irrigation Hub`);
      let auditLines = []; try { auditLines = fs.readFileSync(store.AUDIT_FILE, "utf8").split("\n").filter(Boolean); } catch (e) {}
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      const head = { version: 1, exported: new Date().toISOString(), from: req.headers.host, settings: store.getSettings(), users: store.users(), audit: auditLines.map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean) };
      res.write(JSON.stringify(head).slice(0, -1) + ',"jobs":[');
      let n = 0;
      for (const f of files) {
        let body; try { body = fs.readFileSync(f); JSON.parse(body); } catch (e) { continue; } // skip a damaged file
        if (!res.write((n++ ? "," : "") + body)) await new Promise((ok) => res.once("drain", ok));
      }
      return res.end("]}");
    }
    if (p === "/api/audit" && m === "GET") { if (!admin) return err(403, "Only admins can see the activity log."); const k = q.get("kind"); return send(res, 200, store.readAudit(k === "signin" || k === "change" ? k : null, 5000)); }
    if (p === "/api/jobs" && m === "GET") return send(res, 200, { jobs: store.listJobs() });
    if (p === "/api/jobs" && m === "POST") { const b = await readBody(req); const meta = store.saveJob(null, b.job, user); log("change", "Job saved (new)", user, jobLabel(meta)); return send(res, 200, { meta }); }
    const jm = p.match(/^\/api\/jobs\/([a-z0-9]+)$/);
    if (jm && m === "GET") { const d = store.getJob(jm[1]); return d ? send(res, 200, d) : err(404, "That job was not found."); }
    if (jm && m === "PUT") {
      const b = await readBody(req);
      try { const meta = store.saveJob(jm[1], b.job, user, b.baseUpdated, b.force); log("change", b.force ? "Job overwritten" : "Job saved", user, jobLabel(meta) + (b.force ? " (overwrote a newer save)" : "")); return send(res, 200, { meta }); }
      catch (e) { if (e.code === 409) return send(res, 409, { error: "conflict", meta: e.meta }); throw e; }
    }
    if (jm && m === "DELETE") { const jmeta = store.listJobs().find((x) => x.id === jm[1]); store.deleteJob(jm[1], user); log("change", "Job deleted", user, jmeta ? jobLabel(jmeta) : jm[1]); return send(res, 200, { ok: true }); }
    return err(404, "not found");
  } catch (e) {
    if (e.name === "AbortError" || e.message === "fetch failed") return err(502, "upstream timed out");
    return err(e.code && e.code >= 400 && e.code < 500 ? e.code : 400, e.message);
  }
}

http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, "http://x");
    const p = u.pathname;
    res.setHeader("X-Frame-Options", "SAMEORIGIN"); res.setHeader("X-Content-Type-Options", "nosniff"); res.setHeader("Referrer-Policy", "same-origin");
    if (p === "/healthz") return send(res, 200, { ok: true, persistent: store.PERSISTENT });
    const user = currentUser(req);
    if (p.startsWith("/api/")) return await api(req, res, p, u.searchParams, user);
    if (HUB_URL) return send(res, 302, "", "text/plain", { Location: HUB_URL + "/design/" });
    if (p === "/login" || p === "/login.html") {
      if (user) return send(res, 302, "", "text/plain", { Location: "/office" });
      return send(res, 200, fs.readFileSync(path.join(PUBLIC, "login.html")), TYPES[".html"]);
    }
    if (!user) return send(res, 302, "", "text/plain", { Location: "/login" });
    if (p === "/office") return send(res, 200, fs.readFileSync(path.join(PUBLIC, "login.html")), TYPES[".html"]);
    if ((p === "/" || p === "/index.html") && !currentOffice(req, user)) return send(res, 302, "", "text/plain", { Location: "/office" });
    const f = path.normalize(path.join(PUBLIC, p === "/" ? "index.html" : p));
    if (!f.startsWith(PUBLIC) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, "Not found", "text/plain");
    send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || "application/octet-stream", { "Cache-Control": "no-cache" });
  } catch (e) {
    console.error(req.url, e.message);
    if (!res.headersSent) send(res, 502, { error: e.name === "AbortError" ? "upstream timed out" : "upstream error" });
  }
}).listen(PORT, () => console.log(`Irrigation Hub on :${PORT} · data ${store.PERSISTENT ? "on volume" : "NOT persistent (attach a Railway volume)"}`));
