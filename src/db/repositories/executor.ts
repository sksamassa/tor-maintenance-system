import type { Kysely, Transaction } from "kysely";

import type { Database } from "@/db/schema";

/**
 * Shared query executor type.
 *
 * Repositories accept either the pool-backed Kysely instance or an open transaction,
 * so callers compose several repository calls inside one `withActor` transaction and
 * keep the audit trail in the same unit of work.
 */
export type Executor = Kysely<Database> | Transaction<Database>;
