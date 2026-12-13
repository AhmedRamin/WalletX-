import Link from "next/link";
import type { SessionUser } from "@/lib/auth";
import LogoutButton from "./LogoutButton";

const ROLE_LABEL: Record<string, string> = {
  user: "customer",
  attacker: "attacker",
  admin: "administrator",
};

export default function SiteHeader({ user }: { user: SessionUser | null }) {
  return (
    <div className="topbar">
      <div className="topbar-inner">
        <Link href={user ? (user.role === "admin" ? "/admin" : user.role === "attacker" ? "/hacker" : "/dashboard") : "/"} className="brand">
          WalletX <small>Sentinel v2</small>
        </Link>

        <div className="topnav">
          {user?.role === "user" && <Link href="/dashboard">My Wallet</Link>}
          {user?.role === "attacker" && <Link href="/hacker">Attack Console</Link>}
          {user?.role === "admin" && <Link href="/admin">Admin Console</Link>}

          {user ? (
            <>
              <span className="who">
                <b>{user.username}</b> · {ROLE_LABEL[user.role] ?? user.role}
                {user.isBlocked ? " · BLOCKED" : ""}
              </span>
              <LogoutButton />
            </>
          ) : (
            <Link href="/login">Sign in</Link>
          )}
        </div>
      </div>
    </div>
  );
}
