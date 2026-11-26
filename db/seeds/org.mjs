/**
 * Organization model seeding: role constraints and work-organization variants.
 *
 * Kept apart from the main seeder because it seeds the Phase 6 model rather than the
 * demonstration ТОР data, and because the assignment's task list names this module
 * explicitly (T078).
 *
 * Takes the client as a parameter instead of importing one, so the caller owns the
 * transaction and the module stays testable.
 */

/** Organization variants and a demonstration role constraint. */
export async function seedOrgModel(client) {
  for (const [code, name, roles] of [
    ["brigade", "Бригадная форма", ["methodologist", "planner", "engineer", "executor"]],
    ["service", "Сервисная форма", ["methodologist", "planner", "engineer"]],
  ]) {
    const variant = await client.query(
      `insert into org_variant (code, name) values ($1, $2)
       on conflict (code) do update set name = excluded.name
       returning id`,
      [code, name],
    );
    for (const roleCode of roles) {
      await client.query(
        `insert into org_variant_role (org_variant_id, role_id)
         select $1, r.id from role r where r.code = $2
         on conflict (org_variant_id, role_id) do nothing`,
        [variant.rows[0].id, roleCode],
      );
    }
  }

  // The executor must not also hold the administrator role: separation of duties.
  await client.query(
    `insert into role_constraint (role_id, scope_kind, scope_id, expression)
     select r.id, 'work_class', null, 'forbid_role:admin' from role r where r.code = 'executor'
     on conflict (role_id, scope_kind, scope_id, expression) do nothing`,
  );

  const variants = await client.query("select count(*)::int as n from org_variant");
  const constraints = await client.query("select count(*)::int as n from role_constraint");
  return { variants: variants.rows[0].n, constraints: constraints.rows[0].n };
}

