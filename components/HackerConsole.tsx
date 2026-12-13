"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Counters = { attempts: number; ok: number; denied: number };

type BlockState = { blocked: boolean; reason: string | null };

function pretty(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

function statusText(status: number): string {
  const map: Record<number, string> = {
    200: "OK",
    400: "Bad Request",
    401: "Unauthorized",
    403: "Forbidden",
    404: "Not Found",
    500: "Internal Server Error",
  };
  return map[status] ?? "";
}

export default function HackerConsole({ username }: { username: string }) {
  const [victimId, setVictimId] = useState("2");
  const [targetUsername, setTargetUsername] = useState("shawon");
  const [enumEndpoint, setEnumEndpoint] = useState<"/api/v0" | "/api/v1">("/api/v0");
  const [lines, setLines] = useState<string[]>([
    "attack console ready — pick a row and press fire.",
    "",
  ]);
  const [counters, setCounters] = useState<Counters>({ attempts: 0, ok: 0, denied: 0 });
  const [busy, setBusy] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<BlockState>({ blocked: false, reason: null });
  const preRef = useRef<HTMLPreElement>(null);

  const append = useCallback((text: string) => {
    setLines((previous) => [...previous.slice(-60), text].slice(-120));
  }, []);

  useEffect(() => {
    if (preRef.current) preRef.current.scrollTop = preRef.current.scrollHeight;
  }, [lines]);

  const refreshState = useCallback(async () => {
    try {
      const response = await fetch("/api/session/state", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { blocked?: boolean; reason?: string | null };
      setBlocked({ blocked: Boolean(data.blocked), reason: data.reason ?? null });
    } catch {
      // console keeps working; the next API call will show the error
    }
  }, []);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  /** Fire one request, print it raw, and update the counters. */
  const fire = useCallback(
    async (method: string, url: string, body?: unknown) => {
      const response = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
      });
      const text = await response.text();

      const verdict = response.ok ? "2xx" : response.status === 403 ? "403" : String(response.status);
      setCounters((previous) => ({
        attempts: previous.attempts + 1,
        ok: previous.ok + (response.ok ? 1 : 0),
        denied: previous.denied + (response.status === 403 ? 1 : 0),
      }));

      append(
        `> ${method} ${url}\n< HTTP ${response.status} ${statusText(response.status)}  [${verdict}]\n${pretty(text)}\n`,
      );

      return { status: response.status, ok: response.ok, text };
    },
    [append],
  );

  async function run(name: string, task: () => Promise<void>) {
    if (busy) return;
    setBusy(name);
    try {
      await task();
    } catch (error) {
      append(`! request failed: ${String(error)}\n`);
    } finally {
      setBusy(null);
      await refreshState();
    }
  }

  function validVictim(): number | null {
    const id = Number(victimId);
    if (!Number.isInteger(id) || id < 1 || id > 99) {
      append("! victim id must be a number between 1 and 99\n");
      return null;
    }
    return id;
  }

  const attackIdorSecure = () =>
    run("idor-secure", async () => {
      const id = validVictim();
      if (id === null) return;
      append(`# IDOR against the SECURE endpoint (expect 403)\n`);
      await fire("GET", `/api/v1/users/${id}/balance`);
    });

  const attackIdorLegacy = () =>
    run("idor-legacy", async () => {
      const id = validVictim();
      if (id === null) return;
      append(`# IDOR against the LEGACY endpoint (expects a leak)\n`);
      await fire("GET", `/api/v0/users/${id}/balance`);
    });

  const attackBruteForce = () =>
    run("brute", async () => {
      append(`# brute force: 8 wrong passwords against "${targetUsername}"\n`);
      const result = await fire("POST", "/api/attack/brute-force", {
        targetUsername,
        attempts: 8,
      });
      try {
        const parsed = JSON.parse(result.text) as { failed_logins?: number; actor_now_blocked?: boolean };
        append(
          `# ${parsed.failed_logins ?? 8} failed credential checks recorded` +
            (parsed.actor_now_blocked ? " — SENTINEL AUTO-BLOCKED THIS ACCOUNT\n" : "\n"),
        );
      } catch {
        // raw output already printed
      }
    });

  const attackFlood = () =>
    run("flood", async () => {
      append(`# flood: 20 rapid POSTs to /api/attack/flood\n`);
      const statuses: number[] = [];
      let sample = "";

      for (let batch = 0; batch < 4; batch += 1) {
        const results = await Promise.all(
          Array.from({ length: 5 }, () =>
            fetch("/api/attack/flood", { method: "POST", cache: "no-store" }),
          ),
        );
        const texts = await Promise.all(results.map((response) => response.text()));
        for (const response of results) statuses.push(response.status);
        sample = texts[texts.length - 1] ?? sample;
        await new Promise((resolve) => setTimeout(resolve, 80));
      }

      const ok = statuses.filter((status) => status >= 200 && status < 300).length;
      const denied = statuses.filter((status) => status === 403).length;

      setCounters((previous) => ({
        attempts: previous.attempts + statuses.length,
        ok: previous.ok + ok,
        denied: previous.denied + denied,
      }));

      append(
        `> POST /api/attack/flood  ×${statuses.length} (5 parallel per batch)\n` +
          `< statuses: ${statuses.join(", ")}\n` +
          `# accepted=${ok}  blocked=${denied}\n` +
          `# sample response:\n${pretty(sample)}\n` +
          `# note: the flood rule and auto-block need 25 requests in 10 seconds —\n` +
          `#       click flood again within 10s to cross that line.\n`,
      );
    });

  const attackEnumerate = () =>
    run("enum", async () => {
      append(`# mass enumeration: ids 1..5 via ${enumEndpoint}\n`);
      for (let id = 1; id <= 5; id += 1) {
        const response = await fetch(`${enumEndpoint}/users/${id}/balance`, { cache: "no-store" });
        const text = await response.text();
        setCounters((previous) => ({
          attempts: previous.attempts + 1,
          ok: previous.ok + (response.ok ? 1 : 0),
          denied: previous.denied + (response.status === 403 ? 1 : 0),
        }));

        let summary = text.slice(0, 140);
        try {
          const parsed = JSON.parse(text) as {
            username?: string;
            balance?: number;
            error?: string;
            message?: string;
          };
          summary = parsed.username
            ? `username=${parsed.username} balance=৳${parsed.balance}  <-- LEAKED`
            : `${parsed.error ?? "error"}${parsed.message ? `: ${parsed.message}` : ""}`;
        } catch {
          // keep raw
        }

        append(
          `> GET ${enumEndpoint}/users/${id}/balance\n< HTTP ${response.status}  ${summary}\n`,
        );
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
      append("");
    });

  const busyLabel = busy ? `working: ${busy}…` : "idle";

  return (
    <>
      <div className="pagehead">
        <h1>
          Attack console <span className="panel-tag">attacker</span>
        </h1>
        <p>
          Signed in as <b className="mono">{username}</b> (role: attacker). Every button below sends a real HTTP
          request to the WalletX API and Sentinel records it.
        </p>
      </div>

      <div className="notice danger">
        <b>Authorized classroom demo.</b> These attacks only target this local demo database. Firing them is the
        point — the admin panel is watching. Do not reuse any of this against systems you do not own.
      </div>

      {blocked.blocked && (
        <div className="error-box">
          <b>ACCOUNT BLOCKED — 403 account_blocked.</b> Sentinel locked this attacker account.
          {blocked.reason ? <> Reason: {blocked.reason}.</> : null} Ask the admin to unblock it from the Users table;
          any further request from this account is refused and logged as blocked traffic.
        </div>
      )}

      <div className="statgrid">
        <div className="stat">
          <div className="k">Attempts fired (this session)</div>
          <div className="v">{counters.attempts}</div>
        </div>
        <div className="stat">
          <div className="k">2xx responses</div>
          <div className="v" style={{ color: "#006600" }}>
            {counters.ok}
          </div>
        </div>
        <div className="stat">
          <div className="k">403 / blocked</div>
          <div className="v" style={{ color: "#b00000" }}>
            {counters.denied}
          </div>
        </div>
        <div className="stat">
          <div className="k">Console status</div>
          <div className="v" style={{ fontSize: 14, paddingTop: 6 }}>
            {blocked.blocked ? <span className="status-bad">BLOCKED</span> : <span className="status-ok">{busyLabel}</span>}
          </div>
        </div>
      </div>

      <div className="cols">
        <div className="col wide">
          <div className="box">
            <div className="box-title">Attack table</div>
            <div className="box-body">
              <div className="filter-row" style={{ marginBottom: 8 }}>
                <span className="nowrap">
                  <label htmlFor="victimId" className="small">
                    <b>VICTIM ID</b>
                  </label>{" "}
                  <input
                    id="victimId"
                    type="text"
                    value={victimId}
                    onChange={(event) => setVictimId(event.target.value)}
                    style={{ width: 55 }}
                  />
                </span>
                <span className="hint nowrap">ids 1–5 = imtiaz, shawon, ritik, turjo, karim</span>
                <span className="nowrap" style={{ marginLeft: 10 }}>
                  <label htmlFor="targetUsername" className="small">
                    <b>TARGET USERNAME</b>
                  </label>{" "}
                  <input
                    id="targetUsername"
                    type="text"
                    value={targetUsername}
                    onChange={(event) => setTargetUsername(event.target.value)}
                    style={{ width: 110 }}
                  />
                </span>
              </div>

              <table className="grid">
                <thead>
                  <tr>
                    <th style={{ width: 24 }}>#</th>
                    <th>Attack</th>
                    <th>Request</th>
                    <th>Expected</th>
                    <th style={{ width: 100 }} className="mid">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="mid">1</td>
                    <td>
                      <b>IDOR — secure</b>
                      <div className="hint">ownership check present</div>
                    </td>
                    <td className="mono small">
                      GET /api/v1/users/{"{id}"}/balance
                    </td>
                    <td className="small">
                      <span className="status-bad">403</span> + blocked IDOR alert
                    </td>
                    <td className="mid">
                      <button className="btn small" onClick={attackIdorSecure} disabled={Boolean(busy)}>
                        fire
                      </button>
                    </td>
                  </tr>

                  <tr>
                    <td className="mid">2</td>
                    <td>
                      <b>IDOR — legacy</b>
                      <div className="hint">intentionally vulnerable</div>
                    </td>
                    <td className="mono small">
                      GET /api/v0/users/{"{id}"}/balance
                    </td>
                    <td className="small">
                      <span className="status-ok">200</span> + victim balance leak
                    </td>
                    <td className="mid">
                      <button className="btn small danger" onClick={attackIdorLegacy} disabled={Boolean(busy)}>
                        fire
                      </button>
                    </td>
                  </tr>

                  <tr>
                    <td className="mid">3</td>
                    <td>
                      <b>Brute force</b>
                      <div className="hint">8 wrong passwords</div>
                    </td>
                    <td className="mono small">POST /api/attack/brute-force</td>
                    <td className="small">
                      8 × 401, alert at 5, auto-block
                    </td>
                    <td className="mid">
                      <button className="btn small danger" onClick={attackBruteForce} disabled={Boolean(busy)}>
                        fire
                      </button>
                    </td>
                  </tr>

                  <tr>
                    <td className="mid">4</td>
                    <td>
                      <b>Flood</b>
                      <div className="hint">20 rapid requests</div>
                    </td>
                    <td className="mono small">POST /api/attack/flood ×20</td>
                    <td className="small">FLOOD alert at 25 req / 10s</td>
                    <td className="mid">
                      <button className="btn small danger" onClick={attackFlood} disabled={Boolean(busy)}>
                        fire
                      </button>
                    </td>
                  </tr>

                  <tr>
                    <td className="mid">5</td>
                    <td>
                      <b>Mass enumeration</b>
                      <div className="hint">scan ids 1..5</div>
                    </td>
                    <td className="mono small">
                      GET <select value={enumEndpoint} onChange={(event) => setEnumEndpoint(event.target.value as "/api/v0" | "/api/v1")} style={{ fontFamily: "Courier New, monospace", fontSize: 11 }}>
                        <option value="/api/v0">/api/v0</option>
                        <option value="/api/v1">/api/v1</option>
                      </select>
                      /users/1..5/balance
                    </td>
                    <td className="small">5 rows: leaked or 403</td>
                    <td className="mid">
                      <button className="btn small danger" onClick={attackEnumerate} disabled={Boolean(busy)}>
                        scan
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>

              <p className="hint" style={{ marginBottom: 0, marginTop: 8 }}>
                Auto-block thresholds: <b>3</b> IDOR attempts in 10 minutes, <b>5</b> failed logins in 5 minutes,{" "}
                <b>25</b> requests in 10 seconds. The brute-force button alone crosses the login threshold.
              </p>
            </div>
          </div>
        </div>

        <div className="col wide">
          <div className="box">
            <div className="box-title">
              Live result panel
              <span className="sub">
                raw HTTP status + JSON
                <button
                  className="btn small"
                  style={{ marginLeft: 8 }}
                  onClick={() => setLines(["output cleared.", ""])}
                >
                  clear
                </button>
              </span>
            </div>
            <div className="box-body tight">
              <pre className="console" ref={preRef}>
                {lines.join("\n")}
              </pre>
            </div>
          </div>

          <div className="box">
            <div className="box-title">What to look for</div>
            <div className="box-body">
              <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                <li>
                  The secure <span className="mono">/api/v1</span> endpoint answers{" "}
                  <span className="mono">403 forbidden</span> and Sentinel records a blocked IDOR.
                </li>
                <li>
                  The legacy <span className="mono">/api/v0</span> endpoint answers <span className="mono">200</span>{" "}
                  with the victim&apos;s balance — that is the bug being demonstrated.
                </li>
                <li>
                  After 3 IDOR attempts (or 5 failed logins) the attacker account is blocked: every further request
                  returns <span className="mono">403 account_blocked</span>.
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      <div className="footer">WalletX Sentinel v2 · attacker panel (authorized demo only)</div>
    </>
  );
}
