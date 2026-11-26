import { requireAuth } from "@/auth/require-role";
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
 * Read-only: shows the monitored parameters with their declared constraints, and the
 * recorded readings with the tolerance verdict computed by the database trigger.
 */

type Parameters = Awaited<ReturnType<typeof listParameters>>;
type Readings = Awaited<ReturnType<typeof listRecentReadings>>;

function describeConstraints(constraints: Parameters[number]["constraints"]): string {
  if (constraints.length === 0) {
    return "не заданы";
  }

  return constraints
    .map((constraint) => {
      if (constraint.kind === "range") {
        return `${constraint.minValue}…${constraint.maxValue}`;
      }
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
            <TableCell className="text-muted-foreground">{parameter.valueType}</TableCell>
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
              {reading.value_num ?? reading.value_text ?? "—"}
              {reading.unit ? ` ${reading.unit}` : ""}
            </TableCell>
            <TableCell className="text-muted-foreground">
              {new Date(reading.measured_at).toISOString().slice(0, 16).replace("T", " ")}
            </TableCell>
            <TableCell className={reading.in_tolerance ? "" : "text-destructive"}>
              {reading.in_tolerance ? "в норме" : "вне допуска"}
              {reading.violation_reason ? ` — ${reading.violation_reason}` : ""}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default async function ParametersPage() {
  await requireAuth();
  const [parameters, readings] = await Promise.all([listParameters(), listRecentReadings()]);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Параметры объектов ТОР</h1>
        <p className="text-sm text-muted-foreground">
          Ограничения проверяются базой данных: выход за диапазон помечается, значение вне
          перечня отклоняется.
        </p>
      </div>

      <section aria-labelledby="parameters" className="flex flex-col gap-3">
        <h2 id="parameters" className="text-lg font-medium">
          Контролируемые параметры
        </h2>
        <ParametersTable parameters={parameters} />
      </section>

      <section aria-labelledby="readings" className="flex flex-col gap-3">
        <h2 id="readings" className="text-lg font-medium">
          Последние результаты контроля
        </h2>
        <ReadingsTable readings={readings} />
      </section>
    </div>
  );
}
