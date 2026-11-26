import Link from "next/link";

import { requirePageAuth } from "@/auth/require-role";
import { formatInstanceStatus } from "@/ui/format";
import { listInstances } from "@/domain/objects/service";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/ui/components/table";

/**
 * Dashboard: what the system currently holds, with a way into each instance's history.
 *
 * The counts come from the same services the other screens use, so this page cannot claim
 * data the rest of the application does not show.
 */

type Instances = Awaited<ReturnType<typeof listInstances>>;

function InstancesTable({ instances }: { instances: Instances }) {
  if (instances.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Экземпляры изделий не заведены. Запустите <code>pnpm db:seed</code>.
      </p>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Идентификация</TableHead>
          <TableHead>Модель</TableHead>
          <TableHead>Состояние</TableHead>
          <TableHead>История</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {instances.map((instance) => (
          <TableRow key={instance.id}>
            <TableCell>{instance.serial_number ?? instance.batch_ref ?? `№${instance.id}`}</TableCell>
            <TableCell className="text-muted-foreground">{instance.model_name}</TableCell>
            <TableCell className="text-muted-foreground">{formatInstanceStatus(instance.status)}</TableCell>
            <TableCell>
              <Link href={`/instances/${instance.id}/history`} className="underline">
                открыть
              </Link>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default async function DashboardPage() {
  await requirePageAuth();
  const instances = await listInstances();

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Управление ТОиР</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Классификаторы, нормативные данные, параметры и планы ведутся в соответствующих
          разделах. Ниже — экземпляры изделий, находящиеся в системе.
        </p>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Экземпляры изделий</h2>
        <InstancesTable instances={instances} />
      </section>
    </div>
  );
}
