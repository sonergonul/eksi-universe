import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatCount, formatRange } from "../src/ui/format.js";

describe("formatCount", () => {
  it("Türkçe binlik ayırıcı kullanır", () => {
    assert.equal(formatCount(9741), "9.741");
    assert.equal(formatCount(679), "679");
  });
});

describe("formatRange", () => {
  it("aralığı, tek değeri ve boş aralığı yazar", () => {
    assert.equal(formatRange({ min: 84, max: 85 }), "84–85");
    assert.equal(formatRange({ min: 3, max: 3 }), "3");
    assert.equal(formatRange(null), "–");
  });
});
