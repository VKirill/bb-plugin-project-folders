import type Database from "better-sqlite3";
import { createSqliteBbSectionImportStore } from "./repositories/sqlite-import-store";
import {
  createBbSectionSyncService,
  type BbSectionSdkLike,
  type BbSectionSyncLogger,
  type BbSectionSyncService,
} from "./services/sync-bb-sections";

export function createBbSectionSync(deps: {
  db: Database.Database;
  sdk: BbSectionSdkLike;
  log?: BbSectionSyncLogger;
}): BbSectionSyncService {
  const store = createSqliteBbSectionImportStore(deps.db);
  return createBbSectionSyncService({
    sdk: deps.sdk,
    store,
    log: deps.log,
  });
}

export type { BbSectionSyncService };
