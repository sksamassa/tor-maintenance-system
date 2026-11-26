#!/usr/bin/env node
/**
 * Build the stage-2 use-case catalogue (DR-004) from the implemented routes.
 *
 * Each exported HTTP method on an /api/v1 route becomes a use case, with its actor
 * taken from the `requireRole(...)` call that guards it. Deriving the catalogue this
 * way means the documented capabilities are exactly the ones that exist — a route with
 * no use case, or a use case with no route, would both be visible as a discrepancy.
 *
 * Run: node scripts/build-stage2-usecases.mjs
 * Output: docs/report/stage2-usecases.md
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const API_ROOT = "app/api/v1";

/** Walk the API tree and collect route files. */
function collectRoutes(dir) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      found.push(...collectRoutes(path));
    } else if (entry === "route.ts") {
      found.push(path);
    }
  }
  return found.sort();
}

const ROLE_LABELS = {
  admin: "Администратор",
  methodologist: "Методист",
  planner: "Планировщик",
  engineer: "Инженер",
  executor: "Исполнитель",
};

const METHOD_LABELS = {
  GET: "просмотр",
  POST: "создание",
  PATCH: "изменение",
  DELETE: "удаление",
};

function describeRoles(source) {
  const match = source.match(/requireRole\(([^)]*)\)/);
  if (match) {
    const roles = [...match[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
    return roles.map((role) => ROLE_LABELS[role] ?? role).join(", ");
  }
  if (/requireAuth\(/.test(source)) {
    return "любой аутентифицированный пользователь";
  }
  return "без аутентификации";
}

const routes = collectRoutes(API_ROOT);
const rows = [];

for (const file of routes) {
  const source = readFileSync(file, "utf8");
  const url = "/" + relative("app", file).replace(/\\/g, "/").replace(/\/route\.ts$/, "");
  const actor = describeRoles(source);

  for (const match of source.matchAll(/^export const (GET|POST|PATCH|DELETE) =/gm)) {
    const method = match[1];
    rows.push({
      url,
      method,
      action: METHOD_LABELS[method] ?? method,
      actor,
    });
  }
}

const byUrl = new Map();
for (const row of rows) {
  if (!byUrl.has(row.url)) {
    byUrl.set(row.url, []);
  }
  byUrl.get(row.url).push(row);
}

const lines = [
  "# Этап 2. Функциональные требования — варианты использования",
  "",
  "Каталог вариантов использования построен по реализованным маршрутам API: каждый",
  "обработчик соответствует варианту использования, а исполнитель определён вызовом",
  "`requireRole` в этом же файле. Файл сформирован скриптом",
  "`scripts/build-stage2-usecases.mjs`.",
  "",
  `Всего вариантов использования: ${rows.length} (маршрутов: ${byUrl.size}).`,
  "",
  "## Каталог",
  "",
  "| Вариант использования | Метод | Действие | Исполнитель |",
  "|---|---|---|---|",
];

for (const row of rows) {
  lines.push(`| \`${row.url}\` | ${row.method} | ${row.action} | ${row.actor} |`);
}

lines.push(
  "",
  "## Описание ключевых вариантов",
  "",
  "**Настройка модели ТОР** — объединяет ведение классификаторов, формирование",
  "шаблонов и настройку организации работ; выполняется методистом и администратором.",
  "",
  "**Ведение классификаторов и справочников** — создание узлов единого открытого",
  "классификатора объектов ТОР; система проверяет допустимость размещения узла",
  "(класс только в корне, артикул только внутри модели изделия).",
  "",
  "**Формирование шаблонов ТОР** — добавление работ в шаблон с назначением позиции",
  "сервером и указанием требуемых ресурсов; выведенный из действия шаблон изменить нельзя.",
  "",
  "**Планирование и учёт ТОР** — формирование плана на период, его выпуск с фиксацией",
  "нормативного состояния, учёт выполнения работ и регистрация отклонений.",
  "",
  "**Контроль параметров** — регистрация измеренных значений; значение вне диапазона",
  "помечается, значение вне перечня отклоняется базой данных.",
  "",
);

mkdirSync("docs/report", { recursive: true });
writeFileSync("docs/report/stage2-usecases.md", lines.join("\n"), "utf8");

// Machine-readable form for the figure renderer (scripts/render_usecase.py).
writeFileSync(
  "docs/report/stage2-usecases.json",
  JSON.stringify({ useCases: rows.map(({ url, method, action, actor }) => ({ url, method, action, actor })) }, null, 2),
  "utf8",
);
console.log(`routes: ${byUrl.size}`);
console.log(`use cases: ${rows.length}`);
const actors = new Set(rows.map((row) => row.actor));
console.log(`distinct actors: ${actors.size}`);
