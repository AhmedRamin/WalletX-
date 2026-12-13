"use client";

import { useState } from "react";

export default function LogoutButton({ label = "Sign out" }: { label?: string }) {
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/logout", { method: "POST" });
    } catch {
      // ignore — the cookie is cleared server-side when the request arrives
    }
    window.location.assign("/login");
  }

  return (
    <button type="button" className="linklike" onClick={logout} disabled={busy}>
      {busy ? "Signing out…" : label}
    </button>
  );
}
