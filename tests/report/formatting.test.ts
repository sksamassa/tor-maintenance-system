/**
 * Report formatting validator (T081).
 *
 * The assignment fixes the page format (A4, standard margins) and the document must remain
 * printable as submitted. These checks read the section properties of the assembled document
 * rather than trusting the generator's intent.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { readDocumentXml } from "../helpers/docx.ts";

const REPORT = "2378__МОПИС_задание_3.2.docx";

function attribute(tag: string, name: string): number {
  const match = tag.match(new RegExp(`${name}="(\\d+)"`));
  assert.ok(match, `в ${tag} нет атрибута ${name}`);
  return Number(match[1]);
}

test("страница имеет формат A4", () => {
  const xml = readDocumentXml(REPORT);
  const size = xml.match(/<w:pgSz[^>]*>/);
  assert.ok(size, "не найдены параметры страницы");

  // A4 is 210 × 297 mm, which Word stores as 11906 × 16838 twentieths of a point.
  assert.equal(attribute(size[0], "w:w"), 11906);
  assert.equal(attribute(size[0], "w:h"), 16838);
});

test("поля страницы заданы и не нулевые", () => {
  const xml = readDocumentXml(REPORT);
  const margins = xml.match(/<w:pgMar[^>]*>/);
  assert.ok(margins, "не найдены поля страницы");

  for (const side of ["w:top", "w:right", "w:bottom", "w:left"]) {
    const value = attribute(margins[0], side);
    assert.ok(value > 0, `поле ${side} равно нулю`);
  }

  // Left margin 30 mm is the common requirement for a printed report.
  assert.equal(attribute(margins[0], "w:left"), 1701);
});

test("основной текст использует заданный размер шрифта", () => {
  const xml = readDocumentXml(REPORT);
  // 14 pt body text is stored in half-points as 28.
  assert.match(xml, /<w:sz w:val="28"\/>/u, "нет текста размером 14 пт");
  assert.match(xml, /<w:sz w:val="24"\/>/u, "нет текста размером 12 пт");
});

test("документ не заканчивается пустыми абзацами", () => {
  const xml = readDocumentXml(REPORT);
  const paragraphs = xml.split(/<w:p[ >]/).slice(1);
  const last = paragraphs[paragraphs.length - 1] ?? "";
  assert.match(last, /<w:t[^>]*>/u, "последний абзац документа пуст");
});
