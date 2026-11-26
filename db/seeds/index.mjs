#!/usr/bin/env node
/**
 * Demonstration data for the ТОиР normative base (task T040).
 *
 * Produces the worked examples the report describes (DR-008):
 *   - one equipment model with a five-work maintenance template,
 *   - a second template for one of its components,
 *   - the work classifier and the resource types those templates use.
 *
 * Written as plain ESM so it runs with `node` alone — no transpiler, no build step.
 * Idempotent: re-running it does not duplicate rows.
 *
 * Audit note: every normative write must be attributed, so the script opens a
 * transaction and sets app.current_user_id to the seeded methodologist — the same
 * contract the application uses via withActor().
 */
import { hash } from "@node-rs/argon2";
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });

const SEED_PASSWORD = process.env.SEED_PASSWORD ?? "tor-demo-password";

/**
 * Demo accounts, one per application role.
 *
 * These are the accounts the quickstart and the validation scenarios refer to, so the
 * seeder must create exactly these addresses — otherwise the documented login table is
 * fiction, which is what happened in the first version of this file.
 */
const DEMO_USERS = [
  { email: "methodologist@tor.example", displayName: "Методист ТОиР", role: "methodologist" },
  { email: "planner@tor.example", displayName: "Планировщик ТОиР", role: "planner" },
  { email: "engineer@tor.example", displayName: "Инженер ТОиР", role: "engineer" },
  { email: "admin@tor.example", displayName: "Администратор ТОиР", role: "admin" },
  { email: "executor@tor.example", displayName: "Исполнитель ТОиР", role: "executor" },
];

/**
 * Create the demo user if absent, otherwise resynchronise it.
 *
 * Existing demo accounts get their password hash and display name refreshed, so the
 * documented credential always works. Without this, changing the seed password left
 * earlier accounts on the old hash — which is exactly the confusion this caused.
 */
async function upsertUser(email, displayName) {
  const passwordHash = await hash(SEED_PASSWORD);

  const existing = await client.query("select id from app_user where email = $1", [email]);
  if (existing.rows[0]) {
    await client.query(
      "update app_user set password_hash = $2, display_name = $3, is_active = true where id = $1",
      [existing.rows[0].id, passwordHash, displayName],
    );
    return existing.rows[0].id;
  }

  const created = await client.query(
    "insert into app_user (email, password_hash, display_name) values ($1, $2, $3) returning id",
    [email, passwordHash, displayName],
  );
  return created.rows[0].id;
}

/** Create the role if absent; returns its id. */
async function upsertRole(code, name) {
  const existing = await client.query("select id from role where code = $1", [code]);
  if (existing.rows[0]) {
    return existing.rows[0].id;
  }

  const created = await client.query(
    "insert into role (code, name) values ($1, $2) returning id",
    [code, name],
  );
  return created.rows[0].id;
}

/**
 * Grant a role to a user once.
 *
 * The unique constraint includes a nullable scope column, and NULLs never match in a
 * PostgreSQL unique index, so `on conflict do nothing` would not prevent duplicates —
 * an explicit existence check does.
 */
async function assignRole(roleId, userId) {
  const existing = await client.query(
    "select 1 from role_assignment where role_id = $1 and user_id = $2 and scope_id is null",
    [roleId, userId],
  );
  if (existing.rows[0]) {
    return;
  }

  await client.query("insert into role_assignment (role_id, user_id) values ($1, $2)", [
    roleId,
    userId,
  ]);
}

async function upsertClassifier(parentId, code, name, kind) {
  const existing = await client.query(
    "select id from tor_classifier where code = $1 and parent_id is not distinct from $2",
    [code, parentId],
  );
  if (existing.rows[0]) {
    return existing.rows[0].id;
  }

  const created = await client.query(
    "insert into tor_classifier (parent_id, code, name, kind) values ($1, $2, $3, $4) returning id",
    [parentId, code, name, kind],
  );
  return created.rows[0].id;
}

async function upsertWorkType(code, name) {
  const existing = await client.query("select id from work_type where code = $1", [code]);
  if (existing.rows[0]) {
    return existing.rows[0].id;
  }

  const created = await client.query(
    "insert into work_type (code, name) values ($1, $2) returning id",
    [code, name],
  );
  return created.rows[0].id;
}

async function upsertResourceType(code, name, unit) {
  const existing = await client.query("select id from resource_type where code = $1", [code]);
  if (existing.rows[0]) {
    return existing.rows[0].id;
  }

  const created = await client.query(
    "insert into resource_type (code, name, unit) values ($1, $2, $3) returning id",
    [code, name, unit],
  );
  return created.rows[0].id;
}

