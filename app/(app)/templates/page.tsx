import { requirePageAuth } from "@/auth/require-role";
import { listEquipmentModels } from "@/domain/objects/service";
import { appendWorkAction, addResourceAction } from "@/domain/normative/actions";
import {
  listResourceTypes,
  listTemplateResources,
  listTemplatesByModel,
  listTemplateWorkOptions,
  listTemplateWorks,
  listWorkTypes,
} from "@/domain/normative/service";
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

const messages: Record<string, string> = {
  invalid: "Проверьте поля: периодичность и трудоёмкость должны быть положительными.",
  rejected: "Шаблон выведен из действия или вид работ не найден.",
  created: "Работа добавлена в шаблон.",
};

interface TemplateOption {
  id: number;
  label: string;
}

/** Flatten every model's templates into options for the authoring form. */
async function collectTemplateOptions(
  models: Awaited<ReturnType<typeof listEquipmentModels>>,
): Promise<TemplateOption[]> {
  const perModel = await Promise.all(
    models.map(async (model) => ({
      model,
      templates: await listTemplatesByModel(model.id),
    })),
  );

  return perModel.flatMap((entry) =>
    entry.templates.map((template) => ({
      id: template.id,
      label: `${entry.model.name} — ${template.name}`,
    })),
  );
}

function AppendWorkForm({
  templates,
  workTypes,
}: {
  templates: TemplateOption[];
  workTypes: { id: number; name: string }[];
}) {
  if (templates.length === 0 || workTypes.length === 0) {
    return <p className="text-sm text-muted-foreground">Нет шаблонов или видов работ.</p>;
  }

  return (
    <form action={appendWorkAction} className="flex max-w-2xl flex-col gap-4">
      <FormField htmlFor="templateId" label="Шаблон" required>
        <Select id="templateId" name="templateId" required>
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.label}
            </option>
          ))}
        </Select>
      </FormField>

      <FormField htmlFor="workTypeId" label="Вид работ" required>
        <Select id="workTypeId" name="workTypeId" required>
          {workTypes.map((workType) => (
            <option key={workType.id} value={workType.id}>
              {workType.name}
            </option>
          ))}
        </Select>
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField htmlFor="intervalDays" label="Периодичность, дней" hint="Оставьте пустым, если не задана">
          <Input id="intervalDays" name="intervalDays" type="number" min={1} />
        </FormField>
        <FormField htmlFor="durationHours" label="Трудоёмкость, ч" hint="Оставьте пустым, если не задана">
          <Input id="durationHours" name="durationHours" type="number" min={0.1} step="0.1" />
        </FormField>
      </div>

      <FormField htmlFor="note" label="Примечание">
        <Input id="note" name="note" maxLength={2000} />
      </FormField>

      <Button type="submit">Добавить работу в конец шаблона</Button>
    </form>
  );
}

async function ModelSections({
  models,
}: {
  models: Awaited<ReturnType<typeof listEquipmentModels>>;
}) {
  if (models.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Нет моделей изделий. Добавьте модель в классификаторе или запустите{" "}
        <code>pnpm db:seed</code>.
      </p>
    );
  }

  const sections = await Promise.all(
    models.map(async (model) => (
      <section key={model.id} aria-labelledby={`model-${model.id}`} className="flex flex-col gap-3">
        <h2 id={`model-${model.id}`} className="text-lg font-medium">
          {model.name}
          <span className="ml-2 text-sm font-normal text-muted-foreground">{model.code}</span>
        </h2>
        <TemplatesForModel classifierId={model.id} />
      </section>
    )),
  );

  return <>{sections}</>;
}

function ResourceForm({
  works,
  resources,
}: {
  works: { id: number; label: string }[];
  resources: { id: number; name: string; unit: string }[];
}) {
  if (works.length === 0 || resources.length === 0) {
    return <p className="text-sm text-muted-foreground">Сначала добавьте работы и виды ресурсов.</p>;
  }

  return (
    <form action={addResourceAction} className="flex max-w-2xl flex-col gap-4">
      <FormField htmlFor="templateWorkId" label="Работа шаблона" required>
        <Select id="templateWorkId" name="templateWorkId" required>
          {works.map((work) => (
            <option key={work.id} value={work.id}>
              {work.label}
            </option>
          ))}
        </Select>
      </FormField>

      <FormField htmlFor="resourceTypeId" label="Ресурс" required>
        <Select id="resourceTypeId" name="resourceTypeId" required>
          {resources.map((resource) => (
            <option key={resource.id} value={resource.id}>
              {resource.name} ({resource.unit})
            </option>
          ))}
        </Select>
      </FormField>

      <FormField htmlFor="quantity" label="Количество" required>
        <Input id="quantity" name="quantity" type="number" min={0.001} step="0.001" required />
      </FormField>

      <Button type="submit">Указать требуемый ресурс</Button>
    </form>
  );
}

/** Load the pickers the authoring forms need, or empty lists for read-only users. */
async function loadAuthoringData(
  canWrite: boolean,
  models: Awaited<ReturnType<typeof listEquipmentModels>>,
) {
  if (!canWrite) {
    return { templates: [], workTypes: [], workOptions: [], resourceTypes: [] };
  }

  return {
    templates: await collectTemplateOptions(models),
    workTypes: await listWorkTypes(),
    workOptions: await listTemplateWorkOptions(),
    resourceTypes: await listResourceTypes(),
  };
}

export default async function TemplatesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; created?: string }>;
}) {
  const actor = await requirePageAuth();
  const params = await searchParams;
  const notice = params.error ? (messages[params.error] ?? params.error) : params.created ? messages.created : null;
  const canWrite = actor.roles.some((role) => role === "admin" || role === "methodologist");

  const models = await listEquipmentModels();
  const { templates, workTypes, workOptions, resourceTypes } = await loadAuthoringData(
    canWrite,
    models,
  );

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Шаблоны ТОР</h1>
        <p className="text-sm text-muted-foreground">
          Маршрутная технология: упорядоченная последовательность работ с требуемыми ресурсами.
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

      {canWrite ? (
        <section aria-labelledby="append-work" className="flex flex-col gap-4">
          <h2 id="append-work" className="text-lg font-medium">
            Добавить работу
          </h2>
          <AppendWorkForm templates={templates} workTypes={workTypes} />
        </section>
      ) : null}

      {canWrite ? (
        <section aria-labelledby="add-resource" className="flex flex-col gap-4">
          <h2 id="add-resource" className="text-lg font-medium">
            Указать требуемый ресурс
          </h2>
          <ResourceForm works={workOptions} resources={resourceTypes} />
        </section>
      ) : null}

      <ModelSections models={models} />
    </div>
  );
}
