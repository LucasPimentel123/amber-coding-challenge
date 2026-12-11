import { describe, expect, it } from "vitest";
import { splitSku } from "../../../../../../src/modules/catalog/domain/rules/sku";

describe("splitSku", () => {
  it("takes the style code from the first segment and the size from what follows the color", () => {
    expect(splitSku("OPP029-ICB-36-26")).toEqual({ code: "OPP029", size: "36-26" });
  });

  it("returns a single-segment size", () => {
    expect(splitSku("ABC123-BLK-M")).toEqual({ code: "ABC123", size: "M" });
  });

  it("returns a null size when the SKU has only style and color", () => {
    expect(splitSku("OJI001-OBS")).toEqual({ code: "OJI001", size: null });
  });

  it("keeps a broken style code as it is", () => {
    expect(splitSku("as-DWD-30-24")).toEqual({ code: "as", size: "30-24" });
  });
});
