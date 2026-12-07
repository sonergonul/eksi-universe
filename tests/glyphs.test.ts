import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decodeText, glyphFromSeed, GLYPHS, hashInt } from "../src/matrix/glyphs.js";

describe("decodeText", () => {
  const text = "quake 3 arena";

  it("ilerleme 1 iken metni olduğu gibi verir", () => {
    assert.equal(decodeText(text, 1, 0), text);
  });

  it("ilerleme 0 iken harfleri karıştırır ama boşlukları ve uzunluğu korur", () => {
    const scrambled = decodeText(text, 0, 0);
    assert.equal(scrambled.length, text.length);
    assert.equal(scrambled[5], " ");
    assert.notEqual(scrambled, text);
  });

  it("harfler soldan sağa yerine oturur", () => {
    const half = decodeText("abcdef", 0.5, 0);
    assert.equal(half.slice(0, 3), "abc");
  });
});

describe("hashInt / glyphFromSeed", () => {
  it("aynı girdiye hep aynı sonucu verir", () => {
    assert.equal(hashInt(42), hashInt(42));
    assert.notEqual(hashInt(42), hashInt(43));
  });

  it("glif setinden bir harf seçer", () => {
    for (let seed = 0; seed < 200; seed++) assert.ok(GLYPHS.includes(glyphFromSeed(seed)));
  });
});
