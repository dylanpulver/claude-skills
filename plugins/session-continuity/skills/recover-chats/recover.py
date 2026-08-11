#!/usr/bin/env python3
"""Recover Claude Code chats after a crash (VS Code / terminal died, lost track of open sessions).

Scans every Claude Code config dir, finds real interactive chats active in a recent window,
labels each with its opening prompt, and emits ready-to-run `--resume` commands grouped by config dir.

Why not just use file mtime: config-dir files get bulk-touched (iCloud/Time Machine/git ops) to the
same second, which destroys mtime as an "activity" signal. We use the `timestamp` recorded INSIDE
each .jsonl instead — that only advances when the session actually did something.

Usage:
    python3 recover.py                 # default: last 2 days, >=2 human turns, all config dirs
    python3 recover.py --days 1        # only today+yesterday tighter window
    python3 recover.py --min-turns 1   # include chats you typed in only once (more noise)
    python3 recover.py --project acme  # only sessions whose cwd/project matches substring
    python3 recover.py --no-file       # print only, don't write the .sh
"""
import os, json, glob, argparse, datetime, sys

# Project-path substrings that are machine-spawned noise, never chats you had open in a tab.
NOISE = ('private-tmp', 'claude-mem-observer', 'usage-watch', '-scratchpad-')

def discover_config_dirs():
    """Every ~/.claude and ~/.claude-* that holds a projects/ dir. Future-proof for new accounts."""
    home = os.path.expanduser('~')
    dirs = []
    for path in sorted(glob.glob(os.path.join(home, '.claude')) + glob.glob(os.path.join(home, '.claude-*'))):
        if os.path.isdir(os.path.join(path, 'projects')):
            base = os.path.basename(path)
            tag = 'default' if base == '.claude' else base.replace('.claude-', '')
            # keep the ~ form for the emitted command so it's portable
            dirs.append((tag, '~/' + base, path))
    return dirs

def human_label(o):
    """Return a short label if this entry is a genuine human-typed prompt, else None."""
    if o.get('type') != 'user' or o.get('isSidechain'):
        return None
    m = o.get('message') or {}
    c = m.get('content')
    txt = None
    if isinstance(c, str):
        txt = c
    elif isinstance(c, list):
        for b in c:
            if isinstance(b, dict) and 'tool_use_id' in b:
                return None  # tool result, not typed
            if isinstance(b, dict) and b.get('type') == 'text':
                txt = b.get('text'); break
    if not txt:
        return None
    t = txt.strip()
    if not t or t[0] == '<' or t.startswith('Caveat:') or 'local-command' in t[:40]:
        return None
    if '█' in t or t.startswith('Claude Code v'):  # resumed-session banner captured as text
        return None
    return ' '.join(t.split())[:72]

def last_timestamp(chunk):
    for line in reversed(chunk.splitlines()):
        line = line.strip()
        if not line:
            continue
        try:
            o = json.loads(line)
            if 'timestamp' in o:
                return o['timestamp']
        except Exception:
            continue
    return None

def cwd_of(lines):
    for line in lines:
        try:
            o = json.loads(line)
            if o.get('cwd'):
                return o['cwd']
        except Exception:
            pass
    return None

def scan(cut_date, min_turns, project_filter):
    rows = []  # (last_ts, tag, cfg, sid, nhuman, label, cwd)
    for tag, cfg, path in discover_config_dirs():
        for f in glob.glob(os.path.join(path, 'projects', '*', '*.jsonl')):
            proj = os.path.basename(os.path.dirname(f))
            sid = os.path.basename(f)[:-6]
            # non-resumable / spawned
            if proj.startswith('wf_') or proj == 'subagents':
                continue
            if sid.startswith('agent-') or sid == 'journal':
                continue
            if any(x in proj for x in NOISE):
                continue
            try:
                data = open(f, encoding='utf-8', errors='ignore').read()
            except Exception:
                continue
            last_ts = last_timestamp(data[-8192:])
            if not last_ts or last_ts[:10] < cut_date:
                continue
            lines = data.splitlines()
            nhuman = 0
            label = None
            for line in lines:
                line = line.strip()
                if not line:
                    continue
                try:
                    o = json.loads(line)
                except Exception:
                    continue
                lb = human_label(o)
                if lb:
                    nhuman += 1
                    if label is None:
                        label = lb
            if nhuman < min_turns:
                continue
            cwd = cwd_of(lines) or os.path.expanduser('~')
            if project_filter and project_filter.lower() not in (cwd + ' ' + proj).lower():
                continue
            rows.append((last_ts, tag, cfg, sid, nhuman, label or '(no typed prompt)', cwd))
    rows.sort(reverse=True)
    return rows

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--days', type=int, default=2, help='look back this many days (default 2 = today+yesterday)')
    ap.add_argument('--min-turns', type=int, default=2, help='min human-typed messages to count as a real chat')
    ap.add_argument('--project', default=None, help='only sessions whose cwd/project matches this substring')
    ap.add_argument('--out', default=os.path.expanduser('~/resume-lost-chats.sh'))
    ap.add_argument('--no-file', action='store_true')
    a = ap.parse_args()

    # cut date = today minus (days-1), so --days 2 => today and yesterday
    today = datetime.date.today()
    cut = (today - datetime.timedelta(days=a.days - 1)).isoformat()
    rows = scan(cut, a.min_turns, a.project)

    short = lambda p: p.replace('/Users/' + os.path.basename(os.path.expanduser('~')) + '/Repos/', '').replace(os.path.expanduser('~'), '~')
    print(f"{len(rows)} interactive chats (>={a.min_turns} human turns) active since {cut}"
          f"{' matching '+a.project if a.project else ''}:\n")
    for ts, tag, cfg, sid, n, label, cwd in rows:
        print(f"{ts[:16]}  {tag:9} {short(cwd)[:24]:24} {n:>3}t  {sid[:8]}  {label}")

    if a.no_file or not rows:
        return
    from collections import defaultdict
    by = defaultdict(list)
    for r in rows:
        by[(r[1], r[2])].append(r)
    out = ["#!/bin/zsh",
           f"# Recovered Claude Code chats active since {cut}. Generated by recover-chats skill.",
           "# Each block = label line + resume command. Copy the ones you want into SEPARATE terminals.",
           "# Do NOT run this file as a script -- these are interactive `claude` launches, one per tab.\n"]
    for (tag, cfg), items in sorted(by.items()):
        out.append(f"\n########## {cfg}  ({len(items)} chats) ##########")
        for ts, _t, _c, sid, n, label, cwd in items:
            out.append(f"# {ts[:16]}  {n}t  {label}")
            out.append(f"cd {cwd} && CLAUDE_CONFIG_DIR={cfg} claude --resume {sid} --dangerously-skip-permissions")
    open(a.out, 'w').write("\n".join(out) + "\n")
    print(f"\nLabeled resume commands saved to: {a.out}")

if __name__ == '__main__':
    main()
