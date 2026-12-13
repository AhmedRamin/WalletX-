import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import SendMoneyForm from "@/components/SendMoneyForm";
import { getDb } from "@/lib/db";
import { requirePageRole } from "@/lib/page-guard";
import type { Transaction } from "@/lib/types";

export const dynamic = "force-dynamic";

function fmt(date: Date): string {
  return new Date(date).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default async function DashboardPage() {
  const user = await requirePageRole("user");
  const db = await getDb();

  // Only the signed-in customer's own rows — filtered by the session id.
  const transactions = await db
    .collection<Transaction>("transactions")
    .find({ $or: [{ fromUserId: user.id }, { toUserId: user.id }] })
    .sort({ createdAt: -1 })
    .limit(8)
    .toArray();

  return (
    <>
      <SiteHeader user={user} />
      <div className="shell">
        <div className="pagehead">
          <h1>
            My wallet <span className="panel-tag">customer</span>
          </h1>
          <p>
            Signed in as <b>{user.name}</b> (<span className="mono">{user.username}</span>). This panel only ever
            shows your own account.
          </p>
        </div>

        <div className="cols">
          <div className="col wide">
            <div className="box">
              <div className="box-title">
                Account summary <span className="sub">live from MongoDB</span>
              </div>
              <div className="box-body">
                <div className="cols">
                  <div className="col">
                    <div className="small muted">AVAILABLE BALANCE</div>
                    <div className="big-balance">
                      ৳{user.balance.toLocaleString()} <small>BDT</small>
                    </div>
                    <div className="divider" />
                    <table className="kv">
                      <tbody>
                        <tr>
                          <td className="k">Account number</td>
                          <td className="v mono">{user.accountNumber}</td>
                        </tr>
                        <tr>
                          <td className="k">Card</td>
                          <td className="v mono">•••• •••• •••• {user.cardLast4}</td>
                        </tr>
                        <tr>
                          <td className="k">Customer id</td>
                          <td className="v mono">{user.id}</td>
                        </tr>
                        <tr>
                          <td className="k">Status</td>
                          <td className="v">
                            <span className="status-ok">ACTIVE</span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="col">
                    <div className="small muted">YOUR BALANCE API</div>
                    <p className="small" style={{ marginTop: 4 }}>
                      The customer panel calls only the session-scoped balance endpoint:
                    </p>
                    <p className="mono small" style={{ margin: "0 0 6px" }}>
                      <Link href="/api/balance" target="_blank">
                        GET /api/balance
                      </Link>
                    </p>
                    <p className="small muted">
                      There is no endpoint link here that accepts somebody else&apos;s id. Cross-account reads are
                      refused by <span className="mono">/api/v1/users/[id]/balance</span> and reported to Sentinel.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="box">
              <div className="box-title">Recent transactions</div>
              <div className="box-body flush">
                <table className="grid">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Direction</th>
                      <th>Counterparty</th>
                      <th>Note</th>
                      <th className="num">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.length === 0 && (
                      <tr>
                        <td colSpan={5} className="muted center">
                          No transactions yet.
                        </td>
                      </tr>
                    )}
                    {transactions.map((tx) => {
                      const incoming = tx.toUserId === user.id;
                      return (
                        <tr key={String(tx._id ?? tx.id)}>
                          <td className="nowrap small">{fmt(tx.createdAt)}</td>
                          <td>
                            <span className={incoming ? "status-ok" : "status-warn"}>
                              {incoming ? "IN" : "OUT"}
                            </span>
                          </td>
                          <td className="mono">{incoming ? tx.fromUsername : tx.toUsername}</td>
                          <td>{tx.note}</td>
                          <td className={`num ${incoming ? "status-ok" : "status-warn"}`}>
                            {incoming ? "+" : "−"}৳{Number(tx.amount).toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="col">
            <div className="box">
              <div className="box-title">Send money</div>
              <div className="box-body">
                <SendMoneyForm ownBalance={user.balance} />
                <p className="hint" style={{ marginTop: 8, marginBottom: 0 }}>
                  Demo recipients: <span className="mono">shawon, turjo, karim, ritik</span>. Transfers update both
                  balances atomically and write a transaction row.
                </p>
              </div>
            </div>

            <div className="box">
              <div className="box-title">Security notice</div>
              <div className="box-body">
                <p className="small" style={{ margin: 0 }}>
                  Your session is an HMAC-signed cookie. Every API call re-checks your account and block status in the
                  database — not just the cookie.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="footer">WalletX Sentinel v2 · customer panel</div>
      </div>
    </>
  );
}
