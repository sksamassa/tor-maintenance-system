/**
 * Ordering rules for template works.
 *
 * Kept as pure functions so the rule is unit-testable without a database, and so the
 * repository and the service share exactly one notion of "sequence".
 *
 * Requirement: a template preserves the order the author chose (SC-001). Order is
 * explicit in `seq` and must never be inferred from insertion order.
 */

export interface Sequenced {
  seq: number;
}

/**
 * Return the works in `seq` order.
 *
 * Does not mutate the input: callers may be holding a Kysely result they still need.
 */
export function orderWorks<T extends Sequenced>(works: readonly T[]): T[] {
  return [...works].sort((a, b) => a.seq - b.seq);
}

/** True when every `seq` value is unique. */
export function hasUniqueSequence(works: readonly Sequenced[]): boolean {
  const seen = new Set<number>();
  for (const work of works) {
    if (seen.has(work.seq)) {
      return false;
    }
    seen.add(work.seq);
  }
  return true;
}

/**
 * Renumber works to 1..n preserving their current relative order.
 *
 * Used when a work is removed from the middle of a template: leaving a gap is valid
 * in the database but makes "position 3" ambiguous in the UI and in the report.
 */
export function compactSequence<T extends Sequenced>(works: readonly T[]): T[] {
  return orderWorks(works).map((work, index) => ({ ...work, seq: index + 1 }));
}

/**
 * Compute the next free `seq` for an appended work.
 *
 * Appending must not reuse a number even after deletions, otherwise two works can
 * briefly claim the same position and the unique constraint fires.
 */
export function nextSequence(works: readonly Sequenced[]): number {
  if (works.length === 0) {
    return 1;
  }
  return Math.max(...works.map((work) => work.seq)) + 1;
}
