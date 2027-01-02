# Ride Accounts UX (Zero-Credential Chat-App Automation)

**Status:** Live (updated Jan 2027 — defaults-on, universal accounts only up front, dynamic clubs)

## Core principle
Pedal Crew never stores passwords, cookies, or OAuth tokens for third-party ride platforms (except optional Intervals.icu API access). The rider's hosted chat app (Claude, ChatGPT, Grok Bot) handles ride accounts directly in its own browser.

## Defaults-on after onboarding
1. Finishing onboarding automatically enables chat-app ride account handling, the morning brief, the evening ride check + pre-ride brief, and the Wednesday weekend preview.
2. The "All set" card shows the first ride and a short "What's on" summary with no extra setup buttons. Riders opt out anytime in chat (e.g. "no morning emails").

## Account Setup card (`get_account_setup`)
- Lists only universal ride platforms up front: **Strava**, **Garmin Connect**, and **Ride with GPS**.
- Cycling clubs (e.g. Cascade Bicycle Club, local clubs) are **never** hardcoded up front; a club appears only after the rider joins it (`add_club`) or picks one of its rides, and sign-in happens just-in-time only when registering requires it.
- Re-authentication happens **only on failure** (never nagging on a schedule).

## Approved wearable & health sources
Intervals.icu, Strava, Garmin, Apple Health, Google Health Connect, Whoop, Oura, plus manual logs and FIT/GPX/TCX uploads.
