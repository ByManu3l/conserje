# Testing conserje

**English** · [Español](TESTING.es.md)

Thanks for helping test conserje, by [ByManu3l](https://github.com/ByManu3l).
Most of this changes nothing on your machine; the one step that does works
inside a folder you create for it. Report what you see with
the **Test report** issue form:
https://github.com/ByManu3l/conserje/issues/new?template=test-report.yml

You need Windows 10 or 11, [Node.js](https://nodejs.org) 20 or newer, and git.
Every command below goes in PowerShell.

## 1. Look, touch nothing

```powershell
npx github:ByManu3l/conserje scan
```

It lists what each rule would do on your machine. Nothing is changed. Check
that every line makes sense: is there anything it would close or remove that
you are actually using? That is the most valuable thing you can report.

## 2. The window

```powershell
npx github:ByManu3l/conserje
```

Your browser opens conserje. Check:

- the four stops load, with what they found;
- **Clean now** asks for confirmation, and **Cancel** goes back;
- the **Automatic** switches stay as you leave them after **Check again**;
- after closing the tab, the PowerShell window gets its prompt back within
  about a minute.

Do not press **Yes, clean** here unless you agree with every line of that
stop. Step 3 tests cleaning safely.

## 3. A real cleanup, in a throwaway folder

This makes a small repository with two worktrees, one finished and one with
unmerged work, and lets conserje act on that folder only.

```powershell
$t = "$env:TEMP\conserje-test"; mkdir $t; cd $t
git init -q -b main demo; cd demo
git config user.name test; git config user.email test@example.invalid
git commit -q --allow-empty -m init
git worktree add -q ..\done -b done
git -C ..\done commit -q --allow-empty -m work
git merge -q done
git worktree add -q ..\wip -b wip
git -C ..\wip commit -q --allow-empty -m "not merged"
```

Point the worktrees rule at that folder only, with no waiting time:

```powershell
mkdir "$env:LOCALAPPDATA\conserje" -Force | Out-Null
@{ rules = @{ worktrees = @{ enabled = $true; roots = @($t); idleHours = 0 } } } |
  ConvertTo-Json -Depth 4 | Set-Content "$env:LOCALAPPDATA\conserje\config.json"
npx github:ByManu3l/conserje run
git worktree list
```

Expected: `done` is removed and its branch deleted; `wip` stays, because its
work is not merged. The removal is written in
`%LOCALAPPDATA%\conserje\conserje.log`.

## 4. Leave everything as it was

```powershell
npx github:ByManu3l/conserje unschedule
Remove-Item -Recurse -Force "$env:LOCALAPPDATA\conserje", "$env:TEMP\conserje-test"
```
