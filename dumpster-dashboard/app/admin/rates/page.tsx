import { requireAdmin } from "@/lib/auth";
import { getCostRates } from "@/lib/costs";
import { WASTE_STREAMS } from "@/lib/records";
import { updateCostRates } from "../../actions";
import Flash from "../Flash";

export const metadata = { title: "Cost Rates · Admin Panel" };

const STREAM_LABEL: Record<string, string> = { LANDFILL: "Landfill", RECYCLING: "Recycling", ORGANICS: "Organics" };

export default async function AdminRatesPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  // The layout's check alone isn't enough: Next.js renders the page alongside the layout.
  await requireAdmin();
  const sp = await searchParams;
  const rates = await getCostRates();
  return (
    <section className="card admin-narrow" id="rates">
      <h2>Cost per Pickup</h2>
      <p className="settings-help">
        Used by the <a href="/cost">Cost</a> page to estimate scheduled vs. actual spend. Real hauler bills are entered
        as invoices on the Cost page. Update these rates once the team has contract numbers.
      </p>
      <Flash message={sp.saved ? "Rates saved. The Cost page uses them right away." : null} clear={["saved"]} />
      <Flash message={sp.error ? "Enter a valid, non-negative dollar amount for every stream." : null} tone="error" clear={["error"]} />
      <form action={updateCostRates} className="record-form">
        {WASTE_STREAMS.map(stream => (
          <div key={stream}>
            <label htmlFor={`rate_${stream}`}>{STREAM_LABEL[stream] ?? stream} ($/pickup)</label>
            <input id={`rate_${stream}`} name={`rate_${stream}`} type="number" min={0} step="0.01" defaultValue={rates[stream]} required />
          </div>
        ))}
        <button className="btn" type="submit">Save Rates</button>
      </form>
    </section>
  );
}
