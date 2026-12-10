// Unified SVG Icon Library
// Shared identically between Left Sidebar Buttons AND ArcGIS Map PictureMarkerSymbols!

const ICON_PATHS = {
  // Header brand logo: HK Skyline + Park Tree Canopy
  logo: `<svg viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="2" y="2" width="32" height="32" rx="8" fill="#132522" stroke="#34D399" stroke-width="1.6"/>
    <path d="M6 27h24" stroke="#34D399" stroke-width="1.5" stroke-linecap="round"/>
    <rect x="8" y="15" width="4" height="12" rx="0.8" fill="#64748B"/>
    <rect x="13" y="10" width="4.5" height="17" rx="0.8" fill="#94A3B8"/>
    <path d="M23.5 27v-7" stroke="#A7F3D0" stroke-width="2" stroke-linecap="round"/>
    <circle cx="23.5" cy="15.5" r="5.5" fill="#34D399"/>
    <circle cx="20" cy="18" r="3.2" fill="#10B981"/>
    <circle cx="27" cy="18" r="3.2" fill="#10B981"/>
  </svg>`,

  resident: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7" r="4"/><path d="M5.5 21a6.5 6.5 0 0 1 13 0"/></svg>`,
  planner:  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>`,

  // 9 Preference & Facility Icons
  senior:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="5" r="2.2"/><path d="M8 21l1.5-6.5L12 16v5"/><path d="M9.5 14.5L11 9.5l3 2.5h2.5"/><path d="M17.5 12v9"/></svg>`,
  kids:      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="6" r="2.2"/><circle cx="16.5" cy="9" r="1.8"/><path d="M6 20v-6a3 3 0 0 1 6 0v6"/><path d="M14 20v-4a2.5 2.5 0 0 1 5 0v4"/></svg>`,
  ecology:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22v-8"/><path d="M12 14c-4.5 0-7-3-7-7 4 0 7 2.5 7 7z"/><path d="M12 11c4.5 0 7-3 7-7-4 0-7 2.5-7 7z"/></svg>`,
  leisure:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h16"/><path d="M6 14v5"/><path d="M18 14v5"/><path d="M5 10h14l1 4H4l1-4z"/><path d="M12 4a4 4 0 0 1 4 4H8a4 4 0 0 1 4-4z"/></svg>`,
  dining:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v7a2 2 0 0 0 4 0V3"/><path d="M8 3v18"/><path d="M16 3v18"/><path d="M16 3c2.5 0 3 2.5 3 5s-.5 4-3 4"/></svg>`,
  shopping:  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h12l1 12H5L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>`,
  amenities: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.5C12 2.5 6.5 9 6.5 13.5a5.5 5.5 0 0 0 11 0C17.5 9 12 2.5 12 2.5z"/><path d="M9.5 14a2.5 2.5 0 0 0 2.5 2.5"/></svg>`,
  walk:      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13" cy="4.5" r="2"/><path d="M10 21l2-6.5 3 2.5v4"/><path d="M8 14l2.5-5 4 1.5 2.5 2.5"/></svg>`,
  transit:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14"/><circle cx="8.5" cy="14" r="1"/><circle cx="15.5" cy="14" r="1"/><path d="M8 17l-2 4"/><path d="M16 17l2 4"/></svg>`,

  // Split Transit & Route Modes
  mtr:       `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="14" rx="4"/><path d="M4 10h16"/><circle cx="8.5" cy="13.5" r="1.1"/><circle cx="15.5" cy="13.5" r="1.1"/><path d="M7 21l2.5-4"/><path d="M17 21l-2.5-4"/></svg>`,
  bus:       `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="13" rx="2"/><path d="M4 11h16"/><circle cx="8" cy="14.5" r="1"/><circle cx="16" cy="14.5" r="1"/><path d="M6 17v3"/><path d="M18 17v3"/></svg>`,
  drive:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l2-5h10l2 5"/><rect x="3" y="12" width="18" height="6" rx="2"/><circle cx="7.5" cy="15" r="1.1"/><circle cx="16.5" cy="15" r="1.1"/><path d="M5 18v2"/><path d="M19 18v2"/></svg>`,
  entrance:  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4v18h-4"/><path d="M10 17l5-5-5-5"/><path d="M3 12h12"/></svg>`,

  // Empty-state Placeholders (White Image Icon & White Magnifying Glass Icon)
  emptyPhoto: `<svg viewBox="0 0 64 64" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
    <rect x="8" y="12" width="48" height="40" rx="5"/>
    <circle cx="23" cy="25" r="4"/>
    <path d="M56 41L42 27 24 45"/>
    <path d="M31 38l-7-7-16 15"/>
  </svg>`,
  emptySearch: `<svg viewBox="0 0 64 64" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="28" cy="28" r="17"/>
    <path d="M40.5 40.5L55 55"/>
  </svg>`,
};

export function getInlineSvg(key, className = "ico") {
  const raw = ICON_PATHS[key] || ICON_PATHS.ecology;
  return raw.replace("<svg ", `<svg class="${className}" `);
}

// Create a crisp circular dark-badge SVG data URI for ArcGIS PictureMarkerSymbol
// Guarantees 100% visual identity between map symbols and left-sidebar buttons!
export function getMapMarkerDataUri(key, accentHex) {
  const raw = ICON_PATHS[key] || ICON_PATHS.ecology;
  const inner = raw
    .replace(/<svg[^>]*>/, "")
    .replace("</svg>", "")
    .replaceAll("currentColor", "#FFFFFF");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <circle cx="16" cy="16" r="14" fill="#10151E" stroke="${accentHex}" stroke-width="2.6"/>
    <g transform="translate(6.5, 6.5) scale(0.79)" fill="none" stroke="${accentHex}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      ${inner.replaceAll("#FFFFFF", accentHex)}
    </g>
  </svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
