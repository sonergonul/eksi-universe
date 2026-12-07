import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LabelLayout } from "../src/view/label-layout.js";

const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });

describe("LabelLayout", () => {
  it("boşken hiçbir kutu çakışmaz", () => {
    assert.equal(new LabelLayout().overlaps(box(0, 0, 10, 10)), false);
  });

  it("üst üste binen kutuyu yakalar", () => {
    const layout = new LabelLayout();
    layout.add(box(0, 0, 100, 20));
    assert.equal(layout.overlaps(box(90, 10, 150, 30)), true);
  });

  it("yalnızca kenarı değen ya da uzaktaki kutuyu çakışma saymaz", () => {
    const layout = new LabelLayout();
    layout.add(box(0, 0, 100, 20));
    assert.equal(layout.overlaps(box(100, 0, 150, 20)), false);
    assert.equal(layout.overlaps(box(500, 500, 600, 520)), false);
  });

  it("birden çok hücreye yayılan geniş kutuları da bulur", () => {
    const layout = new LabelLayout(64);
    layout.add(box(10, 10, 400, 30));
    assert.equal(layout.overlaps(box(300, 20, 320, 40)), true);
  });
});
