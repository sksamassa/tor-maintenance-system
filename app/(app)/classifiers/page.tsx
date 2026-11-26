import { requirePageAuth } from "@/auth/require-role";
import type { ClassifierRow } from "@/db/repositories/classifier.repository";
import { createClassifierAction } from "@/domain/objects/actions";
import { listClassifierChildren } from "@/domain/objects/service";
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
 * Classifier of ТОР objects (T038).
 *
 * One flat table ordered by materialised path, indented by depth — the hierarchy is
 * visible without a client-side tree component, so the page stays a server component.
 */

const messages: Record<string, string> = {
  invalid: "Заполните все поля корректно.",
  rejected: "Размещение узла недопустимо или код уже занят.",
  created: "Узел добавлен.",
};

function depthOf(node: ClassifierRow): number {
  return node.path.split(".").length - 1;
}

function ClassifierTable({ nodes }: { nodes: ClassifierRow[] }) {
  if (nodes.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Классификатор пуст. Запустите <code>pnpm db:seed</code> или добавьте класс ниже.
      </p>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Наименование</TableHead>
          <TableHead>Код</TableHead>
          <TableHead>Уровень</TableHead>
          <TableHead>Состояние</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {nodes.map((node) => (
          <TableRow key={node.id}>
            <TableCell>
              <span style={{ paddingLeft: `${depthOf(node) * 1.25}rem` }}>{node.name}</span>
            </TableCell>
            <TableCell className="text-muted-foreground">{node.code}</TableCell>
            <TableCell className="text-muted-foreground">{node.kind}</TableCell>
            <TableCell className="text-muted-foreground">
              {node.is_active ? "действует" : "деактивирован"}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function AddNodeForm({ nodes }: { nodes: ClassifierRow[] }) {
  return (
    <form action={createClassifierAction} className="flex flex-col gap-4">
      <FormField htmlFor="parentId" label="Родительский узел">
        <Select id="parentId" name="parentId" defaultValue="">
          <option value="">— корневой класс —</option>
          {nodes.map((node) => (
            <option key={node.id} value={node.id}>
              {node.name}
            </option>
          ))}
        </Select>
      </FormField>

      <FormField htmlFor="kind" label="Уровень" required>
        <Select id="kind" name="kind" defaultValue="group">
          <option value="class">Класс (только корень)</option>
          <option value="group">Группа</option>
          <option value="model">Модель изделия</option>
          <option value="article">Артикул</option>
        </Select>
      </FormField>

      <FormField htmlFor="code" label="Код" required>
        <Input id="code" name="code" required maxLength={40} />
      </FormField>

      <FormField htmlFor="name" label="Наименование" required>
        <Input id="name" name="name" required maxLength={200} />
      </FormField>

      <Button type="submit">Добавить узел</Button>
    </form>
  );
}

export default async function ClassifiersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; created?: string }>;
}) {
  const actor = await requirePageAuth();
  const params = await searchParams;
  const notice = params.error ? (messages[params.error] ?? params.error) : params.created ? messages.created : null;
  const canWrite = actor.roles.some((role) => role === "admin" || role === "methodologist");
  const nodes = await listClassifierChildren(undefined);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Классификаторы объектов ТОР</h1>
        <p className="text-sm text-muted-foreground">
          Единый открытый классификатор: класс → группа → модель изделия → артикул.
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

      <section aria-labelledby="classifier-tree" className="flex flex-col gap-3">
        <h2 id="classifier-tree" className="text-lg font-medium">
          Состав классификатора
        </h2>
        <ClassifierTable nodes={nodes} />
      </section>

      {canWrite ? (
        <section aria-labelledby="add-node" className="flex max-w-xl flex-col gap-4">
          <h2 id="add-node" className="text-lg font-medium">
            Добавить узел
          </h2>
          <AddNodeForm nodes={nodes} />
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">
          Добавление узлов доступно методисту и администратору.
        </p>
      )}
    </div>
  );
}
