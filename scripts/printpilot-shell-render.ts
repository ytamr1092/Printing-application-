/**
 * Builds the static proof renders for the shell module: the settings screen and the
 * header avatar, in light and dark, Arabic (RTL) and English (LTR).
 *
 * These are HTML/CSS mirrors of the React Native screens, painted from the same token
 * values the module ships (`shellColors`) and the same strings (`strings`, `copy`).
 * They are renders, not device screenshots — React Native can't run here.
 *
 *   npx tsx scripts/printpilot-shell-render.ts
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { shellColors, type ShellColors } from "../components/printpilot-shell/theme/tokens";
import { strings } from "../components/printpilot-shell/i18n/strings";
import type { SchemeName, ShellLanguage } from "../components/printpilot-shell/theme/types";
import { copy } from "../shared/copy";

const OUT = process.argv[2] ?? join(process.cwd(), "printpilot-shell-proof");

const NAME: Record<ShellLanguage, string> = { ar: "يوسف تامر", en: "Youssef Tamer" };

function vars(c: ShellColors): string {
  return [
    `--bg:${c.background}`,
    `--surface:${c.surface}`,
    `--raised:${c.surfaceRaised}`,
    `--fg:${c.foreground}`,
    `--muted:${c.muted}`,
    `--border:${c.border}`,
    `--primary:${c.primary}`,
    `--primary-fill:${c.primaryFill}`,
    `--on-primary-fill:${c.onPrimaryFill}`,
    `--ok:${c.success}`,
    `--warn:${c.warning}`,
    `--err:${c.error}`,
    `--nav-bg:${c.navBg}`,
    `--nav-ink:${c.brandInk}`,
  ].join(";");
}

const FONT = `font-family:"Noto Sans Arabic","Noto Sans","DejaVu Sans",sans-serif`;
const DISPLAY = `font-family:"Noto Kufi Arabic","Noto Sans Arabic","DejaVu Sans",sans-serif`;
const MONO = `font-family:"DejaVu Sans Mono",ui-monospace,monospace`;

function shell(body: string, lang: ShellLanguage, scheme: SchemeName, title: string): string {
  return `<!doctype html>
<html lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8">
<title>${title}</title>
<style>
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:#15181c;${FONT};-webkit-font-smoothing:antialiased}
.frame{width:390px;margin:0 auto}
.caption{background:#15181c;color:#cfd6dd;${MONO};font-size:10.5px;line-height:1.5;padding:9px 12px 8px;letter-spacing:.01em}
.caption b{color:#fff;font-weight:700}
.caption .row{display:block}
.screen{width:390px;background:var(--bg);color:var(--fg)}
</style>
</head>
<body><div class="frame">${body}</div></body></html>`;
}

function caption(title: string, detail: string): string {
  return `<div class="caption" dir="ltr"><span class="row"><b>${title}</b></span><span class="row">${detail}</span></div>`;
}

function settingsHtml(lang: ShellLanguage, scheme: SchemeName): string {
  const c = shellColors("charcoal", scheme);
  const t = strings[lang];
  const tokens: [string, string][] = [
    ["background", c.background],
    ["surface", c.surface],
    ["surfaceRaised", c.surfaceRaised],
    ["foreground", c.foreground],
    ["muted", c.muted],
    ["border", c.border],
    ["primary", c.primary],
    ["primaryFill", c.primaryFill],
    ["success", c.success],
    ["warning", c.warning],
    ["error", c.error],
  ];
  const palettes: { name: string; note: string; badge: string; on: boolean; sw: string[] }[] = [
    {
      name: lang === "ar" ? "فحم ومرجان" : "Charcoal & Coral",
      note: t === strings.ar
        ? "المختارة · إجراء أساسي واحد واضح على أسطح فحمية"
        : "Chosen · one clear action colour on charcoal surfaces",
      badge: t.paletteDefault,
      on: true,
      sw: [c.primary, c.background, c.surface, c.foreground],
    },
    {
      name: "Violet Dusk",
      note: t === strings.ar
        ? "بديل · دافئ، لكن الأسطح تقترب من الخلفية"
        : "Preset · warm, but its surfaces sit close to the background",
      badge: t.palettePreset,
      on: false,
      sw: ["#E3A9C4", "#1D1127", "#2A1B35", "#F8F4E9"],
    },
    {
      name: "GYMRISE",
      note: t === strings.ar
        ? "بديل · أقوى تباين وأعلى صوتًا في شاشة أدوات"
        : "Preset · highest contrast, loud for a document tool",
      badge: t.palettePreset,
      on: false,
      sw: ["#06B4F0", "#05080B", "#0E1A24", "#FFFFFF"],
    },
  ];
  const mode = scheme === "dark" ? t.modeDark : t.modeLight;

  const style = `
<style>
.screen{padding:18px 18px 30px;display:flex;flex-direction:column;gap:14px}
.header{display:flex;align-items:center;gap:12px}
.back{min-height:40px;border-radius:11px;border:1px solid var(--border);background:var(--surface);color:var(--fg);
  padding:0 10px;display:flex;align-items:center;gap:5px;font-size:14px;font-weight:700;flex:0 0 auto}
.header-copy{flex:1;display:flex;flex-direction:column;gap:2px;min-width:0}
.title{font-size:22px;font-weight:700;${DISPLAY}}
.subtitle{font-size:13px;color:var(--muted)}
.card{border-radius:17px;border:1px solid var(--border);background:var(--surface);padding:14px;
  display:flex;flex-direction:column;gap:9px}
.section-label{font-size:19px;font-weight:700;${DISPLAY}}
.field-label{font-size:13px;font-weight:600;color:var(--muted)}
.hint{font-size:13px;line-height:19px;color:var(--muted)}
.divider{height:1px;background:var(--border);margin:4px 0}
.segmented{display:flex;gap:3px;padding:3px;border-radius:12px;border:1px solid var(--border);background:var(--raised)}
.segment{flex:1;min-height:36px;border-radius:9px;border:1px solid transparent;display:flex;align-items:center;
  justify-content:center;font-size:13px;font-weight:700;color:var(--muted)}
.segment.on{background:var(--primary-fill);border-color:var(--primary-fill);color:var(--on-primary-fill)}
.palette{border-radius:13px;border:1.5px solid var(--border);padding:11px;display:flex;flex-direction:column;gap:6px;
  background:var(--bg)}
.palette.on{border-color:var(--primary);background:var(--raised)}
.palette-top{display:flex;align-items:center;gap:8px}
.swatches{display:flex;gap:4px}
.swatch{width:16px;height:16px;border-radius:5px;border:1px solid var(--border)}
.palette-name{flex:1;font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.badge{border-radius:999px;border:1px solid var(--border);padding:3px 9px;font-size:11px;font-weight:700;
  color:var(--muted);white-space:nowrap}
.badge.on{background:var(--primary);border-color:var(--primary);color:var(--on-primary-fill)}
.palette-note{font-size:12px;line-height:17px;color:var(--muted)}
.token-grid{display:flex;flex-wrap:wrap;gap:6px}
.token{width:calc(50% - 3px);display:flex;align-items:center;gap:6px;min-height:26px;direction:ltr}
.token-chip{width:16px;height:16px;border-radius:5px;border:1px solid var(--border);flex:0 0 auto}
.token-name{font-size:11px;color:var(--muted);direction:ltr;${MONO}}
.token-value{font-size:11px;color:var(--fg);margin-inline-start:auto;direction:ltr;${MONO}}
.profile-row{display:flex;align-items:center;gap:12px}
.avatar-lg{width:64px;height:64px;line-height:64px;border-radius:32px;background:var(--primary-fill);color:var(--on-primary-fill);
  display:flex;align-items:center;justify-content:center;font-size:27px;font-weight:700;flex:0 0 auto}
.profile-fields{flex:1;display:flex;flex-direction:column;gap:5px;min-width:0}
.input{min-height:44px;border-radius:11px;border:1px solid var(--border);background:var(--raised);
  padding:0 12px;display:flex;align-items:center;font-size:15px;color:var(--fg)}
.photo-actions{display:flex;gap:8px;align-items:center}
.btn-primary{min-height:44px;border-radius:11px;background:var(--primary-fill);color:var(--on-primary-fill);
  display:flex;align-items:center;gap:7px;padding:0 14px;font-size:14px;font-weight:700}
.btn-outline{min-height:44px;border-radius:11px;border:1px solid var(--border);display:flex;align-items:center;
  padding:0 14px;font-size:14px;font-weight:700;color:var(--fg)}
</style>`;

  const arrow = lang === "ar" ? "M8 4l6 6-6 6" : "M12 4l-6 6 6 6";
  const backIcon = `<svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"
    stroke-linecap="round" stroke-linejoin="round"><path d="${arrow}"/></svg>`;
  const camera = `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7">
    <rect x="2" y="5.5" width="16" height="11" rx="2.5"/><circle cx="10" cy="11" r="3.2"/><path d="M7 5.5l1.2-2h3.6l1.2 2"/></svg>`;

  return shell(
    `${caption(
      `PrintPilot shell · settings screen · charcoal · ${scheme} · ${lang === "ar" ? "Arabic (RTL)" : "English (LTR)"}`,
      `static render from the module's own tokens, not a device screenshot · text: DG Tebian is not available here, Noto Sans Arabic stands in`,
    )}
    ${style}
    <div class="screen" style="${vars(c)}">
      <div class="header">
        <div class="back">${backIcon}<span>${t.back}</span></div>
        <div class="header-copy">
          <div class="title">${t.title}</div>
          <div class="subtitle">${t.hint}</div>
        </div>
      </div>

      <div class="card">
        <div class="section-label">${t.appearanceSection}</div>
        <div class="field-label">${t.themeModeLabel}</div>
        <div class="segmented">
          <div class="segment on">${t.modeSystem}</div>
          <div class="segment">${t.modeLight}</div>
          <div class="segment">${t.modeDark}</div>
        </div>
        <div class="hint">${t.modeSystemHint} · ${mode}</div>
        <div class="divider"></div>
        <div class="field-label">${t.paletteLabel}</div>
        ${palettes
          .map(
            (p) => `<div class="palette${p.on ? " on" : ""}">
          <div class="palette-top">
            <div class="swatches">${p.sw.map((s) => `<span class="swatch" style="background:${s}"></span>`).join("")}</div>
            <div class="palette-name">${p.name}</div>
            <div class="badge${p.on ? " on" : ""}">${p.badge}</div>
          </div>
          <div class="palette-note">${p.note}</div>
        </div>`,
          )
          .join("")}
        <div class="divider"></div>
        <div class="field-label">${t.tokensLabel}</div>
        <div class="token-grid">
          ${tokens
            .map(
              ([name, value]) =>
                `<div class="token"><span class="token-chip" style="background:${value}"></span><span class="token-name">${name}</span><span class="token-value">${value}</span></div>`,
            )
            .join("")}
        </div>
      </div>

      <div class="card">
        <div class="section-label">${t.languageSection}</div>
        <div class="field-label">${t.languageLabel}</div>
        <div class="segmented">
          <div class="segment${lang === "ar" ? " on" : ""}">${t.languageArabic}</div>
          <div class="segment${lang === "en" ? " on" : ""}">${t.languageEnglish}</div>
        </div>
        <div class="hint">${t.languageHint}</div>
      </div>

      <div class="card">
        <div class="section-label">${t.profileSection}</div>
        <div class="profile-row">
          <div class="avatar-lg">${Array.from(NAME[lang])[0] ?? ""}</div>
          <div class="profile-fields">
            <div class="field-label">${t.nameLabel}</div>
            <div class="input">${NAME[lang]}</div>
          </div>
        </div>
        <div class="photo-actions">
          <div class="btn-primary">${camera}<span>${t.choosePhoto}</span></div>
        </div>
        <div class="hint">${t.photoHint}</div>
      </div>
    </div>`,
    lang,
    scheme,
    "PrintPilot shell settings",
  );
}

function headerHtml(lang: ShellLanguage, scheme: SchemeName): string {
  const c = shellColors("charcoal", scheme);
  const words = lang === "ar" ? copy.ar : copy.en;
  const initial = Array.from(NAME[lang])[0] ?? "";
  const style = `
<style>
.home{background:var(--bg);color:var(--fg);padding:16px 18px 22px;display:flex;flex-direction:column;gap:18px}
.home-header{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.avatar-slot{width:44px;height:44px;display:flex;align-items:center;justify-content:flex-start;flex:0 0 auto}
.avatar-sm{width:40px;height:40px;line-height:40px;border-radius:20px;background:var(--primary-fill);color:var(--on-primary-fill);
  display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:700;overflow:hidden}
.brand{display:flex;flex-direction:column;gap:3px;flex:1;min-width:0}
.eyebrow{font-size:13px;color:var(--muted)}
.brand-row{display:flex;align-items:center;gap:8px}
.brand-mark{width:34px;height:34px;border-radius:11px;background:var(--primary-fill);display:flex;align-items:center;
  justify-content:center;color:var(--on-primary-fill);flex:0 0 auto}
.brand-name{font-size:34px;line-height:1.15;font-weight:700;${DISPLAY}}
.subtitle{font-size:13px;color:var(--muted)}
.tools{display:flex;gap:8px;flex:0 0 auto}
.tool{width:39px;height:39px;border-radius:13px;border:1px solid var(--border);background:var(--surface);
  display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:800;color:var(--primary)}
.card{border-radius:20px;border:1px solid var(--border);background:var(--surface);padding:13px;display:flex;gap:10px;
  align-items:center}
.card .txt{display:flex;flex-direction:column;gap:3px}
.card .t{font-size:15px;font-weight:700;color:var(--fg)}
.card .h{font-size:13px;color:var(--muted)}
.states{display:flex;gap:14px;align-items:flex-end;background:var(--surface);border:1px solid var(--border);
  border-radius:17px;padding:12px}
.state{display:flex;flex-direction:column;align-items:center;gap:6px}
.state .lbl{font-size:11px;color:var(--muted);${MONO}}
.note{font-size:11px;color:var(--muted);${MONO};direction:ltr;text-align:left}
</style>`;
  const print = `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7">
    <path d="M6 7V3.5h8V7"/><rect x="3" y="7" width="14" height="7" rx="2"/><path d="M6 12h8v4.5H6z"/></svg>`;
  const photo = `<svg viewBox="0 0 40 40" width="40" height="40"><defs><linearGradient id="pg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#8E1E24"/><stop offset="1" stop-color="#FF5256"/></linearGradient></defs>
    <rect width="40" height="40" fill="url(#pg)"/><circle cx="20" cy="15.5" r="6.2" fill="#F2F5F7" opacity="0.92"/>
    <path d="M7 40c0-7.4 5.8-12 13-12s13 4.6 13 12z" fill="#F2F5F7" opacity="0.92"/></svg>`;
  const person = `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
    <circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c0-4.2 3.4-6.6 7.5-6.6s7.5 2.4 7.5 6.6z"/></svg>`;

  return shell(
    `${caption(
      `PrintPilot shell · header avatar · charcoal · ${scheme} · ${lang === "ar" ? "Arabic (RTL), avatar top-right" : "English (LTR), avatar top-left"}`,
      `static render, not a device screenshot · avatar 40 · touch 44 · same component, direction decides the corner`,
    )}
    ${style}
    <div class="home" style="${vars(c)}">
      <div class="home-header">
        <div class="avatar-slot"><div class="avatar-sm">${initial}</div></div>
        <div class="brand">
          <div class="eyebrow">${words.greeting}</div>
          <div class="brand-row"><div class="brand-mark">${print}</div><div class="brand-name">${words.appName}</div></div>
          <div class="subtitle">${words.subtitle}</div>
        </div>
        <div class="tools"><div class="tool">${words.language}</div><div class="tool">◐</div></div>
      </div>
      <div class="note" dir="ltr">avatar → router.push("/settings")</div>
      <div class="states">
        <div class="state"><div class="avatar-sm">${photo}</div><span class="lbl">photo</span></div>
        <div class="state"><div class="avatar-sm">${initial}</div><span class="lbl">initial</span></div>
        <div class="state"><div class="avatar-sm">${person}</div><span class="lbl">no name</span></div>
        <div class="state"><span class="note">touch 44<br>circle 40<br>scale 0.92</span></div>
      </div>
    </div>`,
    lang,
    scheme,
    "PrintPilot shell header avatar",
  );
}

mkdirSync(OUT, { recursive: true });

const files: { name: string; html: string }[] = [];
for (const scheme of ["dark", "light"] as SchemeName[]) {
  for (const lang of ["ar", "en"] as ShellLanguage[]) {
    if (lang === "en" && scheme === "dark") continue; // two themes in Arabic, one LTR proof each
    files.push({ name: `settings-${scheme}-${lang}.html`, html: settingsHtml(lang, scheme) });
    files.push({ name: `header-${scheme}-${lang}.html`, html: headerHtml(lang, scheme) });
  }
}

for (const file of files) {
  writeFileSync(join(OUT, file.name), file.html, "utf8");
  console.log(`wrote ${join(OUT, file.name)}`);
}
