import Link from "next/link";
import { requirePageAuth } from "@/auth/require-role";
import type { InstanceSummary } from "@/domain/objects/service";
import { listInstances } from "@/domain/objects/service";
import { generatePlanAction, recordExecutionAction } from "@/domain/planning/actions";
import {
  listOpenWorkOptions,
  listPlansByInstance,
  listPlanWorks,
} from "@/domain/planning/service";
import { Button } from "@/ui/components/button";
import { FormField } from "@/ui/components/form";
import { Input } from "@/ui/components/input";
import { Select } from "@/ui/components/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/ui/components/table";

/**
 * Maintenance plans (T053).
 *
 * Shows every instance with its plans and their frozen works, and lets a planner
 * generate and issue a new plan for a period. The issued plan is displayed exactly as
 * stored — the visible consequence of the freeze invariant.
 */

type Works = Awaited<ReturnType<typeof listPlanWorks>>;

const statusLabels: Record<string, string> = {
  planned: "запланирована",
  done: "выполнена",
  deferred: "отложена",
  cancelled: "отменена",
  emergency: "внеплановая",
};

const messages: Record<string, string> = {
  invalid: "Проверьте период: окончание не может быть раньше начала.",
  rejected: "Не удалось сформировать план для этого экземпляра.",
  created: "План сформирован и выпущен.",
};

