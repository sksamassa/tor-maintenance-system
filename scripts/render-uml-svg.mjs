#!/usr/bin/env node
/**
 * Render the UML figures that Graphviz cannot lay out faithfully: use-case diagrams with
 * stick-figure actors and a system boundary, a bipartite document-to-model mapping, and the
 * map of trigger functions to the tables they guard.
 *
 * These are drawn as SVG by hand (coordinates are part of the design, not of a layout
 * algorithm) and rasterised with sharp at 2x for print. Output names match the figures the
 * report already references, so the markdown does not change.
 *
 * Usage: node scripts/render-uml-svg.mjs
 */
import { writeFileSync } from "node:fs";

import sharp from "sharp";

const OUT = "docs/report/figures";
const FONT = "Arial, 'Segoe UI', sans-serif";

/* ------------------------------------------------------------------ text measurement */

/** Rough advance width per character, good enough for wrapping Cyrillic in Arial. */
function textWidth(text, size) {
  return text.length * size * 0.54;
}

function wrap(text, maxWidth, size) {
  const words = text.split(/\s+/);
  const lines = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (textWidth(candidate, size) > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

const esc = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function textBlock(lines, x, y, size, opts = {}) {
  const { anchor = "middle", weight = "normal", fill = "#1a1a1a", lineHeight = 1.25 } = opts;
  return lines
    .map(
      (line, index) =>
        `<text x="${x}" y="${y + index * size * lineHeight}" font-family="${FONT}" font-size="${size}"` +
        ` text-anchor="${anchor}" font-weight="${weight}" fill="${fill}">${esc(line)}</text>`,
    )
    .join("");
}

/* ------------------------------------------------------------------------- primitives */

function rect(x, y, w, h, opts = {}) {
  const { fill = "#ffffff", stroke = "#333333", width = 1.4, dash = "", rx = 4 } = opts;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
}

function ellipse(cx, cy, rx, ry, opts = {}) {
  const { fill = "#F4F8FC", stroke = "#333333", width = 1.4 } = opts;
  return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
}

function line(x1, y1, x2, y2, opts = {}) {
  const { stroke = "#333333", width = 1.4, dash = "", arrow = false } = opts;
  return `<path d="M${x1},${y1} L${x2},${y2}" fill="none" stroke="${stroke}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ""}${arrow ? ' marker-end="url(#arrow)"' : ""}/>`;
}

/** UML actor: stick figure with the label underneath. */
function actor(cx, top, label) {
  const head = 13;
  const bodyTop = top + head * 2;
  const bodyBottom = bodyTop + 42;
  const parts = [
    `<circle cx="${cx}" cy="${top + head}" r="${head}" fill="#ffffff" stroke="#1a1a1a" stroke-width="1.8"/>`,
    line(cx, bodyTop, cx, bodyBottom, { stroke: "#1a1a1a", width: 1.8 }),
    line(cx - 26, bodyTop + 14, cx + 26, bodyTop + 14, { stroke: "#1a1a1a", width: 1.8 }),
    line(cx, bodyBottom, cx - 20, bodyBottom + 28, { stroke: "#1a1a1a", width: 1.8 }),
    line(cx, bodyBottom, cx + 20, bodyBottom + 28, { stroke: "#1a1a1a", width: 1.8 }),
  ];
  const labelLines = label.split("\n");
  return [
    ...parts,
    textBlock(labelLines, cx, bodyBottom + 56, 14, { weight: "bold" }),
  ].join("");
}

function useCase(cx, cy, label, rx = 152, ry = 40) {
  const lines = wrap(label, rx * 1.7, 13);
  const firstY = cy - ((lines.length - 1) * 13 * 1.22) / 2 + 4.5;
  return [
    ellipse(cx, cy, rx, ry),
    textBlock(lines, cx, firstY, 13),
  ].join("");
}

const DEFS = `<defs>
  <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
    <path d="M0,0 L10,5 L0,10 z" fill="#333333"/>
  </marker>
</defs>`;

function svg(width, height, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${DEFS}<rect width="100%" height="100%" fill="white"/>${body}</svg>`;
}

/* --------------------------------------------------------------------------- diagrams */

/** One use-case diagram: actor column on the left, ellipses inside the system boundary. */
function useCaseDiagram({ name, actors, cases }) {
  const height = Math.max(620, 90 + cases.length * 118);
  const boundaryTop = 40;
  const boundary = [
    rect(300, boundaryTop, 660, height - 70, { fill: "#FCFCFD", stroke: "#666666", width: 1.2, rx: 6 }),
    textBlock(["Система ТОР"], 320, boundaryTop + 28, 13, { anchor: "start", weight: "bold", fill: "#444444" }),
  ];

  const casesBody = cases.map((label, index) => {
    const cy = boundaryTop + 92 + index * 118;
    const row = [useCase(640, cy, label)];
    return { row, cy };
  });

  const actorBody = [];
  const actorCount = actors.length;
  const actorSpacing = (height - 140) / Math.max(actorCount, 1);
  actors.forEach((label, index) => {
    const top = 60 + index * actorSpacing + Math.min(60, actorSpacing / 3);
    actorBody.push(actor(120, top, label));
  });

  // Every actor is associated with the cases it owns; all cases are reachable from the actor
  // column, which is honest for single-role screens.
  const links = [];
  casesBody.forEach((entry, index) => {
    const actorIndex = Math.min(index % actorCount, actorCount - 1);
    const top = 60 + actorIndex * actorSpacing + Math.min(60, actorSpacing / 3);
    const y1 = top + 108;
    links.push(line(170, y1, 640 - 152, entry.cy, { stroke: "#555555", width: 1.1 }));
  });

  const body = [...boundary, ...links, ...casesBody.flatMap((entry) => entry.row), ...actorBody].join("");
  return { name, svg: svg(1000, height, body) };
}

/** Bipartite mapping: documents in one column, model groups in the other, row by row. */
function mappingDiagram() {
  const rows = [
    ["Паспорт изделия", "модель, заводской номер, партия, составные части"],
    ["Журнал технического обслуживания", "виды работ, последовательность, периодичность"],
    ["Нормативные таблицы", "правила, допуски, ограничения параметров"],
    ["Наряд-заказ", "план работ, сроки, исполнители, отметки о выполнении"],
  ];
  const groups = [
    ["Группа 1", "объекты и экземпляры ТОР"],
    ["Группа 2", "структура работ по ТОР"],
    ["Группа 3", "правила и ограничения"],
    ["Группа 4", "планирование и учёт"],
  ];

  const width = 1000;
  const rowHeight = 132;
  const height = 90 + rows.length * rowHeight;
  const body = [];

  body.push(textBlock(["Исходные документы"], 250, 38, 14, { weight: "bold", fill: "#333333" }));
  body.push(textBlock(["Группы моделей этапа анализа"], 750, 38, 14, { weight: "bold", fill: "#333333" }));

  rows.forEach(([title, hint], index) => {
    const y = 62 + index * rowHeight;
    // document box
    body.push(rect(40, y, 420, 84, { fill: "#F7F9FC" }));
    body.push(textBlock([title], 250, y + 34, 14, { weight: "bold" }));
    body.push(textBlock(wrap(hint, 380, 11.5), 250, y + 56, 11.5, { fill: "#444444" }));
    // group box
    body.push(rect(540, y, 420, 84, { fill: "#F4FAF4" }));
    body.push(textBlock([groups[index][0]], 750, y + 34, 14, { weight: "bold" }));
    body.push(textBlock([groups[index][1]], 750, y + 56, 12, { fill: "#444444" }));
    // arrow between them, horizontal, on the row's centreline
    body.push(line(462, y + 42, 538, y + 42, { arrow: true, width: 1.6 }));
    body.push(textBlock(["порождает"], 500, y + 32, 10.5, { fill: "#444444" }));
  });

  return { name: "document-mapping", svg: svg(width, height, body.join("")) };
}

/** Trigger functions and procedures on the left, the tables they guard on the right. */
function proceduresDiagram() {
  const functions = [
    ["guard_issued_plan_works()", "триггер", ["BEFORE INSERT, DELETE ON plan_work", "состав выпущенного плана неизменен"], [0]],
    ["evaluate_parameter_reading()", "триггер", ["BEFORE INSERT, UPDATE ON parameter_reading", "вычисляет допуск, отклоняет значение вне перечня"], [1]],
    ["check_role_assignment()", "триггер", ["BEFORE INSERT, UPDATE ON role_assignment", "проверяет три формы ограничений"], [2]],
    ["audit_normative_change()", "триггер", ["AFTER INSERT, UPDATE, DELETE", "журнал с автором; без атрибуции — отказ"], [3, 4, 5]],
    ["issue_plan(plan_id)", "функция", ["подбор применимых шаблонов", "расчёт сроков и снимок состава"], [0, 6]],
  ];
  const tables = [
    "plan_work",
    "parameter_reading",
    "role_assignment",
    "maintenance_template",
    "template_work",
    "normative_rule",
    "maintenance_plan",
  ];

  const width = 1080;
  const rowHeight = 118;
  const height = 70 + Math.max(functions.length, tables.length) * 96;
  const body = [];

  body.push(textBlock(["Процедуры и триггерные функции"], 330, 32, 14, { weight: "bold", fill: "#333333" }));
  body.push(textBlock(["Защищаемые таблицы"], 860, 32, 14, { weight: "bold", fill: "#333333" }));

  // function boxes (left)
  const functionY = [];
  functions.forEach(([title, kind, lines], index) => {
    const y = 56 + index * rowHeight;
    functionY.push(y);
    body.push(rect(30, y, 600, 96, { fill: kind === "триггер" ? "#FDF6EE" : "#F1F4FB" }));
    body.push(textBlock([`${title} — ${kind}`], 330, y + 25, 13, { weight: "bold" }));
    body.push(textBlock(lines.slice(0, 2), 330, y + 50, 11, { fill: "#444444" }));
  });

  // table boxes (right), evenly spaced
  const tableY = [];
  const tableSpacing = Math.min(96, (height - 80) / tables.length);
  tables.forEach((name, index) => {
    const y = 60 + index * tableSpacing;
    tableY.push(y);
    body.push(rect(720, y, 300, 48, { fill: "#F2F2F2" }));
    body.push(textBlock([name], 870, y + 30, 12.5, { weight: "bold" }));
  });

  // arrows from each function to the tables it touches
  functions.forEach(([, , , targets], index) => {
    const y1 = functionY[index] + 48;
    for (const target of targets) {
      const y2 = tableY[target];
      if (y2 === undefined) {
        throw new Error(`${functions[index][0]} references table #${target}, which does not exist`);
      }
      body.push(`<!-- ${target} -->`);
      body.push(
        `<path d="M632,${y1} C690,${y1} 680,${y2} 718,${y2}" fill="none" stroke="#666666" stroke-width="1.2" marker-end="url(#arrow)"/>`,
      );
    }
  });

  return { name: "procedures", svg: svg(width, height, body.join("")) };
}

