import type { PickupRecord, TaskPriority } from "@prisma/client";
import { db } from "@/lib/db";
import { STREAM_LABEL } from "@/lib/records";
import { addDays, dayKey, parseDay, shortDate } from "@/lib/time";

// Turns what drivers report on a pickup into follow-up tasks, the way an
// operations team would triage them. Each problem has a key (rule + bin
// location + stream); while a task for that key is open, new reports are added
// to it instead of creating duplicates.

export type AutoRule =
  | "maintenance" | "missed" | "overflow" | "contamination" | "repeat-overflow" | "underused"
  | `comment:${CommentCategory}`;

export type CommentCategory = "safety" | "access" | "damage" | "pests" | "bulky" | "request";

type Draft = {
  rule: AutoRule;
  key: string;
  title: string;
  detail: string;
  priority: TaskPriority;
  dueInDays: number;
};

export const RULE_LABEL: Record<string, string> = {
  maintenance: "Maintenance report",
  missed: "Missed pickup",
  overflow: "Overflow",
  contamination: "Contamination",
  "repeat-overflow": "Repeated overflow",
  underused: "Under-used bin",
  "comment:safety": "Safety comment",
  "comment:access": "Access comment",
  "comment:damage": "Damage comment",
  "comment:pests": "Pests/odor comment",
  "comment:bulky": "Bulky items comment",
  "comment:request": "Driver request",
};

// Checked in order; the first category whose words appear in the comment wins,
// so the most urgent category is listed first.
const COMMENT_RULES: { category: CommentCategory; words: RegExp; priority: TaskPriority; dueInDays: number; title: string }[] = [
  {
    category: "safety",
    words: /\b(fire|smok\w*|burn\w*|hazard\w*|needles?|sharps|syringes?|chemicals?|biohazard|unsafe|danger\w*|injur\w*|spill\w*|leak\w*|asbestos|battery|batteries)\b/i,
    priority: "HIGH", dueInDays: 0, title: "Safety hazard reported",
  },
  {
    category: "access",
    words: /\b(blocked|block(s|ing)?|locked|gate|parked|no access|can'?t (get|reach|access)|couldn'?t (get|reach|access)|construction|fenced|obstruct\w*)\b/i,
    priority: "HIGH", dueInDays: 1, title: "Bin access problem",
  },
  {
    category: "damage",
    words: /\b(broken|broke|damaged?|crack\w*|lid|wheels?|hinges?|missing|replace\w*|repair\w*|bent|dent\w*|graffiti|vandal\w*|hole)\b/i,
    priority: "NORMAL", dueInDays: 3, title: "Bin damage reported",
  },
  {
    category: "pests",
    words: /\b(rats?|rodents?|mice|mouse|pests?|bugs|roaches?|flies|maggots?|smell\w*|odou?r|stinks?|stench)\b/i,
    priority: "NORMAL", dueInDays: 2, title: "Pests or odor reported",
  },
  {
    category: "bulky",
    words: /\b(bulky|furniture|couch|sofa|mattress\w*|e-?waste|electronics?|appliances?|tires?|pallets?|boxes|cardboard|outside the bin|piled|extra bags?)\b/i,
    priority: "NORMAL", dueInDays: 2, title: "Bulky or extra waste to collect",
  },
  {
    category: "request",
    words: /\b(need(s|ed)?|request\w*|more bins?|another bin|bigger|larger|more often|extra pickups?|schedule)\b/i,
    priority: "LOW", dueInDays: 7, title: "Driver request to review",
  },
];

export function classifyComment(text: string | null | undefined) {
  if (!text?.trim()) return null;
  return COMMENT_RULES.find(r => r.words.test(text)) ?? null;
}

const where = (r: PickupRecord) => `${r.building} (${r.location}, ${STREAM_LABEL[r.wasteStream] ?? r.wasteStream})`;

