import { describe, expect, it } from "vitest";
import { classifyDateFormat } from "../../../../../../src/modules/quotations/infrastructure/xlsx/date-format";

describe("classifyDateFormat", () => {
  it.each([
    "yyyy-mm-dd",
    "m/d/yy",
    "mmm-yy",
    "mmmm",
    "dddd",
    "[$-409]m/d/yy",
    "[Red]yyyy-mm-dd",
    '"Due "yyyy-mm-dd',
    "dd/mm/yyyy;@",
  ])("reads %j as a date", (format) => {
    expect(classifyDateFormat(format)).toBe("date");
  });

  it.each(["h:mm", "hh:mm:ss", "h:mm AM/PM", "h:mm a/p", "mm:ss", "[$-409]h:mm:ss AM/PM"])(
    "reads %j as a time",
    (format) => {
      expect(classifyDateFormat(format)).toBe("time");
    },
  );

  it.each(["yyyy-mm-dd hh:mm", "m/d/yy h:mm", "d-mmm-yy h:mm AM/PM"])(
    "reads %j as a date with a time",
    (format) => {
      expect(classifyDateFormat(format)).toBe("dateTime");
    },
  );

  it.each(["[h]:mm", "[hh]:mm:ss", "[mm]:ss", "[s]"])("reads %j as a duration", (format) => {
    expect(classifyDateFormat(format)).toBe("duration");
  });

  it("only reads the first section of a format", () => {
    expect(classifyDateFormat('yyyy-mm-dd;"time: "h:mm')).toBe("date");
  });
});
