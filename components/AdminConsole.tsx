"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/* ------------------------------------------------------------------ types */

type Stats = {
  totalAttacks: number;
  blockedAttacks: number;
  allowedAttacks: number;
  accountsBlocked: number;
  detectionRate: number;
  requestsLastMinute: number;
  totalRequests: number;
  totalAlerts: number;
  byType: { IDOR: number; BRUTE_FORCE: number; FLOOD: number };
};

type AlertRow = {
  id: string;
  type: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  actorUsername: string;
  actorIp: string;
  endpoint: string;
  method: string;
  detail: string;
  blocked: boolean;
  createdAt: string;
};

type AttackerRow = {
  username: string;
  hits: number;
  firstSeen: string;
  lastSeen: string;
  types: string[];
  role: string;
  isBlocked: boolean;
  blockedReason: string | null;
  blockedBy: string | null;
};

type TrafficRow = {
  id: string;
  actorUsername: string;
  attemptedUsername: string | null;
  actorIp: string;
  endpoint: string;
  method: string;
  status: number;
  isAttack: boolean;
  attackType: string | null;
  blocked: boolean;
  createdAt: string;
};

type TimelinePoint = { label: string; count: number };

type UserRow = {
  id: number;
  username: string;
  name: string;
  role: string;
  balance: number;
  accountNumber: string;
  cardLast4: string;
  isBlocked: boolean;
  blockedAt: string | null;
  blockedReason: string | null;
  blockedBy: string | null;
  lastActivity: string | null;
};

/* ---------------------------------------------------------------- helpers */

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function time(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleTimeString("en-GB", { hour12: false });
}

