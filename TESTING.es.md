# Probar conserje

[English](TESTING.md) · **Español**

Gracias por ayudar a probar conserje, de [ByManu3l](https://github.com/ByManu3l).
Casi nada de esto cambia tu equipo; el único paso que actúa lo hace dentro de
una carpeta que creas para eso. Cuenta lo que veas con el formulario **Test
report** de los issues:
https://github.com/ByManu3l/conserje/issues/new?template=test-report.yml

Necesitas Windows 10 u 11, [Node.js](https://nodejs.org) 20 o más nuevo, y git.
Todos los comandos van en PowerShell. conserje te habla en español si tu
Windows está en español; si no, agrega `$env:CONSERJE_LANG = "es"` antes.

## 1. Mirar sin tocar nada

```powershell
npx github:ByManu3l/conserje scan
```

Muestra lo que haría cada regla en tu equipo. No cambia nada. Revisa que cada
línea tenga sentido: ¿hay algo que cerraría o retiraría y que estás usando? Eso
es lo más valioso que puedes reportar.

## 2. La ventana

```powershell
npx github:ByManu3l/conserje
```

Se abre conserje en tu navegador. Revisa:

- que carguen las cuatro paradas, con lo que encontró cada una;
- que **Limpiar ahora** pida confirmación y **Cancelar** vuelva atrás;
- que los interruptores **Automático** se queden como los dejaste después de
  **Revisar de nuevo**;
- que el selector **EN / ES** cambie todo el texto;
- que, al cerrar la pestaña, PowerShell te devuelva el cursor en más o menos un
  minuto.

No pulses **Sí, limpiar** aquí salvo que estés de acuerdo con cada línea de esa
parada. El paso 3 prueba la limpieza de forma segura.

## 3. Una limpieza real, en una carpeta desechable

Esto crea un repositorio pequeño con dos worktrees, uno terminado y otro con
trabajo sin fusionar, y deja que conserje actúe solo sobre esa carpeta.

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

Apunta la regla de worktrees solo a esa carpeta, sin tiempo de espera:

```powershell
mkdir "$env:LOCALAPPDATA\conserje" -Force | Out-Null
@{ rules = @{ worktrees = @{ enabled = $true; roots = @($t); idleHours = 0 } } } |
  ConvertTo-Json -Depth 4 | Set-Content "$env:LOCALAPPDATA\conserje\config.json"
npx github:ByManu3l/conserje run
git worktree list
```

Lo esperado: `done` se retira y su rama se borra; `wip` se queda, porque su
trabajo no está fusionado. El retiro queda anotado en
`%LOCALAPPDATA%\conserje\conserje.log`.

## 4. Dejar todo como estaba

```powershell
npx github:ByManu3l/conserje unschedule
Remove-Item -Recurse -Force "$env:LOCALAPPDATA\conserje", "$env:TEMP\conserje-test"
```
