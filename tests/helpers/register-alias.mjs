/**
 * Registers the "@/" alias resolver. Load with:
 *
 *   node --import ./tests/helpers/register-alias.mjs tests/contract/<suite>.test.ts
 */
import { register } from "node:module";

register("./alias-loader.mjs", import.meta.url);
