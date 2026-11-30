"use server";

import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ContaminationLevel, WasteStream } from "@prisma/client";
import { db } from "@/lib/db";
import { clearSession, createSession, requireAdmin, requireFieldUser, requireUser, safeReturnTo } from "@/lib/auth";
import { LOCATIONS } from "@/lib/catalog";
import { CONTAINER_SIZES, CONTAMINATION_LEVELS, WASTE_STREAMS } from "@/lib/records";
import { csvToRecords } from "@/lib/csv";
import { BIN_CODE, normalizeCode } from "@/lib/bin-code";
import { driverSlug, NEW_PIN_COOKIE, type NewPin } from "@/lib/drivers";
import { findLocation, getLocations, isCatalogLocation } from "@/lib/buildings";
import { START_PAGE_COOKIE, START_PAGES } from "./theme";
import { PICKUP_MESSAGES, type PickupField, type PickupResult } from "./records/new/pickupTypes";
import { audit, clientIp } from "@/lib/audit";
import { syncTasksForPickup } from "@/lib/autoTasks";
import { isRateLimited, rateLimit } from "@/lib/rateLimit";
import { normalizeEmail } from "@/lib/accounts";
import { sendMail } from "@/lib/mail";
import { notifyPasswordChanged } from "@/lib/passwordReset";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
// Forms send the location name; only active locations (Settings > Buildings) are accepted.
const locationFrom = async (f: FormData) => { const v = str(f, "location"); return v ? findLocation(v) : undefined; };

const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

const MAX_PASSWORD_ATTEMPTS = 10;
const FAILED_LOGINS_PER_IP = 30; // per 15 minutes, across all usernames
// bcrypt hash of a random string: compared against when the username doesn't
// exist so a miss takes as long as a wrong password.
const DUMMY_HASH = "$2a$10$4XSL8KXkkb.wpWnYGeHx7.Wwn2BUwMgasY8quST7V6vF6TB4VoVD2";

