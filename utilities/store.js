// Users, sign-in sessions, shared settings and saved jobs, stored as JSON files.
// On Railway, attach a volume so these survive redeploys (Railway sets RAILWAY_VOLUME_MOUNT_PATH).
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DATA = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, "data");
const PERSISTENT = !!(process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH);
const JOBS = path.join(DATA, "jobs");
fs.mkdirSync(JOBS, { recursive: true });

function readJson(f, def) { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8")); } catch (e) { return def; } }
function writeJson(f, v) { const p = path.join(DATA, f), t = p + ".tmp" + process.pid; fs.writeFileSync(t, JSON.stringify(v)); fs.renameSync(t, p); }

// Secret used to sign session cookies; created once and kept in the data folder.
let SECRET = process.env.SESSION_SECRET || "";
if (!SECRET) { try { SECRET = fs.readFileSync(path.join(DATA, "secret.key"), "utf8").trim(); } catch (e) { SECRET = crypto.randomBytes(32).toString("hex"); fs.writeFileSync(path.join(DATA, "secret.key"), SECRET, { mode: 0o600 }); } }

/* ---------- offices ---------- */
// Each office will get its own pricebook and packages. Names can be changed in Settings (company name).
const OFFICES = [
  { id: "htic", name: "Hydro-Tech Irrigation" },
  { id: "quality", name: "Quality Irrigation" },
  { id: "pro", name: "Pro Outdoor" },
  { id: "eco", name: "Ecosystems Total Outdoor Solutions" },
];
const OFFICE_IDS = OFFICES.map((o) => o.id);
function offices() { const m = (settings && settings.markets) || {}; return OFFICES.map((o) => ({ id: o.id, name: (m[o.id] && m[o.id].name) || o.name })); }
function officesFor(user) { const allow = user && Array.isArray(user.offices) && user.offices.length ? user.offices : OFFICE_IDS; return offices().filter((o) => allow.includes(o.id)); }
const cleanOffices = (a) => (Array.isArray(a) ? [...new Set(a.filter((x) => OFFICE_IDS.includes(x)))] : []);

/* ---------- users ---------- */
let users = readJson("users.json", { users: [] }).users;
const saveUsers = () => writeJson("users.json", { users });
const USER_RE = /^[a-z0-9._@-]{2,60}$/;
const normU = (u) => String(u || "").trim().toLowerCase();
function hashPw(pw, salt = crypto.randomBytes(16).toString("hex")) {
  return { salt, hash: crypto.scryptSync(String(pw), salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex") };
}
function checkPw(user, pw) {
  const h = Buffer.from(hashPw(pw, user.salt).hash, "hex"), want = Buffer.from(user.hash, "hex");
  return h.length === want.length && crypto.timingSafeEqual(h, want);
}
const pub = (u) => ({ u: u.u, name: u.name, role: u.role, disabled: !!u.disabled, created: u.created, lastLogin: u.lastLogin || null, offices: u.offices || [], lastOffice: u.lastOffice || null });
const findUser = (u) => users.find((x) => x.u === normU(u));
function validPw(pw) { return typeof pw === "string" && pw.length >= 8; }

function createUser({ u, name, role, password, offices: offs }, by) {
  u = normU(u);
  if (!USER_RE.test(u)) throw new Error("Usernames are 2–60 characters: letters, numbers, dots, dashes, @ or underscores.");
  if (findUser(u)) throw new Error("That username is already taken.");
  if (!validPw(password)) throw new Error("Passwords need at least 8 characters.");
  const user = Object.assign({ u, name: String(name || u).trim().slice(0, 80), role: role === "admin" ? "admin" : "user", offices: cleanOffices(offs), ver: 1, created: new Date().toISOString(), createdBy: by || null }, hashPw(password));
  users.push(user); saveUsers(); return pub(user);
}
function updateUser(u, patch, actor) {
  const user = findUser(u); if (!user) throw new Error("No such user.");
  const self = actor.u === user.u, admin = actor.role === "admin";
  if (!admin && !self) throw new Error("Not allowed.");
  if (patch.name != null) user.name = String(patch.name).trim().slice(0, 80) || user.u;
  if (patch.password != null) {
    if (!admin || self) { if (!patch.current || !checkPw(user, patch.current)) throw new Error("Your current password is not right."); }
    if (!validPw(patch.password)) throw new Error("Passwords need at least 8 characters.");
    Object.assign(user, hashPw(patch.password)); user.ver = (user.ver || 1) + 1;
  }
  if (admin && !self) {
    if (patch.role) user.role = patch.role === "admin" ? "admin" : "user";
    if (patch.disabled != null) { user.disabled = !!patch.disabled; user.ver = (user.ver || 1) + 1; }
    if (patch.offices != null) user.offices = cleanOffices(patch.offices);
  }
  if (!users.some((x) => x.role === "admin" && !x.disabled)) throw new Error("There must be at least one active admin.");
  saveUsers(); return pub(user);
}
function deleteUser(u, actor) {
  const user = findUser(u); if (!user) throw new Error("No such user.");
  if (user.u === actor.u) throw new Error("You can't remove your own account.");
  if (user.role === "admin" && users.filter((x) => x.role === "admin" && !x.disabled).length <= 1) throw new Error("There must be at least one active admin.");
  users = users.filter((x) => x !== user); saveUsers();
}

/* ---------- sessions (signed cookie) ---------- */
const DAYS = 30;
const b64 = (s) => Buffer.from(s).toString("base64url");
const sign = (s) => crypto.createHmac("sha256", SECRET).update(s).digest("base64url");
function makeToken(user) { const body = b64(JSON.stringify({ u: user.u, v: user.ver || 1, exp: Date.now() + DAYS * 864e5 })); return body + "." + sign(body); }
function userFromToken(tok) {
  if (!tok || tok.indexOf(".") < 0) return null;
  const [body, sig] = tok.split(".");
  const want = sign(body);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  let d; try { d = JSON.parse(Buffer.from(body, "base64url").toString()); } catch (e) { return null; }
  if (!d.exp || d.exp < Date.now()) return null;
  const user = findUser(d.u);
  if (!user || user.disabled || (user.ver || 1) !== d.v) return null;
  return user;
}
// Slow down password guessing: 8 misses per username+address in 15 minutes locks it for the rest of the window.
const misses = new Map();
function loginAllowed(key) { const m = misses.get(key); if (!m || Date.now() - m.t > 15 * 6e4) return true; return m.n < 8; }
function loginMiss(key) { const m = misses.get(key); if (!m || Date.now() - m.t > 15 * 6e4) misses.set(key, { n: 1, t: Date.now() }); else m.n++; }
function login(u, pw, ip) {
  const key = normU(u) + "|" + ip;
  if (!loginAllowed(key)) throw new Error("Too many attempts. Try again in 15 minutes.");
  const user = findUser(u);
  if (!user || user.disabled || !checkPw(user, pw)) { loginMiss(key); throw new Error("Wrong username or password."); }
  misses.delete(key); user.lastLogin = new Date().toISOString(); saveUsers();
  return user;
}

// Admin password recovery with the setup code (APP_PASSWORD). Only works for admin accounts.
function recoverAdmin(u, password, codeOk, ip) {
  const key = "recover|" + ip;
  if (!loginAllowed(key)) throw new Error("Too many attempts. Try again in 15 minutes.");
  const user = findUser(u);
  if (!codeOk || !user || user.role !== "admin") { loginMiss(key); throw new Error("The setup code or admin username is not right."); }
  if (!validPw(password)) throw new Error("Passwords need at least 8 characters.");
  Object.assign(user, hashPw(password)); user.ver = (user.ver || 1) + 1; user.disabled = false;
  misses.delete(key); user.lastLogin = new Date().toISOString(); saveUsers();
  return user;
}

/* ---------- activity log (audit.jsonl, one event per line) ---------- */
// kind "signin": sign-ins, failed attempts, sign-outs, password recovery, office choice.
// kind "change": users, company settings and saved jobs. Keeps the newest 20,000 events.
const AUDIT = path.join(DATA, "audit.jsonl"), AUDIT_MAX = 20000;
let auditN = 0; try { auditN = fs.readFileSync(AUDIT, "utf8").split("\n").filter(Boolean).length; } catch (e) {}
function audit(kind, action, actor, detail, ip) {
  const ev = { t: new Date().toISOString(), kind, action, u: actor ? (actor.u || String(actor)) : "", name: actor && actor.name ? actor.name : "", detail: String(detail || "").slice(0, 500), ip: ip || "" };
  try {
    fs.appendFileSync(AUDIT, JSON.stringify(ev) + "\n"); auditN++;
    if (auditN > AUDIT_MAX * 1.2) { const keep = fs.readFileSync(AUDIT, "utf8").split("\n").filter(Boolean).slice(-AUDIT_MAX); fs.writeFileSync(AUDIT, keep.join("\n") + "\n"); auditN = keep.length; }
  } catch (e) { console.error("audit log write failed:", e.message); }
}
function readAudit(kind, limit = 2000) {
  let lines = []; try { lines = fs.readFileSync(AUDIT, "utf8").split("\n").filter(Boolean); } catch (e) {}
  const out = [];
  for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) { try { const ev = JSON.parse(lines[i]); if (!kind || ev.kind === kind) out.push(ev); } catch (e) {} }
  return { events: out, total: lines.length };
}

/* ---------- shared settings ---------- */
let settings = readJson("settings.json", { markets: {} });
function getSettings() { return settings; }
function setLastOffice(user, id) { user.lastOffice = id; saveUsers(); }
function putSettings(v, by) {
  const markets = {};
  for (const [k, o] of Object.entries((v && v.markets) || {})) {
    if (!/^[a-z0-9_-]{1,30}$/.test(k) || typeof o !== "object") continue;
    markets[k] = {}; for (const [f, val] of Object.entries(o)) if (/^[A-Za-z]{1,30}$/.test(f)) markets[k][f] = String(val).slice(0, 300);
  }
  const costs = {};
  const srcCosts = v && v.costs !== undefined ? v.costs : settings.costs || {};
  for (const [k, o] of Object.entries(srcCosts || {})) {
    if (!/^[a-z0-9_-]{1,30}$/.test(k) || typeof o !== "object" || !o) continue;
    costs[k] = {}; for (const [c, val] of Object.entries(o)) if (/^[A-Za-z0-9._-]{1,30}$/.test(c) && isFinite(+val) && +val >= 0) costs[k][c] = Math.round(+val * 100) / 100;
  }
  settings = { markets, costs, updated: new Date().toISOString(), updatedBy: by }; writeJson("settings.json", settings); return settings;
}

/* ---------- saved jobs ---------- */
const jobIndex = new Map(); // id -> meta
for (const f of fs.readdirSync(JOBS)) { if (!f.endsWith(".json")) continue; try { const d = JSON.parse(fs.readFileSync(path.join(JOBS, f), "utf8")); jobIndex.set(d.meta.id, d.meta); } catch (e) {} }
const ID_RE = /^[a-z0-9]{8,32}$/;
function metaOf(id, job, user, prev) {
  const s = (v, n = 120) => String(v == null ? "" : v).slice(0, n);
  return {
    id, customer: s(job.customer), street: s(job.street), city: s(job.city, 60), state: s(job.state, 4), zip: s(job.zip, 10),
    market: s(job.market, 30), tier: s(job.tier, 4), total: Number(job.savedTotal) || 0,
    created: prev ? prev.created : new Date().toISOString(), createdBy: prev ? prev.createdBy : user.u,
    updated: new Date().toISOString(), updatedBy: user.u, updatedByName: user.name,
  };
}
function listJobs() { return [...jobIndex.values()].sort((a, b) => b.updated.localeCompare(a.updated)); }
function getJob(id) { if (!ID_RE.test(id) || !jobIndex.has(id)) return null; return JSON.parse(fs.readFileSync(path.join(JOBS, id + ".json"), "utf8")); }
function saveJob(id, job, user, baseUpdated, force) {
  if (!job || typeof job !== "object") throw new Error("Nothing to save.");
  if (!id) id = crypto.randomBytes(8).toString("hex");
  if (!ID_RE.test(id)) throw new Error("Bad job id.");
  const prev = jobIndex.get(id);
  if (prev && baseUpdated && prev.updated !== baseUpdated && !force) { const e = new Error("conflict"); e.code = 409; e.meta = prev; throw e; }
  const meta = metaOf(id, job, user, prev);
  const p = path.join(JOBS, id + ".json"), t = p + ".tmp" + process.pid;
  fs.writeFileSync(t, JSON.stringify({ meta, job })); fs.renameSync(t, p);
  jobIndex.set(id, meta); return meta;
}
function deleteJob(id, user) {
  const m = jobIndex.get(id); if (!m) throw new Error("No such job.");
  if (user.role !== "admin" && m.createdBy !== user.u) throw new Error("Only the person who created a job, or an admin, can delete it.");
  fs.unlinkSync(path.join(JOBS, id + ".json")); jobIndex.delete(id);
}

// For moving to Irrigation Hub: every saved job file, and the activity log file.
function jobFiles() { return [...jobIndex.keys()].map((id) => path.join(JOBS, id + ".json")).filter((f) => fs.existsSync(f)); }

module.exports = {
  jobFiles, AUDIT_FILE: AUDIT,
  audit, readAudit,
  recoverAdmin,
  PERSISTENT, needsSetup: () => users.length === 0, users: () => users.map(pub), createUser, updateUser, deleteUser, findUser, pub,
  offices, officesFor, setLastOffice, makeToken, userFromToken, login, getSettings, putSettings, listJobs, getJob, saveJob, deleteJob, DAYS,
};
