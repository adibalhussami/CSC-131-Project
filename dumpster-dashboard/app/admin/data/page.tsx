import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { clearData } from "../../actions";
import Flash from "../Flash";

export const metadata = { title: "Data · Admin Panel" };

export default async function AdminDataPage({ searchParams }: { searchParams: Promise<{ error?: string; cleared?: string }> }) {
  // The layout's check alone isn't enough: Next.js renders the page alongside the layout.
  await requireAdmin();
  const sp = await searchParams;
  const [recordCount, demoRecordCount, binCount, demoBinCount] = await Promise.all([
    db.pickupRecord.count(),
    db.pickupRecord.count({ where: { isDemo: true } }),
    db.bin.count(),
    db.bin.count({ where: { isDemo: true } }),
  ]);
  const [clearedRecords, clearedBins] = (sp.cleared ?? "").split(".").map(Number);

  return (
    <section className="card admin-narrow" id="data">
      <h2>Data</h2>
      <p className="settings-help">
        {recordCount} pickup record{recordCount === 1 ? "" : "s"} ({demoRecordCount} demo) and {binCount} bin{binCount === 1 ? "" : "s"} ({demoBinCount} demo).
        Demo data is what <code>npm run seed</code> creates. Deleting can&apos;t be undone, so{" "}
        <a href="/records">export the records to CSV</a> first if you might want them.
      </p>
      {sp.cleared !== undefined && (
        <p className="banner">Deleted {clearedRecords || 0} pickup record{clearedRecords === 1 ? "" : "s"} and {clearedBins || 0} bin{clearedBins === 1 ? "" : "s"}.</p>
      )}
      <Flash message={sp.error ? "Type DELETE in capital letters to confirm." : null} tone="error" clear={["error"]} />
      <form action={clearData} className="record-form danger-form">
        <fieldset>
          <legend>What to delete</legend>
          <label className="radio-row"><input type="radio" name="scope" value="demo" defaultChecked /> Demo data only ({demoRecordCount} records, {demoBinCount} bins)</label>
          <label className="radio-row"><input type="radio" name="scope" value="records" /> All pickup records ({recordCount}), keep bins</label>
          <label className="radio-row"><input type="radio" name="scope" value="all" /> Everything: all records and all bins</label>
        </fieldset>
        <div>
          <label htmlFor="confirm">Type DELETE to confirm</label>
          <input id="confirm" name="confirm" type="text" autoComplete="off" required pattern="DELETE" />
        </div>
        <button className="btn btn-danger" type="submit">Delete</button>
      </form>
      <p className="settings-help" style={{ marginBottom: 0 }}>
        Logins, drivers, buildings and cost rates are never deleted here.
      </p>
    </section>
  );
}
