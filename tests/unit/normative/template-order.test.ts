import { describe, expect, it } from "vitest";

import {
  compactSequence,
  hasUniqueSequence,
  nextSequence,
  orderWorks,
} from "@/domain/normative/ordering";

/**
 * Unit tests for template work ordering (T026).
 *
 * SC-001 requires that a reopened template lists works in exactly the entered order.
 * Order is carried by `seq`, so these tests pin the rules that maintain it.
 */

const works = [
  { id: 3, seq: 3, name: "замена масла" },
  { id: 1, seq: 1, name: "очистка корпуса" },
  { id: 2, seq: 2, name: "проверка креплений" },
];

describe("orderWorks", () => {
  it("orders works by seq regardless of input order", () => {
    expect(orderWorks(works).map((w) => w.name)).toEqual([
      "очистка корпуса",
      "проверка креплений",
      "замена масла",
    ]);
  });

  it("does not mutate the input array", () => {
    const input = [...works];
    orderWorks(input);
    expect(input.map((w) => w.seq)).toEqual([3, 1, 2]);
  });

  it("returns an empty array for an empty template", () => {
    expect(orderWorks([])).toEqual([]);
  });
});

describe("hasUniqueSequence", () => {
  it("accepts distinct positions", () => {
    expect(hasUniqueSequence(works)).toBe(true);
  });

  it("rejects a duplicated position", () => {
    expect(
      hasUniqueSequence([
        { seq: 1 },
        { seq: 1 },
      ]),
    ).toBe(false);
  });
});

describe("compactSequence", () => {
  it("renumbers remaining works to 1..n, preserving order", () => {
    const withGap = [
      { id: 1, seq: 1, name: "a" },
      { id: 3, seq: 3, name: "c" },
    ];

    const compacted = compactSequence(withGap);

    expect(compacted.map((w) => w.seq)).toEqual([1, 2]);
    expect(compacted.map((w) => w.name)).toEqual(["a", "c"]);
  });
});

describe("nextSequence", () => {
  it("starts at 1 for an empty template", () => {
    expect(nextSequence([])).toBe(1);
  });

  it("continues after the highest position, not the array length", () => {
    expect(nextSequence([{ seq: 1 }, { seq: 5 }])).toBe(6);
  });
});