/* ------------------------------------------------------------------------------ output */

const diagrams = [
  useCaseDiagram({
    name: "vu1-classifiers",
    actors: ["Методист\nАдминистратор"],
    cases: [
      "Просмотреть дерево классификатора",
      "Добавить узел: класс, группа, модель, артикул",
      "Изменить наименование узла",
      "Деактивировать узел с сохранением истории",
    ],
  }),
  useCaseDiagram({
    name: "vu2-templates",
    actors: ["Методист"],
    cases: [
      "Создать шаблон для модели или составной части",
      "Добавить работу в конец шаблона",
      "Указать периодичность и трудоёмкость",
      "Указать требуемые ресурсы и количество",
      "Ввести шаблон в действие",
    ],
  }),
  useCaseDiagram({
    name: "vu3-organization",
    actors: ["Администратор"],
    cases: [
      "Просмотреть роли и их исполнителей",
      "Назначить роль пользователю в области действия",
      "Задать ограничение назначения",
      "Выбрать вариант организации работ",
    ],
  }),
  useCaseDiagram({
    name: "vu4-planning",
    actors: ["Планировщик"],
    cases: [
      "Сформировать план на период",
      "Проверить состав и сроки работ",
      "Выпустить план: фиксация состава",
      "Закрыть план по завершении периода",
    ],
  }),
  useCaseDiagram({
    name: "vu5-accounting",
    actors: ["Исполнитель", "Инженер"],
    cases: [
      "Отметить выполнение работы плана",
      "Указать израсходованные ресурсы",
      "Добавить внеплановую работу",
      "Зафиксировать измерение параметра",
      "Просмотреть историю контроля",
      "Зарегистрировать неисправность",
    ],
  }),
  mappingDiagram(),
  proceduresDiagram(),
];

for (const { name, svg: source } of diagrams) {
  const png = await sharp(Buffer.from(source)).png().toBuffer();
  writeFileSync(`${OUT}/${name}.png`, png);
  const meta = await sharp(png).metadata();
  console.log(`${name}.png  ${meta.width}x${meta.height}  ${Math.round(png.length / 1024)} KB`);
}
