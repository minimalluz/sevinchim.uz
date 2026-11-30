import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { audit, getSetting, setSetting } from "./db";
import { throttle, UserError } from "./users";

/**
 * FM 90.8 ёзувларини БОШҚА ЛОЙИҲА HTTPS орқали олиб кетиши учун API калити.
 * Калит админ-панелда яратилади ва фақат бир марта кўрсатилади; базада —
 * фақат унинг SHA-256 хэши. Калит: «Authorization: Bearer <калит>» сарлавҳасида.
 */

const KEY = "fm90_api_token";
const sha = (t: string) => createHash("sha256").update(t).digest("hex");

export function hasApiToken() {
  return Boolean(getSetting(KEY));
}

/** Янги калит (эскиси дарҳол бекор бўлади) */
export function rotateApiToken(by: { ip: string; actor: string }) {
  const token = "fm90_" + randomBytes(32).toString("base64url");
  setSetting(KEY, sha(token));
  setSetting(KEY + "_at", String(Date.now()));
  audit(by.actor, "fm90.api_token", null, null, by.ip);
  return token;
}

export function revokeApiToken(by: { ip: string; actor: string }) {
  setSetting(KEY, "");
  audit(by.actor, "fm90.api_token_revoke", null, null, by.ip);
}

/** So'rovdagi калитни текшириш */
export function checkApiToken(req: Request) {
  const stored = getSetting(KEY);
  if (!stored) return false;
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") || "");
  if (!m) return false;
  const a = Buffer.from(sha(m[1]), "hex");
  const b = Buffer.from(stored, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function clientIpOf(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}

/** Нотўғри калит билан кўп уриниш — 15 дақиқа блок */
export function apiGuard(req: Request): Response | null {
  const ip = clientIpOf(req);
  let t;
  try {
    t = throttle(`fm90api:${ip}`, 10, 15 * 60e3);
  } catch (e) {
    return Response.json({ error: e instanceof UserError ? e.message : "Too many requests" }, { status: 429 });
  }
  if (!checkApiToken(req)) {
    t.fail();
    return Response.json({ error: "Калит нотўғри ёки берилмаган (Authorization: Bearer ...)" }, { status: 401 });
  }
  return null;
}
