# secret-scrub — the irreversible gate

Run this **before** a repo is flipped public, and run it against *history*, not the working tree.
Once public, exposure is permanent: commits survive in forks, in SHA-1-addressable cached views on
GitHub, and through any PR that references them. You cannot remove data from other people's clones.

Order is deliberate and it reverses the common advice.

---

## Step 1 — Inventory every file that has EVER existed

The working tree is not the risk surface. A `.env` deleted three years ago is still in history.

```bash
# every path ever added, across all branches and tags
git log --all --full-history --diff-filter=A --name-only --format="" | sort -u > /tmp/all-paths.txt
wc -l /tmp/all-paths.txt

# the ones that matter
grep -iE '\.(env|pem|key|p12|pfx|keystore|jks|ppk)$|(^|/)(\.env|\.npmrc|\.pypirc|\.netrc|id_rsa|id_ed25519|credentials|service-account.*\.json|secrets?\.(ya?ml|json|toml))' /tmp/all-paths.txt
```

Also check what is large or binary — dumps and backups hide credentials:

```bash
git rev-list --objects --all \
  | git cat-file --batch-check='%(objecttype) %(objectname) %(objectsize) %(rest)' \
  | awk '$1=="blob" && $3>512000 {printf "%.1fMB  %s\n", $3/1048576, $4}' | sort -rn | head -30
```

## Step 2 — Scan history with a real scanner

Prefer a dedicated tool. Check what's installed, install nothing without asking.

If `gitleaks`, `trufflehog`, or `git-filter-repo` are missing, offer to install them
(`brew install gitleaks trufflehog git-filter-repo` — ask before installing).

```bash
command -v gitleaks trufflehog 2>/dev/null

# gitleaks — scans full history by default with --log-opts
gitleaks detect --source . --log-opts="--all --full-history" --redact --report-path /tmp/gitleaks.json
echo "findings: $(python3 -c 'import json;print(len(json.load(open("/tmp/gitleaks.json"))))' 2>/dev/null || echo 0)"

# trufflehog — verified-only cuts the false positives hard
trufflehog git file://. --only-verified --json > /tmp/trufflehog.json 2>/dev/null; wc -l < /tmp/trufflehog.json
```

Neither installed and the user doesn't want them? Fall back to a pattern sweep over all history.
Slow on big repos, adequate on small ones:

```bash
git grep -I -n -E '(AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{50,}|gho_[A-Za-z0-9]{36}|xox[baprs]-[A-Za-z0-9-]{10,}|sk-[A-Za-z0-9]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}|-----BEGIN [A-Z ]*PRIVATE KEY-----|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})' \
  $(git rev-list --all) 2>/dev/null | head -50
```

And the ones no scanner catches, which are the real trap — grep history for *your own* nouns:
internal hostnames, staging URLs, customer names, `NEXT_PUBLIC_` misuse, vendor account IDs,
personal emails, phone numbers.

```bash
git grep -I -n -iE '(internal\.|\.local|staging\.|10\.[0-9]+\.[0-9]+\.[0-9]+|<your-company-domain>)' $(git rev-list --all) 2>/dev/null | head -30
```

## Step 3 — ROTATE FIRST. This is the actual fix.

Per GitHub's own docs: *"as a first step you need to revoke and/or rotate that secret"* and
*"Once the secret is revoked or rotated... going through the extra steps to rewrite the history and
remove the secret may not be warranted."*

For every finding: rotate it at the provider, then update wherever you store credentials (secrets
manager, local vault) and any project `.env`. **A rotated credential in public history is an embarrassment; a live one is an
incident.** Do not proceed to Step 4 until rotation is done.

## Step 4 — Rewrite history, only if still warranted

Warranted when the material is not a rotatable credential: customer data, private keys you cannot
re-issue, a proprietary file, personal information.

GitHub names exactly one tool. Use `git-filter-repo` **2.47 or newer**; BFG and `filter-branch` are
not offered on that page.

```bash
git filter-repo --version   # need >= 2.47

# work on a fresh clone; filter-repo refuses a dirty/linked repo by design
git clone --no-local /path/to/repo /tmp/scrub && cd /tmp/scrub

# remove a file everywhere
git filter-repo --invert-paths --path config/secrets.yml --path .env

# or redact strings in place: one `literal:AKIA...` or `regex:...` per line
printf 'literal:AKIAIOSFODNN7EXAMPLE==>REDACTED\n' > /tmp/replacements.txt
git filter-repo --replace-text /tmp/replacements.txt
```

Then re-run Steps 1 and 2 against the rewritten clone to confirm the finding is gone, and force-push
only after the user has seen the diff in refs.

## Step 5 — Prevent the next one

```bash
# does .gitignore cover the usual suspects?
grep -qE '^\.env' .gitignore || echo "WARNING: .env not gitignored"

# turn on repo-level push protection — it is OFF by default for repositories
gh api -X PATCH repos/:owner/:repo \
  -f security_and_analysis='{"secret_scanning":{"status":"enabled"},"secret_scanning_push_protection":{"status":"enabled"}}' 2>/dev/null \
  || echo "set it in Settings > Code security"
```

Push protection is a backstop, not a gate: it is bypassable by anyone with write access and only
matches known provider patterns.

---

## Report before flipping

Give the user, explicitly:

1. **What was scanned** — how many commits, which tools ran, which fell back to grep.
2. **What was found**, each with: file, first commit, whether it is live, and whether it was rotated.
3. **What was NOT scanned** — submodules, LFS objects, other remotes, unpushed local branches.
4. The residual risk in one sentence.

Never claim "clean" on a fallback grep alone. Say *"gitleaks found 0 across 1,240 commits; custom
internal hostnames were not machine-checkable and I eyeballed the top 30 matches."*

**Flipping the repo public is the user's action, not yours.**
