#!/usr/bin/env bash
# yt2karaoke one-line installer: installs the studio and starts it.
#   curl -fsSL https://yt2karaoke.synctune.it/install.sh | bash
#
# Environment overrides:
#   YT2KARAOKE_HOME    install folder            (default: ~/.yt2karaoke)
#   YT2KARAOKE_SONGS   folder for converted songs (default: ~/yt2karaoke-songs)
#   YT2KARAOKE_PORT    studio port                (default: 5000, next free port if busy)
#   YT2KARAOKE_HOST    bind address               (default: 0.0.0.0 so a TV on your home network can open it;
#                                                  use 127.0.0.1 to keep it on this computer only)
#   YT2KARAOKE_REF     git branch or tag to install (default: main)
#   YT2KARAOKE_NO_RUN  set to 1 to install without starting the studio
#   YT2KARAOKE_NO_DEPS set to 1 to skip installing ffmpeg, Node.js and Python with the system package manager

set -euo pipefail

REPO="synctune-music/yt2karaoke"
HOME_DIR="${YT2KARAOKE_HOME:-$HOME/.yt2karaoke}"
SONGS_DIR="${YT2KARAOKE_SONGS:-$HOME/yt2karaoke-songs}"
PORT="${YT2KARAOKE_PORT:-5000}"
HOST="${YT2KARAOKE_HOST:-0.0.0.0}"
REF="${YT2KARAOKE_REF:-main}"
VENV="$HOME_DIR/venv"

if [ -t 1 ]; then
  BOLD=$'\033[1m'; DIM=$'\033[2m'; PINK=$'\033[38;5;204m'; YELLOW=$'\033[33m'; RED=$'\033[31m'; RESET=$'\033[0m'
else
  BOLD=""; DIM=""; PINK=""; YELLOW=""; RED=""; RESET=""
fi

say()  { printf '%s==>%s %s\n' "$PINK" "$RESET" "$*"; }
warn() { printf '%sWarning:%s %s\n' "$YELLOW" "$RESET" "$*" >&2; }
die()  { printf '%sError:%s %s\n' "$RED" "$RESET" "$*" >&2; exit 1; }
has()  { command -v "$1" >/dev/null 2>&1; }

sudo_cmd() {
  if [ "$(id -u)" -eq 0 ]; then "$@"; elif has sudo; then sudo "$@"; else die "need root to run: $*"; fi
}

find_python() {
  local candidate version
  for candidate in python3.14 python3.13 python3.12 python3.11 python3; do
    has "$candidate" || continue
    version="$("$candidate" -c 'import sys; print("%d.%d" % sys.version_info[:2])' 2>/dev/null)" || continue
    case "$version" in
      3.11|3.12|3.13|3.14) command -v "$candidate"; return 0 ;;
    esac
  done
  return 1
}

node_ok() {
  if has node; then
    local major
    major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
    [ "$major" -ge 22 ] && return 0
  fi
  has deno
}

install_deps() {
  local missing=()
  find_python >/dev/null || missing+=(python)
  { has ffmpeg && has ffprobe; } || missing+=(ffmpeg)
  node_ok || missing+=(node)
  [ "${#missing[@]}" -eq 0 ] && return 0

  if [ "${YT2KARAOKE_NO_DEPS:-0}" = "1" ]; then
    die "missing: ${missing[*]}. Install Python 3.11 to 3.14, ffmpeg and Node.js 22+ (or Deno 2.3+), then rerun."
  fi
  say "Installing missing tools: ${missing[*]}"

  case "$(uname -s)" in
    Darwin)
      has brew || die "Homebrew is needed to install ${missing[*]}. Get it from https://brew.sh, then rerun."
      local pkgs=()
      for dep in "${missing[@]}"; do
        case "$dep" in python) pkgs+=(python@3.14) ;; ffmpeg) pkgs+=(ffmpeg) ;; node) pkgs+=(node) ;; esac
      done
      brew install "${pkgs[@]}" </dev/null
      ;;
    Linux)
      if has apt-get; then
        sudo_cmd apt-get update </dev/null
        sudo_cmd apt-get install -y python3 python3-venv ffmpeg nodejs </dev/null
      elif has dnf; then
        sudo_cmd dnf install -y python3 ffmpeg nodejs </dev/null
      elif has pacman; then
        sudo_cmd pacman -Sy --noconfirm python ffmpeg nodejs </dev/null
      else
        die "missing: ${missing[*]}. Install them with your package manager, then rerun."
      fi
      ;;
    *) die "unsupported system $(uname -s). See https://github.com/$REPO#quickstart" ;;
  esac

  find_python >/dev/null || die "Python 3.11 to 3.14 is still missing. Install it, then rerun."
  { has ffmpeg && has ffprobe; } || die "ffmpeg is still missing. Install it, then rerun."
  node_ok || warn "Node.js 22+ or Deno 2.3+ not found: local files work, YouTube links may fail. Get Node.js from https://nodejs.org"
}

