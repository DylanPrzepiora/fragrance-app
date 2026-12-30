#!/usr/bin/env python3
"""Refresh data/10ml.json from the 10ML Fragrance Index.

Fragrances 10ML has since dropped are kept, and so are the ids that saved ratings point to.
Our own entries are in other files and are not touched. Takes about 6 minutes, because it goes slowly on purpose.

    python3 tools/update_perfumes.py                  # fetch from 10ML
    python3 tools/update_perfumes.py --save raw.jsonl # also keep the raw answers
    python3 tools/update_perfumes.py --from raw.jsonl # rebuild from saved answers

10ML asks people to email contact@10ml.com before heavy use. Run this now and then, not daily.
"""

import argparse
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

API = "https://mcp.10ml.com/api/v1/"
DATA = Path(__file__).resolve().parent.parent / "data" / "10ml.json"
PAUSE = 0.9  # seconds between requests

# Column order in 10ml.json. SOURCE_ID is only there when it differs from ID.
(
    ID,
    NAME,
    HOUSE,
    YEAR,
    STRENGTH,
    GENDER,
    TYPE,
    KNOWN,
    ACCORDS,
    TOP,
    MIDDLE,
    BASE,
    LONGEVITY,
    PROJECTION,
    SOURCE_ID,
) = range(15)


def get(path, **params):
    url = API + path + "?" + urllib.parse.urlencode(params)
    request = urllib.request.Request(url, headers={"User-Agent": "fragrance-app"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=40) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code in (401, 403) or attempt == 3:
                raise
            time.sleep(15 * (attempt + 1))


def pages(path, **params):
    cursor = None
    while True:
        page = get(path, **params, **({"cursor": cursor} if cursor else {}))
        results = page.get("results") or page.get("houses") or []
        yield from results
        cursor = page.get("next_cursor")
        if not cursor or not results:
            return
        time.sleep(PAUSE)


def main():
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--from", dest="source", type=Path, help="rebuild from saved answers")
    parser.add_argument("--save", type=Path, help="keep the raw answers in this file")
    args = parser.parse_args()

    old = json.loads(DATA.read_text(encoding="utf-8"))
    by_source = {(row[SOURCE_ID] if len(row) > SOURCE_ID else row[ID]): row for row in old}
    house_type = {row[HOUSE]: row[TYPE] for row in old}

    if args.source:
        fetched = [json.loads(line) for line in args.source.read_text(encoding="utf-8").splitlines()]
    else:
        fetched = list(pages("perfumes", limit=20, format="detailed"))
        house_type.update({h["name"]: h["type"] for h in pages("houses", limit=50)})
    if len(fetched) < len(old) * 0.9:
        raise SystemExit(f"Only got {len(fetched)} fragrances, so nothing was changed.")
    if args.save:
        args.save.write_text(
            "".join(json.dumps(x, ensure_ascii=False) + "\n" for x in fetched), encoding="utf-8"
        )

    seen = {x["id"] for x in fetched}
    rows = [row for source, row in by_source.items() if source not in seen]
    kept = len(rows)
    for x in fetched:
        before = by_source.get(x["id"])
        notes = x.get("pyramid") or {}
        row = [
            before[ID] if before else x["id"],
            x["name"],
            x["house"],
            x.get("year") or 0,
            x.get("concentration") or "",
            x["gender"][0],
            house_type.get(x["house"], ""),
            before[KNOWN] if before else 0,
            x["accords"],
            notes.get("top") or [],
            notes.get("heart") or [],
            notes.get("base") or [],
            x.get("longevity") or 0,
            x.get("projection") or 0,
        ]
        if row[ID] != x["id"]:
            row.append(x["id"])
        rows.append(row)

    lines = (json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows)
    DATA.write_text("[\n" + ",\n".join(lines) + "\n]", encoding="utf-8")
    print(f"{len(rows)} fragrances: {len(seen - by_source.keys())} new, {kept} not at 10ML and kept")


if __name__ == "__main__":
    main()
