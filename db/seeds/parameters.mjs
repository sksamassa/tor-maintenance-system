/**
 * Parameter seeding: definitions, their constraints, and sample readings.
 *
 * Takes the client as a parameter so the caller owns the transaction, matching the other
 * seeding modules. Kept separate from the main seeder because parameter data belongs to
 * the control subsystem and the assignment's task list names this module (T067).
 */

/** Declare the range and enumeration constraints once. */
export async function seedConstraints(client, pressureId, sealId) {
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
export async function seedParameters(client, classifierId, instanceId) {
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

  await seedConstraints(client, pressureId, sealId);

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

