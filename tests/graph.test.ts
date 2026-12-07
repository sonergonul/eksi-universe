import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { bkzReceivedFromRadius, buildGraph, slugFor, type UniverseFile } from "../src/data/graph.js";

const fixture: UniverseFile = {
  meta: {
    name: "test",
    description: "",
    author: "",
    created: "2002-09-15",
    creator: "",
    source: "",
    page: { width: 100, height: 100 },
    units: "",
    edge_direction: "",
    stats: {
      nodes: 5,
      circles: 4,
      ghost_nodes: 1,
      titled_nodes: 2,
      untitled_linked_nodes: 1,
      isolated_nodes: 1,
      offpage_nodes: 1,
      edges: 4,
      source_nodes: 3,
      mutual_pairs: 1,
    },
  },
  nodes: [
    { id: 0, x: 10, y: 10, r: 7.5, title: "quake" },
    { id: 1, x: 20, y: 30, r: 3.5, title: "quake 3 arena" },
    { id: 2, x: 40, y: 50, r: 1.5 },
    { id: 3, x: 90, y: 90, r: 1.5 },
    { id: 4, x: -50, y: 10, r: 0, ghost: true },
  ],
  edges: [
    [0, 1],
    [0, 2],
    [1, 0],
    [2, 4],
  ],
};

describe("buildGraph", () => {
  const graph = buildGraph(fixture);

  it("kenarları yönüyle birlikte komşuluk listelerine dağıtır", () => {
    assert.deepEqual(graph.nodes[0]!.outgoing, [1, 2]);
    assert.deepEqual(graph.nodes[0]!.incoming, [1]);
    assert.deepEqual(graph.nodes[2]!.incoming, [0]);
    assert.equal(graph.nodes[0]!.degree, 3);
    assert.deepEqual([...graph.edgePairs], [0, 1, 0, 2, 1, 0, 2, 4]);
  });

  it("düğüm türlerini belirler", () => {
    assert.deepEqual(
      graph.nodes.map((n) => n.kind),
      ["titled", "titled", "linked", "star", "ghost"],
    );
  });

  it("isimli başlıkları önem sırasına dizer", () => {
    assert.deepEqual(
      graph.titled.map((n) => n.title),
      ["quake", "quake 3 arena"],
    );
  });

  it("adres yollarını üretir ve bulur", () => {
    assert.equal(graph.nodes[1]!.slug, "b/quake-3-arena");
    assert.equal(graph.nodes[2]!.slug, "n/2");
    assert.equal(graph.bySlug.get("b/quake-3-arena")?.id, 1);
  });
});

describe("bkzReceivedFromRadius", () => {
  it("2002 formülünü tersine çevirir: R = alınan div 2 + 2, ölçülen yarıçap R − 0,5", () => {
    assert.deepEqual(bkzReceivedFromRadius(1.5), { min: 0, max: 1 });
    assert.deepEqual(bkzReceivedFromRadius(3.5), { min: 4, max: 5 });
    assert.deepEqual(bkzReceivedFromRadius(43.5), { min: 84, max: 85 });
  });

  it("sayfa dışı uçlar için tahmin yapmaz", () => {
    const graph = buildGraph(fixture);
    assert.equal(graph.nodes[4]!.bkzReceived2002, null);
    assert.deepEqual(graph.nodes[0]!.bkzReceived2002, { min: 12, max: 13 });
  });
});

describe("slugFor", () => {
  it("Türkçe karakterleri ve boşlukları adrese uygun yazar", () => {
    assert.equal(slugFor(7, "ekşi sözlük"), "b/ek%C5%9Fi-s%C3%B6zl%C3%BCk");
    assert.equal(slugFor(7, null), "n/7");
  });
});

describe("universe.json (gerçek veri)", async () => {
  const path = new URL("../../../site/data/universe.json", import.meta.url);
  const graph = buildGraph(JSON.parse(await readFile(path, "utf8")) as UniverseFile);

  it("bilinen sayılarla tutarlı", () => {
    assert.equal(graph.titled.length, 679);
    assert.equal(graph.edgePairs.length / 2, 1354);
    assert.equal(graph.nodes.filter((n) => n.kind !== "ghost").length, 9741);
    assert.equal(graph.meta.stats.titled_nodes, graph.titled.length);
  });

  it("en çok bkz veren başlık 'bu sozlukteki en iyi entryler'", () => {
    const top = [...graph.titled].sort((a, b) => b.outgoing.length - a.outgoing.length)[0]!;
    assert.equal(top.title, "bu sozlukteki en iyi entryler");
    assert.equal(top.outgoing.length, 67);
  });

  it("2002'de en çok bkz alan başlık 'ingilizce' (84–85)", () => {
    const top = [...graph.titled].sort((a, b) => b.bkzReceived2002!.min - a.bkzReceived2002!.min)[0]!;
    assert.equal(top.title, "ingilizce");
    assert.deepEqual(top.bkzReceived2002, { min: 84, max: 85 });
  });

  it("dairelerin hepsinin yarıçapı formüle tam oturur (x,5)", () => {
    const circles = graph.nodes.filter((n) => n.kind !== "ghost");
    assert.ok(circles.every((n) => n.r % 1 === 0.5));
  });

  it("her başlığın adresi benzersiz", () => {
    assert.equal(graph.bySlug.size, graph.nodes.length);
  });
});
