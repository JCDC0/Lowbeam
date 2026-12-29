#!/bin/bash
# Runs the game in Chrome on a Colab T4 instead of this PC's GPU and brings the pictures back
# to tools/shots/. Sends the working tree as it is (no commit or push needed), without the music.
#   bash tools/colab/look.sh <page-script.js>   the script runs in the page and may await
#   KEEP=1 leaves the machine up for the next call; it burns compute units until
#   `colab stop -s lowbeam`.
set -eo pipefail
script=$(realpath "$1"); cd "$(dirname "$0")/../.."
export PYTHONUTF8=1
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"; [ -n "$KEEP" ] || colab stop -s lowbeam' EXIT
{ git ls-files -zco --exclude-standard -- . ':!assets/music/*/*'; find tools/shots -maxdepth 1 -name '*.js' -print0; } \
  | tar czf "$tmp/src.tgz" --null -T -
colab status -s lowbeam > /dev/null 2>&1 || colab new -s lowbeam --gpu T4
w() { cygpath -m "$1" 2>/dev/null || echo "$1"; }
export MSYS_NO_PATHCONV=1
# A new machine's address takes a few seconds to be known.
for i in 1 2 3 4 5 6; do
  colab upload -s lowbeam "$(w "$tmp/src.tgz")" /content/src.tgz > "$tmp/up" 2>&1 && break
  [ $i = 6 ] && { cut -c1-200 "$tmp/up"; exit 1; }; sleep 10
done
colab upload -s lowbeam "$(w "$script")" /content/page.js
colab exec -s lowbeam --timeout 900 -f tools/colab/vm.py
colab download -s lowbeam /content/shots.tgz "$(w "$tmp/shots.tgz")"
mkdir -p tools/shots; tar xzvf "$tmp/shots.tgz" -C tools/shots
