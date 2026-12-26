import { expect, it } from "vitest";
import { setBounded } from "./bounded-map";

it("drops the oldest entries and counts a rewritten one as new", () => {
  const map = new Map<string, number>();
  setBounded(map, "a", 1, 2);
  setBounded(map, "b", 2, 2);
  setBounded(map, "a", 3, 2);
  setBounded(map, "c", 4, 2);
  expect(Array.from(map)).toEqual([
    ["a", 3],
    ["c", 4],
  ]);
});
