// English and Spanish. Rules return messages as [key, params]; the engine
// renders them in both languages so the window can switch without a rescan.
export const LANGS = ["en", "es"];

/** CONSERJE_LANG wins; otherwise the system locale. Anything not Spanish is English. */
export function detectLang(env = process.env) {
  const raw = env.CONSERJE_LANG || Intl.DateTimeFormat().resolvedOptions().locale || env.LANG || "en";
  return raw.toLowerCase().startsWith("es") ? "es" : "en";
}

const MESSAGES = {
  en: {
    "orphans.title": "Orphaned dev servers",
    "orphans.summary": "Close orphaned dev servers and watchers (vite, next dev, wrangler, playwright…)",
    "orphans.close": "close orphaned PID {pid}: {cmd}",
    "orphans.waiting": "orphaned PID {pid} will be closed if still orphaned in {min} min: {cmd}",
    "docker.title": "Idle Docker",
    "docker.summary": "Stop idle compose projects and quit Docker Desktop when nothing runs",
    "docker.stop": "stop {n} container(s) of {name}: {min} min without activity in {dir} (data is kept)",
    "docker.quit": "quit Docker Desktop: {min} min with no containers",
    "docker.idle": "Docker Desktop idle for {idle} min; quits at {min}",
    "worktrees.title": "Finished worktrees",
    "worktrees.summary": "Remove git worktrees whose branch is merged, clean and unused",
    "worktrees.remove": "remove worktree {path} (branch {branch} is in {base}, clean, {hours} h unused)",
    "temp.title": "Old temp files",
    "temp.summary": "Delete temp files and crash dumps older than a week",
    "temp.delete": "delete {n} temp file(s), dump(s) and report(s) older than {days} day(s) ({size})",

    "cli.enabled": "enabled",
    "cli.disabled": "disabled",
    "cli.nothing": "nothing to do",
    "cli.would": "would {what}",
    "cli.done": "done: {what}",
    "cli.failed": "failed: {what}",
    "cli.error": "error: {message}",
    "cli.unchanged": "Nothing was changed. Enable a rule with `conserje enable <rule>`, then `conserje run`.",
    "cli.noneEnabled": "No rule is enabled, so nothing was changed. See `conserje scan`.",
    "cli.ruleSet": "{rule} {state}. Config: {path}",
    "cli.unknownRule": "Unknown rule \"{rule}\". Rules: {rules}",
    "cli.scheduled": "Scheduled: `conserje run` every 10 minutes (task \"{task}\").",
    "cli.scheduleFailed": "Could not create the scheduled task.",
    "cli.unscheduled": "Scheduled task removed.",
    "cli.noTask": "No scheduled task to remove.",
    "cli.windowsOnly": "conserje runs on Windows only for now. macOS and Linux support is planned.",
    "cli.usage": "Usage: conserje [ui | scan | run | enable <rule> | disable <rule> | schedule | unschedule]",
    "cli.rules": "Rules:",
    "cli.madeBy": "conserje is made by ByManu3l — https://github.com/ByManu3l/conserje",
    "cli.lang": "Language: set CONSERJE_LANG=es or CONSERJE_LANG=en.",
    "ui.open": "conserje is open in your browser. If it did not open: {url}",
    "ui.closes": "It closes by itself a minute after you close the tab.",
  },
  es: {
    "orphans.title": "Servidores de desarrollo huérfanos",
    "orphans.summary": "Cierra servidores y vigilantes de desarrollo huérfanos (vite, next dev, wrangler, playwright…)",
    "orphans.close": "cerrar el proceso huérfano PID {pid}: {cmd}",
    "orphans.waiting": "el proceso huérfano PID {pid} se cerrará si sigue huérfano en {min} min: {cmd}",
    "docker.title": "Docker sin uso",
    "docker.summary": "Detiene proyectos de compose sin actividad y cierra Docker Desktop cuando no corre nada",
    "docker.stop": "detener {n} contenedor(es) de {name}: {min} min sin actividad en {dir} (los datos se conservan)",
    "docker.quit": "cerrar Docker Desktop: {min} min sin contenedores",
    "docker.idle": "Docker Desktop lleva {idle} min sin uso; se cierra a los {min}",
    "worktrees.title": "Worktrees terminados",
    "worktrees.summary": "Retira worktrees de git cuya rama ya está fusionada, sin cambios y sin uso",
    "worktrees.remove": "retirar el worktree {path} (la rama {branch} ya está en {base}, sin cambios, {hours} h sin uso)",
    "temp.title": "Temporales viejos",
    "temp.summary": "Borra temporales y volcados de error de más de una semana",
    "temp.delete": "borrar {n} temporal(es), volcado(s) e informe(s) de más de {days} día(s) ({size})",

    "cli.enabled": "activada",
    "cli.disabled": "desactivada",
    "cli.nothing": "nada que hacer",
    "cli.would": "haría: {what}",
    "cli.done": "hecho: {what}",
    "cli.failed": "falló: {what}",
    "cli.error": "error: {message}",
    "cli.unchanged": "No se cambió nada. Activa una regla con `conserje enable <regla>` y luego `conserje run`.",
    "cli.noneEnabled": "No hay ninguna regla activada, así que no se cambió nada. Mira `conserje scan`.",
    "cli.ruleSet": "{rule} {state}. Configuración: {path}",
    "cli.unknownRule": "No existe la regla \"{rule}\". Reglas: {rules}",
    "cli.scheduled": "Programado: `conserje run` cada 10 minutos (tarea \"{task}\").",
    "cli.scheduleFailed": "No se pudo crear la tarea programada.",
    "cli.unscheduled": "Tarea programada retirada.",
    "cli.noTask": "No hay tarea programada que retirar.",
    "cli.windowsOnly": "Por ahora conserje funciona solo en Windows. macOS y Linux están en los planes.",
    "cli.usage": "Uso: conserje [ui | scan | run | enable <regla> | disable <regla> | schedule | unschedule]",
    "cli.rules": "Reglas:",
    "cli.madeBy": "conserje lo hizo ByManu3l — https://github.com/ByManu3l/conserje",
    "cli.lang": "Idioma: CONSERJE_LANG=es o CONSERJE_LANG=en.",
    "ui.open": "conserje está abierto en tu navegador. Si no se abrió: {url}",
    "ui.closes": "Se cierra solo un minuto después de cerrar la pestaña.",
  },
};

/** Renders a message key (or [key, params]) in `lang`. Unknown keys show as-is. */
export function render(lang, key, params = {}) {
  if (Array.isArray(key)) [key, params] = key;
  const template = MESSAGES[lang]?.[key] ?? MESSAGES.en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m));
}

/** The same message in every language: { en, es }. */
export const both = (key, params) => Object.fromEntries(LANGS.map((l) => [l, render(l, key, params)]));

export const hasKey = (lang, key) => key in MESSAGES[lang];
export const keys = (lang) => Object.keys(MESSAGES[lang]);
