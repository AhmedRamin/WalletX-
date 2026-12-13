import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import { getCurrentUser } from "@/lib/auth";
import { homeForRole } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ForbiddenPage() {
  const user = await getCurrentUser();

  return (
    <>
      <SiteHeader user={user} />
      <div className="shell">
        <div className="pagehead">
          <h1>403 — Forbidden</h1>
          <p>Your account does not have access to this panel.</p>
        </div>
        <div className="box">
          <div className="box-title">Access denied</div>
          <div className="box-body">
            <p>
              Sentinel separates roles: customers use <span className="mono">/dashboard</span>, the attacker uses{" "}
              <span className="mono">/hacker</span>, and only the administrator may open{" "}
              <span className="mono">/admin</span>.
            </p>
            <p className="small muted">
              The role check is performed on the server against the <span className="mono">users</span> collection;
              editing a cookie is not enough.
            </p>
            <Link className="btn" href={user ? homeForRole(user.role) : "/login"}>
              Back to my panel
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
