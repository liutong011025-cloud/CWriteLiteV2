"""Read only the small batch-metadata sheet of platform XLSX exports."""
import argparse
import json
import pathlib
import posixpath
import sys
import zipfile
import xml.etree.ElementTree as ET

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def inspect(source):
    with zipfile.ZipFile(source) as archive:
        rels = {item.attrib["Id"]: item.attrib["Target"] for item in ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))}
        sheets = ET.fromstring(archive.read("xl/workbook.xml")).findall("m:sheets/m:sheet", NS)
        sheet = next(item for item in sheets if item.attrib["name"] == "批次与口径")
        relation = sheet.attrib["{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"]
        target = posixpath.normpath(posixpath.join("xl", rels[relation])).lstrip("/")
        cells = {}
        for cell in ET.fromstring(archive.read(target)).findall("m:sheetData/m:row/m:c", NS):
            value = "".join(cell.find("m:is", NS).itertext()) if cell.attrib.get("t") == "inlineStr" else cell.findtext("m:v", default="", namespaces=NS)
            cells[cell.attrib["r"]] = value
        return {"source": str(pathlib.Path(source).resolve()), "sheetNames": [item.attrib["name"] for item in sheets],
                "metadataSheet": sheet.attrib["name"], "recordingId": cells.get("B2"), "startedAtUTC": cells.get("B3"),
                "stoppedAtUTC": cells.get("B4"), "exportCutoffUTC": cells.get("B5"), "exportedEventCount": int(cells.get("B6", "0")),
                "studentFilter": cells.get("B7"), "includesTony": cells.get("B8") == "1", "codingVersion": cells.get("B9")}


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument("inputs", nargs="+")
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    data = [inspect(source) for source in args.inputs]
    output = pathlib.Path(args.output).resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(data, ensure_ascii=False, indent=2))
