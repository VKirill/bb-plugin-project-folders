// Configure React Testing Library only in DOM environments so node suites stay zero-overhead.
if (typeof window !== "undefined") {
  const { configure } = await import("@testing-library/react");
  // Lazy-loaded UI surfaces (experimental_lazy) trigger on-demand module transforms on first render.
  configure({ asyncUtilTimeout: 5_000 });
}
