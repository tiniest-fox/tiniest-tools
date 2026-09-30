#!/bin/sh
# Installs an `atelier` launcher onto your PATH.
#
#   ./scripts/install.sh [bin-dir]
#
# The launcher, where it is installed and why no global copy of the skill goes with
# it are the kit's, in packages/kit/scripts/launcher.sh, shared with every tool.

set -e

HOME_DIR=$(cd "$(dirname "$0")/.." && pwd)
. "$HOME_DIR/../kit/scripts/launcher.sh"

BIN_DIR=$(launcher_bin_dir "${1:-}")
launcher_install atelier "$HOME_DIR" bin/atelier.ts "$BIN_DIR"
