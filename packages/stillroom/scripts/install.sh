#!/bin/sh
# Installs a `stillroom` launcher onto your PATH.
#
#   ./scripts/install.sh [bin-dir]
#
# The launcher, where it is installed and why no global copy of the skill goes with
# it are the kit's, in packages/kit/scripts/launcher.sh, shared with every tool.
#
# The one thing it cannot run from source is the page `open` serves,
# which lives bundled in dist/page/. This runs `pnpm bundle` once so a fresh install
# works; after a change under src/page/ the checkout runs it again, and until it
# does the launcher serves the page that was last bundled.

set -e

HOME_DIR=$(cd "$(dirname "$0")/.." && pwd)
. "$HOME_DIR/../kit/scripts/launcher.sh"

BIN_DIR=$(launcher_bin_dir "${1:-}")
(cd "$HOME_DIR" && pnpm --silent bundle)
launcher_install stillroom "$HOME_DIR" bin/stillroom.ts "$BIN_DIR"
