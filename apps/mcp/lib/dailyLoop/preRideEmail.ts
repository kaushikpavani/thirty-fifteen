/**
 * Rich HTML + plain-text Pre-Ride Briefing email & concise Morning-Of Weather Update email.
 */

import {
  BRAND,
  buildPreRideBriefSummaryText,
  formatTemp,
  formatWind,
  type MorningWeatherChange,
  type PreRideBrief,
} from '@pedalcrew/coach-core';

const METERS_PER_MILE = 1609.344;
const FT_PER_METER = 3.28084;

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fmtRouteStats(brief: PreRideBrief): { dist: string | null; elev: string | null; dur: string } {
  const u = brief.unit_system;
  const dist = brief.route.distance_m
    ? u === 'metric'
      ? `${(brief.route.distance_m / 1000).toFixed(1)} km`
      : `${(brief.route.distance_m / METERS_PER_MILE).toFixed(1)} mi`
    : null;
  const elev = brief.route.elevation_gain_m
    ? u === 'metric'
      ? `+${Math.round(brief.route.elevation_gain_m)} m`
      : `+${Math.round(brief.route.elevation_gain_m * FT_PER_METER)} ft`
    : null;
  const h = Math.floor(brief.route.expected_duration_min / 60);
  const m = brief.route.expected_duration_min % 60;
  const dur = h > 0 ? `${h}h ${m}m` : `${m}m`;
  return { dist, elev, dur };
}

