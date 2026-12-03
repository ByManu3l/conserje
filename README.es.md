# conserje

[English](README.md) · **Español**

El desarrollo deja cosas corriendo y tiradas por ahí: un `vite` cuya terminal
se cerró, Docker Desktop ocupando 4 GB de RAM sin nada adentro, el worktree de
git de una rama que se fusionó la semana pasada (con su propio `node_modules`),
temporales de instaladores que nadie volverá a abrir. conserje los encuentra y,
cuando tú lo permites, los limpia cada 10 minutos.

Solo toca lo que puede demostrar que nadie está usando. Si no puede saberlo, no
lo toca.

Hecho por [ByManu3l](https://github.com/ByManu3l).

## Pruébalo

```powershell
npx github:ByManu3l/conserje
```

Se abre en tu navegador. Revisa el equipo y muestra lo que encontró cada regla.
No toca nada hasta que pulses **Limpiar ahora** (y confirmes) o pongas una regla
en **Automático**. Si enciendes la **Ronda automática**, sigue limpiando cada
10 minutos en segundo plano, aunque cierres la ventana.

La ventana y la terminal hablan español e inglés. La ventana tiene un selector
EN/ES; la terminal sigue el idioma de tu sistema, o `CONSERJE_LANG=es` /
`CONSERJE_LANG=en`.

La ventana es una página que solo atiende a tu propio equipo (127.0.0.1) y está
protegida con un token de un solo uso, así que ningún otro sitio puede
manejarla. Se cierra sola un minuto después de cerrar la pestaña. No usa
Electron: una herramienta de limpieza no debería pesar 150 MB.

¿Prefieres la terminal? `conserje scan` muestra lo que haría cada regla y no
cambia nada. No se actúa sobre nada hasta que actives una regla:

```powershell
npx github:ByManu3l/conserje enable orphans
npx github:ByManu3l/conserje run
npx github:ByManu3l/conserje schedule      # cada 10 minutos, en segundo plano
```

## Reglas

| Regla | Qué hace | Cuándo |
| --- | --- | --- |
| `orphans` | Cierra servidores y vigilantes de desarrollo (vite, next dev, wrangler, uvicorn, navegadores de playwright…) cuyo proceso padre murió | Si sigue huérfano 10 min después de verlo por primera vez (demonios de compilación: 1 h) |
| `docker` | Detiene proyectos de compose / devcontainer cuya carpeta lleva tiempo sin actividad; luego cierra Docker Desktop | Carpeta del proyecto 2 h sin actividad; Docker 15 min sin contenedores y sin un `docker build`/`run` en curso |
| `worktrees` | Retira worktrees de git y borra su rama | La rama ya está en la principal, no hay nada sin guardar, no está bloqueado, 24 h sin uso y ningún proceso usa la carpeta |
| `temp` | Borra temporales, volcados de error e informes de errores de Windows | Nada adentro se escribió en 7 días |

Lo que nunca hace:

- Cerrar un proceso que no sea una herramienta de desarrollo conocida, ni uno
  cuyo padre siga vivo.
- Borrar un contenedor. Los contenedores se detienen y sus datos se conservan.
- Tocar un contenedor sin carpeta de proyecto conocida (por ejemplo, las pilas
  de la CLI de Supabase), porque no puede saber si alguien lo usa.
- Forzar el retiro de un worktree ni borrar una rama sin fusionar: `git worktree
  remove` y `git branch -d`, sin forzar, se niegan si hay trabajo que perder.

## Configuración

`%LOCALAPPDATA%\conserje\config.json`. Cada opción tiene un valor por defecto;
pon solo lo que quieras cambiar:

```json
{
  "rules": {
    "docker": { "enabled": true, "desktopIdleMinutes": 30 },
    "worktrees": { "enabled": true, "roots": ["~/code"], "idleHours": 48 }
  }
}
```

Todo lo que hace conserje queda anotado en `%LOCALAPPDATA%\conserje\conserje.log`.

## Ayuda a probarlo

Mira [TESTING.es.md](TESTING.es.md): cuatro pasos cortos y un formulario para
contar lo que viste.

## Estado

La versión 0.2 funciona solo en Windows. Cada regla es un módulo pequeño con su
lógica de decisión separada de las llamadas al sistema, así que llevarlo a macOS
y Linux es escribir su parte de `src/platform.mjs` y el programador de tareas.
Las contribuciones son bienvenidas.

```powershell
npm test
```

## Autor

conserje lo creó y lo mantiene [ByManu3l](https://github.com/ByManu3l).
Es código abierto con licencia MIT: úsalo, haz un fork, mejóralo. Conserva el
aviso de copyright; el crédito se agradece.
