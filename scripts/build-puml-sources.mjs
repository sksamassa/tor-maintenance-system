#!/usr/bin/env node
/**
 * Emit the PlantUML diagram sources for stages 1-4 (T082-T085, DR-003…DR-006).
 *
 * Stages 2-4 are derived from the same JSON the report figures use, so the diagram
 * sources cannot drift from the schema and the code. Stage 1 is conceptual — it comes
 * from the analysis in the note, which no query can produce — and is written out here as
 * literal content rather than derived.
 *
 * Run: node scripts/build-puml-sources.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const ER_JSON = "docs/report/er-diagram.json";
const CLASS_JSON = "docs/report/stage3-class-model.json";
const USECASE_JSON = "docs/report/stage2-usecases.json";

/** Write a file, creating its directory. */
function write(path, lines) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${lines.join("\n")}\n`, "utf8");
}

const header = (name, note) => [`@startuml ${name}`, `' ${note}`, ""];

// ---------------------------------------------------------------- stage 4: ER

const er = JSON.parse(readFileSync(ER_JSON, "utf8"));
const erLines = header(
  "er",
  "Объектно-реляционная (Metric) форма: сущность — таблица, PK/FK помечены. Источник: db/migrations.",
);
for (const [table, columns] of Object.entries(er.columns)) {
  erLines.push(`entity "${table}" as ${table} {`);
  for (const column of columns.slice(0, 12)) {
    // The JSON carries whole column rows, not names.
    const name = typeof column === "string" ? column : column.column_name;
    erLines.push(`  ${name}`);
  }
  erLines.push("}");
}
for (const [source, target] of er.edges) {
  erLines.push(`${target} ||--o{ ${source}`);
}
erLines.push("@enduml");
write("docs/diagrams/storage/er.puml", erLines);

// ------------------------------------------------------------- stage 3: classes

const classes = JSON.parse(readFileSync(CLASS_JSON, "utf8"));
const classFiles = {
  "Объекты ТОР": "objects-classes",
  "Нормативные данные": "normative-classes",
  "Параметры и контроль": "params-classes",
  "Планирование и учёт": "planning-classes",
  "Организация ТОР": "org-classes",
};

for (const context of classes.contexts) {
  const name = classFiles[context.title] ?? "classes";
  const lines = header(name, `Модель классов этапа проектирования: ${context.title}.`);
  context.classes.forEach((entry, index) => {
    lines.push(`class ${entry.name} {`);
    for (const attribute of entry.attributes) {
      lines.push(`  ${attribute}`);
    }
    if (index === 0 && context.operations.length > 0) {
      lines.push("  --");
      for (const operation of context.operations) {
        lines.push(`  + ${operation}`);
      }
    }
    lines.push("}");
  });
  lines.push("@enduml");
  write(`docs/diagrams/design/${name}.puml`, lines);
}

// ------------------------------------------------------------- stage 2: use cases

const useCases = JSON.parse(readFileSync(USECASE_JSON, "utf8")).useCases;
const areaFiles = {
  "Классификаторы объектов": "classifiers",
  "Виды работ и шаблоны": "templates",
  "Планы и учёт выполнения": "planning-accounting",
  "Организация ТОР": "configure-model",
  "Служебные": "service",
  "Прочие": "other",
};

function areaOf(url) {
  const parts = url.split("/").filter(Boolean);
  const segment = parts[2] ?? "";
  if (["classifiers"].includes(segment)) return "Классификаторы объектов";
  if (["work-types", "templates"].includes(segment)) return "Виды работ и шаблоны";
  if (["plans"].includes(segment)) return "Планы и учёт выполнения";
  if (["roles", "role-constraints", "role-assignments"].includes(segment)) return "Организация ТОР";
  if (["health", "auth"].includes(segment)) return "Служебные";
  return "Прочие";
}

const grouped = new Map();
for (const useCase of useCases) {
  const area = areaOf(useCase.url);
  if (!grouped.has(area)) grouped.set(area, []);
  grouped.get(area).push(useCase);
}

for (const [area, items] of grouped) {
  const name = areaFiles[area] ?? "other";
  const lines = header(name, `Варианты использования: ${area}. Исполнители проверяются на сервере.`);
  lines.push("left to right direction");

  const actors = [...new Set(items.flatMap((item) => item.actor.split(",").map((a) => a.trim())))]
    .filter(Boolean)
    .sort();
  const actorId = (label, index) => `a${index}`;
  actors.forEach((actor, index) => lines.push(`actor "${actor}" as ${actorId(actor, index)}`));

  items.forEach((item, index) => {
    lines.push(`usecase "${item.method} ${item.url.replace("/api/v1/", "")}" as u${index}`);
  });

  items.forEach((item, index) => {
    for (const role of item.actor.split(",").map((a) => a.trim())) {
      const target = actors.indexOf(role);
      if (target >= 0) lines.push(`${actorId(role, target)} -- u${index}`);
    }
  });

  lines.push("@enduml");
  write(`docs/diagrams/usecases/${name}.puml`, lines);
}

