import { describe, expect, it } from "vitest";
import {
  parseCellAddress,
  rangeStart,
  toCellAddress,
  toColumnName,
} from "../../../../../../src/modules/quotations/domain/rules/cell-address";

describe("toCellAddress", () => {
  it.each([
    { row: 1, column: 1, address: "A1" },
    { row: 17, column: 2, address: "B17" },
    { row: 3, column: 26, address: "Z3" },
    { row: 3, column: 27, address: "AA3" },
    { row: 9, column: 52, address: "AZ9" },
    { row: 1_048_576, column: 16_384, address: "XFD1048576" },
  ])("writes row $row, column $column as $address", ({ row, column, address }) => {
    expect(toCellAddress({ row, column })).toBe(address);
  });
});

describe("parseCellAddress", () => {
  it.each(["A1", "B17", "Z3", "AA3", "AZ9", "XFD1048576"])(
    "reads %s back to the same address",
    (address) => {
      const position = parseCellAddress(address);

      expect(position).not.toBeNull();
      expect(position && toCellAddress(position)).toBe(address);
    },
  );

  it("reads the row and the column, both starting at 1", () => {
    expect(parseCellAddress("C9")).toEqual({ row: 9, column: 3 });
  });

  it.each(["", "17", "B", "b17", "B0", "B017", "$B$17", "B17:C18", "Sheet1!B17"])(
    "rejects %j",
    (address) => {
      expect(parseCellAddress(address)).toBeNull();
    },
  );
});

describe("toColumnName", () => {
  it("names the column without the row", () => {
    expect(toColumnName(28)).toBe("AB");
  });
});

describe("rangeStart", () => {
  it("takes the top-left cell of a range", () => {
    expect(rangeStart("B3:E3")).toBe("B3");
  });
});
