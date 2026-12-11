import { is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export const schemaTables = Object.values(schema).filter((value) => is(value, PgTable));
