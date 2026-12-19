"""Retrieve the official Lee Canyon snow-report section; never infer a season from navigation."""
import datetime
import json
import pathlib
import re
from html.parser import HTMLParser

URL = "https://www.leecanyonlv.com/weather/"
PATH = pathlib.Path("data/lee-canyon-snow.json")
HEADINGS = {f"h{i}" for i in range(1, 7)}


class SnowReportSection(HTMLParser):
    """Extract the first Snow Report heading's content, up to the next heading."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.heading = None
        self.heading_parts = []
        self.active = False
        self.done = False
        self.parts = []
        self.ignored = None

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "template", "nav"}:
            if not self.ignored:
                self.ignored = tag
            return
        if self.ignored or self.done:
            return
        if tag in HEADINGS:
            if self.active:
                self.active = False
                self.done = True
                return
            self.heading = tag
            self.heading_parts = []

    def handle_endtag(self, tag):
        if self.ignored:
            if tag == self.ignored:
                self.ignored = None
            return
        if tag == self.heading:
            if " ".join(" ".join(self.heading_parts).split()).casefold() == "snow report":
                self.active = True
            self.heading = None

    def handle_data(self, data):
        if self.ignored or self.done:
            return
        if self.heading:
            self.heading_parts.append(data)
        elif self.active and len(self.parts) < 200:
            self.parts.append(data)


def parse_report(html, checked_at):
    report = {
        "source": URL, "checked_at": checked_at, "season": "Unverified",
        "lifts_open": None, "lifts_total": None,
        "trails_open": None, "trails_total": None,
        "ski_base_inches": None, "snowfall_24h_inches": None,
        "snowfall_48h_inches": None, "season_total_inches": None,
        "note": "Resort information could not be verified automatically. See official report."
    }
    parser = SnowReportSection()
    parser.feed(html)
    segment = " ".join(" ".join(parser.parts).split())[:1500]
    # Only recognize an explicit operations statement in the report, never menu/footer text.
    winter = re.search(r"(?<!not )\bopen\s+daily\s+for\s+winter\s+operations\b", segment, re.I)
    if not winter:
        return report
    report["season"] = "Winter ski and snowboard operations"
    for metric in ("lifts", "trails"):
        matches = re.findall(r"(?<!\d)(\d+)\s*/\s*(\d+)\s*" + metric + r"\s+open\b", segment, re.I)
        if len(set(matches)) == 1:
            opened, total = map(int, matches[0])
            if 0 <= opened <= total and total > 0:
                report[metric + "_open"], report[metric + "_total"] = opened, total
    for key, label in {
        "snowfall_24h_inches": r"24\s*hr",
        "snowfall_48h_inches": r"48\s*hr",
        "season_total_inches": r"season\s+total",
        "ski_base_inches": r"(?:ski\s+)?base\s+depth"
    }.items():
        # A numeral must have an explicit inch unit and the exact metric label.
        matches = re.findall(r"(?<![\d.\-])(\d+(?:\.\d+)?)\s*(?:[\"″”]|inches\b|in\b)\s*" + label + r"\b", segment, re.I)
        if len(set(matches)) == 1:
            report[key] = float(matches[0])
    report["note"] = "Official resort snow report. Missing measurements are not reported."
    return report


def main():
    import requests
    checked_at = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    try:
        response = requests.get(URL, timeout=25, headers={"User-Agent": "Mozilla/5.0 (compatible; VegasSkiShuttleReport/1.0)"})
        response.raise_for_status()
        report = parse_report(response.text, checked_at)
    except Exception as exc:
        print("Report retrieval failed:", type(exc).__name__)
        report = parse_report("", checked_at)
    PATH.parent.mkdir(parents=True, exist_ok=True)
    PATH.write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
