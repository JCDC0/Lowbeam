#!/bin/bash
# Runs the whole suite and the audits on GitHub's machines instead of this PC: pushes the
# committed HEAD to a throwaway ci/ branch, waits, prints what failed, removes the branch.
# The repository is public, so scan the commit for secrets first.
set -e
sha=$(git rev-parse HEAD); branch=ci/${sha:0:12}
git push -q origin "$sha:refs/heads/$branch"
trap 'git push -q origin --delete "$branch"' EXIT
for _ in $(seq 30); do
  id=$(gh run list --branch "$branch" --limit 1 --json databaseId --jq '.[0].databaseId // empty')
  [ -n "$id" ] && break
  sleep 4
done
[ -n "$id" ] || { echo "no run started for $branch"; exit 1; }
ok=0; gh run watch "$id" --interval 20 --exit-status > /dev/null || ok=1
if [ $ok = 1 ]; then # one more go for what failed: a machine sometimes hangs before the tests start
  echo 'first try failed at:'; gh run view "$id" --json jobs --jq '.jobs[] | select(.conclusion != "success") | "  \(.name): \([.steps[] | select(.conclusion != "success" and .conclusion != "skipped") | .name] | join(", "))"'
  gh run rerun "$id" --failed; sleep 8; ok=0
  gh run watch "$id" --interval 20 --exit-status > /dev/null || ok=1
fi
gh run view "$id" --json url,jobs --jq '.url, (.jobs[] | "\(.conclusion)  \(.name)  \((.completedAt|fromdate)-(.startedAt|fromdate)) s")'
log=$(mktemp); gh run view "$id" --log > "$log"
for k in tests pass fail; do echo "$k $(grep -oE "ℹ $k [0-9]+" "$log" | awk '{n+=$3} END {print n+0}')"; done
echo '-- audits (they report, they do not fail the run)'
cut -f1,3 "$log" | grep '^audits' | cut -f2 | cut -c30- | grep -E 'shapes where|seam faults|clip|off.*carriageway|stalls|wrecks' | grep -v 'node --import' || true
[ $ok = 0 ] || grep -E '✖|AssertionError|error TS|Error:' "$log" | cut -c1-220 | sort -u | head -60
rm -f "$log"; exit $ok
