import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dragMode, sheetStops, snapTarget } from "../src/ui/bottom-sheet.js";

describe("sheetStops", () => {
  it("telefon yüksekliğinde üç durak sıralıdır", () => {
    const stops = sheetStops(760);
    assert.equal(stops.collapsed, 88);
    assert.equal(stops.half, Math.round(760 * 0.42));
    assert.equal(stops.full, 760 - 56);
    assert.ok(stops.collapsed < stops.half && stops.half < stops.full);
  });

  it("kısa ekranda yarım durak tam duraktan büyük olmaz", () => {
    const stops = sheetStops(200);
    assert.ok(stops.half <= stops.full);
    assert.ok(stops.collapsed <= stops.half);
  });
});

describe("snapTarget", () => {
  const stops = sheetStops(760);

  it("yavaş bırakınca en yakın durağa gider", () => {
    assert.equal(snapTarget(100, 0, stops), "collapsed");
    assert.equal(snapTarget(stops.half + 20, 0.1, stops), "half");
    assert.equal(snapTarget(stops.full - 10, 0, stops), "full");
  });

  it("yukarı fırlatınca bir üst durağa geçer", () => {
    assert.equal(snapTarget(stops.collapsed + 20, -1, stops), "half");
    assert.equal(snapTarget(stops.half + 5, -1, stops), "full");
  });

  it("aşağı fırlatınca bir alt durağa geçer", () => {
    assert.equal(snapTarget(stops.full - 30, 1, stops), "half");
    assert.equal(snapTarget(stops.half - 5, 1, stops), "collapsed");
  });

  it("en uçta fırlatma en yakın durakta kalır", () => {
    assert.equal(snapTarget(stops.full, -2, stops), "full");
    assert.equal(snapTarget(stops.collapsed, 2, stops), "collapsed");
  });
});

describe("dragMode", () => {
  const content = { onHandle: false, scrollTop: 0, scrollable: true };

  it("tam açık değilken her yerden her yöne sürükleme paneli taşır", () => {
    for (const state of ["collapsed", "half"] as const) {
      assert.equal(dragMode(state, { ...content, dy: -5 }), "sheet");
      assert.equal(dragMode(state, { ...content, dy: 5 }), "sheet");
      assert.equal(dragMode(state, { ...content, dy: 5, scrollTop: 120 }), "sheet");
    }
  });

  it("tam açıkken en üstteki içerikte aşağı çekmek paneli indirir", () => {
    assert.equal(dragMode("full", { ...content, dy: 4 }), "sheet");
  });

  it("tam açıkken yukarı itmek ya da kaydırılmış içerikte çekmek içeriği kaydırır", () => {
    assert.equal(dragMode("full", { ...content, dy: -4 }), "scroll");
    assert.equal(dragMode("full", { ...content, dy: 4, scrollTop: 80 }), "scroll");
  });

  it("tam açıkken tutamaç ve kısa içerik her zaman paneli taşır", () => {
    assert.equal(dragMode("full", { ...content, onHandle: true, dy: -4, scrollTop: 80 }), "sheet");
    assert.equal(dragMode("full", { ...content, scrollable: false, dy: -4 }), "sheet");
  });
});
