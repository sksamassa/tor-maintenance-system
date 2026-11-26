# Трассировка артефактов (Model-to-Implementation Traceability)

Ведётся по требованию конституции, Принцип IV. Каждое изменение модели обязано обновить строки
этого файла в том же изменении.

Цепочка: **вариант использования → класс (этап проектирования) → сущность ER → скрипт метаданных →
операция OpenAPI → реализация (маршрут/экран)**.

Статусы: `planned` — запланировано, `built` — реализовано и проверено, `n/a` — не применимо.

> Имена файлов миграций имеют префикс-метку времени (`node-pg-migrate` использует её для порядка
> применения), поэтому в столбце «Скрипт метаданных» номера `0003`, `0004`, … обозначают логический
> порядок, а точное имя файла выдаёт `pnpm db:migrate:create <имя>`.

## Функциональные требования

| Требование | Вариант использования | Класс (design) | Сущность ER | Скрипт метаданных | Операция OpenAPI | Реализация | Статус |
|---|---|---|---|---|---|---|---|
| FR-001 | Ведение классификаторов и справочников | Classifier | `tor_classifier` | `1795712980000_classifier_work_type.sql` | `listClassifiers`, `createClassifier` | `src/domain/objects`, `app/api/v1/classifiers` | built |
| FR-002 | Ведение классификаторов и справочников | EquipmentInstance | `equipment_instance` | `1795712980000_classifier_work_type.sql` | `createInstance` | `src/domain/objects` | planned |
| FR-003 | Ведение классификаторов и справочников | EquipmentInstance | `equipment_instance` | `1795712980000_classifier_work_type.sql` | `createInstance` | `src/domain/objects` | planned |
| FR-004 | Редактирование параметров объектов | ParameterDef | `parameter_def` | `0006_parameters.sql` | `createParameter` | `src/domain/params` | planned |
| FR-005 | Ведение классификаторов и справочников | WorkType | `work_type` | `1795712980000_classifier_work_type.sql` | `listWorkTypes` | `src/domain/normative` | built |
| FR-006 | Формирование шаблонов ТОР | MaintenanceTemplate, TemplateWork | `maintenance_template`, `template_work` | `1795712981000_templates.sql` | `createTemplate`, `appendTemplateWork` | `src/domain/normative` | built |
| FR-007 | Формирование шаблонов ТОР | MaintenanceTemplate | `maintenance_template` | `1795712981000_templates.sql` | `createTemplate` | `src/domain/normative` | built |
| FR-008 | Формирование шаблонов ТОР | NormativeRule | `normative_rule` | `1795712981000_templates.sql` | `createRule` | `src/domain/normative` | planned |
| FR-009 | Ведение классификаторов и справочников | WorkType | `work_type` | `1795712980000_classifier_work_type.sql` | `deleteWorkType` (409) | `src/domain/normative` | built |
| FR-010 | Настройка модели ТОР | MaintenancePlan | `maintenance_plan` | `1795712983000_plans.sql` | `issuePlan` | `src/domain/planning` | built |
| FR-011 | Редактирование параметров объектов | ParameterConstraint | `parameter_constraint` | `0006_parameters.sql` | `createParameterConstraint` | `src/domain/params` | planned |
| FR-012 | Редактирование параметров объектов | ParameterReading | `parameter_reading` | `0006_parameters.sql` | `createReading` | `src/domain/params` | planned |
| FR-013 | Редактирование параметров объектов | ParameterReading | `parameter_reading` | `0006_parameters.sql` | `createReading` (422) | `src/domain/params` | built |
| FR-014 | Редактирование параметров объектов | ParameterReading | `parameter_reading` | `0006_parameters.sql` | `listReadings` | `src/domain/params` | built |
| FR-015 | Редактирование параметров объектов | FaultRecord | `fault_record` | `0006_parameters.sql` | `createFault` | `src/domain/params` | planned |
| FR-016 | Планирование и учёт ТОР | MaintenancePlan | `maintenance_plan` | `1795712983000_plans.sql` | `createPlan`, `listPlanWorks` | `src/domain/planning` | built |
| FR-017 | Планирование и учёт ТОР | WorkExecution | `work_execution` | `1795712983000_plans.sql` | `recordExecution` | `src/domain/planning` | built |
| FR-018 | Планирование и учёт ТОР | PlanWork | `plan_work` | `1795712983000_plans.sql` | `updatePlanWork` | `src/domain/planning` | built |
| FR-019 | Планирование и учёт ТОР | PlanWork | `plan_work` | `1795712983000_plans.sql` | `addEmergencyWork` | `src/domain/planning` | built |
| FR-020 | Планирование и учёт ТОР | PlanWork, ResourceConsumption | `resource_consumption` | `1795712983000_plans.sql` | `getPlan` | `src/domain/planning` | built | <!-- UI передаёт пустой список расхода -->
| FR-021 | Настройка модели ТОР | Role | `role` | `1795712985000_roles.sql` | `listRolesWithHolders` | `src/domain/org` | built |
| FR-022 | Настройка модели ТОР | RoleConstraint | `role_constraint` | `1795712988000_org_model.sql` | `createConstraint` | `src/domain/org` | built |
| FR-023 | Настройка модели ТОР | RoleAssignment | `role_assignment` | `1795712988000_org_model.sql` | `createAssignment` (422) | `src/domain/org` | built |
| FR-024 | Настройка модели ТОР | OrgVariant | `org_variant` | `1795712985000_roles.sql` | `activateOrgVariant` | `src/domain/org` | planned |
| FR-025 | (все) | AppUser, Role | `app_user`, `role_assignment` | `1795712974813_users_audit.sql` | все (global `security`) | `src/auth` | built |
| FR-026 | Ведение нормативных данных | AuditLog | `audit_log` | `1795712974813_users_audit.sql` | `listAuditLog` | `db/migrations` (trigger) | built |
| FR-027 | (все) | — | — | `docs/glossary.md` | описания схем | `docs/glossary.md` | built |

## Требования к отчёту

| Требование | Раздел отчёта | Артефакт | Статус |
|---|---|---|---|
| DR-001 | Титульный лист, Аннотация, Summary | `2378__МОПИС_задание_3.2.docx` | planned |
| DR-002 | Четыре этапа «Содержания работы» | `docs/report/` | planned |
| DR-003 | Этап 1. Анализ исходных данных и ЛА | `docs/diagrams/analysis/` | planned |
| DR-004 | Этап 2. Функциональные требования | `docs/diagrams/usecases/` | planned |
| DR-005 | Этап 3. Модель классов этапа проектирования | `docs/diagrams/design/` | planned |
| DR-006 | Этап 4. Модель хранения | `docs/diagrams/storage/` | planned |
| DR-007 | Приложение 1. Скрипты метаданных | `db/migrations/`, `db/functions/` | planned |
| DR-008 | Приложение 2. Примеры ТОР | `db/seeds/` | planned |
| DR-009 | Тестирование (SQL-процедуры) | `tests/integration/` | planned |
| DR-010 | Оформление (A4, TNR 14, ≥30 с.) | `docs/report/build_report.py` | planned |
| DR-011 | Нумерация и ссылки на рисунки | `docs/diagrams/manifest.json` | planned |

## Порядок обновления

1. Меняете требование — обновите все затронутые строки, не только самую правую.
2. Переводите статус в `built` только после прохождения соответствующего теста.
3. Новые сущности добавляйте в раздел выше вместе с миграцией, которая их создаёт.

