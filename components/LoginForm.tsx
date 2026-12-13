"use client";

import { useState } from "react";

type DemoAccount = {
  kind: string;
  username: string;
  password: string;
  panel: string;
  note: string;
};

const DEMO_ACCOUNTS: DemoAccount[] = [
  { kind: "Customer", username: "imtiaz", password: "1234", panel: "/dashboard", note: "balance ৳5,000 — wallet owner" },
  { kind: "Customer", username: "shawon", password: "1234", panel: "/dashboard", note: "balance ৳12,000 — the victim" },
  { kind: "Hacker", username: "hacker", password: "hacker123", panel: "/hacker", note: "attack console (role: attacker)" },
  { kind: "Admin", username: "admin", password: "admin123", panel: "/admin", note: "Sentinel monitoring console" },
];

export default function LoginForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function useAccount(account: DemoAccount) {
    setUsername(account.username);
    setPassword(account.password);
    setError("");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        redirect?: string;
        error?: string;
        message?: string;
      };

      if (response.ok && data.ok) {
        window.location.assign(data.redirect ?? "/dashboard");
        return;
      }

      setError(data.message || data.error || `Login failed (HTTP ${response.status}).`);
      setBusy(false);
    } catch (err) {
      setError("Could not reach the server: " + String(err));
      setBusy(false);
    }
  }

  return (
    <>
      <div className="box login-box">
        <div className="box-title">Sign in to WalletX</div>
        <div className="box-body">
          {error && <div className="error-box">{error}</div>}

          <form onSubmit={submit}>
            <div className="formrow">
              <label className="lbl" htmlFor="username">
                Username
              </label>
              <input
                id="username"
                type="text"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                style={{ width: "100%" }}
                required
              />
            </div>

            <div className="formrow">
              <label className="lbl" htmlFor="password">
                Password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                style={{ width: "100%" }}
                required
              />
            </div>

            <div className="formrow">
              <button type="submit" className="btn primary" disabled={busy}>
                {busy ? "Checking…" : "Sign in"}
              </button>
            </div>

            <p className="hint" style={{ margin: 0 }}>
              Demo accounts on this page are for the classroom presentation. Passwords are stored as bcrypt
              hashes in MongoDB.
            </p>
          </form>
        </div>
      </div>

      <div className="box">
        <div className="box-title">
          Demo accounts <span className="sub">click &ldquo;use&rdquo; to fill the form</span>
        </div>
        <div className="box-body">
          <div className="demo-grid">
            {DEMO_ACCOUNTS.map((account) => (
              <div className="demo-card" key={account.username}>
                <h3>{account.kind}</h3>
                <div className="body">
                  <div>
                    user: <b>{account.username}</b>
                  </div>
                  <div>
                    pass: <b>{account.password}</b>
                  </div>
                  <div className="muted small">{account.note}</div>
                  <div style={{ marginTop: 5 }}>
                    <button type="button" className="btn small" onClick={() => useAccount(account)}>
                      use
                    </button>{" "}
                    <span className="small mono">{account.panel}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <p className="hint" style={{ margin: "8px 0 0" }}>
            All five customer accounts (<span className="mono">imtiaz, shawon, ritik, turjo, karim</span>) use
            password <span className="mono">1234</span>. Login redirects each role to its own panel.
          </p>
        </div>
      </div>
    </>
  );
}
