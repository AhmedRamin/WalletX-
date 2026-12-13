import Link from "next/link";
import { redirect } from "next/navigation";
import SiteHeader from "@/components/SiteHeader";
import { getCurrentUser } from "@/lib/auth";
import { homeForRole } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) redirect(user.isBlocked ? "/blocked" : homeForRole(user.role));

  return (
    <>
      <SiteHeader user={null} />
      <div className="shell">
        <div className="pagehead">
          <h1>
            WalletX Sentinel <span className="panel-tag">v2</span>
          </h1>
          <p>A wallet, an attacker console and a detection console — three separate roles, one MongoDB database.</p>
        </div>

        <div className="notice">
          <b>Classroom security demo.</b> Everything here uses fake money and fake accounts. One legacy API endpoint is
          deliberately vulnerable so you can show a real IDOR/BOLA leak before and after the fix.
        </div>

        <div className="cols">
          <div className="col">
            <div className="box">
              <div className="box-title">1. Customer panel</div>
              <div className="box-body">
                <p style={{ margin: "0 0 6px" }}>
                  A safe wallet: own balance, account number, card, recent transactions and a working transfer form.
                </p>
                <p className="small muted" style={{ margin: 0 }}>
                  A customer cannot read another customer&apos;s data. Any cross-account read is refused with
                  <span className="mono"> 403 forbidden</span> and reported to Sentinel.
                </p>
              </div>
            </div>
          </div>

          <div className="col">
            <div className="box">
              <div className="box-title">2. Attacker console</div>
              <div className="box-body">
                <p style={{ margin: "0 0 6px" }}>
                  A separate login fires IDOR, brute-force, flood and enumeration attacks at real endpoints and shows
                  the raw HTTP status and JSON.
                </p>
                <p className="small muted" style={{ margin: 0 }}>
                  Requires the <span className="mono">attacker</span> role — a normal customer cannot call the attack
                  routes.
                </p>
              </div>
            </div>
          </div>

          <div className="col">
            <div className="box">
              <div className="box-title">3. Admin console</div>
              <div className="box-body">
                <p style={{ margin: "0 0 6px" }}>
                  Live alerts, attacker profiles, request traffic, per-minute attack chart, manual blocking and
                  automatic blocking by threshold.
                </p>
                <p className="small muted" style={{ margin: 0 }}>
                  Every admin API checks the <span className="mono">admin</span> role against the database.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="box">
          <div className="box-title">Start here</div>
          <div className="box-body">
            <p style={{ margin: "0 0 8px" }}>
              Sign in as <b>imtiaz</b> (customer), <b>hacker</b> (attacker) or <b>admin</b>. The login page lists all
              demo credentials, including the other four customer accounts.
            </p>
            <Link href="/login" className="btn primary">
              Go to sign-in
            </Link>
          </div>
        </div>

        <div className="footer">
          WalletX Sentinel v2 · Next.js + MongoDB · rule-based detection demo
        </div>
      </div>
    </>
  );
}
