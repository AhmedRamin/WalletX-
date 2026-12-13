import { redirect } from "next/navigation";
import LoginForm from "@/components/LoginForm";
import SiteHeader from "@/components/SiteHeader";
import { getCurrentUser } from "@/lib/auth";
import { homeForRole } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(user.isBlocked ? "/blocked" : homeForRole(user.role));

  return (
    <>
      <SiteHeader user={null} />
      <div className="shell">
        <div className="pagehead">
          <h1>Sign in</h1>
          <p>Three roles, three panels. Use a demo account below to switch quickly during the presentation.</p>
        </div>
        <LoginForm />
        <div className="footer">WalletX Sentinel v2 · demo credentials are public on purpose</div>
      </div>
    </>
  );
}
