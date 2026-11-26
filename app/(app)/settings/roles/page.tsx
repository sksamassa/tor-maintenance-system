import { requirePageAuth } from "@/auth/require-role";
import { formatConstraintExpression, formatScope } from "@/ui/format";
import {
  assignRoleAction,
  createConstraintAction,
  deleteConstraintAction,
} from "@/domain/org/actions";
import {
  listActiveUsers,
  listConstraints,
  listOrgVariants,
  listRolesWithHolders,
} from "@/domain/org/service";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/ui/components/table";

/**
 * Organization model — roles, holders, constraints and assignment.
 *
 * Enforcement lives in the database; this screen only lets an administrator declare the
 * rules and make assignments, and shows the validator's message when it refuses.
 */

type Roles = Awaited<ReturnType<typeof listRolesWithHolders>>;
type Constraints = Awaited<ReturnType<typeof listConstraints>>;
type Users = Awaited<ReturnType<typeof listActiveUsers>>;
type Variants = Awaited<ReturnType<typeof listOrgVariants>>;

function Banner({ params }: { params: Record<string, string | undefined> }) {
  if (params.error) {
    return (
      <p role="alert" aria-live="assertive" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
        {params.error}
      </p>
    );
  }
  if (params.constraint || params.removed || params.assigned) {
    return (
      <p role="status" aria-live="polite" className="rounded-md border border-border bg-muted px-4 py-3 text-sm">
        Изменения сохранены.
      </p>
    );
  }
  return null;
}

function RolesTable({ roles }: { roles: Roles }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Роль</TableHead>
          <TableHead>Код</TableHead>
          <TableHead>Исполнители</TableHead>
          <TableHead>Состояние</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {roles.map((role) => (
          <TableRow key={role.id}>
            <TableCell>{role.name}</TableCell>
            <TableCell className="text-muted-foreground">{role.code}</TableCell>
            <TableCell className="text-muted-foreground">
              {role.holders.length === 0 ? "—" : role.holders.join(", ")}
            </TableCell>
            <TableCell className="text-muted-foreground">
              {role.isActive ? "действует" : "деактивирована"}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function ConstraintsTable({ items, canDelete }: { items: Constraints; canDelete: boolean }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">Ограничения не заданы.</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Роль</TableHead>
          <TableHead>Область</TableHead>
          <TableHead>Ограничение</TableHead>
          {canDelete ? <TableHead>Действие</TableHead> : null}
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => (
          <TableRow key={item.id}>
            <TableCell>{item.role_name}</TableCell>
            <TableCell className="text-muted-foreground">
              {formatScope(item.scope_kind, item.scope_id)}
            </TableCell>
            <TableCell className="text-xs">{formatConstraintExpression(item.expression)}</TableCell>
            {canDelete ? (
              <TableCell>
                <form action={deleteConstraintAction}>
                  <input type="hidden" name="constraintId" value={item.id} />
                  <button type="submit" className="text-sm text-destructive underline">
                    удалить
                  </button>
                </form>
              </TableCell>
            ) : null}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function AddConstraintForm({ roles }: { roles: Roles }) {
  return (
    <form action={createConstraintAction} className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Роль
        <select name="roleId" required className="rounded-md border border-border px-3 py-2">
          {roles.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Ограничение
        <input
          name="expression"
          required
          placeholder="max_assignments:1"
          className="w-64 rounded-md border border-border px-3 py-2 font-mono text-sm"
        />
      </label>
      <button type="submit" className="rounded-md border border-border px-4 py-2 text-sm">
        добавить ограничение
      </button>
    </form>
  );
}

function AssignRoleForm({ roles, users }: { roles: Roles; users: Users }) {
  return (
    <form action={assignRoleAction} className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Исполнитель
        <select name="userId" required className="rounded-md border border-border px-3 py-2">
          {users.map((user) => (
            <option key={user.id} value={user.id}>
              {user.displayName}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Роль
        <select name="roleId" required className="rounded-md border border-border px-3 py-2">
          {roles.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="rounded-md border border-border px-4 py-2 text-sm">
        назначить роль
      </button>
    </form>
  );
}

function ConstraintsSection({
  items,
  roles,
  canConfigure,
  canAssign,
}: {
  items: Constraints;
  roles: Roles;
  canConfigure: boolean;
  canAssign: boolean;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Ограничения на назначение</h2>
      <p className="text-sm text-muted-foreground">
        Поддерживаются три формы: <code>max_assignments:&lt;n&gt;</code>,{" "}
        <code>requires_role:&lt;код&gt;</code>, <code>forbid_role:&lt;код&gt;</code>.
        Нарушающее назначение отклоняется базой данных.
      </p>
      <ConstraintsTable items={items} canDelete={canAssign} />
      {canConfigure ? <AddConstraintForm roles={roles} /> : null}
    </section>
  );
}

function VariantsSection({ variants }: { variants: Variants }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Варианты организации работ</h2>
      <p className="text-sm text-muted-foreground">
        Вариант задаёт набор ролей, применяемый при внедрении: одна и та же система
        настраивается под принятую в организации форму работ.
      </p>
      <VariantsTable variants={variants} />
    </section>
  );
}

function VariantsTable({ variants }: { variants: Variants }) {
  if (variants.length === 0) {
    return <p className="text-sm text-muted-foreground">Варианты не заданы.</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Вариант</TableHead>
          <TableHead>Код</TableHead>
          <TableHead>Состав ролей</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {variants.map((variant) => (
          <TableRow key={variant.id}>
            <TableCell>{variant.name}</TableCell>
            <TableCell className="text-muted-foreground">{variant.code}</TableCell>
            <TableCell className="text-muted-foreground">
              {variant.roles.length === 0 ? "—" : variant.roles.join(", ")}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default async function RolesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await requirePageAuth();
  const params = await searchParams;
  const [roles, constraints, users, variants] = await Promise.all([
    listRolesWithHolders(),
    listConstraints(),
    listActiveUsers(),
    listOrgVariants(),
  ]);

  const canConfigure = actor.roles.some((role) => role === "admin" || role === "methodologist");
  const canAssign = actor.roles.some((role) => role === "admin");

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Организация ТОР</h1>
        <p className="text-sm text-muted-foreground">
          Роли и ограничения определяют, какие действия доступны пользователю. Проверка
          выполняется на сервере при каждом запросе.
        </p>
      </div>

      <Banner params={params} />

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Роли</h2>
        <RolesTable roles={roles} />
      </section>

      <ConstraintsSection
        items={constraints}
        roles={roles}
        canConfigure={canConfigure}
        canAssign={canAssign}
      />

      {canAssign ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Назначить роль</h2>
          <AssignRoleForm roles={roles} users={users} />
        </section>
      ) : null}

      <VariantsSection variants={variants} />
    </div>
  );
}
