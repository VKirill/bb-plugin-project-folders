import type Database from "better-sqlite3";
import type {
  ExistingFolderNode,
  ImportedSectionLink,
  NativeSectionImportPlan,
} from "../../models/import-plan";

export interface BbSectionImportStore {
  readFolders(): ExistingFolderNode[];
  readPlaces(): Record<string, string>;
  readSectionLinks(): ImportedSectionLink[];
  readThreadImports(): Map<string, string>;
  findLinkByFolderId(folderId: string): ImportedSectionLink | null;
  countLinksForBbSection(bbSectionId: string): number;
  saveSectionLink(link: ImportedSectionLink): void;
  deleteSectionLink(bbSectionId: string, projectId: string): void;
  upsertThreadImport(threadId: string, bbSectionId: string): void;
  deleteThreadImport(threadId: string): void;
  applyPlan(plan: NativeSectionImportPlan): boolean;
  deleteProjectLinks(projectId: string): void;
}

export function createSqliteBbSectionImportStore(
  db: Database.Database,
): BbSectionImportStore {
  return {
    readFolders() {
      return db
        .prepare(
          "SELECT id, projectId, hostId, parentId, name, sort, kind FROM folders ORDER BY sort, name",
        )
        .all() as ExistingFolderNode[];
    },
    readPlaces() {
      const places: Record<string, string> = {};
      for (const row of db
        .prepare("SELECT threadId, folderId FROM thread_places")
        .all() as { threadId: string; folderId: string | null }[]) {
        places[row.threadId] = row.folderId ?? "";
      }
      return places;
    },
    readSectionLinks() {
      return db
        .prepare(
          "SELECT bbSectionId, projectId, folderId FROM bb_section_imports",
        )
        .all() as ImportedSectionLink[];
    },
    readThreadImports() {
      const map = new Map<string, string>();
      for (const row of db
        .prepare("SELECT threadId, bbSectionId FROM bb_thread_section_imports")
        .all() as { threadId: string; bbSectionId: string }[]) {
        map.set(row.threadId, row.bbSectionId);
      }
      return map;
    },
    findLinkByFolderId(folderId) {
      const row = db
        .prepare(
          "SELECT bbSectionId, projectId, folderId FROM bb_section_imports WHERE folderId=? LIMIT 1",
        )
        .get(folderId) as ImportedSectionLink | undefined;
      return row ?? null;
    },
    countLinksForBbSection(bbSectionId) {
      const row = db
        .prepare(
          "SELECT COUNT(*) AS count FROM bb_section_imports WHERE bbSectionId=?",
        )
        .get(bbSectionId) as { count: number };
      return row.count;
    },
    saveSectionLink(link) {
      db.prepare(
        "INSERT OR REPLACE INTO bb_section_imports (bbSectionId, projectId, folderId) VALUES (@bbSectionId, @projectId, @folderId)",
      ).run(link);
    },
    deleteSectionLink(bbSectionId, projectId) {
      db.prepare(
        "DELETE FROM bb_section_imports WHERE bbSectionId=? AND projectId=?",
      ).run(bbSectionId, projectId);
    },
    upsertThreadImport(threadId, bbSectionId) {
      db.prepare(
        "INSERT OR REPLACE INTO bb_thread_section_imports (threadId, bbSectionId) VALUES (?, ?)",
      ).run(threadId, bbSectionId);
    },
    deleteThreadImport(threadId) {
      db.prepare(
        "DELETE FROM bb_thread_section_imports WHERE threadId=?",
      ).run(threadId);
    },
    applyPlan(plan) {
      const hasChanges =
        plan.newGroups.length > 0 ||
        plan.newSectionLinks.length > 0 ||
        plan.newThreadPlaces.length > 0 ||
        plan.newThreadImports.length > 0;
      if (!hasChanges) return false;
      db.transaction(() => {
        const insertFolder = db.prepare(
          "INSERT OR IGNORE INTO folders (id, projectId, hostId, parentId, name, path, sort, kind) VALUES (@id, @projectId, @hostId, @parentId, @name, @path, @sort, @kind)",
        );
        const insertLink = db.prepare(
          "INSERT OR IGNORE INTO bb_section_imports (bbSectionId, projectId, folderId) VALUES (@bbSectionId, @projectId, @folderId)",
        );
        const insertPlace = db.prepare(
          "INSERT OR IGNORE INTO thread_places (threadId, projectId, folderId) VALUES (@threadId, @projectId, @folderId)",
        );
        const upsertThreadImport = db.prepare(
          "INSERT OR REPLACE INTO bb_thread_section_imports (threadId, bbSectionId) VALUES (@threadId, @bbSectionId)",
        );
        for (const group of plan.newGroups) insertFolder.run(group);
        for (const link of plan.newSectionLinks) insertLink.run(link);
        for (const place of plan.newThreadPlaces) insertPlace.run(place);
        for (const record of plan.newThreadImports)
          upsertThreadImport.run(record);
      })();
      return plan.newGroups.length > 0 || plan.newThreadPlaces.length > 0;
    },
    deleteProjectLinks(projectId) {
      db.prepare("DELETE FROM bb_section_imports WHERE projectId=?").run(
        projectId,
      );
    },
  };
}
