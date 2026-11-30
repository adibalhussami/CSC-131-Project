// `npm run seed`: creates/updates the admin login from ADMIN_USERNAME/ADMIN_PASSWORD
// and, if set, an employee login from EMPLOYEE_USERNAME/EMPLOYEE_PASSWORD, then adds
// 50 simulated pickups and a few demo bins (with QR codes) if those tables are empty,
// like the Spring DataSeeder. Set SEED_DEMO_DATA=false to skip the demo data.
// Demo pickups and bins are flagged isDemo, so Settings > Data can remove them later.
// The demo data also gets a driver login per simulated driver (see seedDemoDrivers);
// deactivate those on Settings > Drivers when the demo data is cleared.
// If DRIVER_USERNAME and DRIVER_PIN are set, it also creates/updates that driver
// login (handy for local testing; real drivers are added on Settings).
import { ContaminationLevel, PrismaClient, WasteStream } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { LOCATIONS } from "../lib/catalog";
import { DEFAULT_COST_PER_PICKUP_USD } from "../lib/costs";
import { normalizeEmail } from "../lib/accounts";

const db = new PrismaClient();
const SEED_COUNT = 50;
const DRIVERS = ["Laura", "Mohd", "Connor", "Ali", "Priya"];
const STREAMS = Object.values(WasteStream);
const FULLNESS_VALUES = [0, 25, 50, 75, 100];

