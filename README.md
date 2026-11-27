# ТОиР Management System — Задание 3.2 (МОПИС)

Проект приложения для решения задач по техническому обслуживанию и ремонту техники (ТОиР).
Университетская работа: пояснительная записка + реализация приложения.

- Стек: TypeScript, Next.js (App Router), PostgreSQL 16, TailwindCSS, shadcn/ui, OpenAPI
- Документация проекта: [specs/001-tor-management-system/spec.md](specs/001-tor-management-system/spec.md)
- План реализации: [specs/001-tor-management-system/plan.md](specs/001-tor-management-system/plan.md)
- Задачи: [specs/001-tor-management-system/tasks.md](specs/001-tor-management-system/tasks.md)
- Глоссарий (ГОСТ 18322): [docs/glossary.md](docs/glossary.md)
- Трассировка: [docs/traceability.md](docs/traceability.md)
- Конституция проекта: [.specify/memory/constitution.md](.specify/memory/constitution.md)

## Требования

- Node.js 20.11+ (проверено на 24.21.0)
- pnpm
- PostgreSQL 16, локальная служба `postgresql-x64-16`, порт 5432

## Подготовка базы данных (однократно)

Приложение работает с локальным экземпляром PostgreSQL. Пароль суперпользователя задаёт владелец
машины и **никогда не хранится в репозитории**.

```powershell
# 1. Создать роль tor_app и базы tor_dev / tor_test.
#    Пароль передаётся параметром psql: он не хранится в файле и не попадает в репозиторий.
psql -U postgres -h 127.0.0.1 -v app_password="'СЛОЖНЫЙ_ПАРОЛЬ'" -f db/scripts/provision.sql

# 2. Создать .env из шаблона и указать тот же пароль роли tor_app
Copy-Item .env.example .env
```

`db/scripts/provision.sql` идемпотентен: повторный запуск не разрушает существующие объекты.
Команда `psql` входит в поставку PostgreSQL 16 (`C:\Program Files\PostgreSQL\16\bin`).
Файл `.env` полностью исключён из репозитория (см. `.gitignore`).

## Установка и запуск

```powershell
# Зависимости (хранилище pnpm внутри проекта: см. pnpm-workspace.yaml)
pnpm install

# Миграции и демонстрационные данные
pnpm db:migrate
pnpm db:seed

# Разработка
pnpm dev            # http://127.0.0.1:3000
```

Новые миграции создаются командой `pnpm db:migrate:create <имя>`: `node-pg-migrate` присваивает файлу
префикс-метку времени и использует её для порядка применения. Скрипты `.env` подхватывают через
`node --env-file-if-exists=.env`.

## Проверки качества

```powershell
pnpm typecheck      # tsc --noEmit
pnpm lint           # eslint
pnpm test:unit
pnpm test:integration
pnpm test:contract
pnpm test:e2e
pnpm build
```

**Состояние проверок.** `pnpm typecheck` и `pnpm lint` проходят на текущем коде.
Сценарии `db/scripts/verify-*.mjs` (56 проверок, десять файлов) выполнялись и проходят.

Описание программного интерфейса доступно в трёх видах: `GET /api/openapi.json` (действующий
документ, формируется из схем Zod), `docs/api.md` (справочник для чтения) и
`specs/001-tor-management-system/contracts/openapi.runtime.json` (машиночитаемая копия).
Обе статические копии перегенерируются командой `node scripts/emit-openapi.mjs`; их
расхождение с кодом обнаруживается в `scripts/quality-gate.ps1`.
Модульные тесты: `tests/unit/params/constraints.test.ts` — 4 проверки, выполняются командой
`pnpm test:node` (встроенный запуск Node, без дочерних процессов). Набор
`tests/unit/normative/template-order.test.ts` написан под Vitest и в этой среде не
запускался. Интеграционные и контрактные наборы из `tasks.md` не написаны.

Тесты `test:*`, `pnpm build` и `e2e` в среде, где велась разработка, **не запускались**:
она запрещает порождение дочерних процессов, без которого не стартует загрузчик
конфигурации Vitest (`spawn EPERM` в esbuild). Поэтому про них нельзя сказать ни что они
проходят, ни что они падают. Перед тем как считать приложение работающим, выполните
перечисленные команды на машине без этого ограничения.

**Зависимости.** `pnpm audit` сообщает 9 уязвимостей: 2 high и 7 moderate, все — в `postcss`,
который поставляется внутри `next` (`.>next>postcss`). Критическая уязвимость `tinypool`
(prototype pollution → RCE, через `vitest`) устранена переопределением версии до `^2.1.1`
в `pnpm-workspace.yaml`; неиспользуемые `next-auth` и `preact` удалены.

Исправление остатка требует либо обновления `next`, либо переопределения `postcss` до
`>=8.5.18`. Ни то, ни другое не проверено: сборка `next build` в среде разработки не
запускается, поэтому переопределение может незаметно сломать сборку. Риск для локального
учебного приложения низкий (уязвимость касается обработки недоверенного CSS), но перед
промышленной эксплуатацией это следует устранить и проверить сборкой.
Полный набор выполнимых проверок — `scripts/quality-gate.ps1`: типы, линтер и 56 проверок
инвариантов базы. Запускается как `& .\scripts\quality-gate.ps1`, код возврата 0 означает,
что всё прошло. Написан на PowerShell, а не Node, потому что Node-раннеру понадобилось бы
порождать дочерние процессы, чего среда разработки не разрешает.

## Структура проекта

```text
app/            маршруты Next.js (App Router)
src/domain/     пять ограниченных контекстов предметной области
src/db/         типизированный слой доступа к PostgreSQL (Kysely)
src/auth/       сессии и проверка ролей
src/ui/         компоненты интерфейса (shadcn/ui)
db/             миграции с COMMENT ON, PL/pgSQL-процедуры, демонстрационные данные
tests/          unit / integration / contract / e2e
docs/           глоссарий, трассировка, диаграммы, отчёт
specs/          спецификация, план, задачи (Spec Kit)
```

## Примечания по окружению

- Хранилище pnpm и кэш вынесены внутрь проекта (`.npmrc`): рабочая песочница DSH разрешает запись
  только внутри каталога проекта, а стандартные пути в `%LOCALAPPDATA%` недоступны.
- Docker в текущем окружении не запущен, поэтому интеграционные тесты используют реальную базу
  `tor_test` на локальном PostgreSQL, а не контейнеры.
