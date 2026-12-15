/**
 * Lasttest (Phase 3, PLAN §5 „200 gleichzeitige Gäste ohne Fehler“) – NUR gegen eine lokale
 * Instanz mit lokaler SQLite-Datei (`next start`), nie gegen Production/Turso.
 *
 *   npm run build && npm run start                      # Server (Production-Build)
 *   LOADTEST_URL=http://localhost:3000 npm run test:load
 *
 * Umgebungsvariablen:
 *   LOADTEST_URL       Basis-URL (Standard http://localhost:3000)
 *   DATABASE_URL       dieselbe lokale Datei wie der Server (Standard file:local.db)
 *   LOADTEST_SECONDS   Dauer je Mischlast-Szenario (Standard 30)
 *   LOADTEST_THINK_SECONDS  Denkpause je Verbindung im Szenario „realistisch“ (Standard 5)
 *   LOADTEST_OUT       optional: Ergebnis als JSON-Datei
 *
 * Ablauf:
 *   1. legt 60 Test-Haushalte „Lasttest NN“ mit je einer Sitzung direkt in der DB an
 *      (Cookie = zufälliges Token, DB = SHA-256 – wie beim echten Login),
 *   2. Mischlast mit 200 gleichzeitigen Verbindungen: Startseite, Blog, Zusage-Seite (mit
 *      Sitzungs-Cookies verschiedener Haushalte) und Login-Fehlversuche (No-JS-Formular-POST) –
 *      einmal „realistisch“ (Denkpause je Verbindung) und einmal „Volllast“ (ohne Pause),
 *   3. 50 Haushalte speichern GLEICHZEITIG ihre Zusage (No-JS-Formular-POST wie ohne JavaScript),
 *   4. prüft das Ergebnis in der DB und räumt auf (Haushalte, Sitzungen, Fehlversuche).
 * Kriterium: 0 Antworten mit 5xx; im Szenario „realistisch“ 0 Verbindungsfehler/Timeouts; alle 50
 * Zusagen gespeichert. Timeouts unter Volllast werden berichtet (Sättigung eines Node-Prozesses).
 */
import autocannon, { type Client } from "autocannon";
import { createClient, type InValue } from "@libsql/client";
import { writeFileSync } from "node:fs";
import { generateSessionToken, hashSessionToken } from "../src/lib/auth/tokens";

const BASE = (process.env.LOADTEST_URL ?? "http://localhost:3000").replace(/\/$/, "");
const DB_URL = process.env.DATABASE_URL ?? "file:local.db";
const SECONDS = Number(process.env.LOADTEST_SECONDS ?? 30);
/** Denkpause je Verbindung im Szenario „realistisch“ (Sekunden). */
const RATE_SECONDS = Number(process.env.LOADTEST_THINK_SECONDS ?? 5);
const loadStartedAt = new Date().toISOString();
const HOUSEHOLDS = 60;
const PARALLEL_RSVPS = 50;
const PREFIX = "Lasttest ";

if (!DB_URL.startsWith("file:") || process.env.TURSO_DATABASE_URL) {
  console.error("Lasttest nur gegen eine lokale SQLite-Datei (file:…) – nie gegen Turso/Production.");
  process.exit(1);
}
if (process.env.VERCEL_ENV === "production") process.exit(1);

const sqlite = createClient({ url: DB_URL, timeout: 10_000 });
const q = async <T>(sql: string, args: InValue[] = []) => (await sqlite.execute({ sql, args })).rows as unknown as T[];

// ---------------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------------
function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]);
}

const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** Felder des (ersten) Formulars, das `marker` enthält – für den No-JS-POST einer Server Action. */
function formFields(html: string, marker: string): { fields: [string, string][]; radios: string[]; selects: string[] } {
  const form = html.split("<form").find((part) => part.includes(marker));
  if (!form) throw new Error(`Formular mit ${marker} nicht gefunden`);
  const body = form.slice(0, form.indexOf("</form>"));
  const fields: [string, string][] = [];
  const radios = new Set<string>();
  const selects = new Set<string>();
  for (const tag of body.match(/<input\b[^>]*>/g) ?? []) {
    const name = /\bname="([^"]*)"/.exec(tag)?.[1];
    if (!name) continue;
    const type = /\btype="([^"]*)"/.exec(tag)?.[1] ?? "text";
    const value = decode(/\bvalue="([^"]*)"/.exec(tag)?.[1] ?? "");
    if (type === "hidden") fields.push([decode(name), value]);
    if (type === "radio") radios.add(decode(name));
  }
  for (const tag of body.match(/<select\b[^>]*>/g) ?? []) {
    const name = /\bname="([^"]*)"/.exec(tag)?.[1];
    if (name) selects.add(decode(name));
  }
  return { fields, radios: [...radios], selects: [...selects] };
}