// Parameters have no endpoints yet, so their use-case diagram is drawn from the planned
// requirements and marked accordingly — an empty file would hide the gap.
write("docs/diagrams/usecases/parameters.puml", [
  "@startuml parameters",
  "' Варианты использования по параметрам не реализованы: маршрутов /api/v1/parameters нет.",
  "' Диаграмма показывает планируемый состав (FR-011…FR-015), чтобы пробел был виден.",
  "left to right direction",
  'actor "Администратор" as a1',
  'actor "Методист" as a2',
  'usecase "Ведение параметров (FR-011, не реализовано)" as p1',
  'usecase "Регистрация измерений (FR-012, не реализовано)" as p2',
  'usecase "Контроль допусков (FR-013, проверяется триггером)" as p3',
  'usecase "Учёт неисправностей (FR-015, не реализовано)" as p4',
  "a1 -- p1",
  "a2 -- p1",
  "a1 -- p2",
  "a2 -- p3",
  "a1 -- p4",
  "@enduml",
]);
// ------------------------------------------------------- stage 1: analysis (authored)

const analysis = {
  "objects-tor": {
    title: "Модели для описания объектов ТОР (паспорт изделия)",
    classes: {
      КлассификаторОбъектов: ["код", "наименование", "уровень"],
      МодельИзделия: ["обозначение", "изготовитель"],
      АртикулИзделия: ["обозначение"],
      ЭкземплярИзделия: ["способИдентификации", "заводскойНомер", "партия", "состояние"],
      СоставнаяЧасть: ["обозначение", "ссылкаНаМодель"],
      ПараметрОбъекта: ["код", "единицаИзмерения", "типЗначения"],
      ОграничениеНаЗначение: ["вид", "границы"],
    },
    links: [
      ["КлассификаторОбъектов", "МодельИзделия"],
      ["МодельИзделия", "АртикулИзделия"],
      ["МодельИзделия", "ЭкземплярИзделия"],
      ["МодельИзделия", "СоставнаяЧасть"],
      ["МодельИзделия", "ПараметрОбъекта"],
      ["ПараметрОбъекта", "ОграничениеНаЗначение"],
    ],
  },
  "work-structure": {
    title: "Модели для описания структуры работ по ТОР (журнал ТО)",
    classes: {
      КлассификаторРабот: ["код", "наименование"],
      ШаблонТОР: ["наименование", "областьДействия", "версия", "срокДействия"],
      РаботаВШаблоне: ["номерПозиции", "периодичность", "трудоёмкость"],
      ВидРесурса: ["код", "единицаИзмерения"],
      ТребуемыйРесурс: ["количество"],
    },
    links: [
      ["КлассификаторРабот", "РаботаВШаблоне"],
      ["ШаблонТОР", "РаботаВШаблоне"],
      ["РаботаВШаблоне", "ТребуемыйРесурс"],
      ["ВидРесурса", "ТребуемыйРесурс"],
    ],
  },
  "rules-constraints": {
    title: "Модели для описания правил и ограничений (журнал ТО, нормативные таблицы)",
    classes: {
      ПравилоТОР: ["вид", "выражение", "период"],
      СрокДействияПравила: ["начало", "окончание"],
      КлассификаторНеисправностей: ["код", "наименование"],
      Неисправность: ["моментВыявления", "примечание"],
    },
    links: [
      ["ПравилоТОР", "СрокДействияПравила"],
      ["КлассификаторНеисправностей", "Неисправность"],
    ],
  },
  planning: {
    title: "Модели для решения задач планирования и учёта (наряд-заказ)",
    classes: {
      ПланТОР: ["началоПериода", "окончаниеПериода", "состояние"],
      РаботаПлана: ["номерПозиции", "срок", "состояние", "причинаОтклонения"],
      УчётВыполнения: ["фактическийМомент", "исполнитель"],
      РасходРесурса: ["количество"],
      РольВТОР: ["код", "наименование"],
      НазначениеНаРоль: ["областьДействия", "срокДействия"],
      ОграничениеНаРоли: ["выражение"],
    },
    links: [
      ["ПланТОР", "РаботаПлана"],
      ["РаботаПлана", "УчётВыполнения"],
      ["УчётВыполнения", "РасходРесурса"],
      ["РольВТОР", "НазначениеНаРоль"],
      ["РольВТОР", "ОграничениеНаРоли"],
    ],
  },
};

for (const [file, model] of Object.entries(analysis)) {
  const lines = header(file, `Этап анализа: ${model.title}. Классы без операций — этап анализа.`);
  for (const [name, attributes] of Object.entries(model.classes)) {
    lines.push(`class ${name} {`);
    for (const attribute of attributes) lines.push(`  ${attribute}`);
    lines.push("}");
  }
  for (const [from, to] of model.links) lines.push(`${from} -- ${to}`);
  lines.push("@enduml");
  write(`docs/diagrams/analysis/${file}.puml`, lines);
}

const total = 1 + classes.contexts.length + grouped.size + Object.keys(analysis).length;
console.log(`PlantUML sources written: ${total}`);
console.log(`  storage: 1 | design: ${classes.contexts.length} | usecases: ${grouped.size} | analysis: ${Object.keys(analysis).length}`);
