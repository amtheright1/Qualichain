import { expect, it } from "vitest";
import { studyGrid } from "./msa-grid";

it("keeps the crossed plan balanced and rejects blanks, repeats and duplicate labels", () => {
  const parts = ["A", "B"],
    people = ["X", "Y"],
    values = ["0", "1", "2", "3", "4", "5", "6", "7"];
  expect(studyGrid(parts, people, 2, values)[2]).toEqual({
    part: "B",
    appraiser: "X",
    values: [4, 5],
  });
  expect(() => studyGrid(parts, people, 2, ["", ...values.slice(1)])).toThrow();
  expect(() => studyGrid(parts, people, 3, values)).toThrow();
  expect(() => studyGrid(["A", " A"], people, 2, values)).toThrow();
});