function multipart(fields: [string, string][]): { body: Buffer; contentType: string } {
  const boundary = `----lasttest${Math.random().toString(16).slice(2)}`;
  const parts = fields.map(([k, v]) => `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`);
  return { body: Buffer.from(`${parts.join("")}--${boundary}--\r\n`), contentType: `multipart/form-data; boundary=${boundary}` };
}

type Stats = {
  scenario: string;
  name: string;
  connections: number;
  requests: number;
  status: Record<string, number>;
  p50: number;
  p95: number;
  p99: number;
  max: number;
  rps: number;
};
type ScenarioResult = { scenario: string; routes: Stats[]; autocannonTotal: number; errors: number; timeouts: number };

/**
 * Ein autocannon-Lauf; jede Verbindung durchläuft `requests` reihum. Die Antworten werden der
 * Route über einen Zähler je Verbindung zugeordnet (autocannon meldet den Pfad nicht).
 */
async function runAutocannon(
  scenario: string,
  connections: number,
  routes: string[],
  opts: Partial<autocannon.Options>,
): Promise<ScenarioResult> {
  const latencies = routes.map(() => [] as number[]);
  const status = routes.map(() => ({}) as Record<string, number>);
  const result = await autocannon({
    url: BASE,
    connections,
    duration: SECONDS,
    timeout: 30,
    ...opts,
    setupClient: (client: Client) => {
      opts.setupClient?.(client);
      let n = 0;
      client.on("response", (statusCode: number, _bytes: number, responseTime: number) => {
        const i = n++ % routes.length;
        latencies[i].push(responseTime);
        const bucket = `${Math.floor(statusCode / 100)}xx`;
        status[i][bucket] = (status[i][bucket] ?? 0) + 1;
      });
    },
  });
  return {
    scenario,
    autocannonTotal: result.requests.total,
    errors: result.errors,
    timeouts: result.timeouts,
    routes: routes.map((name, i) => {
      const sorted = latencies[i].sort((x, y) => x - y);
      return {
        scenario,
        name,
        connections,
        requests: sorted.length,
        status: status[i],
        p50: percentile(sorted, 50),
        p95: percentile(sorted, 95),
        p99: percentile(sorted, 99),
        max: Math.round(sorted.at(-1) ?? 0),
        rps: Math.round((10 * sorted.length) / SECONDS) / 10,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// 1. Testdaten
// ---------------------------------------------------------------------------
async function setup() {
  await cleanup();
  const [event] = await q<{ id: number }>("select id from events where rsvp_enabled = 1 order by sort_order, id limit 1");
  if (!event) throw new Error("Kein Programmpunkt mit Zusage – bitte zuerst `npm run db:seed`.");
  const sessions: { householdId: number; cookie: string }[] = [];
  const expires = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  for (let i = 0; i < HOUSEHOLDS; i++) {
    const name = `${PREFIX}${String(i + 1).padStart(2, "0")}`;
    const [h] = await q<{ id: number }>("insert into households (display_name, code_hash) values (?, ?) returning id", [name, `lasttest-${i}-${Date.now()}`]);
    const id = Number(h.id);
    await q("insert into household_events (household_id, event_id) values (?, ?)", [id, Number(event.id)]);
    await q("insert into guests (household_id, first_name, last_name) values (?, 'Last', ?), (?, 'Test', ?)", [id, name, id, name]);
    const token = generateSessionToken();
    await q("insert into sessions (id, subject_kind, household_id, expires_at) values (?, 'household', ?, ?)", [hashSessionToken(token), id, expires]);
    sessions.push({ householdId: id, cookie: `__Host-hv_session=${token}; hv_session=${token}` });
  }
  return sessions;
}

async function cleanup(since?: string) {
  await q("delete from households where display_name like ?", [`${PREFIX}%`]);
  // Fehlversuche des Lasttests entfernen, sonst bleibt die globale Login-Bremse 15 min aktiv.
  if (since) await q("delete from login_attempts where created_at >= ?", [since]);
}

// ---------------------------------------------------------------------------
// 2. Mischlast
// ---------------------------------------------------------------------------
/**
 * 200 gleichzeitige Verbindungen: 180 „Gäste“ mit Sitzung (Startseite → Blog → Zusage reihum,
 * jede Verbindung mit dem Cookie eines anderen Haushalts) + 20 Verbindungen mit falschen Codes.
 *   - „realistisch“: im Mittel ein Klick je Verbindung alle RATE_SECONDS Sekunden (Denkpause,
 *     als Gesamtrate `overallRate` – autocannon erlaubt keine Rate < 1/s je Verbindung),
 *   - „Volllast“: ohne Pause – zeigt Durchsatzgrenze und Wartezeiten unter Sättigung.
 */
async function mixedLoad(sessions: { cookie: string }[]) {
  const loginHtml = await (await fetch(`${BASE}/login`)).text();
  const login = formFields(loginHtml, 'name="code"');
  let next = 0;
  const cookieFor = () => sessions[next++ % sessions.length].cookie;
  const pages = ["/", "/blog", "/zusage"];
  const guestOpts = (rate?: number): Partial<autocannon.Options> => ({
    setupClient: (client: Client) => client.setHeaders({ cookie: cookieFor(), accept: "text/html" }),
    requests: pages.map((path) => ({ method: "GET" as const, path })),
    ...(rate ? { overallRate: Math.max(1, Math.round(180 * rate)) } : {}),
  });
  const wrong = () => {
    const { body, contentType } = multipart([...login.fields, ["code", `FALSCH-${Math.floor(Math.random() * 90000) + 10000}`]]);
    return { method: "POST" as const, path: "/login", body, headers: { "content-type": contentType, origin: BASE, "x-real-ip": `203.0.113.${Math.floor(Math.random() * 250) + 1}` } };
  };
  const loginOpts = (rate?: number) =>
    ({
      requests: [{ setupRequest: (req: Record<string, unknown>) => ({ ...req, ...wrong() }) }],
      ...(rate ? { overallRate: Math.max(1, Math.round(20 * rate)) } : {}),
    }) as unknown as Partial<autocannon.Options>;

  const scenarios: ScenarioResult[] = [];
  for (const [scenario, rate] of [
    [`realistisch (1 Klick/${RATE_SECONDS} s je Verbindung)`, 1 / RATE_SECONDS],
    ["Volllast (ohne Pause)", undefined],
  ] as const) {
    const [guests, logins] = await Promise.all([
      runAutocannon(scenario, 180, pages, guestOpts(rate)),
      runAutocannon(scenario, 20, ["Login-Fehlversuch POST /login"], loginOpts(rate)),
    ]);
    scenarios.push(guests, logins);
    // Fehlversuche zwischen den Szenarien entfernen (globale Login-Bremse ab 100/15 min).
    await q("delete from login_attempts where created_at >= ?", [loadStartedAt]);
  }
  return scenarios;
}

// ---------------------------------------------------------------------------
// 3. Parallele Zusagen
// ---------------------------------------------------------------------------
async function parallelRsvps(sessions: { householdId: number; cookie: string }[]) {
  const chosen = sessions.slice(0, PARALLEL_RSVPS);
  const prepared = await Promise.all(
    chosen.map(async (s) => {
      const html = await (await fetch(`${BASE}/zusage`, { headers: { cookie: s.cookie } })).text();
      const form = formFields(html, 'name="version"');
      const fields: [string, string][] = [...form.fields];
      for (const r of form.radios) fields.push([r, "zugesagt"]);
      for (const sel of form.selects) fields.push([sel, "vegetarisch"]);
      fields.push(["message", `Lasttest – Haushalt ${s.householdId} 🎉`]);
      return { ...s, ...multipart(fields), answers: form.radios.length };
    }),
  );
  if (prepared.some((p) => p.answers === 0)) throw new Error("Zusageformular ohne Antwortfelder – Seite/Parser prüfen.");
  const started = Date.now();
  const results = await Promise.all(
    prepared.map(async (p) => {
      const t0 = Date.now();
      const res = await fetch(`${BASE}/zusage`, {
        method: "POST",
        headers: { cookie: p.cookie, "content-type": p.contentType, origin: BASE, accept: "text/html" },
        body: new Uint8Array(p.body),
        redirect: "manual",
      });
      const html = await res.text();
      return { status: res.status, ms: Date.now() - t0, saved: html.includes("Deine Antwort ist gespeichert"), householdId: p.householdId, answers: p.answers };
    }),
  );
  const wall = Date.now() - started;
  const ids = chosen.map((s) => s.householdId);
  const placeholders = ids.map(() => "?").join(",");
  const [db] = await q<{ responses: number; rsvps: number }>(
    `select (select count(*) from household_responses where household_id in (${placeholders}) and version = 1) as responses,
            (select count(*) from rsvps r join guests g on g.id = r.guest_id where g.household_id in (${placeholders}) and r.status = 'zugesagt') as rsvps`,
    [...ids, ...ids],
  );
  const ms = results.map((r) => r.ms).sort((a, b) => a - b);
  return {
    requests: results.length,
    status: results.reduce<Record<string, number>>((acc, r) => ({ ...acc, [`${Math.floor(r.status / 100)}xx`]: (acc[`${Math.floor(r.status / 100)}xx`] ?? 0) + 1 }), {}),
    confirmedInHtml: results.filter((r) => r.saved).length,
    dbResponses: Number(db.responses),
    dbRsvps: Number(db.rsvps),
    expectedRsvps: results.reduce((n, r) => n + r.answers, 0),
    p50: percentile(ms, 50),
    p95: percentile(ms, 95),
    max: ms.at(-1) ?? 0,
    wallMs: wall,
  };
}

// ---------------------------------------------------------------------------
async function main() {
  console.log(`Lasttest gegen ${BASE} (DB ${DB_URL}), je Szenario ${SECONDS} s mit 200 Verbindungen …`);
  const sessions = await setup();
  try {
    for (const path of ["/", "/blog", "/zusage"]) await fetch(`${BASE}${path}`, { headers: { cookie: sessions[0].cookie } }); // Aufwärmen
    const mixed = await mixedLoad(sessions);
    const rsvp = await parallelRsvps(sessions);

    for (const scenario of new Set(mixed.map((m) => m.scenario))) {
      console.log(`\nMischlast „${scenario}“ – 200 gleichzeitige Verbindungen:`);
      console.table(
        mixed
          .filter((m) => m.scenario === scenario)
          .flatMap((m) => m.routes)
          .map((s) => ({
            Route: s.name,
            Anfragen: s.requests,
            "req/s": s.rps,
            "2xx/3xx": (s.status["2xx"] ?? 0) + (s.status["3xx"] ?? 0),
            "4xx": s.status["4xx"] ?? 0,
            "5xx": s.status["5xx"] ?? 0,
            "p50 ms": s.p50,
            "p95 ms": s.p95,
            "p99 ms": s.p99,
            "max ms": s.max,
          })),
      );
      const runs = mixed.filter((m) => m.scenario === scenario);
      console.log(`autocannon: ${runs.reduce((n, r) => n + r.autocannonTotal, 0)} Anfragen, ${runs.reduce((n, r) => n + r.errors, 0)} Verbindungsfehler, ${runs.reduce((n, r) => n + r.timeouts, 0)} Timeouts`);
    }
    console.log(`\n${PARALLEL_RSVPS} gleichzeitige Zusage-Speicherungen (Formular-POST ohne JavaScript):`);
    console.table([rsvp]);

    // Kriterium: nirgends 5xx; im realistischen Szenario zusätzlich keine Verbindungsfehler/Timeouts.
    // Unter Volllast (Sättigung eines einzelnen Node-Prozesses) werden Timeouts nur berichtet.
    const fiveXX =
      mixed.reduce((n, m) => n + m.routes.reduce((k, r) => k + (r.status["5xx"] ?? 0), 0), 0) + (rsvp.status["5xx"] ?? 0);
    const realisticFailures = mixed.filter((m) => m.scenario.startsWith("realistisch")).reduce((n, m) => n + m.errors + m.timeouts, 0);
    const saturatedTimeouts = mixed.filter((m) => !m.scenario.startsWith("realistisch")).reduce((n, m) => n + m.timeouts, 0);
    const rsvpOk = rsvp.dbResponses === PARALLEL_RSVPS && rsvp.dbRsvps === rsvp.expectedRsvps;
    const passed = fiveXX === 0 && realisticFailures === 0 && rsvpOk;
    if (process.env.LOADTEST_OUT) writeFileSync(process.env.LOADTEST_OUT, JSON.stringify({ base: BASE, seconds: SECONDS, mixed, rsvp }, null, 2));
    console.log(
      `\nErgebnis: ${passed ? "BESTANDEN" : "FEHLGESCHLAGEN"} (5xx: ${fiveXX}, Fehler/Timeouts realistisch: ${realisticFailures}, ` +
        `Timeouts > 30 s unter Volllast: ${saturatedTimeouts}, Zusagen in DB: ${rsvp.dbResponses}/${PARALLEL_RSVPS})`,
    );
    process.exitCode = passed ? 0 : 1;
  } finally {
    await cleanup(loadStartedAt);
    sqlite.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