async function upsertTemplate(classifierId, componentRef, name) {
  const existing = await client.query(
    `select id from maintenance_template
      where classifier_id = $1 and component_ref is not distinct from $2 and version = 1`,
    [classifierId, componentRef],
  );
  if (existing.rows[0]) {
    return existing.rows[0].id;
  }

  const created = await client.query(
    `insert into maintenance_template
       (target_kind, classifier_id, component_ref, name, status, valid_from)
     values ($1, $2, $3, $4, 'active', '2026-01-01')
     returning id`,
    [componentRef === null ? "model" : "component", classifierId, componentRef, name],
  );
  return created.rows[0].id;
}

/** Insert the ordered works of a template, skipping any template that already has them. */
async function seedWorks(templateId, works) {
  const existing = await client.query("select count(*)::int as n from template_work where template_id = $1", [
    templateId,
  ]);
  if (existing.rows[0].n > 0) {
    return existing.rows[0].n;
  }

  let seq = 0;
  for (const work of works) {
    seq += 1;
    await client.query(
      `insert into template_work (template_id, work_type_id, seq, interval_days, duration_hours, note)
       values ($1, $2, $3, $4, $5, $6)`,
      [templateId, work.workTypeId, seq, work.intervalDays ?? null, work.durationHours ?? null, work.note ?? null],
    );
  }
  return seq;
}

/** Attach a resource to the n-th work of a template, if not already attached. */
async function seedResource(templateId, seq, resourceTypeId, quantity) {
  const work = await client.query(
    "select id from template_work where template_id = $1 and seq = $2",
    [templateId, seq],
  );
  if (!work.rows[0]) {
    return;
  }

  await client.query(
    `insert into template_work_resource (template_work_id, resource_type_id, quantity)
     values ($1, $2, $3)
     on conflict (template_work_id, resource_type_id) do nothing`,
    [work.rows[0].id, resourceTypeId, quantity],
  );
}

/** Grant each demo account its role. */
async function seedRoles(userIds) {
  const roleNames = {
    methodologist: "Методист",
    planner: "Планировщик",
    engineer: "Инженер",
    admin: "Администратор",
    executor: "Исполнитель",
  };

  for (const demo of DEMO_USERS) {
    const roleId = await upsertRole(demo.role, roleNames[demo.role] ?? demo.role);
    await assignRole(roleId, userIds.get(demo.email));
  }
}

/** Create (or resynchronise) every documented demo account. */
async function seedUsers() {
  const userIds = new Map();
  for (const demo of DEMO_USERS) {
    userIds.set(demo.email, await upsertUser(demo.email, demo.displayName));
  }
  return userIds;
}

/** Create the demonstration instance once; returns its id. */
async function upsertInstance(classifierId, serialNumber) {
  const existing = await client.query(
    "select id from equipment_instance where classifier_id = $1 and serial_number = $2",
    [classifierId, serialNumber],
  );
  if (existing.rows[0]) {
    return existing.rows[0].id;
  }

  const created = await client.query(
    `insert into equipment_instance (classifier_id, identification_type, serial_number)
     values ($1, 'identified', $2) returning id`,
    [classifierId, serialNumber],
  );
  return created.rows[0].id;
}

/**
 * Create and issue the demonstration plan, then record one execution.
 *
 * Idempotent: an existing plan for the instance and period is left alone, and the
 * execution is only recorded once.
 */
async function seedPlanning(instanceId) {
  const periodStart = "2027-01-01";
  const periodEnd = "2027-03-31";

  const existing = await client.query(
    "select id, state from maintenance_plan where instance_id = $1 and period_start = $2",
    [instanceId, periodStart],
  );

  let planId = existing.rows[0]?.id;

  if (!planId) {
    const created = await client.query(
      `insert into maintenance_plan (instance_id, period_start, period_end)
       values ($1, $2, $3) returning id`,
      [instanceId, periodStart, periodEnd],
    );
    planId = created.rows[0].id;
    await client.query("select issue_plan($1)", [planId]);
  }

  const works = await client.query(
    "select id, status from plan_work where plan_id = $1 order by seq",
    [planId],
  );

  if (!works.rows[0]) {
    return { planId, works: 0, executed: 0 };
  }

  // Record the first planned work as done, with the oil that the template requires.
  const firstWork = works.rows[0];
  if (firstWork.status === "planned") {
    const execution = await client.query(
      `insert into work_execution (plan_work_id, executed_at, performed_by, note)
       values ($1, '2027-03-05T10:00:00+03', (select id from app_user where email = 'executor@tor.example'), 'Выполнено по графику')
       returning id`,
      [firstWork.id],
    );

    await client.query(
      `insert into resource_consumption (work_execution_id, resource_type_id, quantity)
       select $1, rt.id, 0.15 from resource_type rt where rt.code = 'RT-RAGS'
       on conflict do nothing`,
      [execution.rows[0].id],
    );

    await client.query("update plan_work set status = 'done' where id = $1", [firstWork.id]);
  }

  return { planId, works: works.rows.length, executed: firstWork.status === "planned" ? 1 : 0 };
}