install_app() {
  local python
  python="$(find_python)"
  mkdir -p "$HOME_DIR" "$SONGS_DIR"
  if [ ! -x "$VENV/bin/python" ]; then
    say "Creating a Python environment in $VENV"
    "$python" -m venv "$VENV" || die "could not create a virtual environment. On Debian or Ubuntu run: sudo apt-get install python3-venv"
  fi
  say "Installing yt2karaoke ($REF). The first install downloads PyTorch, Demucs and Whisper and can take a few minutes."
  "$VENV/bin/python" -m pip install --quiet --upgrade pip </dev/null
  "$VENV/bin/python" -m pip install --quiet --upgrade \
    "yt2karaoke @ https://github.com/$REPO/archive/$REF.tar.gz" </dev/null \
    || die "pip could not install yt2karaoke. Rerun to retry, or see https://github.com/$REPO/blob/main/docs/troubleshooting.md"
  "$VENV/bin/yt2karaoke" --help >/dev/null || die "yt2karaoke installed but does not start."
}

port_free() {
  "$VENV/bin/python" - "$1" <<'PY' >/dev/null 2>&1
import socket, sys
s = socket.socket()
s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
s.bind(("", int(sys.argv[1])))
PY
}

lan_ip() {
  local ip=""
  case "$(uname -s)" in
    Darwin)
      local iface
      iface="$(route -n get default 2>/dev/null | awk '/interface:/ {print $2}')"
      [ -n "$iface" ] && ip="$(ipconfig getifaddr "$iface" 2>/dev/null || true)"
      ;;
    Linux)
      ip="$(ip route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "src") print $(i + 1)}' | head -n1)"
      [ -n "$ip" ] || ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
      ;;
  esac
  printf '%s' "$ip"
}

main() {
  printf '\n%s%syt2karaoke installer%s\n\n' "$BOLD" "$PINK" "$RESET"
  install_deps
  install_app

  local cmd
  cmd="$(printf '%q ' "$VENV/bin/yt2karaoke" player --host "$HOST" --port "$PORT" --output-dir "$SONGS_DIR")"
  if [ "${YT2KARAOKE_NO_RUN:-0}" = "1" ]; then
    say "Installed. Start the studio with:"
    printf '  %s\n' "$cmd"
    return 0
  fi

  local tries=0
  until port_free "$PORT"; do
    tries=$((tries + 1))
    [ "$tries" -lt 20 ] || die "no free port found near ${YT2KARAOKE_PORT:-5000}. Set YT2KARAOKE_PORT and rerun."
    PORT=$((PORT + 1))
  done
  cmd="$(printf '%q ' "$VENV/bin/yt2karaoke" player --host "$HOST" --port "$PORT" --output-dir "$SONGS_DIR")"

  local ip=""
  [ "$HOST" = "127.0.0.1" ] || [ "$HOST" = "localhost" ] || ip="$(lan_ip)"

  printf '\n%s Your karaoke studio is starting %s\n\n' "$BOLD" "$RESET"
  printf '  On this computer:   %shttp://localhost:%s%s\n' "$BOLD" "$PORT" "$RESET"
  if [ -n "$ip" ]; then
    printf '  On your TV:         %shttp://%s:%s%s\n' "$BOLD" "$ip" "$PORT" "$RESET"
  fi
  cat <<EOF

  ${BOLD}Tip:${RESET} karaoke is better on the big screen. Open the TV address in your
  smart TV's browser (same Wi-Fi as this computer), or plug this computer into
  the TV with HDMI and use the stage window.
  ${BOLD}Fancier setup:${RESET} connect a microphone to an audio interface or a PA/speaker
  system so everyone hears the singer.

  ${DIM}Songs are saved in $SONGS_DIR.
  The studio is reachable from your home network only while it runs; do not
  expose it to the internet. If macOS asks, allow incoming connections for Python.
  Stop it with Ctrl+C. Start it again later with:
    $cmd${RESET}

EOF
  exec "$VENV/bin/yt2karaoke" player --host "$HOST" --port "$PORT" --output-dir "$SONGS_DIR" </dev/null
}

main "$@"
