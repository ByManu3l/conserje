# conserje

**English** · [Español](README.es.md)

Development leaves things running and lying around: a `vite` whose terminal
was closed, Docker Desktop holding 4 GB of RAM with nothing in it, the git
worktree of a branch merged last week (with its own `node_modules`), temp files
from installers nobody will run again. conserje finds them and, once you allow
it, cleans them up every 10 minutes.

It only ever touches things it can prove nobody is using. When it cannot tell,
it leaves them alone.

Made by [ByManu3l](https://github.com/ByManu3l).

## Try it

```powershell
npx github:ByManu3l/conserje
```

This opens conserje in your browser. It checks the machine and shows what each
rule found. Nothing is touched until you press **Clean now** (and confirm) or
switch a rule to **Automatic**. Turn on **Automatic round** and it keeps
cleaning every 10 minutes, hidden, even with the window closed.

The window and the terminal speak English and Spanish. The window has an
EN/ES switch; the terminal follows your system language, or
`CONSERJE_LANG=en` / `CONSERJE_LANG=es`.

The window is a page served only to your own machine (127.0.0.1) and guarded by
a one-time token, so other sites cannot drive it. It closes by itself a minute
after you close the tab. There is no Electron: a cleanup tool should not weigh
150 MB.

Prefer the terminal? `conserje scan` prints what each rule would do and changes
nothing. Nothing is acted on until you enable a rule:

```powershell
npx github:ByManu3l/conserje enable orphans
npx github:ByManu3l/conserje run
npx github:ByManu3l/conserje schedule      # every 10 minutes, hidden
```

## Rules

| Rule | What it does | When |
| --- | --- | --- |
| `orphans` | Closes dev servers and watchers (vite, next dev, wrangler, uvicorn, playwright browsers…) whose parent process died | Still orphaned 10 min after first seen (build daemons: 1 h) |
| `docker` | Stops compose / devcontainer projects whose folder has been idle; then quits Docker Desktop | Project folder idle 2 h; Docker with zero containers for 15 min and no `docker build`/`run` in progress |
| `worktrees` | Removes git worktrees and deletes their branch | Branch already in the default branch, nothing uncommitted, not locked, untouched 24 h, no process using the folder |
| `temp` | Deletes temp files, crash dumps and Windows error reports | Nothing inside written for 7 days |

What it will never do:

- Close a process that is not a known development tool, or one whose parent is
  still alive.
- Remove a container. Containers are stopped and their data stays.
- Touch a container without a known project folder (for example the Supabase
  CLI stacks), because it cannot tell whether someone is using it.
- Force-remove a worktree or delete an unmerged branch: plain `git worktree remove`
  and `git branch -d` refuse when there is work to lose.

## Configuration

`%LOCALAPPDATA%\conserje\config.json`. Every option has a default; set only
what you want to change:

```json
{
  "rules": {
    "docker": { "enabled": true, "desktopIdleMinutes": 30 },
    "worktrees": { "enabled": true, "roots": ["~/code"], "idleHours": 48 }
  }
}
```

Everything conserje does is logged in `%LOCALAPPDATA%\conserje\conserje.log`.

## Help test it

See [TESTING.md](TESTING.md): four short steps, and a form to report what you
saw.

## Status

Version 0.2 runs on Windows only. Each rule is a small module with its decision
logic separated from the system calls, so porting means writing the macOS and
Linux side of `src/platform.mjs` plus the scheduler. Contributions welcome.

```powershell
npm test
```

## Author

conserje is created and maintained by [ByManu3l](https://github.com/ByManu3l).
Open source under the MIT license: use it, fork it, improve it. Keep the
copyright notice; credit is appreciated.