function logSummary(context) {
  console.log("Seed complete:");
  console.log(`  demo accounts   ${DEMO_USERS.map((u) => u.email).join(", ")}`);
  console.log(`  password        ${process.env.SEED_PASSWORD ? "(from SEED_PASSWORD)" : SEED_PASSWORD}`);
  console.log(`  classifier      EQ → EQ-COMP → KV-50 (ids ${context.equipment}/${context.compressors}/${context.kv50})`);
  console.log(`  model template  id=${context.modelTemplate}, works=${context.modelWorks}`);
  console.log(`  component tmpl  id=${context.componentTemplate}, works=${context.componentWorks}`);
  console.log(`  instance        id=${context.instanceId} (НЦ-100, зав. № 0007)`);
  console.log(`  plan            id=${context.planning.planId}, works=${context.planning.works}, executed=${context.planning.executed}`);
  console.log(`  parameters      readings=${context.parameters.readings}`);
}

/** Declare the range and enumeration constraints once. */
async function seedConstraints(pressureId, sealId) {
  await client.query(
    `insert into parameter_constraint (parameter_def_id, kind, min_value, max_value)
     select $1, 'range', 0.2, 0.8
     where not exists (select 1 from parameter_constraint where parameter_def_id = $1 and kind = 'range')`,
    [pressureId],
  );

  await client.query(
    `insert into parameter_constraint (parameter_def_id, kind, enum_values)
     select $1, 'enum_set', array['норма','износ','течь']
     where not exists (select 1 from parameter_constraint where parameter_def_id = $1 and kind = 'enum_set')`,
    [sealId],
  );
}
/** Create the demonstration parameters with their constraints, plus sample readings. */
async function seedParameters(classifierId, instanceId) {
  const upsertDef = async (code, name, unit, valueType) => {
    const existing = await client.query(
      "select id from parameter_def where classifier_id = $1 and code = $2",
      [classifierId, code],
    );
    if (existing.rows[0]) {
      return existing.rows[0].id;
    }
    const created = await client.query(
      `insert into parameter_def (classifier_id, code, name, unit, value_type)
       values ($1, $2, $3, $4, $5) returning id`,
      [classifierId, code, name, unit, valueType],
    );
    return created.rows[0].id;
  };

  const pressureId = await upsertDef("P-OUT", "Давление на выходе", "МПа", "numeric");
  const sealId = await upsertDef("SEAL", "Состояние торцевого уплотнения", null, "enum");

  await seedConstraints(pressureId, sealId);

  const existing = await client.query(
    "select count(*)::int as n from parameter_reading where instance_id = $1",
    [instanceId],
  );
  if (existing.rows[0].n === 0) {
    for (const [value, when] of [
      [0.6, "2027-02-01T09:00:00+03"],
      [1.2, "2027-02-15T09:00:00+03"],
    ]) {
      await client.query(
        `insert into parameter_reading (instance_id, parameter_def_id, value_num, measured_at, source)
         values ($1, $2, $3, $4, 'manual')`,
        [instanceId, pressureId, value, when],
      );
    }
    await client.query(
      `insert into parameter_reading (instance_id, parameter_def_id, value_text, measured_at, source)
       values ($1, $2, 'износ', '2027-02-15T09:05:00+03', 'manual')`,
      [instanceId, sealId],
    );
  }

  const total = await client.query(
    "select count(*)::int as n from parameter_reading where instance_id = $1",
    [instanceId],
  );
  return { pressureId, sealId, readings: total.rows[0].n };
}
/** Record the fault types and one observed fault for the demonstration instance. */
async function seedFaults(instanceId) {
  for (const [code, name] of [
    ["LEAK", "Течь уплотнения"],
    ["VIBR", "Повышенная вибрация"],
  ]) {
    await client.query(
      `insert into fault_type (code, name) values ($1, $2)
       on conflict (code) do nothing`,
      [code, name],
    );
  }

  const existing = await client.query(
    "select count(*)::int as n from fault_record where instance_id = $1",
    [instanceId],
  );
  if (existing.rows[0].n > 0) {
    return { faults: existing.rows[0].n };
  }

  await client.query(
    `insert into fault_record (instance_id, fault_type_id, detected_at, note)
     select $1, ft.id, '2027-02-15T09:10:00+03', 'выявлено при контроле параметров'
       from fault_type ft where ft.code = 'LEAK'`,
    [instanceId],
  );

  const total = await client.query(
    "select count(*)::int as n from fault_record where instance_id = $1",
    [instanceId],
  );
  return { faults: total.rows[0].n };
}
/** Parameters with constraints, readings and recorded faults for the demonstration instance. */
async function seedMonitoring(classifierId, instanceId) {
  return {
    parameters: await seedParameters(classifierId, instanceId),
    faults: await seedFaults(instanceId),
  };
}
/** Organization variants and a demonstration role constraint. */
async function seedOrgModel() {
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
/** All demonstration data for the seeded instance: monitoring, faults, organization. */
async function seedDemoData(classifierId, instanceId) {
  const monitoring = await seedMonitoring(classifierId, instanceId);
  return { ...monitoring, org: await seedOrgModel() };
}
async function main() {
  await client.connect();
  await client.query("begin");

  // Create every documented demo account, so the login table in the quickstart is real.
  const userIds = await seedUsers();

  // Grant each demo account its role; without this the session carries no roles and
  // every write endpoint denies access (fail-closed).
  await seedRoles(userIds);

  const actorId = userIds.get("methodologist@tor.example");
  await client.query("select set_config('app.current_user_id', $1, true)", [String(actorId)]);

  // Classification: class → group → model.
  const equipment = await upsertClassifier(null, "EQ", "Оборудование", "class");
  const compressors = await upsertClassifier(equipment, "EQ-COMP", "Компрессоры", "group");
  const kv50 = await upsertClassifier(compressors, "KV-50", "Компрессор винтовой КВ-50", "model");

  // Work classifier.
  const works = {
    cleanup: await upsertWorkType("WT-CLEAN", "Очистка корпуса"),
    fasteners: await upsertWorkType("WT-FASTEN", "Проверка креплений"),
    oil: await upsertWorkType("WT-OIL", "Замена масла"),
    belt: await upsertWorkType("WT-BELT", "Проверка натяжения ремня"),
    valve: await upsertWorkType("WT-VALVE", "Проверка предохранительного клапана"),
    filter: await upsertWorkType("WT-FILTER", "Замена фильтрующего элемента"),
    drain: await upsertWorkType("WT-DRAIN", "Слив конденсата"),
  };

  const resources = {
    oil: await upsertResourceType("RT-OIL", "Масло компрессорное", "л"),
    rags: await upsertResourceType("RT-RAGS", "Обтирочный материал", "кг"),
    element: await upsertResourceType("RT-FILTER", "Фильтрующий элемент", "шт"),
  };

  // Model-scope template: five ordered works (SC-001).
  const modelTemplate = await upsertTemplate(kv50, null, "ТО-1 компрессора");
  const modelWorks = await seedWorks(modelTemplate, [
    { workTypeId: works.cleanup, intervalDays: 90, durationHours: 0.5 },
    { workTypeId: works.fasteners, intervalDays: 90, durationHours: 0.3 },
    { workTypeId: works.oil, intervalDays: 90, durationHours: 1.0, note: "Масло по уровню, не выше метки" },
    { workTypeId: works.belt, intervalDays: 90, durationHours: 0.5 },
    { workTypeId: works.valve, intervalDays: 180, durationHours: 0.5 },
  ]);

  await seedResource(modelTemplate, 1, resources.rags, 0.2);
  await seedResource(modelTemplate, 3, resources.oil, 2.5);

  // An instance of the seeded model, with an issued plan and one recorded execution.
  const instanceId = await upsertInstance(kv50, "0007");
  const planning = await seedPlanning(instanceId);
  const { parameters, faults, org } = await seedDemoData(kv50, instanceId);

  // Component-scope template: a distinct scope for the same model (FR-007).
  const componentTemplate = await upsertTemplate(kv50, "Фильтр-осушитель", "ТО фильтра-осушителя");
  const componentWorks = await seedWorks(componentTemplate, [
    { workTypeId: works.filter, intervalDays: 180, durationHours: 0.4 },
    { workTypeId: works.drain, intervalDays: 30, durationHours: 0.2 },
  ]);

  await seedResource(componentTemplate, 1, resources.element, 1);

  await client.query("commit");

  logSummary({
    equipment, compressors, kv50,
    modelTemplate, modelWorks, componentTemplate, componentWorks,
    instanceId, planning, parameters, faults, org,
  });
}

try {
  await main();
} catch (error) {
  await client.query("rollback").catch(() => {});
  console.error("Seed failed:", error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