function WorksTable({ works }: { works: Works }) {
  if (works.length === 0) {
    return <p className="text-sm text-muted-foreground">Состав работ не сформирован.</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>№</TableHead>
          <TableHead>Работа</TableHead>
          <TableHead>Срок</TableHead>
          <TableHead>Периодичность</TableHead>
          <TableHead>Состояние</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {works.map((work) => (
          <TableRow key={work.id}>
            <TableCell className="text-muted-foreground">{work.seq}</TableCell>
            <TableCell>
              {work.work_type_name}
              {work.created_outside_template ? (
                <span className="ml-2 text-xs text-destructive">вне шаблона</span>
              ) : null}
            </TableCell>
            <TableCell className="text-muted-foreground">{formatDay(work.due_date)}</TableCell>
            <TableCell className="text-muted-foreground">
              {work.due_interval_days ? `${work.due_interval_days} дн.` : "—"}
            </TableCell>
            <TableCell className="text-muted-foreground">
              {statusLabels[work.status] ?? work.status}
              {work.deviation_reason ? ` — ${work.deviation_reason}` : ""}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function GeneratePlanForm({ instances }: { instances: InstanceSummary[] }) {
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form action={generatePlanAction} className="flex max-w-2xl flex-col gap-4">
      <FormField htmlFor="instanceId" label="Экземпляр изделия" required>
        <Select id="instanceId" name="instanceId" required>
          {instances.map((instance) => (
            <option key={instance.id} value={instance.id}>
              {instance.model_name}, № {instance.serial_number ?? instance.batch_ref ?? instance.id}
            </option>
          ))}
        </Select>
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField htmlFor="periodStart" label="Начало периода" required>
          <Input id="periodStart" name="periodStart" type="date" defaultValue={today} required />
        </FormField>
        <FormField htmlFor="periodEnd" label="Окончание периода" required>
          <Input id="periodEnd" name="periodEnd" type="date" required />
        </FormField>
      </div>

      <Button type="submit">Сформировать и выпустить план</Button>
    </form>
  );
}

async function PlansForInstance({ instanceId }: { instanceId: number }) {
  const plans = await listPlansByInstance(instanceId);

  if (plans.length === 0) {
    return <p className="text-sm text-muted-foreground">Планы не сформированы.</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      {await Promise.all(
        plans.map(async (plan) => {
          const works = await listPlanWorks(plan.id);
          return (
            <div key={plan.id} className="flex flex-col gap-2">
              <h3 className="text-base font-medium">
                План на {formatDay(plan.period_start)} — {formatDay(plan.period_end)}
                <span className="ml-2 text-sm font-normal text-muted-foreground">{plan.state}</span>
                <Link href={`/plans/${plan.id}`} className="ml-3 text-sm font-normal underline">
                  план и факт
                </Link>
              </h3>
              <WorksTable works={works} />
            </div>
          );
        }),
      )}
    </div>
  );
}

async function InstanceSections({ instances }: { instances: InstanceSummary[] }) {
  if (instances.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Нет экземпляров изделий. Запустите <code>pnpm db:seed</code>.
      </p>
    );
  }

  const sections = await Promise.all(
    instances.map(async (instance) => (
      <section
        key={instance.id}
        aria-labelledby={`instance-${instance.id}`}
        className="flex flex-col gap-3"
      >
        <h2 id={`instance-${instance.id}`} className="text-lg font-medium">
          {instance.model_name}, № {instance.serial_number ?? instance.batch_ref ?? "—"}
          <span className="ml-2 text-sm font-normal text-muted-foreground">{instance.status}</span>
        </h2>
        <PlansForInstance instanceId={instance.id} />
      </section>
    )),
  );

  return <>{sections}</>;
}

function RecordExecutionForm({ works }: { works: { id: number; label: string }[] }) {
  const today = new Date().toISOString().slice(0, 16);

  return (
    <form action={recordExecutionAction} className="flex max-w-2xl flex-col gap-4">
      <FormField htmlFor="planWorkId" label="Работа плана" required>
        <Select id="planWorkId" name="planWorkId" required>
          {works.map((work) => (
            <option key={work.id} value={work.id}>
              {work.label}
            </option>
          ))}
        </Select>
      </FormField>

      <FormField htmlFor="executedAt" label="Фактический момент выполнения" required>
        <Input
          id="executedAt"
          name="executedAt"
          type="datetime-local"
          defaultValue={today}
          required
        />
      </FormField>

      <FormField htmlFor="note" label="Примечание">
        <Input id="note" name="note" maxLength={2000} />
      </FormField>

      <Button type="submit">Отметить выполнение</Button>
    </form>
  );
}

/** Notice banner text: a known code keeps its curated wording, anything else is shown. */
function buildNotice(
  params: { error?: string; created?: string; draft?: string },
  messages: Record<string, string>,
): string | null {
  const draftHint = params.draft ? ` Черновик плана №${params.draft} остался в системе.` : "";
  if (params.error) {
    return (messages[params.error] ?? params.error) + draftHint;
  }
  return params.created ? (messages.created ?? null) : null;
}
/** Render a date column as text; a Date object here would throw "Objects are not valid as a React child". */
function formatDay(value: Date | string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toISOString().slice(0, 10);
}
export default async function PlansPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; created?: string; draft?: string }>;
}) {
  const actor = await requirePageAuth();
  const params = await searchParams;
  const notice = buildNotice(params, messages);
  const canWrite = actor.roles.some((role) => role === "admin" || role === "planner");
  const instances = await listInstances();
  const openWorks = await listOpenWorkOptions();

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Планы ТОР</h1>
        <p className="text-sm text-muted-foreground">
          Выпущенный план зафиксирован: изменения нормативной базы на него не влияют.
        </p>
      </div>

      {notice ? (
        <p
          role={params.error ? "alert" : "status"}
          aria-live={params.error ? "assertive" : "polite"}
          className={params.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
        >
          {notice}
        </p>
      ) : null}

      {canWrite && instances.length > 0 ? (
        <section aria-labelledby="generate-plan" className="flex flex-col gap-4">
          <h2 id="generate-plan" className="text-lg font-medium">
            Сформировать план
          </h2>
          <GeneratePlanForm instances={instances} />
        </section>
      ) : null}

      {openWorks.length > 0 ? (
        <section aria-labelledby="record-execution" className="flex flex-col gap-4">
          <h2 id="record-execution" className="text-lg font-medium">
            Учёт выполнения работ
          </h2>
          <RecordExecutionForm works={openWorks} />
        </section>
      ) : null}

      <InstanceSections instances={instances} />
    </div>
  );
}
