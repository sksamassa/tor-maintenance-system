import { requireAuth } from "@/auth/require-role";
import { listRolesWithHolders } from "@/domain/org/service";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/ui/components/table";

/**
 * Organization model — roles and their holders.
 *
 * Read-only. Phase 6 (T072 onwards) adds constraint editing and assignment management;
 * until then roles come from the seed and the session resolves them from these rows.
 */
function RolesTable({ roles }: { roles: Awaited<ReturnType<typeof listRolesWithHolders>> }) {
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

export default async function RolesPage() {
  const actor = await requireAuth();
  const roles = await listRolesWithHolders();
  const canWrite = actor.roles.some((role) => role === "admin" || role === "methodologist");

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Организация ТОР</h1>
        <p className="text-sm text-muted-foreground">
          Роли определяют, какие действия доступны пользователю. Права проверяются на
          сервере при каждом запросе.
        </p>
      </div>

      {roles.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Роли не заданы. Запустите <code>pnpm db:seed</code>.
        </p>
      ) : (
        <RolesTable roles={roles} />
      )}

      {canWrite ? (
        <p className="text-sm text-muted-foreground">
          Назначение ролей и ограничения на роли появятся на следующем этапе (модель
          организации ТОР).
        </p>
      ) : null}
    </div>
  );
}
