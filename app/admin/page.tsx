import AdminConsole from "@/components/AdminConsole";
import SiteHeader from "@/components/SiteHeader";
import { requirePageRole } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await requirePageRole("admin");

  return (
    <>
      <SiteHeader user={user} />
      <div className="shell">
        <AdminConsole adminUsername={user.username} />
      </div>
    </>
  );
}
