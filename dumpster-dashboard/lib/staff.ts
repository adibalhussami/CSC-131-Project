import { cookies } from "next/headers";

// Holds a just-made invite or reset link so the Staff tab can show it to the
// admin once, when it couldn't be emailed. Scoped to /admin/staff, 10 minutes.
export const STAFF_LINK_COOKIE = "staff_link";

export type StaffLink = { username: string; email: string; link: string; purpose: "invite" | "reset" };

export async function readStaffLink(): Promise<StaffLink | null> {
  const raw = (await cookies()).get(STAFF_LINK_COOKIE)?.value;
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return typeof v?.username === "string" && typeof v?.link === "string" && /^https?:\/\//.test(v.link) ? v : null;
  } catch {
    return null;
  }
}
