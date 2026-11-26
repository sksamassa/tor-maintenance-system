/**
 * Cursor pagination shared by every list endpoint.
 *
 * The contract returns `{ items, nextCursor }`; `nextCursor` is the only camelCase
 * property in the API and is documented as such in contracts/openapi.yaml.
 */

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

interface CursorPayload {
  /** Value of the sort key on the last row of the page. */
  after: string | number;
}

/** Encode a sort-key value into an opaque cursor for clients. */
export function encodeCursor(after: string | number): string {
  const payload: CursorPayload = { after };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

/**
 * Decode a client-supplied cursor.
 *
 * Returns `null` for an absent cursor and throws for a malformed one, so callers can
 * map that throw to a 400 instead of silently returning the first page.
 */
export function decodeCursor(cursor: string | undefined | null): CursorPayload | null {
  if (!cursor) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw new Error("Некорректный курсор пагинации");
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("after" in parsed) ||
    (typeof (parsed as CursorPayload).after !== "string" &&
      typeof (parsed as CursorPayload).after !== "number")
  ) {
    throw new Error("Некорректный курсор пагинации");
  }

  return { after: (parsed as CursorPayload).after };
}

/**
 * Build a page from a rows array that was fetched with `limit + 1` rows.
 *
 * The extra row is only used to determine whether another page exists; it is never
 * returned to the client.
 */
export function buildPage<Row, Item>(
  rows: Row[],
  limit: number,
  toItem: (row: Row) => Item,
  toCursor: (row: Row) => string | number,
): Page<Item> {
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const last = pageRows[pageRows.length - 1];

  return {
    items: pageRows.map(toItem),
    nextCursor: hasMore && last ? encodeCursor(toCursor(last)) : null,
  };
}
