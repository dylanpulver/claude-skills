#!/usr/bin/env python3
"""Extract human-typed prompts + friction signals from Claude Code transcripts.

Usage: extract_prompts.py <out-dir> [--since YYYY-MM-DD]
Discovers all ~/.claude* config dirs automatically.
"""
import json, os, sys, glob, re
from collections import defaultdict

CONFIG_DIRS = sorted(glob.glob(os.path.expanduser("~/.claude*")))
SKIP_PROJECT_PAT = re.compile(r"(private-var-folders|private-tmp|mem-observer|claude-usage-watch)")
# headless/hook-spawned prompt signatures — machine, not human
MACHINE_PAT = re.compile(
    r"^(You audit whether|Review this change for security vulnerabilities"
    r"|# You are collecting ONE sample|# You are an autonomous consumer AI agent"
    r"|Stop hook feedback:|\[scheduled )"
)
args = sys.argv[1:]
SINCE = None
if "--since" in args:
    i = args.index("--since")
    SINCE = args[i + 1]
    del args[i:i + 2]
OUT = args[0] if args else "digests"
os.makedirs(OUT, exist_ok=True)

def text_of(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text")
    return ""

projects = defaultdict(list)  # project -> list of session dicts

for cfg in CONFIG_DIRS:
    pdir = os.path.join(cfg, "projects")
    if not os.path.isdir(pdir):
        continue
    for proj in os.listdir(pdir):
        if SKIP_PROJECT_PAT.search(proj):
            continue
        for f in glob.glob(os.path.join(pdir, proj, "*.jsonl")):
            prompts, interrupts, denials, slashes = [], 0, 0, []
            first_ts = last_ts = None
            n_lines = 0
            try:
                with open(f, errors="replace") as fh:
                    for line in fh:
                        n_lines += 1
                        try:
                            rec = json.loads(line)
                        except Exception:
                            continue
                        ts = rec.get("timestamp")
                        if ts:
                            first_ts = first_ts or ts
                            last_ts = ts
                        if rec.get("type") != "user":
                            continue
                        if rec.get("toolUseResult") is not None:
                            continue
                        msg = rec.get("message") or {}
                        txt = text_of(msg.get("content"))
                        if not txt.strip():
                            continue
                        if "[Request interrupted by user" in txt:
                            interrupts += 1
                            continue
                        if txt.startswith("<local-command") or txt.startswith("<system-reminder") or "<command-message>" in txt[:200]:
                            m = re.search(r"<command-name>(/[\w:-]+)</command-name>", txt)
                            if m:
                                slashes.append(m.group(1))
                            continue
                        if MACHINE_PAT.match(txt):
                            continue
                        if "permission" in txt.lower() and "denied" in txt.lower():
                            denials += 1
                        prompts.append({"ts": ts, "text": txt[:2000]})
            except Exception as e:
                print(f"skip {f}: {e}", file=sys.stderr)
                continue
            if not prompts and not slashes:
                continue
            if SINCE and (last_ts or "") < SINCE:
                continue
            projects[proj].append({
                "session": os.path.basename(f)[:8],
                "config": os.path.basename(cfg),
                "start": first_ts, "end": last_ts,
                "n_lines": n_lines,
                "interrupts": interrupts,
                "slashes": slashes,
                "prompts": prompts,
            })

summary = []
for proj, sessions in sorted(projects.items(), key=lambda kv: -sum(len(s["prompts"]) for s in kv[1])):
    sessions.sort(key=lambda s: s["start"] or "")
    n_prompts = sum(len(s["prompts"]) for s in sessions)
    n_int = sum(s["interrupts"] for s in sessions)
    fname = os.path.join(OUT, proj.strip("-").replace("/", "-") + ".md")
    with open(fname, "w") as out:
        out.write(f"# {proj}\nsessions={len(sessions)} prompts={n_prompts} interrupts={n_int}\n\n")
        for s in sessions:
            out.write(f"\n## session {s['session']} ({s['config']}) {s['start']} -> {s['end']} | lines={s['n_lines']} interrupts={s['interrupts']}\n")
            if s["slashes"]:
                out.write(f"slash-commands: {', '.join(s['slashes'])}\n")
            for p in s["prompts"]:
                out.write(f"\n[{(p['ts'] or '')[:16]}] USER:\n{p['text']}\n")
    summary.append((proj, len(sessions), n_prompts, n_int, os.path.getsize(fname) // 1024))

print(f"{'project':60} {'sess':>5} {'prompts':>8} {'ints':>5} {'KB':>7}")
for proj, ns, np_, ni, kb in summary:
    print(f"{proj[:60]:60} {ns:>5} {np_:>8} {ni:>5} {kb:>7}")
