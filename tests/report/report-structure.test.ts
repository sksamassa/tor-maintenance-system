/**
 * Report structure validator (T080).
 *
 * Checks the assembled DOCX against the assignment's structural expectations: a contents
 * page that can actually be populated, numbered sections, consecutively numbered figures,
 * and the required closing sections. Everything asserted here was measured on the current
 * document first — a validator that encodes guesses would pass or fail for the wrong reason.
 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

import { readdirSync } from "node:fs";

import { paragraphTexts, readDocumentXml, readZipEntry } from "../helpers/docx.ts";

const REPORT = "2378__МОПИС_задание_3.2.docx";

test("файл отчёта существует", () => {
  assert.ok(existsSync(REPORT), `не найден ${REPORT}`);
});

test("оглавление является полем TOC, а не пустой страницей", () => {
  const xml = readDocumentXml(REPORT);
  const instructions = [...xml.matchAll(/<w:instrText[^>]*>([\s\S]*?)<\/w:instrText>/g)].map(
    (match) => match[1] ?? "",
  );
  assert.ok(
    instructions.some((text) => text.includes("TOC")),
    "в документе нет поля TOC",
  );

  // Word rebuilds fields on open only when updateFields is set in settings.xml.
  const settings = readZipEntry(REPORT, "word/settings.xml");
  assert.match(settings, /updateFields/u, "не включено обновление полей при открытии");
});

test("заголовки размечены стилями Heading, а не только оформлением", () => {
  const xml = readDocumentXml(REPORT);
  const styles = [...xml.matchAll(/<w:pStyle w:val="([^"]+)"/g)].map((match) => match[1]);
  // python-docx assigns the built-in style ids: 1, 2, 3 for Heading 1..3.
  for (const level of ["1", "2", "3"]) {
    assert.ok(styles.includes(level), `нет абзацев со стилем уровня ${level}`);
  }
});

test("рисунки пронумерованы последовательно", () => {
  const texts = paragraphTexts(readDocumentXml(REPORT));
  const numbers = texts
    .map((text) => text.match(/^Рисунок (\d+) —/u))
    .filter((match): match is RegExpMatchArray => match !== null)
    .map((match) => Number(match[1]));

  assert.ok(numbers.length >= 3, `найдено рисунков: ${numbers.length}`);
  assert.deepEqual(
    numbers,
    numbers.map((_, index) => index + 1),
    `нумерация рисунков нарушена: ${numbers.join(", ")}`,
  );
});

test("обязательные разделы присутствуют", () => {
  const texts = new Set(paragraphTexts(readDocumentXml(REPORT)));
  for (const section of ["Введение", "Заключение"]) {
    assert.ok(texts.has(section), `отсутствует раздел «${section}»`);
  }
});

test("объём и таблицы соответствуют требованиям задания", () => {
  const xml = readDocumentXml(REPORT);
  const tables = (xml.match(/<w:tbl>/g) ?? []).length;
  const paragraphs = paragraphTexts(xml).filter((text) => text.length > 0).length;

  assert.ok(tables >= 20, `таблиц: ${tables}`);
  assert.ok(paragraphs >= 1500, `непустых абзацев: ${paragraphs}`);
});

test("каждый скриншот на диске попал в отчёт", () => {
  // Seventeen diagrams are generated from the code and the schema (see docs/diagrams);
  // everything after them is a screenshot supplied from the running application.
  const BASE_FIGURES = 17;
  let files: string[] = [];
  try {
    files = readdirSync("docs/report/screenshots").filter((name) => name.endsWith(".png"));
  } catch {
    files = [];
  }

  const captions = paragraphTexts(readDocumentXml(REPORT)).filter((text) =>
    /^Рисунок \d+ —/u.test(text),
  );

  assert.equal(
    captions.length,
    BASE_FIGURES + files.length,
    `рисунков в отчёте ${captions.length}, а на диске ${files.length} скриншотов + ${BASE_FIGURES} схемы`,
  );
});
