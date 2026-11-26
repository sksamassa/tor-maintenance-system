# Тестирование процедур ведения нормативных данных

Раздел соответствует требованию DR-009: приведены результаты тестирования SQL-процедур
и ограничений, обеспечивающих ведение нормативных данных ТОР.

Каждая проверка выполняется в транзакции, которая откатывается, поэтому база данных
остаётся неизменной. Проверки запускались на локальном PostgreSQL 16.

## Сводка

| Проверок | Успешно | С ошибкой |
|---|---|---|
| 56 | 56 | 0 |

## Методика

Проверки делятся на два вида. Первый подтверждает, что корректные данные принимаются.
Второй — что некорректные отклоняются, причём именно по ожидаемой причине: проверяется
и сам факт отказа, и текст ошибки, иначе проверка проходила бы при любом отказе.

## Результаты

### Проверка классификатора и журнала изменений

Скрипт: `db/scripts/verify-classifier-schema.mjs`. Проверок: 5, успешно: 5, с ошибкой: 0.

```text
PASS  unattributed insert is refused by the audit trigger
PASS  classifier path is derived for root and child
PASS  subtree query returns the child under its ancestor
PASS  duplicate work type code is rejected
PASS  audit row records actor and payload

5/5 checks passed
```

### Проверка ограничений экземпляра изделия

Скрипт: `db/scripts/verify-instance-schema.mjs`. Проверок: 5, успешно: 5, с ошибкой: 0.

```text
PASS  instance cannot reference a group node
PASS  identified instance requires a serial number
PASS  batch member requires a batch reference
PASS  serial numbers are unique per model
PASS  retired status requires a retirement date

5/5 checks passed
```

### Проверка фиксации плана ТОР

Скрипт: `db/scripts/verify-plan-freeze.mjs`. Проверок: 10, успешно: 10, с ошибкой: 0.

```text
PASS  draft plan has no works before issue
PASS  issuing resolves model and component scope works
PASS  issued plan records snapshot, timestamp and author
PASS  issued plan is unchanged after a normative edit
PASS  adding a work to an issued plan is refused
PASS  removing a work from an issued plan is refused
PASS  issuing the same plan twice is refused
PASS  deviation without a reason is refused
PASS  recording execution with a deviation reason is allowed
PASS  emergency work may still be added to an issued plan

10/10 checks passed
```

### Проверка ограничений на значения параметров

Скрипт: `db/scripts/verify-parameter-rules.mjs`. Проверок: 8, успешно: 8, с ошибкой: 0.

```text
PASS  value inside the range is accepted and tolerated
PASS  value above the range is stored but flagged out of tolerance
PASS  value below the range is flagged
PASS  value outside the enumeration is refused
PASS  value inside the enumeration is accepted
PASS  a reading with two value columns is refused
PASS  a numeric parameter without a unit is refused
PASS  a malformed range constraint is refused

8/8 checks passed
```

### Проверка модели организации ТОР

Скрипт: `db/scripts/verify-org-model.mjs`. Проверок: 8, успешно: 8, с ошибкой: 0.

```text
PASS  корректное назначение принимается
PASS  ограничение max_assignments отклоняет второе назначение роли
PASS  ограничение requires_role требует наличие другой роли
PASS  ограничение requires_role пропускает назначение при наличии роли
PASS  ограничение forbid_role отклоняет совмещение ролей
PASS  неизвестная форма выражения отклоняется, а не игнорируется
PASS  состав ролей варианта организации не дублируется
PASS  ограничение удаляется вместе с ролью

8/8 checks passed
```

### Проверка подписи сессионного токена

Скрипт: `db/scripts/verify-session-token.mjs`. Проверок: 5, успешно: 5, с ошибкой: 0.

```text
PASS  round-trips a valid token
PASS  rejects a tampered payload
PASS  rejects a tampered signature
PASS  rejects an expired token
PASS  rejects malformed input

5/5 checks passed
```
