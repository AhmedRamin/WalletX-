import { redirect } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import SiteHeader from "@/components/SiteHeader";
import { getCurrentUser } from "@/lib/auth";
import { homeForRole } from "@/lib/session";

export const dynamic = "force-dynamic";

function fmt(date: Date | null): string {
  if (!date) return "—";
  return new Date(date).toLocaleString("en-GB", { hour12: false });
}

export default async function BlockedPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.isBlocked) redirect(homeForRole(user.role));

  return (
    <>
      <SiteHeader user={user} />
      <div className="shell">
        <div className="pagehead">
          <h1>Account blocked</h1>
          <p>Sentinel has blocked this account. All panels and APIs are closed until an administrator unblocks it.</p>
        </div>

        <div className="box" style={{ maxWidth: 640 }}>
          <div className="box-title">Block details</div>
          <div className="box-body">
            <div className="error-box">
              <b>403 — account_blocked.</b> Requests from this account are refused and recorded as blocked traffic.
            </div>

            <table className="kv">
              <tbody>
                <tr>
                  <td className="k">Username</td>
                  <td className="v mono">{user.username}</td>
                </tr>
                <tr>
                  <td className="k">Reason</td>
                  <td className="v">{user.blockedReason ?? "No reason recorded"}</td>
                </tr>
                <tr>
                  <td className="k">Blocked by</td>
                  <td className="v">{user.blockedBy === "auto" ? "Sentinel (automatic rule)" : user.blockedBy ?? "—"}</td>
                </tr>
                <tr>
                  <td className="k">Blocked at</td>
                  <td className="v">{fmt(user.blockedAt)}</td>
                </tr>
              </tbody>
            </table>

            <p className="small muted" style={{ marginTop: 10 }}>
              In this demo blocks are permanent until the admin unblocks the account from the Users table. Sign out if
              you want to log in with a different demo account.
            </p>

            <LogoutButton label="Sign out and switch account" />
          </div>
        </div>
      </div>
    </>
  );
}
