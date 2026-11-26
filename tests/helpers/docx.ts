/**
 * Minimal DOCX reader for report validators.
 *
 * A .docx is a ZIP archive; the text and formatting live in `word/document.xml`. The project
 * has no zip library and the sandbox forbids spawning external tools, so this reads the
 * central directory itself and inflates entries with `node:zlib`. Only what the validators
 * need is implemented: list entries, read one entry, and return `document.xml` as a string.
 */
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  localOffset: number;
}

/** Locate the End Of Central Directory record by scanning backwards for its signature. */
function findEocd(buffer: Buffer): number {
  for (let offset = buffer.length - 22; offset >= 0; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) {
      return offset;
    }
  }
  throw new Error("Не найден каталог ZIP: файл не является .docx");
}

function readEntries(buffer: Buffer): ZipEntry[] {
  const eocd = findEocd(buffer);
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);

  const entries: ZipEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    if (buffer.readUInt32LE(offset) !== CENTRAL_SIGNATURE) {
      throw new Error("Повреждён центральный каталог ZIP");
    }
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString("utf8", offset + 46, offset + 46 + nameLength);

    entries.push({ name, method, compressedSize, localOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** Read one archive entry by name; throws when absent or compressed unexpectedly. */
export function readZipEntry(path: string, wanted: string): string {
  const buffer = readFileSync(path);
  const entry = readEntries(buffer).find((candidate) => candidate.name === wanted);
  if (!entry) {
    throw new Error(`В архиве нет записи ${wanted}`);
  }

  const local = entry.localOffset;
  if (buffer.readUInt32LE(local) !== LOCAL_SIGNATURE) {
    throw new Error("Повреждён локальный заголовок ZIP");
  }
  const nameLength = buffer.readUInt16LE(local + 26);
  const extraLength = buffer.readUInt16LE(local + 28);
  const dataStart = local + 30 + nameLength + extraLength;
  const data = buffer.subarray(dataStart, dataStart + entry.compressedSize);

  if (entry.method === 0) {
    return data.toString("utf8");
  }
  if (entry.method === 8) {
    return inflateRawSync(data).toString("utf8");
  }
  throw new Error(`Неподдерживаемый метод сжатия ZIP: ${entry.method}`);
}

/** The document body of a .docx, as XML text. */
export function readDocumentXml(path: string): string {
  return readZipEntry(path, "word/document.xml");
}

/** Visible text of every paragraph, in document order. */
export function paragraphTexts(xml: string): string[] {
  const paragraphs = xml.split(/<w:p[ >]/).slice(1);
  return paragraphs.map((fragment) =>
    [...fragment.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)]
      .map((match) => match[1])
      .join("")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .trim(),
  );
}

/** Style id of each paragraph, in document order (empty when the paragraph has none). */
export function paragraphStyles(xml: string): string[] {
  const paragraphs = xml.split(/<w:p[ >]/).slice(1);
  return paragraphs.map((fragment) => {
    const match = fragment.match(/<w:pStyle w:val="([^"]+)"/);
    return match?.[1] ?? "";
  });
}
