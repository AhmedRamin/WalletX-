import HackerConsole from "@/components/HackerConsole";
import SiteHeader from "@/components/SiteHeader";
import { requirePageRole } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

export default async function HackerPage() {
  const user = await requirePageRole("attacker");

  return (
    <>
      <SiteHeader user={user} />
      <div className="shell">
        <HackerConsole username={user.username} />
      </div>
    </>
  );
}
