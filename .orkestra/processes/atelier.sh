#!/bin/bash
# ---
# description: >
#   The atelier gallery for this checkout: every study and proof under `.atelier/`,
#   with its control panel. It reloads on any change to a design, so it never needs a
#   restart for one. `atelier dev` run while this is up prints this gallery's URL and
#   exits.
# page: true
# ready_seconds: 60
# ---

# The checkout's own atelier rather than the launcher on PATH, which runs main's: a trak
# that changes the gallery sees its change here. Vite compiles the app from source, so
# nothing has to be built first. `--port` binds exactly the port given, on `localhost`,
# which is `::1` alone on macOS; the engine's readiness probe tries that too.
set -euo pipefail

exec node packages/atelier/bin/atelier.ts dev --port "$PORT"
