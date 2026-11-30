import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { mailConfigured } from "@/lib/mail";
import { readStaffLink } from "@/lib/staff";
import { shortDate } from "@/lib/time";
import { createStaff, deleteStaff, dismissStaffLink, sendStaffReset, setStaffActive, updateStaff } from "../../staffActions";
import ConfirmButton from "../ConfirmButton";
import Flash from "../Flash";
import ListFilter from "../ListFilter";

export const metadata = { title: "Staff · Admin Panel" };

const ROLE_LABEL = { ADMIN: "Admin", EMPLOYEE: "Employee" } as const;
const SAVED: Record<string, string> = {
  invited: "Account created. An email with a link to set their password is on its way.",
  "created-link": "Account created. Email isn't set up, so copy their set-password link below.",
  created: "Account created with the temporary password. Ask them to change it on Settings.",
  updated: "Changes saved.",
  "reset-sent": "Password reset email sent.",
  "reset-link": "Email isn't set up, so copy the link below and send it to them.",
  deactivated: "Account deactivated and signed out everywhere.",
  reactivated: "Account reactivated.",
  deleted: "Account deleted. Tasks assigned to them are now unassigned.",
};

export default async function AdminStaffPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; q?: string }> }) {
  const session = await requireAdmin();
  const sp = await searchParams;
  const [staff, shownLink] = await Promise.all([
    db.user.findMany({
      where: { role: { not: "DRIVER" } },
      orderBy: [{ active: "desc" }, { role: "asc" }, { username: "asc" }],
      include: { _count: { select: { tasksAssigned: { where: { done: false } } } } },
    }),
    readStaffLink(),
  ]);
  const emailOn = mailConfigured();
  const now = new Date();
  const active = staff.filter(s => s.active).length;
  const missingEmail = staff.filter(s => s.active && !s.email).length;
  const q = sp.q?.trim().slice(0, 100) ?? "";
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);

  return (
    <section className="card admin-section-card" id="staff">
      <div className="admin-card-head">
        <div>
          <h2>Staff <span className="admin-count">{active} active{staff.length > active ? ` · ${staff.length - active} deactivated` : ""}</span></h2>
          <p className="settings-help">
            Employees can use everything except this Admin Panel. Admins can use everything. Staff sign in with a username (or
            email) and password, and can reset a forgotten password by email. Drivers are managed on the <a href="/admin/drivers">Drivers</a> tab.
          </p>
        </div>
      </div>

      {!emailOn && (
        <p className="admin-callout settings-help">
          <b>Email isn&apos;t set up</b>, so invite and reset links are shown here to copy instead of being emailed. To send email,
          set <code>GMAIL_USER</code> and <code>GMAIL_APP_PASSWORD</code> (see the README).
        </p>
      )}

      {shownLink && (
        <div className="pin-reveal" role="status">
          <div>
            <div className="pin-reveal-label">
              {shownLink.purpose === "invite" ? "Set-password link" : "Password reset link"} for <b>{shownLink.username}</b> ({shownLink.email}).
              Send it to them yourself. It works once{shownLink.purpose === "invite" ? " and expires in 7 days" : " and expires in 30 minutes"}, and won&apos;t be shown again.
            </div>
            <input className="staff-link" readOnly value={shownLink.link} aria-label="Link to send" />
          </div>
          <form action={dismissStaffLink}><button className="btn btn-small" type="submit">Done</button></form>
        </div>
      )}

      <Flash message={sp.error ? sp.error.slice(0, 160) : null} tone="error" clear={["error"]} />
      <Flash message={sp.saved ? SAVED[sp.saved] ?? SAVED.updated : null} clear={["saved"]} />

      <details className="staff-add" open={staff.length < 2}>
        <summary className="btn">Add staff member</summary>
        <form action={createStaff} className="staff-form">
          <div>
            <label htmlFor="new-name">Full name</label>
            <input id="new-name" name="displayName" type="text" minLength={2} maxLength={60} required autoComplete="off" />
          </div>
          <div>
            <label htmlFor="new-username">Username</label>
            <input id="new-username" name="username" type="text" minLength={3} maxLength={32} pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{2,31}"
              title="3–32 letters, numbers, dots, dashes or underscores" required autoCapitalize="none" autoComplete="off" spellCheck={false} />
          </div>
          <div>
            <label htmlFor="new-email">Email</label>
            <input id="new-email" name="email" type="email" maxLength={254} required autoComplete="off" />
          </div>
          <div>
            <label htmlFor="new-role">Role</label>
            <select id="new-role" name="role" defaultValue="EMPLOYEE">
              <option value="EMPLOYEE">Employee</option>
              <option value="ADMIN">Admin</option>
            </select>
          </div>
          <fieldset className="staff-setup">
            <legend>Password</legend>
            <label><input type="radio" name="setup" value="invite" defaultChecked /> Email them a link to choose their own (recommended)</label>
            <label><input type="radio" name="setup" value="password" /> Set a temporary password</label>
            <input name="password" type="password" minLength={8} maxLength={200} autoComplete="new-password" placeholder="Temporary password (8+ characters)"
              aria-label="Temporary password" className="staff-temp-pw" />
          </fieldset>
          <button className="btn" type="submit">Add Staff Member</button>
        </form>
      </details>

      {missingEmail > 0 && (
        <p className="admin-callout settings-help">
          {missingEmail} active account{missingEmail === 1 ? " has" : "s have"} no email, so {missingEmail === 1 ? "it" : "they"} can&apos;t reset a
          forgotten password. Add one with <b>Edit</b>.
        </p>
      )}

      {staff.length > 3 && (
        <ListFilter tableId="staff-table" total={staff.length} noun={["person", "people"]} initial={q}
          placeholder="Search by name, username or email"
          facets={[{ key: "status", label: "Role", options: [
            { value: "ADMIN", label: "Admins" }, { value: "EMPLOYEE", label: "Employees" }, { value: "inactive", label: "Deactivated" },
          ] }]} />
      )}

      <div className="table-wrap">
        <table className="admin-table" id="staff-table">
          <thead>
            <tr><th>Name</th><th>Username</th><th>Email</th><th>Role</th><th>Status</th><th>Last sign-in</th><th><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {staff.map(s => {
              const me = s.id === session.uid;
              const locked = !!s.lockedUntil && s.lockedUntil > now;
              const status = !s.active ? "inactive" : !s.passwordHash ? "invited" : locked ? "locked" : "active";
              const search = `${s.displayName ?? ""} ${s.username} ${s.email ?? ""}`;
              const name = s.displayName ?? s.username;
              return (
                <tr key={s.id} className={s.active ? "" : "row-muted"} data-search={search} data-status={s.active ? s.role : "inactive"}
                  hidden={words.length > 0 && !words.every(w => search.toLowerCase().includes(w))}>
                  <td>{s.displayName ?? <span className="cell-none">Not set</span>}{me && <span className="cell-sub">You</span>}</td>
                  <td><code>{s.username}</code></td>
                  <td>{s.email ?? <span className="admin-status admin-status-locked">Missing</span>}</td>
                  <td>{ROLE_LABEL[s.role as "ADMIN" | "EMPLOYEE"]}</td>
                  <td>
                    <span className={`admin-status admin-status-${status === "invited" ? "locked" : status}`}>
                      {status === "inactive" ? "Deactivated" : status === "invited" ? "Invite sent" : status === "locked" ? "Locked" : "Active"}
                    </span>
                  </td>
                  <td>{s.lastLoginAt ? shortDate(s.lastLoginAt) : "Never"}</td>
                  <td className="row-actions">
                    <details className="admin-rename staff-edit">
                      <summary>Edit</summary>
                      <form action={updateStaff}>
                        <input type="hidden" name="id" value={s.id} />
                        <input name="displayName" type="text" defaultValue={s.displayName ?? ""} minLength={2} maxLength={60} required aria-label={`Full name for ${s.username}`} placeholder="Full name" />
                        <input name="email" type="email" defaultValue={s.email ?? ""} maxLength={254} required aria-label={`Email for ${s.username}`} placeholder="Email" />
                        <select name="role" defaultValue={s.role} aria-label={`Role for ${s.username}`} disabled={me} title={me ? "Another admin has to change your role" : undefined}>
                          <option value="EMPLOYEE">Employee</option>
                          <option value="ADMIN">Admin</option>
                        </select>
                        {me && <input type="hidden" name="role" value={s.role} />}
                        <button className="btn btn-small" type="submit">Save</button>
                      </form>
                    </details>
                    {s.active && s.email && !me && (
                      <form action={sendStaffReset}>
                        <input type="hidden" name="id" value={s.id} />
                        <ConfirmButton label={s.passwordHash ? "Reset password" : "Resend invite"} confirmLabel={emailOn ? "Send email" : "Make link"} danger={false}
                          question={s.passwordHash ? `Send ${name} a password reset link?` : `Send ${name} a new invite link?`} />
                      </form>
                    )}
                    {!me && (
                      <form action={setStaffActive}>
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="active" value={s.active ? "false" : "true"} />
                        {s.active
                          ? <ConfirmButton label="Deactivate" question={`Deactivate ${name}? They're signed out right away.`} />
                          : <button className="btn btn-secondary btn-small" type="submit">Reactivate</button>}
                      </form>
                    )}
                    {!me && (
                      <form action={deleteStaff}>
                        <input type="hidden" name="id" value={s.id} />
                        <ConfirmButton label="Delete" confirmLabel="Delete for good" name="confirm" value="yes"
                          question={`Delete ${name}? This can't be undone.${s._count.tasksAssigned ? ` Their ${s._count.tasksAssigned} open task${s._count.tasksAssigned === 1 ? "" : "s"} become unassigned.` : ""}`} />
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="settings-help" style={{ marginBottom: 0 }}>
        Deactivating, deleting or changing someone&apos;s role signs them out right away, and so does a password reset once they use the link. You can&apos;t
        remove or demote yourself, or the last active admin. Every change is recorded in the <a href="/admin/audit">audit log</a>.
      </p>
    </section>
  );
}
