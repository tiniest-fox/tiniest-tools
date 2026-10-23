#!/bin/sh
# Installs atelier, longhand, margin, stillroom and walkdown at this checkout's latest commit,
# with each launcher on PATH.
#
#   ./scripts/install.sh [--bin <dir>] [atelier|longhand|margin|stillroom|walkdown ...]
#
# No tool named means all of them. It brings the checkout up to date, runs
# `pnpm install` at the root, then each named tool's own scripts/install.sh, which
# is where that tool's launcher and preparation live.
#
# The pull is only ever a fast-forward of a clean `main`: anything else — a branch,
# an Orkestra worktree, uncommitted work — is installed as it stands, because
# merging, stashing or rebasing someone's checkout is not an installer's call.
#
# One tool failing does not stop the others, since none depends on another: each
# runs in its own process, so its `set -e` ends that tool and not this loop. A
# failed `pnpm install` does stop the run, because every tool depends on it.
#
# Everything runs inside main(), called on the last line, so the shell has read the
# whole file before the pull can rewrite it.

main() {
  root=$(cd "$(dirname "$0")/.." && pwd)
  all="atelier longhand margin stillroom walkdown"
  bin_arg=""
  tools=""

  # Arguments and the bin directory are checked before anything changes, so a typo
  # costs nothing.
  while [ $# -gt 0 ]; do
    case $1 in
      --bin)
        if [ -z "${2:-}" ]; then
          echo "install.sh: --bin needs a directory" >&2
          return 2
        fi
        bin_arg=$2
        shift 2
        ;;
      --bin=*)
        bin_arg=${1#--bin=}
        shift
        ;;
      -h | --help)
        echo "usage: scripts/install.sh [--bin <dir>] [atelier|longhand|margin|stillroom|walkdown ...]"
        return 0
        ;;
      atelier | longhand | margin | stillroom | walkdown)
        case " $tools " in
          *" $1 "*) ;;
          *) tools="$tools $1" ;;
        esac
        shift
        ;;
      *)
        echo "install.sh: unknown tool or option '$1' — expected one of: $all" >&2
        return 2
        ;;
    esac
  done
  [ -n "$tools" ] || tools=$all

  . "$root/packages/kit/scripts/launcher.sh"
  bin_dir=$(launcher_bin_dir "$bin_arg") || return 1
  # launcher_bin_dir takes a given directory on trust; finding out it is unwritable
  # only after the pull and every bundle would waste the run.
  if ! mkdir -p "$bin_dir" 2>/dev/null || [ ! -w "$bin_dir" ]; then
    echo "install.sh: cannot write to $bin_dir — pass a writable --bin" >&2
    return 1
  fi

  failed=""
  cd "$root" || return 1

  echo "pull"
  branch=$(git rev-parse --abbrev-ref HEAD 2>/dev/null)
  if [ "$branch" != "main" ]; then
    echo "  skipped    not on main (on ${branch:-no branch}) — installing the checkout as it is"
  elif [ -n "$(git status --porcelain)" ]; then
    echo "  skipped    uncommitted changes — installing the checkout as it is"
  elif git pull --ff-only; then
    echo "  ok"
  else
    # A pull that was tried and failed still lets the install go ahead, but counts:
    # the person asked for the latest and did not get it.
    echo "  failed     installing the checkout as it is" >&2
    failed="pull"
  fi

  echo "dependencies"
  if ! pnpm install; then
    echo "install.sh: pnpm install failed — nothing was installed" >&2
    return 1
  fi

  outcomes=""
  for tool in $tools; do
    echo "$tool"
    if sh "$root/packages/$tool/scripts/install.sh" "$bin_dir"; then
      outcomes="$outcomes $tool:ok"
    else
      outcomes="$outcomes $tool:failed"
      failed="$failed $tool"
    fi
  done

  echo
  echo "summary"
  case " $failed " in
    *" pull "*) echo "  pull       failed" ;;
  esac
  for outcome in $outcomes; do
    printf '  %-10s %s\n' "${outcome%%:*}" "${outcome#*:}"
  done
  echo "  bin        $bin_dir"

  [ -z "$failed" ]
}

main "$@"
