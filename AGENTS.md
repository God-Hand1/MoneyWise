# Workspace Rules

## 1. Understand Before Doing Anything

- Before building anything or making any change, reason carefully about what the user actually wants.
- Identify whether the request is meant to fix or extend something that already exists, and inspect the relevant code before deciding.
- Do not start editing until you have a clear, correct understanding of the goal and the current state.

## 3. Read Everything Before Touching Code

- Before making any change, read everything related to that area properly (all relevant source files, callers, data flow, state transitions, configuration, and tests) and understand how it works completely before editing any code.

## 4. Git Commits & Pushes

- **Never commit or push using `git` without the user's explicit instruction.**
- Running `git commit` or `git push` is always the user's decision, not the agent's. (Read-only `git status`, `git diff`, and `git log` for verification are fine.)

## 5. Prefer Native Tools First

- Always use natively provided tools first whenever the task can be completed cleanly with them without issues.
- Only create custom scripts or new tools when the native tools cannot do the job cleanly.
