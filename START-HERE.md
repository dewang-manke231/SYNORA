# Synora — Resume here

Last saved: 16 November 2026

## Start everything

From the Synora project folder in PowerShell, run:

```powershell
.\start-synora.ps1 -OpenBrowser
```

The launcher starts the FastAPI backend and Vite frontend, waits for their health checks, then prints the website URL and the demo credentials. It uses the local SQLite runtime database at `backend/synora-runtime.db` and local uploads so the app does not depend on Supabase being reachable for a local demo.

- Website: http://localhost:5173
- API docs: http://localhost:8000/api/v1/docs
- Runtime logs: `backend/.codex-logs/`

If dependencies are missing, run:

```powershell
.\start-synora.ps1 -InstallDependencies -OpenBrowser
```

The script reuses already running healthy servers. If a port is occupied by a process that is not responding as Synora, it stops with the process name and port instead of killing it.

## Demo accounts

- Manager: `manager@demo.synora.app` / `SynoraManager@2026`
- Employee: `employee@demo.synora.app` / `SynoraEmployee@2026`

## Saved UI work

- App-wide cinematic teal and deep green palette based on the supplied Stitch design.
- Shared atmospheric background and glass card treatment across authenticated pages.
- Matching auth dialog, login, buttons, focus states, and shared controls.
- Mobile navigation stays available as a horizontally scrollable row.
- Loss Radar has separate metric, coverage, priority, and findings cards with plain-language labels.
- Manager role can open Loss Radar from the shared navigation.

## Current implementation note

The frontend build was successful after the theme updates. The local Supabase configuration can fail when the network is unavailable, so the start script deliberately uses the local runtime database for the demo. The original backend `.env` is preserved and is not modified by the launcher.
