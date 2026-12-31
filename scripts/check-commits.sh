#!/usr/bin/env bash
# Check the commits in a git range against the LEAK commit rules.
#
#   scripts/check-commits.sh [RANGE]      default: origin/main..HEAD
#   npm run check:commits -- HEAD~5..HEAD
#
# Rules for every agent, model and tool (Claude, Codex, Copilot, Freebuff, ...):
#  - author and committer must be: Ship King <227889443+shipking-ai@users.noreply.github.com>
#  - no Co-Authored-By, Generated with or agent session trailer of any kind
#  - the only permitted trailer is: Co-Authored-By: Freebuff <noreply@freebuff.com>
#    (genuinely hard or substantial work only)
set -u

NAME="Ship King"
EMAIL="227889443+shipking-ai@users.noreply.github.com"
ALLOWED="Co-Authored-By: Freebuff <noreply@freebuff.com>"
RANGE="${1:-origin/main..HEAD}"

cd "$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "check-commits: not inside a git repository" >&2; exit 2; }

if [ "$RANGE" = "origin/main..HEAD" ] && ! git rev-parse --verify -q origin/main >/dev/null 2>&1; then
  echo "check-commits: no origin/main here; pass a range, e.g. scripts/check-commits.sh HEAD~3..HEAD" >&2
  exit 2
fi

if ! shas=$(git rev-list "$RANGE" 2>/dev/null); then
  echo "check-commits: bad range: $RANGE" >&2
  exit 2
fi

count=0
bad=0
for sha in $shas; do
  count=$((count + 1))
  an=$(git show -s --format=%an "$sha")
  ae=$(git show -s --format=%ae "$sha")
  cn=$(git show -s --format=%cn "$sha")
  ce=$(git show -s --format=%ce "$sha")
  subj=$(git show -s --format=%s "$sha")
  problems=()
  if [ "$an" != "$NAME" ] || [ "$ae" != "$EMAIL" ]; then
    problems+=("author is '$an <$ae>'")
  fi
  if [ "$cn" != "$NAME" ] || [ "$ce" != "$EMAIL" ]; then
    problems+=("committer is '$cn <$ce>'")
  fi
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    [ "$line" = "$ALLOWED" ] && continue
    low=$(printf '%s' "$line" | tr '[:upper:]' '[:lower:]')
    # Freebuff's own legacy footer on the initial build is allowed alongside its Co-Authored-By trailer.
    if [[ "$low" =~ ^[[:space:]]*(🤖[[:space:]]*)?generated[[:space:]]+(with|by) ]] && [[ "$low" == *freebuff* ]]; then
      continue
    fi
    case "$low" in
      co-authored-by:*|"🤖"*|generated\ with*|generated\ by*|claude-session:*|claude:*|codex:*|copilot:*|gemini:*|chatgpt:*|openai:*|anthropic:*|devin:*|aider:*)
        problems+=("trailer: $line")
        ;;
    esac
  done < <(git show -s --format=%B "$sha")

  if [ ${#problems[@]} -gt 0 ]; then
    bad=$((bad + 1))
    echo "FAIL ${sha:0:7} $subj"
    for p in "${problems[@]}"; do echo "     $p"; done
  else
    echo "OK   ${sha:0:7} $subj"
  fi
done

echo "check-commits: $count commit(s) in $RANGE, $bad bad"
[ "$bad" -eq 0 ]
