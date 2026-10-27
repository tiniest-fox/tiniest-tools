#!/bin/sh
# Installs a `margin` launcher onto your PATH.
#
#   ./scripts/install.sh [bin-dir]
#
# The launcher, where it is installed and why no global copy of the skill goes with
# it are the kit's, in packages/kit/scripts/launcher.sh, shared with every tool.
#
# The one thing it cannot run from source is the page `review` serves and `publish`
# inlines, which lives bundled in dist/page/. This runs `pnpm bundle` once so a fresh
# install works; after a change under src/page/ the checkout runs it again, and until
# it does the launcher serves and publishes the page that was last bundled.

set -e

HOME_DIR=$(cd "$(dirname "$0")/.." && pwd)
. "$HOME_DIR/../kit/scripts/launcher.sh"

BIN_DIR=$(launcher_bin_dir "${1:-}")
(cd "$HOME_DIR" && pnpm --silent bundle)
launcher_install margin "$HOME_DIR" bin/margin.ts "$BIN_DIR"