function stamp(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function typeBadge(type: string) {
  return <span className="badge type">{type.replace("_", " ")}</span>;
}

function severityBadge(severity: string) {
  const cls =
    severity === "CRITICAL" ? "sev-critical" : severity === "HIGH" ? "sev-high" : "sev-medium";
  return <span className={`badge ${cls}`}>{severity}</span>;
}

function ThreatChart({ points, max }: { points: TimelinePoint[]; max: number }) {
  const width = 900;
  const height = 210;
  const left = 34;
  const right = 26;
  const top = 16;
  const bottom = 26;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const slot = plotWidth / Math.max(1, points.length);
  const barWidth = Math.max(18, slot - 16);
  const safeMax = Math.max(1, max);
  const mid = Math.round(safeMax / 2);
  const yTicks = Array.from(new Set([0, mid, safeMax])).sort((a, b) => a - b);

  return (
    <div className="chart-wrap">
      <svg className="chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Attacks per minute, last 15 minutes">
        <rect x={0} y={0} width={width} height={height} fill="#fcfcfc" />
        {yTicks.map((tick) => {
          const y = top + plotHeight - (tick / safeMax) * plotHeight;
          return (
            <g key={`tick-${tick}`}>
              <line x1={left} y1={y} x2={width - right} y2={y} stroke="#ccc" strokeWidth={1} />
              <text x={left - 6} y={y + 3} textAnchor="end" fontSize="9" fontFamily="Arial" fill="#555">
                {tick}
              </text>
            </g>
          );
        })}

        <line x1={left} y1={top + plotHeight} x2={width - right} y2={top + plotHeight} stroke="#666" strokeWidth={1} />
        <line x1={left} y1={top} x2={left} y2={top + plotHeight} stroke="#666" strokeWidth={1} />

        {points.map((point, index) => {
          const barHeight = (point.count / safeMax) * plotHeight;
          const x = left + index * slot + (slot - barWidth) / 2;
          const y = top + plotHeight - barHeight;
          return (
            <g key={point.label + index}>
              {point.count > 0 && (
                <text
                  x={x + barWidth / 2}
                  y={y - 3}
                  textAnchor="middle"
                  fontSize="9"
                  fontFamily="Arial"
                  fontWeight="bold"
                  fill="#222"
                >
                  {point.count}
                </text>
              )}
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={Math.max(0, barHeight)}
                fill="#2b4a6f"
                stroke="#16283f"
                strokeWidth={1}
              />
              <text
                x={x + barWidth / 2}
                y={height - 8}
                textAnchor="middle"
                fontSize="8.5"
                fontFamily="Courier New, monospace"
                fill="#444"
              >
                {point.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* -------------------------------------------------------------- component */

export default function AdminConsole({ adminUsername }: { adminUsername: string }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [alertCount, setAlertCount] = useState(0);
  const [attackers, setAttackers] = useState<AttackerRow[]>([]);
  const [traffic, setTraffic] = useState<TrafficRow[]>([]);
  const [timeline, setTimeline] = useState<TimelinePoint[]>([]);
  const [timelineMax, setTimelineMax] = useState(1);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [alertFilter, setAlertFilter] = useState("ALL");
  const [trafficFilter, setTrafficFilter] = useState("all");
  const [lastUpdated, setLastUpdated] = useState<string>("—");
  const [authError, setAuthError] = useState(false);
  const [blocking, setBlocking] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const loadingRef = useRef(false);

  const load = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      const alertParams = new URLSearchParams({ limit: "100" });
      if (alertFilter !== "ALL") alertParams.set("type", alertFilter);
      const results = await Promise.all([
        getJson<Stats>("/api/admin/stats"),
        getJson<{ alerts: AlertRow[]; count: number }>(`/api/admin/alerts?${alertParams.toString()}`),
        getJson<{ attackers: AttackerRow[] }>("/api/admin/attackers"),
        getJson<{ traffic: TrafficRow[] }>(`/api/admin/traffic?filter=${encodeURIComponent(trafficFilter)}`),
        getJson<{ timeline: TimelinePoint[]; max: number }>("/api/admin/timeline"),
        getJson<{ users: UserRow[] }>("/api/admin/users"),
      ]);

      const [statsData, alertsData, attackersData, trafficData, timelineData, usersData] = results;

      if (!statsData) {
        setAuthError(true);
        return;
      }
      setAuthError(false);
      setStats(statsData);
      if (alertsData) {
        setAlerts(alertsData.alerts);
        setAlertCount(alertsData.count);
      }
      if (attackersData) setAttackers(attackersData.attackers);
      if (trafficData) setTraffic(trafficData.traffic);
      if (timelineData) {
        setTimeline(timelineData.timeline);
        setTimelineMax(timelineData.max);
      }
      if (usersData) setUsers(usersData.users);
      setLastUpdated(new Date().toLocaleTimeString("en-GB", { hour12: false }));
    } finally {
      loadingRef.current = false;
    }
  }, [alertFilter, trafficFilter]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 3000);
    return () => clearInterval(timer);
  }, [load]);

  async function toggleBlock(user: UserRow) {
    const action = user.isBlocked ? "unblock" : "block";
    const promptText = user.isBlocked
      ? `Reason for UNBLOCKING "${user.username}":`
      : `Reason for BLOCKING "${user.username}":`;
    const fallback = user.isBlocked ? "Cleared by admin" : "Suspicious activity";
    const reason = window.prompt(promptText, fallback);
    if (reason === null) return;

    setBlocking(user.username);
    setActionMessage(null);
    try {
      const response = await fetch("/api/admin/block", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: user.username, action, reason }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (response.ok && data.ok) {
        setActionMessage({
          kind: "ok",
          text: `Account "${user.username}" ${action === "block" ? "blocked" : "unblocked"} — audit entry written.`,
        });
      } else {
        setActionMessage({ kind: "err", text: data.error ?? `Action failed (HTTP ${response.status}).` });
      }
    } catch (error) {
      setActionMessage({ kind: "err", text: "Network error: " + String(error) });
    } finally {
      setBlocking(null);
      await load();
    }
  }

  return (
    <>
      <div className="pagehead">
        <h1>
          Sentinel console <span className="panel-tag">admin</span>
        </h1>
        <p>
          Signed in as <b className="mono">{adminUsername}</b> (role: admin). Live feed refreshes every 3 seconds ·
          last update <span className="mono">{lastUpdated}</span>
        </p>
      </div>

      {authError && (
        <div className="error-box">
          <b>Not authorized.</b> The admin APIs require an admin session. Sign in again as <span className="mono">admin</span>.
        </div>
      )}

      {actionMessage && (
        <div className={actionMessage.kind === "ok" ? "ok-box" : "error-box"}>{actionMessage.text}</div>
      )}

      {/* ---------------------------------------------------------- stats */}
      <div className="statgrid">
        <div className="stat">
          <div className="k">Total attacks</div>
          <div className="v">{stats ? stats.totalAttacks : "—"}</div>
        </div>
        <div className="stat">
          <div className="k">Blocked attacks</div>
          <div className="v" style={{ color: "#8a0000" }}>
            {stats ? stats.blockedAttacks : "—"}
          </div>
        </div>
        <div className="stat">
          <div className="k">Accounts blocked</div>
          <div className="v">{stats ? stats.accountsBlocked : "—"}</div>
        </div>
        <div className="stat">
          <div className="k">Detection rate</div>
          <div className="v">
            {stats ? stats.detectionRate : "—"}
            <small> %</small>
          </div>
        </div>
        <div className="stat">
          <div className="k">Requests last minute</div>
          <div className="v">{stats ? stats.requestsLastMinute : "—"}</div>
        </div>
        <div className="stat">
          <div className="k">Total requests</div>
          <div className="v">{stats ? stats.totalRequests : "—"}</div>
        </div>
      </div>

      {stats && (
        <p className="small muted" style={{ marginTop: -4 }}>
          By type: IDOR <b>{stats.byType.IDOR}</b> · BRUTE FORCE <b>{stats.byType.BRUTE_FORCE}</b> · FLOOD{" "}
          <b>{stats.byType.FLOOD}</b> · total alerts stored <b>{stats.totalAlerts}</b> · allowed attacks{" "}
          <b>{stats.allowedAttacks}</b>
        </p>
      )}

      {/* --------------------------------------------------------- alerts */}
      <div className="box">
        <div className="box-title">
          Live alert feed
          <span className="sub">
            <span className="filter-row">
              <label htmlFor="alertFilter">type:</label>
              <select id="alertFilter" value={alertFilter} onChange={(event) => setAlertFilter(event.target.value)}>
                <option value="ALL">all</option>
                <option value="IDOR">IDOR</option>
                <option value="BRUTE_FORCE">BRUTE FORCE</option>
                <option value="FLOOD">FLOOD</option>
                <option value="AUTO_BLOCK">AUTO BLOCK</option>
              </select>
              <span className="muted">
                {alertCount} shown · auto-refresh 3s
              </span>
            </span>
          </span>
        </div>
        <div className="box-body flush">
          <div className="scroll">
            <table className="grid">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Type</th>
                  <th>Sev.</th>
                  <th>Actor</th>
                  <th>IP</th>
                  <th>Endpoint</th>
                  <th>Detail</th>
                  <th>Verdict</th>
                </tr>
              </thead>
              <tbody>
                {alerts.length === 0 && (
                  <tr>
                    <td colSpan={8} className="muted center pad">
                      No alerts yet. Log in as <span className="mono">hacker</span> and fire an attack.
                    </td>
                  </tr>
                )}
                {alerts.map((alert) => (
                  <tr key={alert.id}>
                    <td className="nowrap mono small">{time(alert.createdAt)}</td>
                    <td>{typeBadge(alert.type)}</td>
                    <td>{severityBadge(alert.severity)}</td>
                    <td className="mono">{alert.actorUsername}</td>
                    <td className="mono small">{alert.actorIp}</td>
                    <td className="mono small nowrap">{alert.endpoint}</td>
                    <td className="small" style={{ minWidth: 260 }}>
                      {alert.detail}
                    </td>
                    <td>
                      {alert.blocked ? (
                        <span className="badge blocked">blocked</span>
                      ) : (
                        <span className="badge allowed">allowed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------ attackers */}
      <div className="box">
        <div className="box-title">Attacker profiles</div>
            <div className="box-body flush">
              <table className="grid">
                <thead>
                  <tr>
                    <th>Actor</th>
                    <th>Role</th>
                    <th className="num">Hits</th>
                    <th>Types used</th>
                    <th>First seen</th>
                    <th>Last seen</th>
                    <th>Status</th>
                    <th className="mid">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {attackers.length === 0 && (
                    <tr>
                      <td colSpan={8} className="muted center pad">
                        No attacker activity recorded yet.
                      </td>
                    </tr>
                  )}
                  {attackers.map((attacker) => (
                    <tr key={attacker.username}>
                      <td className="mono">{attacker.username}</td>
                      <td className="small">{attacker.role}</td>
                      <td className="num">{attacker.hits}</td>
                      <td className="small">{attacker.types.join(", ") || "—"}</td>
                      <td className="small nowrap">{stamp(attacker.firstSeen)}</td>
                      <td className="small nowrap">{stamp(attacker.lastSeen)}</td>
                      <td className="small">
                        {attacker.isBlocked ? (
                          <>
                            <span className="status-bad">BLOCKED</span>
                            <div className="hint">{attacker.blockedReason}</div>
                          </>
                        ) : (
                          <span className="status-ok">active</span>
                        )}
                      </td>
                      <td className="mid">
                        <button
                          className={`btn small ${attacker.isBlocked ? "" : "danger"}`}
                          disabled={blocking === attacker.username || attacker.role === "unknown"}
                          onClick={() =>
                            toggleBlock({
                              id: 0,
                              username: attacker.username,
                              name: "",
                              role: attacker.role,
                              balance: 0,
                              accountNumber: "",
                              cardLast4: "",
                              isBlocked: attacker.isBlocked,
                              blockedAt: null,
                              blockedReason: attacker.blockedReason,
                              blockedBy: attacker.blockedBy,
                              lastActivity: attacker.lastSeen,
                            })
                          }
                        >
                          {blocking === attacker.username ? "…" : attacker.isBlocked ? "Unblock" : "Block"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
        </div>
      </div>

      {/* ---------------------------------------------------- threat chart */}
      <div className="box">
        <div className="box-title">Threat chart — attacks per minute (last 15 min)</div>
        <div className="box-body tight">
          <ThreatChart points={timeline} max={timelineMax} />
          <p className="hint" style={{ margin: "4px 0 0" }}>
            Bars count every request Sentinel classified as an attack, including blocked ones.
          </p>
        </div>
      </div>

      {/* -------------------------------------------------------- traffic */}
      <div className="box">
        <div className="box-title">
          Traffic log <span className="sub">last 100 requests</span>
        </div>
        <div className="box-body">
          <div className="filter-row" style={{ marginBottom: 8 }}>
            <label htmlFor="trafficFilter">
              <b>SHOW</b>
            </label>
            <select
              id="trafficFilter"
              value={trafficFilter}
              onChange={(event) => setTrafficFilter(event.target.value)}
            >
              <option value="all">all requests</option>
              <option value="attacks">attacks only</option>
              <option value="IDOR">IDOR only</option>
              <option value="BRUTE_FORCE">brute force only</option>
              <option value="FLOOD">flood only</option>
            </select>
            <span className="hint">{traffic.length} rows (admin polling is not recorded)</span>
          </div>

          <div className="scroll">
            <table className="grid">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Actor</th>
                  <th>IP</th>
                  <th>Method</th>
                  <th>Endpoint</th>
                  <th className="mid">Status</th>
                  <th>Classification</th>
                  <th>Verdict</th>
                </tr>
              </thead>
              <tbody>
                {traffic.length === 0 && (
                  <tr>
                    <td colSpan={8} className="muted center pad">
                      No traffic rows for this filter.
                    </td>
                  </tr>
                )}
                {traffic.map((row) => (
                  <tr key={row.id}>
                    <td className="nowrap mono small">{time(row.createdAt)}</td>
                    <td className="mono">
                      {row.actorUsername}
                      {row.attemptedUsername && row.attemptedUsername !== row.actorUsername && (
                        <div className="hint">→ {row.attemptedUsername}</div>
                      )}
                    </td>
                    <td className="mono small">{row.actorIp}</td>
                    <td className="mono small">{row.method}</td>
                    <td className="mono small">{row.endpoint}</td>
                    <td className={`mid mono ${row.status >= 400 ? "status-bad" : "status-ok"}`}>{row.status}</td>
                    <td className="small">
                      {row.isAttack ? (
                        row.attackType ? (
                          typeBadge(row.attackType)
                        ) : (
                          <span className="badge type">blocked traffic</span>
                        )
                      ) : (
                        <span className="muted">normal</span>
                      )}
                    </td>
                    <td>
                      {row.blocked ? (
                        <span className="badge blocked">blocked</span>
                      ) : (
                        <span className="badge allowed">allowed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ---------------------------------------------------------- users */}
      <div className="box">
        <div className="box-title">Users</div>
        <div className="box-body flush">
          <table className="grid">
            <thead>
              <tr>
                <th className="num">Id</th>
                <th>Username</th>
                <th>Name</th>
                <th>Role</th>
                <th className="num">Balance</th>
                <th>Status</th>
                <th>Last activity</th>
                <th className="mid">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 && (
                <tr>
                  <td colSpan={8} className="muted center pad">
                    Loading users…
                  </td>
                </tr>
              )}
              {users.map((user) => (
                <tr key={user.id}>
                  <td className="num mono">{user.id}</td>
                  <td className="mono">{user.username}</td>
                  <td>{user.name}</td>
                  <td className="small">{user.role}</td>
                  <td className="num">৳{Number(user.balance).toLocaleString()}</td>
                  <td className="small">
                    {user.isBlocked ? (
                      <>
                        <span className="status-bad">BLOCKED</span>
                        <div className="hint">
                          by {user.blockedBy} — {user.blockedReason}
                        </div>
                      </>
                    ) : (
                      <span className="status-ok">active</span>
                    )}
                  </td>
                  <td className="small nowrap">{stamp(user.lastActivity)}</td>
                  <td className="mid">
                    <button
                      className={`btn small ${user.isBlocked ? "" : "danger"}`}
                      disabled={blocking === user.username || user.role === "admin"}
                      onClick={() => toggleBlock(user)}
                    >
                      {blocking === user.username ? "…" : user.isBlocked ? "Unblock" : "Block"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="footer">
        WalletX Sentinel v2 · admin console · auto-block rules: 3 IDOR / 10 min · 5 failed logins / 5 min · 25
        requests / 10 s
      </div>
    </>
  );
}
