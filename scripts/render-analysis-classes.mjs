#!/usr/bin/env node
/**
 * Render the four analysis class diagrams in the style of the reference work.
 *
 * At the analysis stage a class carries a name and a handful of attributes, and associations
 * are plain lines: no operations, no multiplicities, no database column types. The earlier
 * version of these figures mixed in storage details, which read as a schema rather than a
 * model. Coordinates are explicit because a layout algorithm cannot reproduce the tidy
 * hierarchy the reference documents use.
 *
 * Usage: node scripts/render-analysis-classes.mjs
 */
import { writeFileSync } from "node:fs";

import sharp from "sharp";

const OUT = "docs/report/figures";
const FONT = "Arial, 'Segoe UI', sans-serif";

const CLASS_W = 220;
const ATTR_H = 19;
const HEADER_H = 30;

function esc(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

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

function text(x, y, content, size, opts = {}) {
  const { anchor = "start", weight = "normal", fill = "#1a1a1a", style = "" } = opts;
  return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" text-anchor="${anchor}" font-weight="${weight}"${style ? ` font-style="${style}"` : ""} fill="${fill}">${esc(content)}</text>`;
}

/** A class box: «C» badge, name, separator, attributes. Returns the svg plus its geometry. */
function classBox(x, y, name, attributes, width = CLASS_W) {
  const nameLines = wrap(name, width - 46, 13);
  const headerHeight = HEADER_H + (nameLines.length - 1) * 15;
  const height = headerHeight + attributes.length * ATTR_H + 8;

  const parts = [
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#F7F7F7" stroke="#555555" stroke-width="1.2"/>`,
    `<circle cx="${x + 17}" cy="${y + 16}" r="9.5" fill="#D8E8D8" stroke="#4A4A4A" stroke-width="1"/>`,
    text(x + 17, y + 20.5, "C", 12, { anchor: "middle", weight: "bold" }),
    ...nameLines.map((line, index) => text(x + 34, y + 20 + index * 15, line, 12.5, { weight: "bold" })),
    `<line x1="${x}" y1="${y + headerHeight}" x2="${x + width}" y2="${y + headerHeight}" stroke="#555555" stroke-width="1"/>`,
    ...attributes.map((attribute, index) =>
      text(x + 8, y + headerHeight + 16 + index * ATTR_H, attribute, 11.5),
    ),
  ];

  return {
    svg: parts.join(""),
    width,
    height,
    left: x,
    right: x + width,
    top: y,
    bottom: y + height,
    centerX: x + width / 2,
    centerY: y + height / 2,
  };
}

/** Anchor point on a box side, for drawing an association. */
function anchor(box, side) {
  if (side === "left") return { x: box.left, y: box.centerY };
  if (side === "right") return { x: box.right, y: box.centerY };
  if (side === "top") return { x: box.centerX, y: box.top };
  return { x: box.centerX, y: box.bottom };
}

function connector(from, to, opts = {}) {
  const { fromSide = "bottom", toSide = "top", dash = "" } = opts;
  const start = anchor(from, fromSide);
  const end = anchor(to, toSide);
  const dashAttr = dash ? ` stroke-dasharray="${dash}"` : "";
  return `<path d="M${start.x},${start.y} L${end.x},${end.y}" stroke="#333333" stroke-width="1.2" fill="none"${dashAttr}/>`;
}

function svg(width, height, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/>${body}</svg>`;
}

/* ------------------------------------------------------------------------- group 1 */

function group1() {
  const body = [];
  const classifier = classBox(300, 20, "КлассификаторОбъектов", ["код", "наименование", "уровень"]);
  const model = classBox(300, 150, "МодельИзделия", ["обозначение", "изготовитель"]);
  const article = classBox(20, 300, "АртикулИзделия", ["обозначение"]);
  const instance = classBox(300, 300, "ЭкземплярИзделия", [
    "способИдентификации",
    "заводскойНомер",
    "партия",
    "состояние",
  ]);
  const component = classBox(570, 300, "СоставнаяЧасть", ["обозначение", "ссылкаНаМодель"]);
  const parameter = classBox(840, 300, "ПараметрОбъекта", ["код", "единицаИзмерения", "типЗначения"]);
  const constraint = classBox(840, 470, "ОграничениеПараметра", ["вид", "границы"]);

  body.push(
    classifier.svg,
    model.svg,
    article.svg,
    instance.svg,
    component.svg,
    parameter.svg,
    constraint.svg,
  );
  body.push(connector(classifier, model));
  body.push(connector(model, article, { toSide: "top" }));
  body.push(connector(model, instance));
  body.push(connector(model, component));
  body.push(connector(model, parameter));
  body.push(connector(parameter, constraint));
  body.push(
    `<path d="M${model.left},${model.centerY} L${article.centerX},${article.centerY}" stroke="#333333" stroke-width="1.2" fill="none"/>`,
  );

  return { name: "group1-objects", svg: svg(1090, 560, body.join("")) };
}

/* ------------------------------------------------------------------------- group 2 */

function group2() {
  const body = [];
  const works = classBox(20, 20, "КлассификаторРабот", ["код", "наименование"]);
  const template = classBox(300, 20, "ШаблонТОР", [
    "наименование",
    "областьДействия",
    "версия",
    "срокДействия",
  ]);
  const work = classBox(160, 190, "РаботаВШаблоне", ["номерПозиции", "периодичность", "трудоёмкость"]);
  const resourceType = classBox(470, 190, "ВидРесурса", ["код", "единицаИзмерения"]);
  const need = classBox(300, 350, "ТребуемыйРесурс", ["количество"]);

  body.push(works.svg, template.svg, work.svg, resourceType.svg, need.svg);
  body.push(connector(works, work));
  body.push(connector(template, work));
  body.push(connector(work, need));
  body.push(connector(resourceType, need));
  return { name: "group2-works", svg: svg(740, 460, body.join("")) };
}

/* ------------------------------------------------------------------------- group 3 */

function group3() {
  const body = [];
  const rule = classBox(20, 20, "НормативноеПравило", ["вид", "областьДействия", "выражение"]);
  const parameter = classBox(300, 20, "КонтролируемыйПараметр", ["код", "типЗначения", "единицаИзмерения"]);
  const constraint = classBox(300, 180, "ОграничениеПараметра", ["вид", "границы", "перечень"]);
  const role = classBox(620, 20, "РольТОР", ["код", "наименование"]);
  const roleConstraint = classBox(620, 180, "ОграничениеНаРоли", ["областьДействия", "выражение"]);

  body.push(rule.svg, parameter.svg, constraint.svg, role.svg, roleConstraint.svg);
  body.push(connector(rule, parameter, { toSide: "left", fromSide: "right" }));
  body.push(connector(parameter, constraint));
  body.push(connector(role, roleConstraint));
  body.push(connector(roleConstraint, constraint, { fromSide: "left", toSide: "right", dash: "5,4" }));
  return { name: "group3-rules", svg: svg(890, 330, body.join("")) };
}

/* ------------------------------------------------------------------------- group 4 */

function group4() {
  const body = [];
  const plan = classBox(20, 20, "ПланТОР", ["началоПериода", "окончаниеПериода", "состояние"]);
  const work = classBox(20, 175, "РаботаПлана", ["номерПозиции", "срок", "состояние", "причинаОтклонения"]);
  const execution = classBox(20, 355, "УчётВыполнения", ["фактическийМомент", "исполнитель"]);
  const consumption = classBox(20, 500, "РасходРесурса", ["количество"]);
  const role = classBox(400, 20, "РольТОР", ["код", "наименование"]);
  const assignment = classBox(370, 160, "НазначениеНаРоль", ["областьДействия", "срокДействия"]);
  const roleConstraint = classBox(660, 160, "ОграничениеНаРоли", ["выражение"]);

  body.push(plan.svg, work.svg, execution.svg, consumption.svg, role.svg, assignment.svg, roleConstraint.svg);
  body.push(connector(plan, work));
  body.push(connector(work, execution));
  body.push(connector(execution, consumption));
  body.push(connector(role, assignment));
  body.push(connector(role, roleConstraint));
  return { name: "group4-planning", svg: svg(900, 620, body.join("")) };
}

/* ------------------------------------------------------------------------------ output */

for (const { name, svg: source } of [group1(), group2(), group3(), group4()]) {
  const png = await sharp(Buffer.from(source)).png().toBuffer();
  writeFileSync(`${OUT}/${name}.png`, png);
  const meta = await sharp(png).metadata();
  console.log(`${name}.png  ${meta.width}x${meta.height}  ${Math.round(png.length / 1024)} KB`);
}
