# Agent instructions

## Git

- Never run `git commit`, `git push`, `git tag`, or any other command that writes to a remote or records history. Leave all changes uncommitted and unpushed.
- Do not create commits or branches unless the user explicitly asks for that specific action in the current request.
- Read-only git commands (`status`, `diff`, `log`, `show`) are fine.