// The tasks one pickup calls for, before de-duplication.
export function draftsForPickup(r: PickupRecord): Draft[] {
  const at = `${r.location}:${r.wasteStream}`;
  const drafts: Draft[] = [];
  if (!r.serviceCompleted) {
    drafts.push({
      rule: "missed", key: `missed:${at}`, priority: "HIGH", dueInDays: 0,
      title: `Missed pickup: ${where(r)}`,
      detail: `Not serviced${r.serviceNotCompletedReason ? `: ${r.serviceNotCompletedReason}` : ""}.`,
    });
  }
  if (r.maintenanceIssue) {
    drafts.push({
      rule: "maintenance", key: `maintenance:${at}`, priority: "NORMAL", dueInDays: 2,
      title: `Repair or inspect bin: ${where(r)}`,
      detail: `Maintenance issue${r.maintenanceNotes ? `: ${r.maintenanceNotes}` : ""}.`,
    });
  }
  if (r.overflow) {
    drafts.push({
      rule: "overflow", key: `overflow:${at}`, priority: "HIGH", dueInDays: 0,
      title: `Clean up overflow: ${where(r)}`,
      detail: `Bin overflowing at ${r.fullnessPercent}% full.`,
    });
  }
  if (r.contamination === "A_LOT") {
    drafts.push({
      rule: "contamination", key: `contamination:${at}`, priority: "LOW", dueInDays: 7,
      title: `Contamination outreach/signage: ${where(r)}`,
      detail: "Heavy contamination reported.",
    });
  }
  const c = classifyComment(r.comments);
  const overflowTask = drafts.find(d => d.rule === "overflow");
  if (c?.category === "bulky" && overflowTask) {
    // "Waste piled outside the bin" describes the overflow itself: one task, not two.
    overflowTask.detail += ` Driver comment: “${r.comments!.trim().slice(0, 300)}”`;
  } else if (c) {
    drafts.push({
      rule: `comment:${c.category}`, key: `comment:${c.category}:${r.location}`, priority: c.priority, dueInDays: c.dueInDays,
      title: `${c.title}: ${r.building} (${r.location})`,
      detail: `Driver comment: “${r.comments!.trim().slice(0, 300)}”`,
    });
  }
  return drafts;
}

const RANK: Record<TaskPriority, number> = { LOW: 0, NORMAL: 1, HIGH: 2 };
const MAX_NOTES = 2000;
const marker = (recordId: number) => `[pickup #${recordId}]`;

// Keeps the first line (what the task is about) and the newest report lines.
function appendNote(notes: string | null, line: string) {
  const lines = [...(notes ?? "").split("\n").filter(Boolean), line];
  while (lines.join("\n").length > MAX_NOTES && lines.length > 2) lines.splice(1, 1);
  return lines.join("\n").slice(0, MAX_NOTES);
}

export type SyncResult = { created: number; updated: number; resolved: number };

async function applyDraft(r: PickupRecord, d: Draft, result: SyncResult) {
  const line = `${shortDate(r.collectionDate)} · ${r.driverName}: ${d.detail} ${marker(r.id)}`;
  // Already applied (e.g. a re-scan): this pickup's marker is on a task for this problem.
  if (await db.task.findFirst({ where: { autoKey: d.key, notes: { contains: marker(r.id) } }, select: { id: true } })) return;

  const due = addDays(parseDay(dayKey(r.collectionDate))!, d.dueInDays);
  const open = await db.task.findFirst({ where: { autoKey: d.key, done: false }, orderBy: { id: "desc" } });
  if (open) {
    await db.task.update({
      where: { id: open.id },
      data: {
        notes: appendNote(open.notes, `Reported again ${line}`),
        priority: RANK[d.priority] > RANK[open.priority] ? d.priority : undefined,
        dueDate: !open.dueDate || due < open.dueDate ? due : undefined,
        recordId: r.id,
      },
    });
    result.updated++;
    return;
  }
  await db.task.create({
    data: {
      title: d.title.slice(0, 200),
      notes: appendNote(null, `Auto-created from a pickup. ${line}`),
      dueDate: due,
      building: r.building,
      location: r.location,
      priority: d.priority,
      autoRule: d.rule,
      autoKey: d.key,
      recordId: r.id,
    },
  });
  result.created++;
}

