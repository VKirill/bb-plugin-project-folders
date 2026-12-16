// Configure React Testing Library only in DOM environments so node suites stay zero-overhead.
if (typeof window !== "undefined") {
  const [
    { afterEach },
    { configure },
    { registerLoadedCatalogs },
    { allCatalogs },
    { registerErrorCatalog },
    { errorCatalog },
    { clearSnapshotStorageForTests },
    { registerI18nFetcher },
  ] = await Promise.all([
    import("vitest"),
    import("@testing-library/react"),
    import("./i18n"),
    import("./i18n-catalogs"),
    import("./error-text"),
    import("./errors/catalog"),
    import("./src/modules/tree-data/ui/snapshot-cache"),
    import("./src/shared/ui/i18n-transport"),
  ]);
  // Pre-register catalogs in test environments so synchronous UI assertions work
  // immediately while production bundles keep all non-Russian locales and errors lazy.
  registerLoadedCatalogs(allCatalogs);
  registerErrorCatalog(errorCatalog);
  // Prevent speculative localStorage tree/prefs snapshots and RPC fetchers from leaking across UI tests.
  afterEach(() => {
    clearSnapshotStorageForTests();
    registerI18nFetcher(null);
  });
  // Lazy-loaded UI surfaces (experimental_lazy) trigger on-demand module transforms on first render.
  configure({ asyncUtilTimeout: 5_000 });
}
