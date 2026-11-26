import { requireAuth } from "@/auth/require-role";
import { listEquipmentModels } from "@/domain/objects/service";
import {
  listTemplateResources,
  listTemplatesByModel,
  listTemplateWorks,
} from "@/domain/normative/service";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/ui/components/table";

/**
 * Maintenance templates (T039).
 *
 * Read-only for now: shows each model's templates with their ordered works and the
 * resources those works require. The authoring form (add work / add resource) is the
 * remaining half of this task.
 */

type Works = Awaited<ReturnType<typeof listTemplateWorks>>;
type Resources = Awaited<ReturnType<typeof listTemplateResources>>;

function WorksTable({ works, resources }: { works: Works; resources: Resources }) {
  if (works.length === 0) {
    return <p className="text-sm text-muted-foreground">В шаблоне нет работ.</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>№</TableHead>
          <TableHead>Работа</TableHead>
          <TableHead>Периодичность</TableHead>
          <TableHead>Трудоёмкость</TableHead>
          <TableHead>Ресурсы</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {works.map((work) => {
          const mine = resources.filter((item) => item.template_work_id === work.id);
          return (
            <TableRow key={work.id}>
              <TableCell className="text-muted-foreground">{work.seq}</TableCell>
              <TableCell>{work.work_type_name}</TableCell>
              <TableCell className="text-muted-foreground">
                {work.interval_days ? `${work.interval_days} дн.` : "—"}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {work.duration_hours ? `${work.duration_hours} ч` : "—"}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {mine.length === 0
                  ? "—"
                  : mine.map((item) => `${item.resource_name} ${item.quantity}${item.unit}`).join(", ")}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

async function TemplatesForModel({ classifierId }: { classifierId: number }) {
  const templates = await listTemplatesByModel(classifierId);

  if (templates.length === 0) {
    return <p className="text-sm text-muted-foreground">Шаблоны не заданы.</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      {await Promise.all(
        templates.map(async (template) => {
          const [works, resources] = await Promise.all([
            listTemplateWorks(template.id),
            listTemplateResources(template.id),
          ]);
          return (
            <div key={template.id} className="flex flex-col gap-2">
              <h3 className="text-base font-medium">
                {template.name}
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  {template.target_kind === "component"
                    ? `составная часть: ${template.component_ref ?? "—"}`
                    : "модель изделия"}
                  {" · "}
                  {template.status}
                </span>
              </h3>
              <WorksTable works={works} resources={resources} />
            </div>
          );
        }),
      )}
    </div>
  );
}

export default async function TemplatesPage() {
  await requireAuth();
  const models = await listEquipmentModels();

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Шаблоны ТОР</h1>
        <p className="text-sm text-muted-foreground">
          Маршрутная технология: упорядоченная последовательность работ с требуемыми ресурсами.
        </p>
      </div>

      {models.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Нет моделей изделий. Добавьте модель в классификаторе или запустите{" "}
          <code>pnpm db:seed</code>.
        </p>
      ) : (
        await Promise.all(
          models.map(async (model) => (
            <section key={model.id} aria-labelledby={`model-${model.id}`} className="flex flex-col gap-3">
              <h2 id={`model-${model.id}`} className="text-lg font-medium">
                {model.name}
                <span className="ml-2 text-sm font-normal text-muted-foreground">{model.code}</span>
              </h2>
              <TemplatesForModel classifierId={model.id} />
            </section>
          )),
        )
      )}
    </div>
  );
}
