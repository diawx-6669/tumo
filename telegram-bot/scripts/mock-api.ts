import { createServer, type Server } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import { LocalDataProvider } from "../src/providers/local.js";
import { API_PREFIX } from "../src/providers/api.js";
import { AccessRevokedError } from "../src/providers/types.js";
import { DATA_DIR } from "../src/utils/paths.js";

/**
 * Эталон контракта из INTEGRATION.md: отдаёт те же маршруты, которые должен создать сайт.
 * Только для разработки. Слушает localhost.
 */
export interface MockApi { server: Server; issue(learnerId: string): string; revoke(learnerId: string): void }

export function createMockApi(serviceKey: string, today = "2026-12-22"): MockApi {
  const p = new LocalDataProvider(DATA_DIR, today);
  const codes = new Map<string, { learnerId: string; expires: number }>();
  const subjects = new Map<string, string>(); // случайный subject → ученик
  const authorized = (header: string | undefined) => {
    const a = Buffer.from(header ?? ""), b = Buffer.from(`Bearer ${serviceKey}`);
    return a.length === b.length && timingSafeEqual(a, b);
  };
  const server = createServer(async (req, res) => {
    const send = (status: number, body?: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    try {
      if (!authorized(req.headers.authorization)) return send(401, { error: "bad_service_key" });
      const url = new URL(req.url ?? "/", "http://localhost");
      if (!url.pathname.startsWith(API_PREFIX)) return send(404, { error: "not_found" });
      const path = url.pathname.slice(API_PREFIX.length);
      if (req.method === "POST" && path === "/links/consume") {
        let raw = "";
        for await (const chunk of req) { raw += String(chunk); if (raw.length > 2000) return send(413, { error: "too_large" }); }
        const { code } = JSON.parse(raw) as { code?: string };
        const found = codes.get(code ?? "");
        codes.delete(code ?? "");
        if (!found || found.expires < Date.now()) return send(404, { error: "invalid_code" });
        for (const [s, id] of subjects) if (id === found.learnerId) subjects.delete(s);
        const subject = randomBytes(24).toString("base64url");
        subjects.set(subject, found.learnerId);
        return send(200, { subject });
      }
      if (path === "/rooms") return send(200, await p.getRooms());
      const subject = String(req.headers["x-qadam-subject"] ?? "");
      const id = subjects.get(subject);
      if (!id) return send(410, { error: "link_revoked" });
      if (req.method === "DELETE" && path === "/links/current") { subjects.delete(subject); return send(204); }
      const q = url.searchParams;
      const routes: Record<string, () => Promise<unknown>> = {
        "/me/profile": () => p.getProfile(id), "/me/attendance": () => p.getAttendance(id), "/me/freeze-risk": () => p.getFreezeRisk(id),
        "/me/workshops/current": () => p.getCurrentWorkshop(id), "/me/workshops/next": () => p.getNextWorkshop(id),
        "/me/activities": () => p.getActivities(id), "/me/prerequisites": () => p.getPrerequisites(id, q.get("target") === "current" ? "current" : "next"),
        "/me/schedule": () => p.getSchedule(id, q.get("from") ?? "", q.get("to") ?? ""), "/me/next-session": () => p.getNextSession(id),
        "/me/recommendations": () => p.getRecommendations(id), "/me/achievements": () => p.getAchievements(id), "/me/coach": () => p.getCoach(id),
      };
      const handler = routes[path];
      if (!handler || req.method !== "GET") return send(404, { error: "not_found" });
      const data = await handler();
      return data === null ? send(204) : send(200, data);
    } catch (e) {
      return send(e instanceof AccessRevokedError ? 410 : 500, { error: "error" });
    }
  });
  return {
    server,
    issue(learnerId) {
      const code = Array.from(randomBytes(8), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("").replace(/^(.{4})/, "$1-");
      codes.set(code, { learnerId, expires: Date.now() + 5 * 60_000 });
      return code;
    },
    revoke(learnerId) { for (const [s, id] of subjects) if (id === learnerId) subjects.delete(s); },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const key = process.env.API_SERVICE_KEY || randomBytes(24).toString("hex");
  const learner = (process.argv[2] ?? "TA-2023").toUpperCase();
  const api = createMockApi(key);
  api.server.listen(8787, "127.0.0.1", () => {
    console.log(`Учебный API: http://127.0.0.1:8787\nВ .env бота:\n  DATA_PROVIDER=api\n  API_BASE_URL=http://127.0.0.1:8787\n  API_SERVICE_KEY=${key}\nКод для ${learner}: ${api.issue(learner)} (5 минут)`);
  });
}