export function buildPreRideBriefEmail(
  brief: PreRideBrief,
  _opts?: Record<string, never>
): { subject: string; text: string; html: string } {
  const u = brief.unit_system;
  const stats = fmtRouteStats(brief);
  const subject = `[${BRAND.name}] Pre-ride brief: ${brief.ride.title} (${brief.date})`;

  const text = [
    buildPreRideBriefSummaryText(brief),
    '',
    'Bike check:',
    ...brief.bike_check.map((b) => `- ${b}`),
    '',
    brief.route.gpx_download_url ? `Download GPX (for Garmin): ${brief.route.gpx_download_url}` : '',
    brief.ride.route_url ? `Route link: ${brief.ride.route_url}` : '',
    'Reply directly to this email with questions or to adjust your plan, or tell your chat coach "pause emails" anytime.',
  ]
    .filter(Boolean)
    .join('\n');

  const weatherCols = brief.weather
    ? [brief.weather.start, brief.weather.midpoint, brief.weather.finish]
        .map(
          (pt) => `
          <td style="width:33.3%;padding:12px;background:#111923;border:1px solid #1e2c3a;border-radius:10px;vertical-align:top;">
            <div style="font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#94a3b8;">${esc(pt.label)} · ${esc(pt.time_local)}</div>
            <div style="font-size:20px;font-weight:700;color:#f8fafc;margin-top:4px;">${esc(formatTemp(pt.temp_c, u))}</div>
            <div style="font-size:12px;color:#94a3b8;margin-top:2px;">Feels ${esc(formatTemp(pt.feels_like_c, u))}</div>
            <div style="font-size:12px;color:#cbd5e1;margin-top:6px;">Wind ${esc(formatWind(pt.wind_speed_kmh, u))} ${esc(pt.wind_cardinal)}</div>
            <div style="font-size:12px;color:${pt.precip_prob_pct >= 35 ? '#38bdf8' : '#94a3b8'};margin-top:2px;">Rain ${pt.precip_prob_pct}%</div>
          </td>`
        )
        .join('')
    : '';

  const climbsHtml =
    brief.route.key_climbs.length > 0
      ? `<p style="margin:8px 0 0;font-size:13px;color:#cbd5e1;"><strong style="color:#f8fafc;">Key climbs:</strong> ${brief.route.key_climbs
          .map((c) => esc([c.name, c.marker_label, c.grade_label].filter(Boolean).join(' · ')))
          .join(' &nbsp;|&nbsp; ')}</p>`
      : '';

  const refillsHtml =
    brief.route.refill_stops.length > 0
      ? `<p style="margin:6px 0 0;font-size:13px;color:#cbd5e1;"><strong style="color:#f8fafc;">Regroup / refill:</strong> ${brief.route.refill_stops
          .map((r) => esc([r.name, r.marker_label].filter(Boolean).join(' · ')))
          .join(' &nbsp;|&nbsp; ')}</p>`
      : '';

  const gpxButtons: string[] = [];
  if (brief.route.gpx_download_url) {
    gpxButtons.push(
      `<a href="${esc(brief.route.gpx_download_url)}" style="display:inline-block;padding:10px 16px;background:#22c55e;color:#052e16;font-weight:700;font-size:13px;text-decoration:none;border-radius:8px;margin-right:8px;">Download GPX (for Garmin)</a>`
    );
  }
  if (brief.ride.route_url) {
    gpxButtons.push(
      `<a href="${esc(brief.ride.route_url)}" style="display:inline-block;padding:10px 14px;background:#1e293b;color:#e2e8f0;font-weight:600;font-size:13px;text-decoration:none;border-radius:8px;border:1px solid #334155;">Open route page →</a>`
    );
  }

  const rxHtml = brief.prescription
    ? `
    <div style="margin-top:16px;padding:14px 16px;background:#0f1f18;border:1px solid #1e4631;border-radius:12px;">
      <div style="font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#4ade80;">How to ride</div>
      ${
        brief.prescription.recommended_pace_group
          ? `<div style="margin-top:6px;font-size:14px;font-weight:700;color:#f8fafc;">Join ${esc(brief.prescription.recommended_pace_group.name)} (${esc(brief.prescription.recommended_pace_group.speed_range)})</div>`
          : ''
      }
      <div style="margin-top:4px;font-size:14px;color:#e2e8f0;">${esc(brief.prescription.headline)}</div>
      ${brief.prescription.guardrails
        .slice(0, 3)
        .map((g) => `<div style="margin-top:4px;font-size:13px;color:#cbd5e1;">• ${esc(g)}</div>`)
        .join('')}
    </div>`
    : '';

  const html = `<!doctype html>
<html>
<body style="margin:0;padding:0;background:#070c12;color:#e2e8f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:620px;margin:0 auto;padding:24px 16px;">
    <div style="background:#0d141d;border:1px solid #1e2c3a;border-radius:16px;padding:22px;">
      <div style="font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#22c55e;">${esc(BRAND.name)} · Pre-Ride Briefing</div>
      <h1 style="margin:6px 0 4px;font-size:22px;line-height:1.25;color:#f8fafc;">${esc(brief.ride.title)}</h1>
      <div style="font-size:13px;color:#94a3b8;">
        ${esc(brief.date)}${brief.ride.start_time_local ? ` · Rollout ${esc(brief.ride.start_time_local)}` : ''}${brief.ride.start_location ? ` · ${esc(brief.ride.start_location)}` : ''}
      </div>

      <!-- TOP: Distance, climbing, duration & Where it goes -->
      <div style="margin-top:16px;padding:14px 16px;background:#111923;border:1px solid #1e2c3a;border-radius:12px;">
        <div style="font-size:15px;font-weight:700;color:#f8fafc;">
          ${esc([stats.dist, stats.elev, `Est. ${stats.dur}`].filter(Boolean).join(' · '))}
        </div>
        ${
          brief.route.where_it_goes
            ? `<p style="margin:8px 0 0;font-size:13.5px;line-height:1.45;color:#e2e8f0;"><strong style="color:#4ade80;">Where it goes:</strong> ${esc(brief.route.where_it_goes)}</p>`
            : ''
        }
        ${climbsHtml}
        ${refillsHtml}
        ${
          brief.route.route_map_url
            ? `<div style="margin-top:12px;"><img src="${esc(brief.route.route_map_url)}" alt="Route map for ${esc(brief.ride.title)}" width="560" style="width:100%;height:auto;border-radius:10px;border:1px solid #1e2c3a;display:block;" /></div>`
            : ''
        }
        ${gpxButtons.length > 0 ? `<div style="margin-top:12px;">${gpxButtons.join('')}</div>` : ''}
      </div>

      ${rxHtml}

      <!-- Weather Strip -->
      ${
        brief.weather
          ? `<div style="margin-top:16px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#94a3b8;margin-bottom:8px;">
          Weather · ${esc(brief.weather.location_label)}${brief.weather.sunrise_local ? ` · Sunrise ${esc(brief.weather.sunrise_local)} / Sunset ${esc(brief.weather.sunset_local ?? '')}` : ''}
        </div>
        <table role="presentation" width="100%" cellspacing="6" cellpadding="0" style="border-collapse:separate;margin:0 -6px;">
          <tr>${weatherCols}</tr>
        </table>
        ${brief.weather.headwind_note ? `<p style="margin:8px 0 0;font-size:13px;color:#38bdf8;">${esc(brief.weather.headwind_note)}</p>` : ''}
      </div>`
          : ''
      }

      <!-- Kit -->
      <div style="margin-top:16px;padding:14px 16px;background:#111923;border:1px solid #1e2c3a;border-radius:12px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#94a3b8;">What to wear</div>
        ${brief.kit_advice.map((k) => `<div style="margin-top:6px;font-size:13px;line-height:1.45;color:#e2e8f0;">• ${esc(k)}</div>`).join('')}
      </div>

      <!-- Tonight & Bike Check -->
      <div style="margin-top:14px;padding:14px 16px;background:#111923;border:1px solid #1e2c3a;border-radius:12px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#94a3b8;">Tonight</div>
        <div style="margin-top:6px;font-size:13px;color:#e2e8f0;">• <strong>Dinner:</strong> ${esc(brief.night_before.dinner_carbs_cue)}</div>
        <div style="margin-top:4px;font-size:13px;color:#e2e8f0;">• <strong>Hydration:</strong> ${esc(brief.night_before.hydration_cue)}</div>
        <div style="margin-top:4px;font-size:13px;color:#e2e8f0;">• <strong>Lights out:</strong> ${esc(brief.night_before.sleep_target_local)}</div>
        <div style="font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#94a3b8;margin-top:12px;">Bike check</div>
        ${brief.bike_check.map((b) => `<div style="margin-top:4px;font-size:13px;color:#cbd5e1;">☐ ${esc(b)}</div>`).join('')}
      </div>

      <!-- Morning, Warm-up & Fueling -->
      <div style="margin-top:14px;padding:14px 16px;background:#111923;border:1px solid #1e2c3a;border-radius:12px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#94a3b8;">Ride morning</div>
        <div style="margin-top:6px;font-size:13px;color:#e2e8f0;">• <strong>Wake:</strong> ${esc(brief.morning.wake_time_local)} · <strong>Breakfast:</strong> ${esc(brief.morning.breakfast_time_local)}${brief.morning.leave_time_local ? ` · <strong>Leave:</strong> ${esc(brief.morning.leave_time_local)}` : ''}</div>
        <div style="margin-top:4px;font-size:13px;color:#cbd5e1;">• <strong>Breakfast ideas:</strong> ${esc(brief.morning.breakfast_examples)}</div>
        <div style="margin-top:4px;font-size:13px;color:#cbd5e1;">• <strong>Warm-up:</strong> ${esc(brief.warm_up)}</div>
        <div style="margin-top:8px;padding-top:8px;border-top:1px solid #1e2c3a;font-size:13px;color:#e2e8f0;">
          <strong>On-bike fueling:</strong> ~${brief.on_bike_fueling.carbs_g_hr} g carbs/hr · ~${brief.on_bike_fueling.fluid_ml_hr} ml/hr fluid${brief.on_bike_fueling.sodium_mg_hr ? ` · ~${brief.on_bike_fueling.sodium_mg_hr} mg sodium/hr` : ''}. ${esc(brief.on_bike_fueling.timing_cues)}
        </div>
      </div>

      <p style="margin:18px 0 0;font-size:12px;color:#64748b;line-height:1.5;">
        Reply directly to this email with questions or to adjust your plan, or tell your chat coach &ldquo;pause emails&rdquo; anytime.
      </p>
    </div>
  </div>
</body>
</html>`;

  return { subject, text, html };
}

