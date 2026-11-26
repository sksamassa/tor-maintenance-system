/**
 * Presentation formatting for values the database stores as codes.
 *
 * Enum labels (`work_class`, `numeric`), constraint expressions (`forbid_role:admin`) and
 * trigger messages (`1.200000 вне диапазона 0.200000..0.800000`) are correct in storage and
 * wrong on screen: they are the system talking to itself in front of the user. Everything
 * here is pure and total — an unknown code is returned unchanged rather than throwing, so a
 * new enum value degrades to a raw label instead of breaking the page.
 */

const ROLE_NAMES: Record<string, string> = {
  admin: "Администратор",
  engineer: "Инженер",
  executor: "Исполнитель",
  methodologist: "Методист",
  planner: "Планировщик",
};

const SCOPE_NAMES: Record<string, string> = {
  work_class: "вид работ",
  equipment: "экземпляр техники",
  storage_system: "система хранения",
};

const SOURCE_NAMES: Record<string, string> = {
  manual: "ручной ввод",
  sensor: "датчик",
  imported: "импорт",
};

const INSTANCE_STATUS_NAMES: Record<string, string> = {
  active: "в эксплуатации",
  retired: "списан",
};

const VALUE_TYPE_NAMES: Record<string, string> = {
  numeric: "числовой",
  enum: "перечисление",
  boolean: "логический",
};

const PLAN_STATE_NAMES: Record<string, string> = {
  draft: "черновик",
  issued: "выпущен",
  closed: "закрыт",
};

const WORK_STATUS_NAMES: Record<string, string> = {
  planned: "запланирована",
  done: "выполнена",
  deferred: "отложена",
  cancelled: "отменена",
  emergency: "внеплановая",
};

/** Trim a numeric string to at most `digits` decimals, dropping trailing zeros. */
function trimNumber(text: string, digits = 3): string {
  const value = Number(text);
  if (!Number.isFinite(value)) return text;
  return String(Number(value.toFixed(digits)));
}

/** Numbers as users write them: 1.200000 → 1.2, 0.800000 → 0.8. */
export function formatNumber(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") return trimNumber(String(value));
  const numeric = Number(value);
  return Number.isFinite(numeric) ? trimNumber(value) : value;
}

/** Any embedded decimals in a message, trimmed. */
export function formatMessage(text: string | null | undefined): string {
  if (!text) return "";
  return text.replace(/-?\d+\.\d+/g, (match) => trimNumber(match));
}

export function formatRole(code: string): string {
  return ROLE_NAMES[code] ?? code;
}

export function formatValueType(code: string): string {
  return VALUE_TYPE_NAMES[code] ?? code;
}

export function formatSource(code: string): string {
  return SOURCE_NAMES[code] ?? code;
}

export function formatInstanceStatus(code: string): string {
  return INSTANCE_STATUS_NAMES[code] ?? code;
}

export function formatPlanState(code: string): string {
  return PLAN_STATE_NAMES[code] ?? code;
}

export function formatWorkStatus(code: string): string {
  return WORK_STATUS_NAMES[code] ?? code;
}

/** "вид работ (вся область)" rather than "work_class (вся область)". */
export function formatScope(kind: string, id: number | null): string {
  const name = SCOPE_NAMES[kind] ?? kind;
  return id === null ? `${name} (вся область)` : `${name} #${id}`;
}

/**
 * Constraint expressions are stored as `<kind>:<argument>`.
 *
 * The three supported forms are documented in the assignment as max_assignments, requires_role
 * and forbid_role; anything else is shown verbatim so an unexpected value is visible rather
 * than silently blanked.
 */
export function formatConstraintExpression(expression: string): string {
  const [kind, argument] = expression.split(":");
  if (kind === "max_assignments" && argument) {
    return `не более ${argument} назначений`;
  }
  if (kind === "requires_role" && argument) {
    return `требует роль: ${formatRole(argument)}`;
  }
  if (kind === "forbid_role" && argument) {
    return `запрещает роль: ${formatRole(argument)}`;
  }
  return expression;
}
