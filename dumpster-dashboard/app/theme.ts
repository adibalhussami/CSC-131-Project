// Per-device display preferences (Settings page). Each is stored in
// localStorage and mirrored onto <html> as a data attribute that globals.css
// reads, so they apply before first paint via PREFS_INIT_SCRIPT.
// `swatch` = [page, card, accent], only for the previews on Settings. The real
// colors are the [data-theme] blocks at the top of globals.css.
export const THEME_GROUPS = ["Everyday", "Popular palettes", "Seasonal"] as const;
export const THEMES = [
  { id: "dark", label: "Dark", group: "Everyday", swatch: ["#15121f", "#1e1b2e", "#8b7bf7"] },
  { id: "light", label: "Light", group: "Everyday", swatch: ["#f4f3f8", "#ffffff", "#5a48d6"] },
  { id: "zinc", label: "Zinc", group: "Everyday", swatch: ["#09090b", "#141416", "#fafafa"] },
  { id: "gold", label: "Gold Glass", group: "Everyday", swatch: ["#0b0c0f", "#1b1c21", "#e0b04a"] },
  { id: "nord", label: "Nord", group: "Popular palettes", swatch: ["#2e3440", "#3b4252", "#88c0d0"] },
  { id: "dracula", label: "Dracula", group: "Popular palettes", swatch: ["#21222c", "#282a36", "#bd93f9"] },
  { id: "catppuccin", label: "Catppuccin", group: "Popular palettes", swatch: ["#181825", "#1e1e2e", "#cba6f7"] },
  { id: "tokyo", label: "Tokyo Night", group: "Popular palettes", swatch: ["#16161e", "#1f2335", "#7aa2f7"] },
  { id: "solarized", label: "Solarized Light", group: "Popular palettes", swatch: ["#eee8d5", "#fdf6e3", "#1f6fa8"] },
  { id: "halloween", label: "Halloween 🎃", group: "Seasonal", swatch: ["#110b12", "#1c1320", "#ff8a2a"] },
  { id: "christmas", label: "Christmas 🎄", group: "Seasonal", swatch: ["#1a0709", "#9b111e", "#f2c14e"] },
  { id: "evergreen", label: "Evergreen ❄", group: "Seasonal", swatch: ["#0c1c14", "#12281c", "#ef5a64"] },
] as const;
export const THEME_STORAGE_KEY = "theme";

export const TEXT_SIZES = [
  { id: "normal", label: "Normal" },
  { id: "large", label: "Large" },
  { id: "xlarge", label: "Extra large" },
] as const;
export const TEXT_STORAGE_KEY = "text-size";

export const MOTION_STORAGE_KEY = "reduce-motion"; // "1" = reduced
export const SIDEBAR_STORAGE_KEY = "sidebar-collapsed"; // "1" = start collapsed

// The start page is a cookie, not localStorage, so the login action can read it.
export const START_PAGE_COOKIE = "start_page";
export const START_PAGES = [
  { href: "/", label: "Dashboard" },
  { href: "/map", label: "Campus Map" },
  { href: "/records/new", label: "Log a Pickup" },
  { href: "/records", label: "Pickup Records" },
  { href: "/calendar", label: "Calendar" },
  { href: "/tasks", label: "Tasks" },
] as const;

const ids = (xs: readonly { id: string }[]) => JSON.stringify(xs.map(x => x.id));

export const PREFS_INIT_SCRIPT = `try{var d=document.documentElement,s=localStorage,t=s.getItem(${JSON.stringify(THEME_STORAGE_KEY)});`
  + `if(${ids(THEMES)}.indexOf(t)>-1)d.dataset.theme=t;`
  + `var x=s.getItem(${JSON.stringify(TEXT_STORAGE_KEY)});if(${ids(TEXT_SIZES)}.indexOf(x)>-1)d.dataset.text=x;`
  + `if(s.getItem(${JSON.stringify(MOTION_STORAGE_KEY)})==="1")d.dataset.motion="reduced";`
  + `if(s.getItem(${JSON.stringify(SIDEBAR_STORAGE_KEY)})==="1")d.dataset.sidebar="collapsed"}catch(e){}`;

// Kept for existing imports.
export const THEME_INIT_SCRIPT = PREFS_INIT_SCRIPT;
