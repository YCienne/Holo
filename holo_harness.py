"""
holo_harness.py: an outer harness that drives Claude Code through Holo, phase by phase.

- CLAUDE.md holds the rules. Claude Code reads it on its own.
- ROADMAP.md holds the phases, gates, checks and tasks. This script reads it.

The loop: find the next unticked task -> hand it to Claude Code -> run the phase's
check command myself -> tick it off and commit, or send the error back -> when a
phase is finished, stop and wait for my approval of the gate -> next phase.

Because progress is saved as ticks in ROADMAP.md, I can stop the script at any
time and run it again later: it carries on from the first unticked task.

This is a sketch. Check names and options against the Claude Agent SDK docs:
https://code.claude.com/docs/en/agent-sdk/overview
Install: pip install claude-agent-sdk   (Claude Code must be installed and signed in)
Run from the repo root: python holo_harness.py
"""

import asyncio
import re
import subprocess
from pathlib import Path

from claude_agent_sdk import query, ClaudeAgentOptions

REPO = Path(__file__).resolve().parent
ROADMAP = REPO / "ROADMAP.md"
MAX_TRIES = 3          # attempts per task before asking me
LAST_PHASE = 4         # phase 5 lives in a separate Swift repository

PHASE_RE = re.compile(r"^## Phase (\d+): (.+)$")
GATE_RE = re.compile(r"^Gate: (.+)$")
CHECK_RE = re.compile(r"^Check: `(.+)`$")
APPROVED_RE = re.compile(r"^Approved: (yes|no)$")
TASK_RE = re.compile(r"^- \[( |x)\] (\d+)\. (.+)$")


# 1. READ THE PLAN from ROADMAP.md
def read_roadmap() -> list[dict]:
    phases, current = [], None
    for line_no, line in enumerate(ROADMAP.read_text(encoding="utf-8").splitlines()):
        if m := PHASE_RE.match(line):
            current = {"number": int(m[1]), "name": m[2], "gate": "", "check": "",
                       "approved": False, "approved_line": None, "tasks": []}
            phases.append(current)
        elif current and (m := GATE_RE.match(line)):
            current["gate"] = m[1]
        elif current and (m := APPROVED_RE.match(line)):
            current["approved"], current["approved_line"] = m[1] == "yes", line_no
        elif current and (m := CHECK_RE.match(line)):
            current["check"] = m[1]
        elif current and (m := TASK_RE.match(line)):
            current["tasks"].append({"done": m[1] == "x", "number": int(m[2]),
                                     "text": m[3], "line_no": line_no})
    return phases


def set_line(line_no: int, old: str, new: str) -> None:
    lines = ROADMAP.read_text(encoding="utf-8").splitlines()
    lines[line_no] = lines[line_no].replace(old, new, 1)
    ROADMAP.write_text("\n".join(lines) + "\n", encoding="utf-8")


# 2. THE WORKER: hand one task to Claude Code and keep its final report
async def ask_claude_code(prompt: str) -> str:
    options = ClaudeAgentOptions(
        cwd=str(REPO),
        setting_sources=["project"],          # load CLAUDE.md from the repo
        allowed_tools=["Read", "Write", "Edit", "Bash", "Glob", "Grep"],
        permission_mode="acceptEdits",
        max_turns=40,                         # stop a runaway inner loop
    )
    report = ""
    async for message in query(prompt=prompt, options=options):
        if hasattr(message, "result") and message.result:
            report = message.result
    return report


# 3. THE CHECKER: never trust "done"; run the phase's check command myself
def run_check(command: str) -> tuple[bool, str]:
    result = subprocess.run(command, shell=True, cwd=REPO, capture_output=True, text=True)
    output = (result.stdout + result.stderr)[-3000:]   # keep only the end: protects context
    return result.returncode == 0, output


def commit(message: str) -> None:
    subprocess.run(["git", "add", "-A"], cwd=REPO, check=True)
    subprocess.run(["git", "commit", "-m", message], cwd=REPO, check=True)


# 4. ONE TASK: delegate, check, retry with the error, or ask me
async def run_task(phase: dict, task: dict) -> None:
    prompt = (f"Phase {phase['number']} ({phase['name']}), task {task['number']}: {task['text']}\n"
              "Follow CLAUDE.md. Do only this task. Make the change, run the tests, "
              "then summarise what you did and why. Do not edit ROADMAP.md.")

    for attempt in range(1, MAX_TRIES + 1):
        report = await ask_claude_code(prompt)
        passed, output = run_check(phase["check"])
        print(f"\nPhase {phase['number']} task {task['number']}, attempt {attempt}: "
              f"{'PASS' if passed else 'FAIL'}\n{report[:1500]}")
        if passed:
            set_line(task["line_no"], "- [ ]", "- [x]")
            commit(f"phase{phase['number']}: task {task['number']} - {task['text'][:50]}")
            return
        prompt = (f"The checks failed for this task. Output:\n{output}\n"
                  "Find the cause, fix it, and run the tests again.")

    # HUMAN IN THE LOOP: stuck after MAX_TRIES
    input(f"Task {task['number']} is still failing. Fix it or advise, then press Enter to retry...")
    await run_task(phase, task)


# 5. THE OUTER LOOP: every phase in order, with a gate between phases
async def main() -> None:
    for phase in read_roadmap():
        if phase["approved"]:
            continue                      # gate already approved on an earlier run
        if phase["number"] > LAST_PHASE:
            print(f"Stopping before phase {phase['number']}: it runs in a separate repository.")
            return
        for task in phase["tasks"]:
            if not task["done"]:
                await run_task(phase, task)

        # Re-read so we only gate a phase whose tasks are really all ticked
        refreshed = next(p for p in read_roadmap() if p["number"] == phase["number"])
        if not all(t["done"] for t in refreshed["tasks"]):
            print(f"Phase {phase['number']} has unfinished tasks. Stopping.")
            return

        answer = input(f"\nPhase {phase['number']} ({phase['name']}) is complete.\n"
                       f"Gate: {phase['gate']}\nIs the gate met? (yes/no) ")
        if answer.strip().lower() != "yes":
            print("Stopping. Add or untick tasks in ROADMAP.md for what needs fixing, "
                  "then run the harness again.")
            return
        set_line(refreshed["approved_line"], "Approved: no", "Approved: yes")
        commit(f"phase{phase['number']}: gate approved")
        print(f"Gate approved. Moving on from phase {phase['number']}.")


if __name__ == "__main__":
    asyncio.run(main())
