import Link from "next/link";
import { notFound } from "next/navigation";

import { requirePageAuth } from "@/auth/require-role";
import { formatPlanState, formatWorkStatus } from "@/ui/format";
import { orNotFound } from "@/shared/errors";
import { getPlanDetail } from "@/domain/planning/service";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/ui/components/table";

/**
 * Plan detail (US2): planned versus actual for one maintenance plan.
 *
 * The plan's composition was frozen at issue, so this page is a record rather than an
 * editor — it shows what was planned, when it was due, and what was actually recorded.
 * Works with no execution are shown as not performed instead of being omitted, because the
 * gap between plan and fact is the interesting part.
 */

type Detail = Awaited<ReturnType<typeof getPlanDetail>>;
type Work = Detail["works"][number];
type Execution = Detail["executions"][number];

function formatDate(value: string | Date | null): string {
  if (!value) return "—";
  return new Date(value).toISOString().slice(0, 10);
}

function WorksTable({ works, executions }: { works: Work[]; executions: Execution[] }) {
  if (works.length === 0) {
    return <p className="text-sm text-muted-foreground">В плане нет работ.</p>;
  }

  const byWork = new Map(executions.map((execution) => [execution.plan_work_id, execution]));

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>№</TableHead>
          <TableHead>Работа</TableHead>
          <TableHead>Срок</TableHead>
          <TableHead>Состояние</TableHead>
          <TableHead>Факт</TableHead>
          <TableHead>Исполнитель</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {works.map((work) => {
          const execution = byWork.get(work.id);
          return (
            <TableRow key={work.id}>
              <TableCell className="text-muted-foreground">{work.seq}</TableCell>
              <TableCell>
                {work.work_type_name}
                {work.created_outside_template ? (
                  <span className="ml-2 text-xs text-muted-foreground">вне шаблона</span>
                ) : null}
              </TableCell>
              <TableCell className="text-muted-foreground">{formatDate(work.due_date)}</TableCell>
              <TableCell>{formatWorkStatus(work.status)}</TableCell>
              <TableCell className={execution ? "" : "text-muted-foreground"}>
                {execution ? formatDate(execution.executed_at) : "не выполнена"}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {execution ? execution.performed_by : "—"}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

export default async function PlanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePageAuth();

  const { id } = await params;
  const planId = Number(id);
  if (!Number.isInteger(planId) || planId <= 0) {
    notFound();
  }

  const detail = await orNotFound(getPlanDetail(planId));
  if (!detail) {
    notFound();
  }
  const { plan, works, executions } = detail;
  const done = works.filter((work) => work.status === "done").length;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">План ТОР №{plan.id}</h1>
        <p className="text-sm text-muted-foreground">
          Период {formatDate(plan.period_start)} — {formatDate(plan.period_end)} · состояние:{" "}
          {formatPlanState(plan.state)} · работ: {works.length}, выполнено: {done}
        </p>
        <p className="text-sm">
          <Link href="/plans" className="underline">
            ко всем планам
          </Link>
        </p>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">План и факт</h2>
        <WorksTable works={works} executions={executions} />
      </section>
    </div>
  );
}
