import type { MetadataRoute } from "next";

// Lets drivers "Add to Home Screen" and open the pickup form full screen.
// Colors match the default dark theme; the manifest can't read CSS variables.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Sac State Waste Dashboard",
    short_name: "Waste Pickups",
    description: "Log bin pickups in the field and track campus waste collection.",
    id: "/records/new",
    start_url: "/records/new",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#15121f",
    theme_color: "#15121f",
    categories: ["productivity", "utilities"],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    shortcuts: [
      { name: "Log a pickup", url: "/records/new" },
      { name: "Campus map", url: "/map" },
    ],
  };
}
