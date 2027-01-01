-- Anonymous, zero-PII telemetry for MCP App view bridge diagnostics
-- (host capabilities, tools/call success vs error/timeout/fallback).
create table if not exists public.mcp_view_telemetry (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  host_name text,
  host_version text,
  host_capabilities jsonb,
  view_slug text,
  event text not null,
  tool_name text,
  duration_ms integer,
  error_code text,
  error_message text,
  used_fallback boolean not null default false
);

create index if not exists idx_mcp_view_telemetry_at
  on public.mcp_view_telemetry (at desc);

alter table public.mcp_view_telemetry enable row level security;
