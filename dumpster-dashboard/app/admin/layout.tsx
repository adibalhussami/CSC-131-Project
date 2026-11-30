import { requireAdmin } from "@/lib/auth";
import AdminTabs from "./AdminTabs";
import "./admin.css";

export const metadata = { title: "Admin Panel" };

// Everything only an admin can change lives under /admin, one tab per kind of
// thing being managed. Personal preferences are on /settings instead.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <main>
      <h1 className="page-title">Admin Panel</h1>
      <p className="page-intro">Manage the campus setup: where bins are, who drives, what pickups cost, and the stored data.</p>
      <AdminTabs />
      {children}
    </main>
  );
}
