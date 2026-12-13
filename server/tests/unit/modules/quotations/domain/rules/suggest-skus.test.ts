import { expect, it } from "vitest";
import { suggestSkus } from "../../../../../../src/modules/quotations/domain/rules/suggest-skus";

it.each([
  ["0PP027-FNV-28-30", "OPP027-FNV-28-30"],
  ["MBOO2-LGR-S", "MB002-LGR-S"],
  ["MH01O-OBS-M", "MH010-OBS-M"],
  ["PWE016-lCB-L", "PWE016-ICB-L"],
  ["MB013-0BS-XL", "MB013-OBS-XL"],
  ["EKA03-GLW-M", "EKA003-GLW-M"],
  ["PHS8-SLT-S", "PHS008-SLT-S"],
  ["PWEl6-1CB-L", "PWE016-ICB-L"],
])("suggests a catalog spelling for %s", (quotedSku, candidate) => {
  expect(suggestSkus({ quotedSku })).toContain(candidate);
});

it("does not guess missing sizes, change unrelated digits or infer a SKU from a name", () => {
  expect(suggestSkus({ quotedSku: "0PP027-FNV-28" })).toEqual(["OPP027-FNV-28"]);
  expect(suggestSkus({ quotedSku: "PWW106-OBS-L" })).toEqual([]);
  expect(suggestSkus({ quotedSku: "Wide-leg trouser" })).toEqual([]);
  expect(suggestSkus({ quotedSku: null })).toEqual([]);
});
