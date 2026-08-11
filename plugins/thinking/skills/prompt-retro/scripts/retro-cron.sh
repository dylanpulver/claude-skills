#!/bin/bash
# Scheduled prompt-retro run (e.g. 1st + 15th monthly via a LaunchAgent or cron entry).
# Runs headless; the skill itself handles extraction, analysis, log, and surfacing.
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
export CLAUDE_CONFIG_DIR="$HOME/.claude"

claude -p '[scheduled prompt-retro] Run the prompt-retro skill end to end: extract prompts since the last run recorded in retro-log.md, run the analyses, rotate to the next lens on the wheel, append the run to retro-log.md, and surface the brief (Gmail if available, else ~/Desktop file + osascript notification). This is an unattended run — complete everything without asking questions.' \
  >> "$HOME/.claude/logs/prompt-retro.log" 2>&1
