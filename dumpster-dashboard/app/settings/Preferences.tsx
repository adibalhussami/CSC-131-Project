"use client";

import { useEffect, useState } from "react";
import {
  MOTION_STORAGE_KEY, SIDEBAR_STORAGE_KEY, START_PAGE_COOKIE, START_PAGES, TEXT_SIZES, TEXT_STORAGE_KEY, THEME_GROUPS, THEMES, THEME_STORAGE_KEY,
} from "../theme";

function save(key: string, value: string | null) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* storage unavailable */ }
}
function load(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

// Per-device preferences. Changes apply immediately; there is no Save button.
export default function Preferences({ showStartPage }: { showStartPage: boolean }) {
  const [theme, setTheme] = useState("dark");
  const [text, setText] = useState("normal");
  const [reduced, setReduced] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [start, setStart] = useState("/");
  const [savedNote, setSavedNote] = useState("");

  useEffect(() => {
    const d = document.documentElement.dataset;
    setTheme(d.theme || "dark");
    setText(d.text || "normal");
    setReduced(d.motion === "reduced");
    setCollapsed(load(SIDEBAR_STORAGE_KEY) === "1");
    setStart(decodeURIComponent(document.cookie.match(new RegExp(`(?:^|; )${START_PAGE_COOKIE}=([^;]*)`))?.[1] ?? "/"));
  }, []);

  function flash(msg: string) {
    setSavedNote(msg);
    window.setTimeout(() => setSavedNote(""), 1800);
  }

  function changeTheme(next: string) {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    save(THEME_STORAGE_KEY, next);
    window.dispatchEvent(new CustomEvent("themechange", { detail: next }));
    flash("Theme saved");
  }

  function changeText(next: string) {
    setText(next);
    if (next === "normal") { delete document.documentElement.dataset.text; save(TEXT_STORAGE_KEY, null); }
    else { document.documentElement.dataset.text = next; save(TEXT_STORAGE_KEY, next); }
    window.dispatchEvent(new CustomEvent("themechange", { detail: document.documentElement.dataset.theme }));
    flash("Text size saved");
  }

  function changeMotion(on: boolean) {
    setReduced(on);
    if (on) document.documentElement.dataset.motion = "reduced"; else delete document.documentElement.dataset.motion;
    save(MOTION_STORAGE_KEY, on ? "1" : null);
    flash("Saved");
  }

  function changeCollapsed(on: boolean) {
    setCollapsed(on);
    save(SIDEBAR_STORAGE_KEY, on ? "1" : "0");
    flash("Saved. Takes effect on the next page you open");
  }

  function changeStart(href: string) {
    setStart(href);
    document.cookie = `${START_PAGE_COOKIE}=${encodeURIComponent(href)}; path=/; max-age=31536000; samesite=lax`;
    flash("Start page saved");
  }

  function resetAll() {
    [THEME_STORAGE_KEY, TEXT_STORAGE_KEY, MOTION_STORAGE_KEY, SIDEBAR_STORAGE_KEY].forEach(k => save(k, null));
    document.cookie = `${START_PAGE_COOKIE}=; path=/; max-age=0`;
    location.reload();
  }

  return (
    <>
      <section className="card prefs-card" aria-labelledby="appearance-h">
        <div className="prefs-head">
          <h2 id="appearance-h">Appearance</h2>
          <span className="prefs-saved" role="status">{savedNote}</span>
        </div>

        <fieldset className="prefs-field">
          <legend>Theme</legend>
          {THEME_GROUPS.map(group => (
            <div key={group} className="theme-group">
              <div className="theme-group-label">{group}</div>
              <div className="theme-swatches">
                {THEMES.filter(t => t.group === group).map(t => (
                  <label key={t.id} className={theme === t.id ? "theme-swatch selected" : "theme-swatch"}>
                    <input type="radio" name="theme" value={t.id} checked={theme === t.id} onChange={() => changeTheme(t.id)} />
                    <span className="theme-swatch-preview" aria-hidden="true">
                      {t.swatch.map((c, i) => <span key={i} style={{ background: c }} />)}
                    </span>
                    <span className="theme-swatch-label">{t.label}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </fieldset>

        <fieldset className="prefs-field">
          <legend>Text size</legend>
          <div className="segmented">
            {TEXT_SIZES.map(s => (
              <label key={s.id} className={text === s.id ? "selected" : ""}>
                <input type="radio" name="text" value={s.id} checked={text === s.id} onChange={() => changeText(s.id)} />
                {s.label}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="prefs-toggle">
          <input type="checkbox" checked={reduced} onChange={e => changeMotion(e.target.checked)} />
          <span>
            <b>Reduce motion</b>
            <small>Turns off animations and transitions.</small>
          </span>
        </label>
      </section>

      <section className="card prefs-card" aria-labelledby="nav-h">
        <h2 id="nav-h">Navigation</h2>
        {showStartPage && (
          <div className="prefs-field">
            <label htmlFor="start-page">Page to open after signing in</label>
            <select id="start-page" value={start} onChange={e => changeStart(e.target.value)}>
              {START_PAGES.map(p => <option key={p.href} value={p.href}>{p.label}</option>)}
            </select>
          </div>
        )}
        <label className="prefs-toggle">
          <input type="checkbox" checked={collapsed} onChange={e => changeCollapsed(e.target.checked)} />
          <span>
            <b>Hide the sidebar by default</b>
            <small>Gives pages more room. The menu button at the top left brings it back.</small>
          </span>
        </label>
        <p className="settings-help">
          These settings are saved on this device only. <button type="button" className="link-button" onClick={resetAll}>Reset to defaults</button>
        </p>
      </section>
    </>
  );
}
