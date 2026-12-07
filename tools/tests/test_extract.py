"""tools/extract.py testleri. Çalıştırma: ``python -m unittest discover -s tools/tests``."""

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))

import extract  # noqa: E402  (betik klasörü yola eklendikten sonra)


class ReadStringTest(unittest.TestCase):
    def test_escapes_and_nested_parentheses(self) -> None:
        self.assertEqual(extract.read_string(r"(a\(b\)c)", 0), ("a(b)c", 9))
        self.assertEqual(extract.read_string("(a(b)c) x", 0), ("a(b)c", 7))

    def test_octal_escape(self) -> None:
        self.assertEqual(extract.read_string(r"(\101\102)", 0)[0], "AB")

    def test_unterminated_string_fails(self) -> None:
        with self.assertRaises(ValueError):
            extract.read_string("(açık", 0)


class TokenizeTest(unittest.TestCase):
    def test_kinds(self) -> None:
        tokens = list(extract.tokenize("12 -3.5 M (quake)[7 11 0]xS % yorum\n{1 2 add} K"))
        self.assertEqual(
            [(t.kind, t.value) for t in tokens],
            [
                ("number", 12.0),
                ("number", -3.5),
                ("operator", "M"),
                ("string", "quake"),
                ("array", [7.0, 11.0, 0.0]),
                ("operator", "xS"),
                ("operator", "{proc}"),
                ("operator", "K"),
            ],
        )


# Bir daire (eğrili yol), bir yeşil çizgi ve dairenin altına sarı bir başlık
SYNTHETIC_PAGE = """
N 0 0 1000 800 rp C 0 0 0 1 scol L
1 1 1 1 scol N 100 96 M 102 96 104 98 104 100 -c 104 102 102 104 100 104 -c
98 104 96 102 96 100 -c 96 98 98 96 100 96 -c C : O ; 0 0 0 1 scol K
0 0.5 0 1 scol N 100 100 M 300 300 I K
N 300 296 M 302 296 304 298 304 300 -c 304 302 302 304 300 304 -c
298 304 296 302 296 300 -c 296 298 298 296 300 296 -c C K
1 1 0 1 scol 86 117 M (amiga)[7 7 4 7 0]xS
"""


class InterpreterTest(unittest.TestCase):
    def setUp(self) -> None:
        self.page = extract.PageInterpreter().run(extract.tokenize(SYNTHETIC_PAGE))

    def test_page_size_from_background(self) -> None:
        self.assertEqual((self.page.width, self.page.height), (1000.0, 800.0))

    def test_circles_lines_and_texts(self) -> None:
        self.assertEqual(self.page.circles[0], extract.Circle(100.0, 100.0, 4.0))
        self.assertEqual(len(self.page.circles), 2)
        self.assertEqual(self.page.lines, [extract.Line(100.0, 100.0, 300.0, 300.0, extract.GREEN)])
        self.assertEqual(self.page.texts[0].text, "amiga")
        self.assertEqual(self.page.texts[0].color, extract.YELLOW)

    def test_build_universe_links_titles_and_edges(self) -> None:
        universe, report = extract.build_universe(self.page, {"CreationDate": "9/15/2002 1:02:03"})
        nodes = universe["nodes"]
        assert isinstance(nodes, list)
        self.assertEqual(nodes[0]["title"], "amiga")
        self.assertNotIn("title", nodes[1])
        self.assertEqual(universe["edges"], [[0, 1]])
        self.assertEqual(report["unmatched_labels"], [])
        meta = universe["meta"]
        assert isinstance(meta, dict)
        self.assertEqual(meta["created"], "2002-09-15")


class LabelScoreTest(unittest.TestCase):
    def test_label_must_be_below_the_circle(self) -> None:
        label = extract.Text(86, 117, "amiga", [7, 7, 4, 7, 0], extract.YELLOW)
        self.assertIsNotNone(extract.label_score(label, extract.Circle(100, 100, 4)))
        self.assertIsNone(extract.label_score(label, extract.Circle(100, 130, 4)))  # altında
        self.assertIsNone(extract.label_score(label, extract.Circle(200, 100, 4)))  # çok yanda

    def test_tiny_circles_are_penalised(self) -> None:
        label = extract.Text(86, 117, "amiga", [7, 7, 4, 7, 0], extract.YELLOW)
        big = extract.label_score(label, extract.Circle(100, 100, 4))
        tiny = extract.label_score(label, extract.Circle(100, 102, 1.5))
        assert big is not None and tiny is not None
        self.assertLess(big, tiny)


class IsoDateTest(unittest.TestCase):
    def test_formats(self) -> None:
        self.assertEqual(extract.iso_date("9/15/2002 3:15:20"), "2002-09-15")
        self.assertEqual(extract.iso_date("bilinmiyor"), "bilinmiyor")


SOURCE = ROOT / "source" / "eksi-universe-2002.ps"
COMMITTED = ROOT / "site" / "data" / "universe.json"


@unittest.skipUnless(SOURCE.exists() and COMMITTED.exists(), "kaynak dosyalar yok")
class RealFileTest(unittest.TestCase):
    """Depodaki veri, kaynak PostScript'ten yeniden üretilebilir olmalı."""

    def test_output_matches_committed_json(self) -> None:
        universe, report, _page = extract.extract(SOURCE)
        self.assertEqual(report["unmatched_labels"], [])
        self.assertEqual(extract.render_json(universe), COMMITTED.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
