import { cookies } from "next/headers";

// Holds just-created or just-reset PINs so Settings can show them to the admin
// once. Scoped to /admin/drivers and expires after two minutes.
export const NEW_PIN_COOKIE = "new_driver_pin";

export type NewPin = { username: string; pin: string };

export async function readNewPins(): Promise<NewPin[]> {
  const raw = (await cookies()).get(NEW_PIN_COOKIE)?.value;
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return (Array.isArray(v) ? v : [v]).filter(p => typeof p?.username === "string" && /^\d{6}$/.test(p?.pin));
  } catch {
    return [];
  }
}

// Same username scheme everywhere a driver account is created.
export function driverSlug(name: string) {
  return name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "").slice(0, 24) || "driver";
}
