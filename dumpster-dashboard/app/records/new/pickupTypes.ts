// Shared by the pickup form (client) and submitPickup (server action).

export type PickupField =
  | "location" | "wasteStream" | "containerSize" | "fullnessPercent" | "contamination"
  | "serviceCompleted" | "serviceCompletedNote" | "maintenance" | "maintenanceNote";

export type PickupErrors = Partial<Record<PickupField, string>>;

export type PickupResult =
  | { ok: true; id: number; photosSkipped: number }
  | { ok: false; errors: PickupErrors; message?: string };

export const PICKUP_MESSAGES: Record<PickupField, string> = {
  location: "Choose where this pickup was.",
  wasteStream: "Choose a waste stream.",
  containerSize: "Choose the container size.",
  fullnessPercent: "Choose how full the bin was.",
  contamination: "Choose a contamination level.",
  serviceCompleted: "Answer whether the service was completed.",
  serviceCompletedNote: "Say why the service wasn't completed.",
  maintenance: "Answer whether there's a maintenance issue.",
  maintenanceNote: "Describe the maintenance issue.",
};

// Top-to-bottom order of the fields on the form, so the first error gets focus.
export const PICKUP_FIELD_ORDER: PickupField[] = [
  "location", "wasteStream", "containerSize", "fullnessPercent", "contamination",
  "serviceCompleted", "serviceCompletedNote", "maintenance", "maintenanceNote",
];
