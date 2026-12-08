"""Read a process-export workbook by streaming XML; write WGG-only CSV data."""
import argparse
import csv
import datetime as dt
import json
import pathlib
import posixpath
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
ROW_TAG = "{" + NS["m"] + "}row"


def timestamp(value):
    return dt.datetime.fromisoformat(value.replace("Z", "+00:00"))


def cell_value(cell):
    kind = cell.attrib.get("t")
    if kind == "inlineStr":
        return "".join(cell.find("m:is", NS).itertext())
    if kind == "s":
        raise ValueError("Unexpected shared-string cells; this reader requires the platform's inline-string export.")
    return cell.findtext("m:v", default="", namespaces=NS)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input")
    parser.add_argument("--output", required=True)
    parser.add_argument("--start", required=True)
    parser.add_argument("--end", required=True)
    options = parser.parse_args()
    start, end = timestamp(options.start), timestamp(options.end)
    if start.tzinfo is None or end.tzinfo is None or end < start:
        raise ValueError("Explicit time zones and an ordered time window are required.")
    source, output = pathlib.Path(options.input).resolve(), pathlib.Path(options.output).resolve()
    if source == output:
        raise ValueError("Output cannot overwrite the source workbook.")
    output.parent.mkdir(parents=True, exist_ok=True)
    info = {"source": str(source), "output": str(output), "start": options.start, "end": options.end,
            "totalDataRowsScanned": 0, "wggRowsInWindow": 0, "invalidTimestamps": 0,
            "payloadInvalidJsonRows": 0, "payloadAtExcelLimitRows": 0}
    users, limited_fields, invalid_payload_codes = Counter(), Counter(), Counter()
    with zipfile.ZipFile(source) as archive:
        rels = {item.attrib["Id"]: item.attrib["Target"] for item in ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))}
        sheets = ET.fromstring(archive.read("xl/workbook.xml")).findall("m:sheets/m:sheet", NS)
        paths = []
        for sheet in sheets:
            if not sheet.attrib["name"].startswith("行为明细"):
                continue
            relation = sheet.attrib["{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"]
            target = posixpath.normpath(posixpath.join("xl", rels[relation])).lstrip("/")
            paths.append((sheet.attrib["name"], target))
        info["behaviorSheets"] = [name for name, _ in paths]
        headers = None
        with output.open("w", encoding="utf-8-sig", newline="") as destination:
            writer = csv.writer(destination, quoting=csv.QUOTE_ALL)
            for _, target in paths:
                with archive.open(target) as stream:
                    first = True
                    for _, row in ET.iterparse(stream, events=("end",)):
                        if row.tag != ROW_TAG:
                            continue
                        values = [cell_value(cell) for cell in row.findall("m:c", NS)]
                        if first:
                            first = False
                            if headers is None:
                                headers = values
                                for required in ["username", "clientTsUTC", "payload", "functionalCode"]:
                                    if required not in headers:
                                        raise ValueError("Missing required export column " + required)
                                writer.writerow(headers)
                            elif values != headers:
                                raise ValueError("Behavior sheets have different headers.")
                            row.clear()
                            continue
                        info["totalDataRowsScanned"] += 1
                        if len(values) != len(headers):
                            raise ValueError("Unexpected missing cells in exported data row.")
                        record = dict(zip(headers, values))
                        username = record["username"]
                        if not re.fullmatch(r"wgg\d+", username, re.IGNORECASE):
                            row.clear()
                            continue
                        try:
                            at = timestamp(record["clientTsUTC"])
                        except ValueError:
                            info["invalidTimestamps"] += 1
                            row.clear()
                            continue
                        if at < start or at > end:
                            row.clear()
                            continue
                        info["wggRowsInWindow"] += 1
                        users[username] += 1
                        for field, value in record.items():
                            if len(value.encode("utf-16-le")) // 2 >= 32767:
                                limited_fields[field] += 1
                                if field == "payload":
                                    info["payloadAtExcelLimitRows"] += 1
                        try:
                            json.loads(record["payload"] or "{}")
                        except ValueError:
                            info["payloadInvalidJsonRows"] += 1
                            invalid_payload_codes[record["functionalCode"]] += 1
                        writer.writerow(values)
                        row.clear()
    info.update({"wggUserCount": len(users), "wggRowsByUsername": dict(sorted(users.items())),
                 "fieldsAtExcelLimit": dict(limited_fields), "invalidPayloadByCode": dict(invalid_payload_codes)})
    metadata = output.with_suffix(".metadata.json")
    metadata.write_text(json.dumps(info, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(info, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
