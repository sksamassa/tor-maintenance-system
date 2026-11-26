import { requirePageAuth } from "@/auth/require-role";
import { formatMessage, formatNumber, formatValueType } from "@/ui/format";
import { listEquipmentModels } from "@/domain/objects/service";
import { createParameterAction, createParameterConstraintAction } from "@/domain/params/actions";
import { listParameters, listRecentReadings } from "@/domain/params/service";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/ui/components/table";

/**
 * Parameter control screen (US3).
 *
 * Reading shows the parameter set and the recorded verdicts; authoring is limited to the
 * methodologist and administrator, because a parameter or its limits change what counts as
 * acceptable for equipment already in service.
 */

type Parameters = Awaited<ReturnType<typeof listParameters>>;
type Readings = Awaited<ReturnType<typeof listRecentReadings>>;
type Models = Awaited<ReturnType<typeof listEquipmentModels>>;

function describeConstraints(constraints: Parameters[number]["constraints"]): string {
  if (constraints.length === 0) return "не заданы";
  return constraints
    .map((constraint) => {
      if (constraint.kind === "range") return `${constraint.minValue}…${constraint.maxValue}`;
      return constraint.kind === "enum_set"
        ? (constraint.enumValues ?? []).join(", ")
        : constraint.kind;
    })
    .join("; ");
}

function ParametersTable({ parameters }: { parameters: Parameters }) {
  if (parameters.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Параметры не заданы. Запустите <code>pnpm db:seed</code>.
      </p>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Параметр</TableHead>
          <TableHead>Тип</TableHead>
          <TableHead>Ед.</TableHead>
          <TableHead>Ограничение</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {parameters.map((parameter) => (
          <TableRow key={parameter.id}>
            <TableCell>{parameter.name}</TableCell>
            <TableCell className="text-muted-foreground">{formatValueType(parameter.valueType)}</TableCell>
            <TableCell className="text-muted-foreground">{parameter.unit ?? "—"}</TableCell>
            <TableCell className="text-muted-foreground">
              {describeConstraints(parameter.constraints)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function ReadingsTable({ readings }: { readings: Readings }) {
  if (readings.length === 0) {
    return <p className="text-sm text-muted-foreground">Измерений пока нет.</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Параметр</TableHead>
          <TableHead>Значение</TableHead>
          <TableHead>Момент</TableHead>
          <TableHead>Результат</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {readings.map((reading) => (
          <TableRow key={reading.id}>
            <TableCell>{reading.parameter_name}</TableCell>
            <TableCell>
              {reading.value_num !== null ? formatNumber(reading.value_num) : (reading.value_text ?? "—")}
              {reading.unit ? ` ${reading.unit}` : ""}
            </TableCell>
            <TableCell className="text-muted-foreground">
              {new Date(reading.measured_at).toISOString().slice(0, 16).replace("T", " ")}
            </TableCell>
            <TableCell className={reading.in_tolerance ? "" : "text-destructive"}>
              {reading.in_tolerance ? "в норме" : "вне допуска"}
              {reading.violation_reason ? ` — ${formatMessage(reading.violation_reason)}` : ""}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function AddParameterForm({ models }: { models: Models }) {
  return (
    <form action={createParameterAction} className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Модель
        <select name="classifierId" required className="rounded-md border border-border px-3 py-2">
          {models.map((model) => (
            <option key={model.id} value={model.id}>
              {model.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Код
        <input name="code" required className="w-28 rounded-md border border-border px-3 py-2" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Наименование
        <input name="name" required className="w-56 rounded-md border border-border px-3 py-2" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Тип
        <select name="valueType" className="rounded-md border border-border px-3 py-2">
          <option value="numeric">numeric</option>
          <option value="enum">enum</option>
          <option value="boolean">boolean</option>
        </select>
      </label>
      <button type="submit" className="rounded-md border border-border px-4 py-2 text-sm">
        добавить параметр
      </button>
    </form>
  );
}

function AddConstraintForm({ parameters }: { parameters: Parameters }) {
  return (
    <form action={createParameterConstraintAction} className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Параметр
        <select
          name="parameterDefId"
          required
          className="rounded-md border border-border px-3 py-2"
        >
          {parameters.map((parameter) => (
            <option key={parameter.id} value={parameter.id}>
              {parameter.code}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Вид
        <select name="kind" className="rounded-md border border-border px-3 py-2">
          <option value="range">диапазон</option>
          <option value="enum_set">перечень</option>
          <option value="tolerance">допуск</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Мин
        <input name="minValue" className="w-24 rounded-md border border-border px-3 py-2" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Макс
        <input name="maxValue" className="w-24 rounded-md border border-border px-3 py-2" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Допуск (±)
        <input name="toleranceValue" className="w-24 rounded-md border border-border px-3 py-2" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Перечень (через запятую)
        <input name="enumValues" className="w-48 rounded-md border border-border px-3 py-2" />
      </label>
      <button type="submit" className="rounded-md border border-border px-4 py-2 text-sm">
        добавить ограничение
      </button>
    </form>
  );
}

export default async function ParametersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; created?: string; constraint?: string }>;
}) {
  const actor = await requirePageAuth();
  const params = await searchParams;
  const [parameters, readings, models] = await Promise.all([
    listParameters(),
    listRecentReadings(),
    listEquipmentModels(),
  ]);
  const canWrite = actor.roles.some((role) => role === "admin" || role === "methodologist");
  const notice = params.error ?? (params.created || params.constraint ? "Изменения сохранены." : null);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Параметры объектов ТОР</h1>
        <p className="text-sm text-muted-foreground">
          Ограничения проверяются базой данных: выход за диапазон помечается, значение вне
          перечня отклоняется.
        </p>
      </div>

      {notice ? (
        <p
          role={params.error ? "alert" : "status"} aria-live={params.error ? "assertive" : "polite"}
          className={params.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
        >
          {notice}
        </p>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Контролируемые параметры</h2>
        <ParametersTable parameters={parameters} />
        {canWrite ? <AddParameterForm models={models} /> : null}
      </section>

      {canWrite ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Ограничение на значение</h2>
          <AddConstraintForm parameters={parameters} />
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Последние результаты контроля</h2>
        <ReadingsTable readings={readings} />
      </section>
    </div>
  );
}