export function buildMorningWeatherUpdateEmail(
  brief: PreRideBrief,
  change: MorningWeatherChange,
  _opts?: Record<string, never>
): { subject: string; text: string; html: string } {
  const subject = `[${BRAND.name}] Morning weather update: ${brief.ride.title}`;
  const text = [
    `${change.summary}`,
    '',
    `Updated kit: ${brief.kit_advice.join(' ')}`,
    '',
    'Reply to this email or tell your chat coach "pause emails" anytime.',
  ].join('\n');

  const html = `<!doctype html>
<html>
<body style="margin:0;padding:0;background:#070c12;color:#e2e8f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:560px;margin:0 auto;padding:20px 14px;">
    <div style="background:#0d141d;border:1px solid #334155;border-radius:14px;padding:18px;">
      <div style="font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#38bdf8;">${esc(BRAND.name)} · Morning Weather Update</div>
      <h2 style="margin:6px 0 8px;font-size:18px;color:#f8fafc;">${esc(brief.ride.title)}${brief.ride.start_time_local ? ` (${esc(brief.ride.start_time_local)})` : ''}</h2>
      <p style="margin:0;font-size:14px;line-height:1.5;color:#f8fafc;">${esc(change.summary)}</p>
      <div style="margin-top:12px;padding:12px;background:#111923;border-radius:10px;font-size:13px;color:#cbd5e1;">
        <strong style="color:#f8fafc;">Updated kit:</strong> ${esc(brief.kit_advice.join(' '))}
      </div>
      <p style="margin:14px 0 0;font-size:12px;color:#64748b;">Reply to this email or tell your chat coach &ldquo;pause emails&rdquo; anytime.</p>
    </div>
  </div>
</body>
</html>`;

  return { subject, text, html };
}
