import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildGraph, type UniverseFile } from "../src/data/graph.js";
import { normalizeTitle, searchTitles } from "../src/data/search.js";

describe("normalizeTitle", () => {
  it("Türkçe karakterleri sadeleştirir, küçültür ve boşlukları tekler", () => {
    assert.equal(normalizeTitle("  Ekşi   SÖZLÜK İzmir ığdır "), "eksi sozluk izmir igdir");
    assert.equal(normalizeTitle("ÇAĞRI"), "cagri");
  });
});

/** İsimli başlıklardan bir graf; `degrees[i]` kadar bkz, isimsiz bir hedef düğüme verilir. */
function graphWithTitles(titles: string[], degrees: number[] = []) {
  const sink = titles.length;
  const file: UniverseFile = {
    meta: {} as UniverseFile["meta"],
    nodes: [
      ...titles.map((title, id) => ({ id, x: id, y: id, r: 2, title })),
      { id: sink, x: 0, y: 0, r: 1 },
    ],
    edges: degrees.flatMap((count, id) => Array.from({ length: count }, (): [number, number] => [id, sink])),
  };
  return buildGraph(file);
}

describe("searchTitles", () => {
  const graph = graphWithTitles(["amiga", "commodore amiga", "pragmatik amigalar", "atari"]);

  it("önce baştan, sonra kelime başından, sonra içinden eşleşenler", () => {
    assert.deepEqual(
      searchTitles(graph.titled, "amiga").map((n) => n.title),
      ["amiga", "commodore amiga", "pragmatik amigalar"],
    );
  });

  it("Türkçe karakterli sorguyu da bulur", () => {
    assert.deepEqual(
      searchTitles(graph.titled, "ATARİ").map((n) => n.title),
      ["atari"],
    );
  });

  it("boş sorguda ve sınırda doğru davranır", () => {
    assert.deepEqual(searchTitles(graph.titled, "   "), []);
    assert.equal(searchTitles(graph.titled, "a", 2).length, 2);
  });

  it("aynı eşleşme türünde çok bkz'si olan önce gelir", () => {
    const g = graphWithTitles(["quake 2", "quake 3"], [0, 3]);
    assert.equal(searchTitles(g.titled, "quake")[0]!.title, "quake 3");
  });
});