// Patterns across recent pickups at the same bin, not just this one.
async function patternDrafts(r: PickupRecord): Promise<Draft[]> {
  const same = { location: r.location, wasteStream: r.wasteStream };
  const since = addDays(r.collectionDate, -14);
  const [overflows, recent] = await Promise.all([
    db.pickupRecord.count({ where: { ...same, overflow: true, collectionDate: { gte: since, lte: r.collectionDate } } }),
    db.pickupRecord.findMany({ where: { ...same, collectionDate: { lte: r.collectionDate } }, orderBy: { collectionDate: "desc" }, take: 6, select: { fullnessPercent: true } }),
  ]);
  const drafts: Draft[] = [];
  const at = `${r.location}:${r.wasteStream}`;
  if (r.overflow && overflows >= 3) {
    drafts.push({
      rule: "repeat-overflow", key: `repeat-overflow:${at}`, priority: "NORMAL", dueInDays: 7,
      title: `Review pickup schedule (keeps overflowing): ${where(r)}`,
      detail: `${overflows} overflows in the last 14 days. Consider more pickups or a bigger container.`,
    });
  }
  if (recent.length >= 6 && recent.every(p => p.fullnessPercent <= 25)) {
    drafts.push({
      rule: "underused", key: `underused:${at}`, priority: "LOW", dueInDays: 14,
      title: `Consider fewer pickups: ${where(r)}`,
      detail: "The last 6 pickups were 25% full or less.",
    });
  }
  return drafts;
}

// A completed pickup closes the open missed-pickup task for that bin.
async function resolveMissed(r: PickupRecord, result: SyncResult) {
  if (!r.serviceCompleted) return;
  const open = await db.task.findMany({
    where: { autoKey: `missed:${r.location}:${r.wasteStream}`, done: false, createdAt: { lte: new Date() } },
  });
  for (const t of open) {
    // Only a pickup after the miss resolves it (matters when re-scanning history).
    const missedRecord = t.recordId ? await db.pickupRecord.findUnique({ where: { id: t.recordId }, select: { collectionDate: true } }) : null;
    if (missedRecord && missedRecord.collectionDate >= r.collectionDate) continue;
    await db.task.update({
      where: { id: t.id },
      data: { done: true, doneAt: new Date(), notes: appendNote(t.notes, `Closed automatically: serviced ${shortDate(r.collectionDate)} by ${r.driverName} ${marker(r.id)}`) },
    });
    result.resolved++;
  }
}

// Creates/updates the tasks for one pickup. Never throws: a task problem must
// not lose the driver's pickup.
export async function syncTasksForPickup(recordId: number): Promise<SyncResult> {
  const result: SyncResult = { created: 0, updated: 0, resolved: 0 };
  try {
    const r = await db.pickupRecord.findUnique({ where: { id: recordId } });
    if (!r) return result;
    await resolveMissed(r, result);
    for (const d of [...draftsForPickup(r), ...(await patternDrafts(r))]) await applyDraft(r, d, result);
  } catch (err) {
    console.error("[autoTasks] failed for pickup", recordId, err);
  }
  return result;
}

// Backfill: runs the rules over past pickups, oldest first. Safe to repeat.
export async function scanRecentPickups(days = 30): Promise<SyncResult & { pickups: number }> {
  const since = addDays(new Date(), -days);
  const ids = await db.pickupRecord.findMany({ where: { collectionDate: { gte: since } }, orderBy: { collectionDate: "asc" }, select: { id: true } });
  const total: SyncResult & { pickups: number } = { created: 0, updated: 0, resolved: 0, pickups: ids.length };
  for (const { id } of ids) {
    const r = await syncTasksForPickup(id);
    total.created += r.created; total.updated += r.updated; total.resolved += r.resolved;
  }
  return total;
}