// Staff (admin/employee) sign-in with username + password. Ten wrong
// passwords lock the account for 15 minutes.
export async function login(form: FormData) {
  const username = str(form, "username").toLowerCase();
  const password = String(form.get("password") ?? "");
  const ipKey = `login:${(await clientIp()) ?? "unknown"}`;
  const fail = async (reason: string, error: "1" | "locked", id?: number): Promise<never> => {
    rateLimit(ipKey, FAILED_LOGINS_PER_IP, LOCKOUT_MINUTES * 60_000);
    await audit(reason === "locked-out" ? "login.lockout" : "login.failure", {
      actor: { id, name: username.slice(0, 100) || "(blank)", role: "ANONYMOUS" }, detail: { reason },
    });
    redirect(`/login?error=${error}`);
  };

  if (isRateLimited(ipKey, FAILED_LOGINS_PER_IP)) await fail("ip-rate-limited", "locked");
  // Username or email address. Invited staff have no password until they set one.
  const user = await db.user.findFirst({ where: username.includes("@") ? { email: username } : { username } });
  if (!user || user.role === "DRIVER" || !user.passwordHash || !user.active) {
    await bcrypt.compare(password, DUMMY_HASH);
    await fail(user && !user.active ? "inactive" : "unknown-user", "1", user?.id);
  }
  const staff = user!;
  if (staff.lockedUntil && staff.lockedUntil > new Date()) await fail("locked", "locked", staff.id);
  if (!(await bcrypt.compare(password, staff.passwordHash!))) {
    const failed = staff.failedLogins + 1;
    const lock = failed >= MAX_PASSWORD_ATTEMPTS;
    await db.user.update({
      where: { id: staff.id },
      data: { failedLogins: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000) : null },
    });
    await fail(lock ? "locked-out" : "bad-password", lock ? "locked" : "1", staff.id);
  }

  await db.user.update({ where: { id: staff.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
  await createSession({ username: staff.username, role: staff.role, uid: staff.id, name: staff.displayName ?? undefined, sv: staff.sessionVersion });
  await audit("login.success", { actor: { id: staff.id, name: staff.username, role: staff.role } });
  // Settings > Navigation lets each person pick where they land.
  const start = (await cookies()).get(START_PAGE_COOKIE)?.value;
  redirect(START_PAGES.some(p => p.href === start) ? start! : "/");
}

// Staff change their own password from Settings.
export async function changePassword(form: FormData) {
  const session = await requireUser();
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  if (next.length < 8) redirect("/settings?pw=short");
  if (next !== String(form.get("confirm") ?? "")) redirect("/settings?pw=match");
  const user = await db.user.findUnique({ where: { id: session.uid } });
  if (!user?.passwordHash || !(await bcrypt.compare(current, user.passwordHash))) {
    await audit("password.change.failure", { target: session.username, detail: { reason: "wrong-current-password" } });
    redirect("/settings?pw=current");
  }
  // Bumping sessionVersion signs out every other browser; this one gets a new session.
  const updated = await db.user.update({
    where: { id: user!.id },
    data: { passwordHash: await bcrypt.hash(next, 10), sessionVersion: { increment: 1 } },
  });
  await createSession({ username: updated.username, role: updated.role, uid: updated.id, name: updated.displayName ?? undefined, sv: updated.sessionVersion });
  await audit("password.change", { target: session.username });
  await notifyPasswordChanged(updated);
  redirect("/settings?pw=ok");
}

// Staff set or change their own recovery email from Settings. Asks for the
// current password, since whoever controls the email can reset the password.
export async function changeMyEmail(form: FormData) {
  const session = await requireUser();
  const email = normalizeEmail(form.get("email"));
  if (!email) redirect("/settings?em=invalid#account-h");
  const user = await db.user.findUnique({ where: { id: session.uid } });
  if (!user?.passwordHash || !(await bcrypt.compare(String(form.get("current") ?? ""), user.passwordHash))) {
    await audit("email.change.failure", { target: session.username, detail: { reason: "wrong-current-password" } });
    redirect("/settings?em=current#account-h");
  }
  if (email === user!.email) redirect("/settings?em=ok#account-h");
  if (await db.user.findFirst({ where: { email, id: { not: user!.id } }, select: { id: true } })) redirect("/settings?em=taken#account-h");
  await db.user.update({ where: { id: user!.id }, data: { email } });
  await audit("email.change", { target: session.username, detail: { from: user!.email, to: email } });
  if (user!.email) {
    await sendMail({
      to: user!.email,
      subject: "Your Sac State Waste Dashboard email was changed",
      lines: [`The recovery email for ${user!.username} was changed to ${email}.`, "If this wasn't you, contact an admin right away."],
    });
  }
  redirect("/settings?em=ok#account-h");
}

// Driver sign-in with username + 6-digit PIN. Five wrong PINs lock the
// account for 15 minutes, so a PIN can't be guessed by trying them all.
export async function driverLogin(form: FormData) {
  const username = str(form, "username").toLowerCase();
  const pin = str(form, "pin");
  const next = safeReturnTo(str(form, "next"));
  const ipKey = `driver-login:${(await clientIp()) ?? "unknown"}`;
  const back = async (error: "1" | "locked", reason: string, id?: number): Promise<never> => {
    rateLimit(ipKey, FAILED_LOGINS_PER_IP, LOCKOUT_MINUTES * 60_000);
    await audit(reason === "locked-out" ? "driver.login.lockout" : "driver.login.failure", {
      actor: { id, name: username.slice(0, 100) || "(blank)", role: "ANONYMOUS" }, detail: { reason },
    });
    redirect(`/driver/login?error=${error}&next=${encodeURIComponent(next)}`);
  };

  if (isRateLimited(ipKey, FAILED_LOGINS_PER_IP)) await back("locked", "ip-rate-limited");
  const user = await db.user.findUnique({ where: { username } });
  if (!user || user.role !== "DRIVER" || !user.active || !user.pinHash) await back("1", user ? "inactive-or-not-driver" : "unknown-user");
  const driver = user!;
  if (driver.lockedUntil && driver.lockedUntil > new Date()) await back("locked", "locked", driver.id);

  if (!/^\d{6}$/.test(pin) || !(await bcrypt.compare(pin, driver.pinHash!))) {
    const failed = driver.failedLogins + 1;
    const lock = failed >= MAX_PIN_ATTEMPTS;
    await db.user.update({
      where: { id: driver.id },
      data: { failedLogins: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000) : null },
    });
    await back(lock ? "locked" : "1", lock ? "locked-out" : "bad-pin", driver.id);
  }

  await db.user.update({ where: { id: driver.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
  await createSession({
    username: driver.username, role: "DRIVER", uid: driver.id, name: driver.displayName ?? driver.username, sv: driver.sessionVersion,
  });
  await audit("driver.login.success", { actor: { id: driver.id, name: driver.username, role: "DRIVER" } });
  redirect(next);
}

export async function logout() {
  await audit("logout");
  await clearSession();
  redirect("/login?logout=1");
}

// Drivers (or staff) must be signed in; the driver's name comes from their
// account, not from the form. When a registered bin was scanned, its
// location, waste stream and container size come from the bin record, so the
// driver only answers questions about the bin's condition.
// Called from the client form, which keeps the driver's answers and shows each
// error next to its field; it navigates to the success screen on `ok`.
export async function submitPickup(form: FormData): Promise<PickupResult> {
  const binCode = normalizeCode(str(form, "binCode"));
  const session = await requireFieldUser(binCode ? `/records/new?bin=${encodeURIComponent(binCode)}` : "/records/new");
  const bin = BIN_CODE.test(binCode) ? await db.bin.findUnique({ where: { code: binCode } }) : null;

  const location = bin ? { building: bin.building, location: bin.location } : await locationFrom(form);
  const wasteStream = (bin?.wasteStream ?? str(form, "wasteStream")) as WasteStream;
  const containerSize = bin?.containerSize || str(form, "containerSize");
  const contamination = str(form, "contamination") as ContaminationLevel;
  const fullnessRaw = str(form, "fullnessPercent");
  const fullnessPercent = Number(fullnessRaw);
  const serviceCompleted = str(form, "serviceCompleted");
  const maintenance = str(form, "maintenance");
  const serviceNotCompletedReason = str(form, "serviceCompletedNote").slice(0, 200);
  const maintenanceNotes = str(form, "maintenanceNote").slice(0, 200);

  const bad: PickupField[] = [];
  if (!location) bad.push("location");
  if (!WASTE_STREAMS.includes(wasteStream)) bad.push("wasteStream");
  if (!CONTAINER_SIZES.includes(containerSize)) bad.push("containerSize");
  if (!fullnessRaw || !Number.isInteger(fullnessPercent) || fullnessPercent < 0 || fullnessPercent > 100) bad.push("fullnessPercent");
  if (!CONTAMINATION_LEVELS.includes(contamination)) bad.push("contamination");
  if (!["yes", "no"].includes(serviceCompleted)) bad.push("serviceCompleted");
  else if (serviceCompleted === "no" && !serviceNotCompletedReason) bad.push("serviceCompletedNote");
  if (!["yes", "no"].includes(maintenance)) bad.push("maintenance");
  else if (maintenance === "yes" && !maintenanceNotes) bad.push("maintenanceNote");
  if (bad.length) return { ok: false, errors: Object.fromEntries(bad.map(f => [f, PICKUP_MESSAGES[f]])) };

  const overflow = form.get("overflow") === "true";
  const photos = overflow ? await readPhotos(form) : { ok: [], skipped: 0 };
  // The account's current name, so a rename on Settings applies without re-login.
  const driver = session.role === "DRIVER" && session.uid
    ? await db.user.findUnique({ where: { id: session.uid }, select: { displayName: true } })
    : null;

  const { id } = await db.pickupRecord.create({
    data: {
      building: location!.building,
      location: location!.location,
      binId: bin?.code ?? (str(form, "binId").slice(0, 100) || null),
      driverName: (driver?.displayName ?? session.name ?? session.username).slice(0, 100),
      driverId: session.role === "DRIVER" ? session.uid : null,
      wasteStream,
      fullnessPercent,
      contamination,
      overflow,
      comments: str(form, "comments").slice(0, 1000) || null,
      containerSize,
      serviceCompleted: serviceCompleted === "yes",
      serviceNotCompletedReason: serviceCompleted === "no" ? serviceNotCompletedReason : null,
      maintenanceIssue: maintenance === "yes",
      maintenanceNotes: maintenance === "yes" ? maintenanceNotes : null,
      photos: photos.ok.length ? { create: photos.ok } : undefined,
    },
  });
  const tasks = await syncTasksForPickup(id);
  if (tasks.created || tasks.updated || tasks.resolved) await audit("task.auto", { target: `pickup #${id}`, detail: tasks });
  return { ok: true, id, photosSkipped: photos.skipped };
}

const MAX_PHOTOS = 3;
const MAX_PHOTO_BYTES = 1_500_000;

// Identify the image from its first bytes rather than trusting the browser's
// MIME type, since the photo route serves it back with this type.
function sniffImage(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

// Overflow photos. Bad or oversized files are skipped rather than failing the
// whole pickup, since the driver would have to fill the form in again.
async function readPhotos(form: FormData) {
  const files = form.getAll("photos").filter(f => typeof f !== "string" && f.size > 0) as File[];
  const ok: { mimeType: string; data: Uint8Array<ArrayBuffer> }[] = [];
  let skipped = 0;
  for (const file of files) {
    if (ok.length >= MAX_PHOTOS || file.size > MAX_PHOTO_BYTES || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      skipped++;
      continue;
    }
    const data = new Uint8Array(await file.arrayBuffer());
    const mimeType = sniffImage(data);
    if (mimeType) ok.push({ mimeType, data });
    else skipped++;
  }
  return { ok, skipped };
}

export async function deleteRecord(form: FormData) {
  await requireUser();
  await db.pickupRecord.deleteMany({ where: { id: Number(str(form, "id")) } });
  const returnTo = str(form, "returnTo");
  redirect(returnTo.startsWith("/records") ? returnTo : "/records");
}

export async function importCsv(form: FormData) {
  await requireUser();
  const file = form.get("file");
  // typeof check rather than `instanceof File`: File isn't a global on Node 18.
  if (!file || typeof file === "string" || file.size === 0) redirect("/records?imported=0");
  const { records, skipped } = csvToRecords(await file.text());
  if (records.length) await db.pickupRecord.createMany({ data: records });
  redirect(`/records?imported=${records.length}&skipped=${skipped}`);
}

export async function updateCostRates(form: FormData) {
  await requireAdmin();
  for (const stream of WASTE_STREAMS) {
    const raw = str(form, `rate_${stream}`);
    const usdPerPickup = Number(raw);
    if (!Number.isFinite(usdPerPickup) || usdPerPickup < 0) redirect("/admin/rates?error=1");
    await db.costRate.upsert({
      where: { wasteStream: stream },
      update: { usdPerPickup },
      create: { wasteStream: stream, usdPerPickup },
    });
  }
  await audit("rates.update", { detail: Object.fromEntries(WASTE_STREAMS.map(w => [w, Number(str(form, `rate_${w}`))])) });
  redirect("/admin/rates?saved=1");
}

// Bins are managed only from Admin Panel > Bins & QR Codes.
function binsBack(_form: FormData, key?: "error" | "created" | "deleted", value?: string): never {
  redirect(`/admin/bins${key ? `?${key}=${encodeURIComponent(value!)}` : ""}`);
}

export async function createBin(form: FormData) {
  await requireAdmin();
  const code = normalizeCode(str(form, "code"));
  const location = await locationFrom(form);
  const wasteStream = str(form, "wasteStream") as WasteStream;
  const containerSize = str(form, "containerSize");
  if (!BIN_CODE.test(code)) binsBack(form, "error", "code");
  if (!location || !WASTE_STREAMS.includes(wasteStream)) binsBack(form, "error", "fields");
  if (containerSize && !CONTAINER_SIZES.includes(containerSize)) binsBack(form, "error", "fields");
  if (await db.bin.findUnique({ where: { code } })) binsBack(form, "error", "exists");
  await db.bin.create({
    data: {
      code, building: location!.building, location: location!.location, wasteStream,
      containerSize: containerSize || null, notes: str(form, "notes").slice(0, 200) || null,
    },
  });
  await audit("bin.create", { target: code, detail: { location: location!.location, wasteStream } });
  binsBack(form, "created", code);
}

export async function deleteBin(form: FormData) {
  await requireAdmin();
  const bin = await db.bin.findUnique({ where: { id: Number(str(form, "id")) || -1 } });
  if (!bin) binsBack(form);
  await db.bin.deleteMany({ where: { id: bin!.id } });
  await audit("bin.delete", { target: bin!.code, detail: { location: bin!.location, wasteStream: bin!.wasteStream } });
  binsBack(form, "deleted", bin!.code);
}

// ---- Buildings / collection points (admin) ----

const sameName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" }) === 0;

// Adds a custom collection point. Names must be unique across the built-in
// catalog (including removed entries, which can be restored instead) and the
// custom list, ignoring case.
export async function createBuilding(form: FormData) {
  await requireAdmin();
  const building = str(form, "building").replace(/\s+/g, " ");
  const location = str(form, "location").replace(/\s+/g, " ");
  const latRaw = str(form, "latitude");
  const lngRaw = str(form, "longitude");
  const back = (error: string) => redirect(`/admin/buildings?error=${error}`);

  if (building.length < 2 || building.length > 60 || location.length < 2 || location.length > 60) back("name");
  if (!latRaw !== !lngRaw) back("coords");
  const latitude = latRaw ? Number(latRaw) : null;
  const longitude = lngRaw ? Number(lngRaw) : null;
  if (latitude !== null && (!Number.isFinite(latitude) || Math.abs(latitude) > 90)) back("coords");
  if (longitude !== null && (!Number.isFinite(longitude) || Math.abs(longitude) > 180)) back("coords");

  const custom = await db.customBuilding.findMany({ select: { location: true } });
  if ([...LOCATIONS, ...custom].some(l => sameName(l.location, location))) back("exists");

  await db.customBuilding.create({ data: { building, location, latitude, longitude } });
  await audit("building.create", { target: location, detail: { building, latitude, longitude } });
  redirect(`/admin/buildings?saved=added`);
}

// Removes a collection point from the lists. Past pickup records keep their
// building/location text. A location with registered bins must be emptied first.
export async function deleteBuilding(form: FormData) {
  await requireAdmin();
  const location = str(form, "location");
  if (str(form, "confirm") !== "yes") redirect("/admin/buildings?error=confirm");
  const active = (await getLocations()).find(l => l.location === location);
  if (!active) redirect("/admin/buildings");
  if (await db.bin.count({ where: { location } })) redirect("/admin/buildings?error=bins");

  if (active!.custom) await db.customBuilding.deleteMany({ where: { location } });
  else if (isCatalogLocation(location)) await db.removedBuilding.upsert({ where: { location }, update: {}, create: { location } });
  await audit("building.delete", { target: location, detail: { building: active!.building, custom: active!.custom } });
  redirect(`/admin/buildings?saved=removed`);
}

export async function restoreBuilding(form: FormData) {
  await requireAdmin();
  const location = str(form, "location");
  await db.removedBuilding.deleteMany({ where: { location } });
  await audit("building.restore", { target: location });
  redirect(`/admin/buildings?saved=restored`);
}

// ---- Drivers (admin) ----

const newPin = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

// New PINs are shown to the admin once, via a short-lived cookie scoped to
// the Settings page, so they never appear in a URL or the browser history.
async function showPinOnce(pins: NewPin[]) {
  (await cookies()).set(NEW_PIN_COOKIE, JSON.stringify(pins), {
    httpOnly: true, sameSite: "strict", path: "/admin/drivers", maxAge: 120, secure: process.env.NODE_ENV === "production",
  });
}

async function createDriverAccount(displayName: string): Promise<NewPin & { id: number }> {
  const base = driverSlug(displayName);
  let username = base;
  for (let i = 2; await db.user.findUnique({ where: { username } }); i++) username = `${base}${i}`;
  const pin = newPin();
  const { id } = await db.user.create({ data: { username, displayName, role: "DRIVER", pinHash: await bcrypt.hash(pin, 10) } });
  return { id, username, pin };
}

export async function dismissNewPin() {
  await requireAdmin();
  (await cookies()).delete({ name: NEW_PIN_COOKIE, path: "/admin/drivers" });
  redirect("/admin/drivers");
}

export async function createDriver(form: FormData) {
  await requireAdmin();
  const displayName = str(form, "displayName").slice(0, 60);
  if (displayName.length < 2) redirect("/admin/drivers?error=name");
  const { username, pin } = await createDriverAccount(displayName);
  await audit("driver.create", { target: username, detail: { displayName } });
  await showPinOnce([{ username, pin }]);
  redirect("/admin/drivers");
}

// The username stays the same; the new name is also written onto the driver's
// past pickups so filters and reports show one name per driver.
export async function renameDriver(form: FormData) {
  await requireAdmin();
  const id = Number(str(form, "id"));
  const displayName = str(form, "displayName").slice(0, 60);
  if (displayName.length < 2) redirect("/admin/drivers?error=name");
  const before = await db.user.findFirst({ where: { id, role: "DRIVER" } });
  if (!before) redirect("/admin/drivers");
  await db.$transaction([
    db.user.update({ where: { id }, data: { displayName } }),
    db.pickupRecord.updateMany({ where: { driverId: id }, data: { driverName: displayName } }),
  ]);
  await audit("driver.rename", { target: before!.username, detail: { from: before!.displayName, to: displayName } });
  redirect("/admin/drivers?saved=renamed");
}

// Older, imported and seeded pickups only have a driver name. Link each name
// to the driver account with that name, creating the account (with a PIN) when
// there is none, so every driver shown in the app can actually sign in.
export async function linkDriversToRecords() {
  await requireAdmin();
  const [names, drivers] = await Promise.all([
    db.pickupRecord.findMany({ where: { driverId: null }, distinct: ["driverName"], select: { driverName: true } }),
    db.user.findMany({ where: { role: "DRIVER" }, select: { id: true, displayName: true, username: true } }),
  ]);
  const created: NewPin[] = [];
  let linked = 0;
  for (const { driverName } of names) {
    if (driverName.trim().length < 2) continue;
    const match = drivers.find(d => sameName(d.displayName ?? d.username, driverName));
    const id = match?.id ?? await createDriverAccount(driverName.trim().slice(0, 60)).then(a => {
      created.push({ username: a.username, pin: a.pin });
      drivers.push({ id: a.id, displayName: driverName.trim(), username: a.username });
      return a.id;
    });
    linked += (await db.pickupRecord.updateMany({ where: { driverId: null, driverName }, data: { driverId: id } })).count;
  }
  await audit("drivers.link", { detail: { linked, created: created.map(c => c.username) } });
  if (created.length) await showPinOnce(created);
  redirect(`/admin/drivers?linked=${linked}.${created.length}`);
}

export async function resetDriverPin(form: FormData) {
  await requireAdmin();
  const id = Number(str(form, "id"));
  const driver = await db.user.findFirst({ where: { id, role: "DRIVER" } });
  if (!driver) redirect("/admin/drivers");
  const pin = newPin();
  await db.user.update({
    where: { id },
    data: { pinHash: await bcrypt.hash(pin, 10), sessionVersion: { increment: 1 }, failedLogins: 0, lockedUntil: null },
  });
  await audit("driver.pin.reset", { target: driver!.username });
  await showPinOnce([{ username: driver!.username, pin }]);
  redirect("/admin/drivers");
}

export async function setDriverActive(form: FormData) {
  await requireAdmin();
  const id = Number(str(form, "id"));
  const active = str(form, "active") === "true";
  const driver = await db.user.findFirst({ where: { id, role: "DRIVER" }, select: { username: true } });
  if (!driver) redirect("/admin/drivers");
  await db.user.updateMany({
    where: { id, role: "DRIVER" },
    // Deactivating also signs the driver out everywhere.
    data: { active, ...(active ? {} : { sessionVersion: { increment: 1 } }) },
  });
  await audit(active ? "driver.reactivate" : "driver.deactivate", { target: driver!.username });
  redirect(`/admin/drivers?saved=${active ? "reactivated" : "deactivated"}`);
}

// ---- Data reset (admin) ----

export async function clearData(form: FormData) {
  await requireAdmin();
  const scope = str(form, "scope");
  if (str(form, "confirm") !== "DELETE") redirect("/admin/data?error=confirm");

  let records = 0;
  let bins = 0;
  if (scope === "demo") {
    records = (await db.pickupRecord.deleteMany({ where: { isDemo: true } })).count;
    bins = (await db.bin.deleteMany({ where: { isDemo: true } })).count;
  } else if (scope === "records") {
    records = (await db.pickupRecord.deleteMany({})).count;
  } else if (scope === "all") {
    [records, bins] = (await db.$transaction([db.pickupRecord.deleteMany({}), db.bin.deleteMany({})])).map(r => r.count);
  } else {
    redirect("/admin/data");
  }
  await audit("data.clear", { target: scope, detail: { records, bins } });
  redirect(`/admin/data?cleared=${records}.${bins}`);
}
