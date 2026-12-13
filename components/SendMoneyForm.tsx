"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function SendMoneyForm({ ownBalance }: { ownBalance: number }) {
  const router = useRouter();
  const [toUsername, setToUsername] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);

    try {
      const response = await fetch("/api/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toUsername, amount: Number(amount), note }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string; message?: string; newBalance?: number };

      if (response.ok && data.ok) {
        setMessage({
          kind: "ok",
          text: `Sent ৳${Number(amount).toLocaleString()} to ${toUsername}. New balance: ৳${Number(
            data.newBalance ?? 0,
          ).toLocaleString()}.`,
        });
        setAmount("");
        setNote("");
        router.refresh();
      } else {
        setMessage({ kind: "err", text: data.message || data.error || `Transfer failed (HTTP ${response.status}).` });
      }
    } catch (err) {
      setMessage({ kind: "err", text: "Network error: " + String(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      {message && <div className={message.kind === "ok" ? "ok-box" : "error-box"}>{message.text}</div>}

      <div className="formrow">
        <label className="lbl" htmlFor="toUsername">
          Recipient username
        </label>
        <input
          id="toUsername"
          type="text"
          value={toUsername}
          onChange={(event) => setToUsername(event.target.value)}
          placeholder="e.g. shawon"
          style={{ width: "100%" }}
          required
        />
      </div>

      <div className="formrow">
        <label className="lbl" htmlFor="amount">
          Amount (BDT)
        </label>
        <input
          id="amount"
          type="number"
          min="1"
          step="1"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          style={{ width: 140 }}
          required
        />
        <span className="hint" style={{ marginLeft: 8 }}>
          available ৳{ownBalance.toLocaleString()}
        </span>
      </div>

      <div className="formrow">
        <label className="lbl" htmlFor="note">
          Note (optional)
        </label>
        <input
          id="note"
          type="text"
          value={note}
          maxLength={80}
          onChange={(event) => setNote(event.target.value)}
          placeholder="e.g. lunch"
          style={{ width: "100%" }}
        />
      </div>

      <button type="submit" className="btn primary" disabled={busy}>
        {busy ? "Sending…" : "Send money"}
      </button>
    </form>
  );
}