// Small seeded PRNG so every run produces the same demo data.
function rng(seed: number) {
  return (n: number) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

function contamination(roll: number): ContaminationLevel {
  if (roll < 7) return "NONE";
  if (roll < 9) return "A_LITTLE";
  return "A_LOT";
}

// `email` (optional) is where password-reset links go. Left unchanged when not set.
async function upsertUser(username: string, password: string, role: "ADMIN" | "EMPLOYEE", emailVar?: string) {
  const email = emailVar?.trim() ? normalizeEmail(emailVar) : undefined;
  if (email === null) throw new Error(`${role === "ADMIN" ? "ADMIN_EMAIL" : "EMPLOYEE_EMAIL"} isn't a valid email address.`);
  const passwordHash = await bcrypt.hash(password, 10);
  await db.user.upsert({
    where: { username },
    update: { passwordHash, role, active: true, ...(email ? { email } : {}) },
    create: { username, passwordHash, role, ...(email ? { email } : {}) },
  });
  console.log(`${role === "ADMIN" ? "Admin" : "Employee"} login ready: ${username}`);
}

async function upsertDriver(username: string, pin: string, displayName: string) {
  if (!/^\d{6}$/.test(pin)) throw new Error("DRIVER_PIN must be exactly 6 digits.");
  const pinHash = await bcrypt.hash(pin, 10);
  await db.user.upsert({
    where: { username },
    update: { pinHash, displayName, role: "DRIVER", active: true, sessionVersion: { increment: 1 } },
    create: { username, pinHash, displayName, role: "DRIVER" },
  });
  console.log(`Driver login ready: ${username}`);
}

// A driver account for each simulated driver, so every name on the demo
// pickups can sign in. Uses DEMO_DRIVER_PIN for all of them when set (and
// resets existing ones to it); otherwise new accounts get a random PIN, printed
// once, and existing accounts keep theirs. Also links any unlinked pickups
// with those names, so re-running fixes data seeded before accounts existed.
async function seedDemoDrivers() {
  const sharedPin = process.env.DEMO_DRIVER_PIN?.trim();
  if (sharedPin && !/^\d{6}$/.test(sharedPin)) throw new Error("DEMO_DRIVER_PIN must be exactly 6 digits.");
  const ids = new Map<string, number>();
  for (const displayName of DRIVERS) {
    const username = displayName.toLowerCase(); // same as the app's slug for these simple names
    const existing = await db.user.findUnique({ where: { username } });
    if (existing && existing.role !== "DRIVER") throw new Error(`Username ${username} is taken by a non-driver account.`);
    const pin = sharedPin ?? (existing?.pinHash ? null : String(randomInt(0, 1_000_000)).padStart(6, "0"));
    const pinHash = pin ? await bcrypt.hash(pin, 10) : undefined;
    const user = existing
      ? await db.user.update({
        where: { id: existing.id },
        data: pinHash ? { pinHash, sessionVersion: { increment: 1 }, failedLogins: 0, lockedUntil: null } : {},
      })
      : await db.user.create({ data: { username, displayName, role: "DRIVER", pinHash } });
    ids.set(displayName, user.id);
    await db.pickupRecord.updateMany({ where: { driverName: displayName, driverId: null }, data: { driverId: user.id } });
    if (pin && !sharedPin) console.log(`Demo driver ${username}: PIN ${pin}`);
  }
  console.log(`Demo driver logins ready: ${DRIVERS.map(d => d.toLowerCase()).join(", ")}${sharedPin ? " (PIN from DEMO_DRIVER_PIN)" : ""}`);
  return ids;
}

async function main() {
  const adminUsername = (process.env.ADMIN_USERNAME || "admin").trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword || adminPassword.length < 8) throw new Error("Set ADMIN_PASSWORD (8+ characters) before seeding.");
  await upsertUser(adminUsername, adminPassword, "ADMIN", process.env.ADMIN_EMAIL);

  const employeeUsername = process.env.EMPLOYEE_USERNAME?.trim().toLowerCase();
  const employeePassword = process.env.EMPLOYEE_PASSWORD;
  if (employeeUsername) {
    if (!employeePassword || employeePassword.length < 8) throw new Error("Set EMPLOYEE_PASSWORD (8+ characters) before seeding.");
    await upsertUser(employeeUsername, employeePassword, "EMPLOYEE", process.env.EMPLOYEE_EMAIL);
  }

  const driverUsername = process.env.DRIVER_USERNAME?.trim().toLowerCase();
  if (driverUsername) {
    await upsertDriver(driverUsername, process.env.DRIVER_PIN?.trim() ?? "", process.env.DRIVER_NAME?.trim() || driverUsername);
  }

  for (const [wasteStream, usdPerPickup] of Object.entries(DEFAULT_COST_PER_PICKUP_USD) as [WasteStream, number][]) {
    await db.costRate.upsert({ where: { wasteStream }, update: {}, create: { wasteStream, usdPerPickup } });
  }

  if (process.env.SEED_DEMO_DATA === "false") return;

  const driverIds = await seedDemoDrivers();

  if ((await db.bin.count()) === 0) {
    const demoBins: [string, string, WasteStream, string][] = [
      ["LIB-CP-LF-01", "LIBRARY CP", "LANDFILL", "4YD"],
      ["LIB-CP-RC-01", "LIBRARY CP", "RECYCLING", "3YD"],
      ["UNION-OR-01", "UNIVERSITY UNION", "ORGANICS", "96GAL"],
      ["ALP-LF-01", "ALPINE", "LANDFILL", "6YD"],
    ];
    for (const [code, location, wasteStream, containerSize] of demoBins) {
      const loc = LOCATIONS.find(l => l.location === location)!;
      await db.bin.create({ data: { code, building: loc.building, location: loc.location, wasteStream, containerSize, isDemo: true } });
    }
    console.log(`Seeded ${demoBins.length} demo bins.`);
  }

  if ((await db.pickupRecord.count()) > 0) return;
  const random = rng(42);
  const now = Date.now();
  await db.pickupRecord.createMany({
    data: Array.from({ length: SEED_COUNT }, (_, i) => {
      const loc = LOCATIONS[random(LOCATIONS.length)];
      const fullnessPercent = FULLNESS_VALUES[random(FULLNESS_VALUES.length)];
      const overflow = fullnessPercent === 100 && random(3) === 0;
      const driverName = DRIVERS[random(DRIVERS.length)];
      return {
        collectionDate: new Date(now - random(30) * 86_400_000 - random(12) * 3_600_000),
        building: loc.building,
        location: loc.location,
        binId: `SIM-${String(i + 1).padStart(3, "0")}`,
        driverName,
        driverId: driverIds.get(driverName),
        wasteStream: STREAMS[random(STREAMS.length)],
        fullnessPercent,
        contamination: contamination(random(10)),
        overflow,
        comments: overflow ? "Waste piled outside the bin." : null,
        isDemo: true,
      };
    }),
  });
  console.log(`Seeded ${SEED_COUNT} demo pickup records.`);
}

main().finally(() => db.$disconnect());
