# Sensors — connect & scan (iOS list cells)

Applies to **Power meter** (`0x1818` / `0x2A63`) and **Heart rate** (`0x180D` / `0x2A37`, including Garmin Fenix Broadcast HR).

## Status

Done (Sept 2026): `src/components/SensorPanel.tsx`, shared by the Power meter
(`/power`) and Heart rate (`/heart`) screens. Rows are full-width, enabled the
moment a device appears, and the Searching spinner lives in the section header.

These screens open from the Home sensor tiles, from Settings › Sensors, and from
the buttons on “What can I connect?”.

## Problem that was fixed

Scan results were hard to tap: either the row waited until scan finished, or only a small text span was hit-testable. Both sensors need the same fix.

## Target pattern (UITableView / inset grouped)

```
┌─────────────────────────────┐
│ (‹)        Power meter      │  glass back button + title
│                             │
│ STATUS                      │
│ ┌─────────────────────────┐ │
│ │ ⚡ SRAM Force            │ │  or Not connected / Connecting… /
│ │   Live · 210 W          │ │  Bluetooth unavailable
│ │ Disconnect              │ │  only while connected
│ └─────────────────────────┘ │
│                             │
│ NEARBY            ◌ Searching│  spinner in the header
│ ┌─────────────────────────┐ │
│ │ ⚡ KICKR CORE        › ▂▄▆│ │  FULL WIDTH row, signal bars
│ │   Power · strong signal │ │
│ │ ⚡ SRAM Force        › ▂▄ │ │  tappable WHILE scanning
│ └─────────────────────────┘ │
│ Tap any meter to connect,   │
│ even while searching. …     │
│ ┌─────────────────────────┐ │
│ │ Search again            │ │  “Searching…” and disabled mid-scan
│ └─────────────────────────┘ │
└─────────────────────────────┘
```

### Interaction rules

1. Each discovered peripheral is one **full-width list row** (leading icon, device name, detail “Power · strong signal” or “Heart rate · …”, trailing chevron and signal bars).
2. **Hit target** = entire row bounds (≥44 pt, prefer 52–56 pt). Not just the label glyphs.
3. Rows are **enabled as soon as the device appears** in the scan results. Do not wait for scan timeout to enable presses.
4. Scanning indicator is status text / spinner in the “Nearby” section header; it must not cover the list or steal touches.
5. Tap row → connect → remember last device → auto-reconnect next launch / after drop.
6. Shared BLE radio: power and HR may share one manager; do not require exclusive lock that blocks the other forever.
7. Empty state: “Looking for your meter…” (or “… watch…”) while searching, “No devices yet” otherwise, with “Pedal to wake your meter, then search.” or “Enable Broadcast HR, then search.”
8. Permission denied: the gate explanation under Status, plus an “Open Settings” row that opens system settings.
9. The Nearby list and Search again are hidden while connected or when Bluetooth is unavailable.

### Home tiles

Tapping a Home sensor tile opens the same sensor screen. The tile is itself well over 44 pt tall and tappable across its full bounds.

### Accessibility

- `accessibilityRole` / traits = button on each row.
- VoiceOver label includes name + signal or connection state (“… Double tap to connect.”).
- Do not rely on color alone for connected vs scanning.
