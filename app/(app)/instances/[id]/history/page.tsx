import { notFound } from "next/navigation";

import { requirePageAuth } from "@/auth/require-role";
import { formatInstanceStatus, formatSource } from "@/ui/format";
import { orNotFound } from "@/shared/errors";
import { getInstanceSummary } from "@/domain/objects/service";
import { listInstanceFaults, listInstanceReadings } from "@/domain/params/service";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/ui/components/table";

/**
 * Instance history (US3): every measurement and fault recorded for one piece of equipment.
 *
 * The tolerance verdict is read from the stored `in_tolerance` flag, not recomputed here —
 * a measurement's verdict belongs to the moment it was taken, and re-evaluating it now
 * against changed limits would rewrite history.
 */

type Readings = Awaited<ReturnType<typeof listInstanceReadings>>;
type Faults = Awaited<ReturnType<typeof listInstanceFaults>>;

function formatMoment(value: Date | string): string {
  return new Date(value).toISOString().slice(0, 16).replace("T", " ");
}

function ReadingsTable({ readings }: { readings: Readings }) {
  if (readings.length === 0) {
    return <p className="text-sm text-muted-foreground">Измерений нет.</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Момент</TableHead>
          <TableHead>Значение</TableHead>
          <TableHead>Источник</TableHead>
          <TableHead>Результат</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {readings.map((reading) => (
          <TableRow key={reading.id}>
            <TableCell className="text-muted-foreground">
              {formatMoment(reading.measured_at)}
            </TableCell>
            <TableCell>
              {reading.value_num ?? reading.value_text ?? String(reading.value_bool ?? "—")}
            </TableCell>
            <TableCell className="text-muted-foreground">{formatSource(reading.source)}</TableCell>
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

function FaultsTable({ faults }: { faults: Faults }) {
  if (faults.length === 0) {
    return <p className="text-sm text-muted-foreground">Неисправности не зафиксированы.</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Момент выявления</TableHead>
          <TableHead>Примечание</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {faults.map((fault) => (
          <TableRow key={fault.id}>
            <TableCell className="text-muted-foreground">
              {formatMoment(fault.detected_at)}
            </TableCell>
            <TableCell>{fault.note ?? "—"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default async function InstanceHistoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePageAuth();

  const { id } = await params;
  const instanceId = Number(id);
  if (!Number.isInteger(instanceId) || instanceId <= 0) {
    notFound();
  }

  const instance = await orNotFound(getInstanceSummary(instanceId));
  if (!instance) {
    notFound();
  }
  const [readings, faults] = await Promise.all([
    listInstanceReadings(instanceId),
    listInstanceFaults(instanceId),
  ]);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">
          История экземпляра {instance.serialNumber ?? `№${instance.id}`}
        </h1>
        <p className="text-sm text-muted-foreground">
          {instance.modelName} · состояние: {formatInstanceStatus(instance.status)}
        </p>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Результаты контроля параметров</h2>
        <ReadingsTable readings={readings} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Неисправности</h2>
        <FaultsTable faults={faults} />
      </section>
    </div>
  );
}
