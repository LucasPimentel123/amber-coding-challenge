import { describe, expect, it } from "vitest";
import { sortSizes } from "../../../../../../src/modules/catalog/domain/rules/size-order";

describe("sortSizes", () => {
  it("orders letter sizes from smallest to largest", () => {
    expect(sortSizes(["L", "XS", "XL", "M", "S"])).toEqual(["XS", "S", "M", "L", "XL"]);
  });

  it("orders numeric sizes by value, not as text", () => {
    expect(sortSizes(["14", "8", "12", "10"])).toEqual(["8", "10", "12", "14"]);
  });

  it("orders waist-length sizes by waist, then by length", () => {
    expect(sortSizes(["30-24", "28-30", "28-24", "30-30"])).toEqual([
      "28-24",
      "28-30",
      "30-24",
      "30-30",
    ]);
  });

  it("puts letter sizes before numeric ones and unknown sizes last, in text order", () => {
    expect(sortSizes(["ONE", "32", "M", "6X", "S"])).toEqual(["S", "M", "32", "6X", "ONE"]);
  });

  it("returns no sizes for no sizes", () => {
    expect(sortSizes([])).toEqual([]);
  });
});
