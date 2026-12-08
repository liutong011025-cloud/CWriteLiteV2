"""Independent streamed CSV aggregation to verify the two-day JSON analysis."""
import csv
import datetime as dt
import json
import pathlib
from collections import Counter, defaultdict

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "outputs/activity-20261025"
csv.field_size_limit(10_000_000)
catalog = {item["code"]: item["category"] for item in json.loads((ROOT / "lib/process-catalog.json").read_text(encoding="utf-8"))}
names = json.loads((ROOT / "outputs/activity-20261024/wgg-name-map.json").read_text(encoding="utf-8"))
expected = json.loads((OUT / "wgg-two-day-report.json").read_text(encoding="utf-8"))
parse = lambda value: dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
start, end = parse(expected["window"]["startInclusive"]), parse(expected["window"]["endInclusive"])
tz = dt.timezone(dt.timedelta(hours=8))
seen, users = set(), set()
events, operations, per_day_ops, per_day_events, edits = Counter(), Counter(), Counter(), Counter(), Counter()
daily_users = defaultdict(set)
characters, works, sessions = defaultdict(set), defaultdict(set), defaultdict(set)
failed = {"failed", "error", "rejected", "cancelled", "canceled"}
writing_codes = {"PROD_TEXT_DRAFT", "PROD_TEXT_EXPAND", "PROD_TEXT_PASTE", "REV_TEXT_EDIT", "REV_AI_TEXT_EDIT"}
evaluation_codes = {"RS_AI_PANEL_INSPECT", "RS_AI_ACCEPT", "RS_AI_REJECT", "RS_AI_DISMISS"}
for filename in ["batch-previous-wgg.csv", "batch-current-wgg.csv"]:
    with (OUT / filename).open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            username = row["username"]
            if username not in names or row["eventUid"] in seen:
                continue
            at = parse(row["clientTsUTC"])
            if at < start or at > end:
                continue
            seen.add(row["eventUid"])
            users.add(username)
            day = at.astimezone(tz).date().isoformat()
            events[username] += 1
            per_day_events[day] += 1
            daily_users[day].add(username)
            if row["sessionId"]:
                sessions[username].add(row["sessionId"])
            try:
                payload = json.loads(row["payload"])
            except ValueError:
                payload = {}
            code = row["functionalCode"]
            category = catalog.get(code)
            status = (row["status"] or payload.get("status") or "").lower()
            if row["origin"] != "student" or category is None or category == "pause_temporal" or status in failed:
                continue
            meaningful = category in {"planning", "independent_writing", "revision"}
            optional = payload.get("constraintType") != "required_gate"
            if category == "ai_help_seeking" and optional:
                meaningful = True
            if code in evaluation_codes and optional:
                meaningful = True
            if code in {"PROD_CHARACTER_SAVE", "PROD_WORK_SAVE"} and status == "success":
                meaningful = True
                target = row["targetId"] or payload.get("targetId")
                if not target:
                    target = (payload.get("character") or {}).get("id") if code == "PROD_CHARACTER_SAVE" else row["workId"] or payload.get("workId")
                if target:
                    (characters if code == "PROD_CHARACTER_SAVE" else works)[username].add(target)
            if code == "SOC_FEEDBACK_SEND" and status == "success":
                meaningful = True
            if meaningful:
                operations[username] += 1
                per_day_ops[(username, day)] += 1
            if code in writing_codes:
                edits[username] += 1

differences = []
for user in expected["users"]:
    username = user["username"]
    actual = {"allRecordedEvents": events[username], "meaningfulOperations": operations[username], "writingEditSegments": edits[username],
              "distinctSavedCharacters": len(characters[username]), "distinctCompletedWorks": len(works[username]), "observedSessions": len(sessions[username])}
    for field, value in actual.items():
        if user[field] != value:
            differences.append({"username": username, "field": field, "report": user[field], "independent": value})
    for daily in user["byDay"]:
        if daily["meaningfulOperations"] != per_day_ops[(username, daily["date"])]:
            differences.append({"username": username, "day": daily["date"], "field": "meaningfulOperations"})
actual_top = sorted(users, key=lambda username: (-operations[username], username))[:10]
if actual_top != [user["username"] for user in expected["top10"]]:
    differences.append({"field": "top10", "independent": actual_top})
if set(names) - users != {user["username"] for user in expected["noRecord"]}:
    differences.append({"field": "noRecord"})
assert len(seen) == expected["eventCount"]
assert len(users) == expected["observedUsers"]
assert sum(operations.values()) == expected["meaningfulOperations"]
result = {"passed": not differences, "differences": differences, "eventCount": len(seen), "observedUsers": len(users),
          "noRecordUsers": len(set(names) - users), "meaningfulOperations": sum(operations.values()), "top10": actual_top,
          "days": [{"date": day, "events": per_day_events[day], "users": len(daily_users[day]), "meaningfulOperations": sum(value for (username, value_day), value in per_day_ops.items() if value_day == day)} for day in sorted(daily_users)]}
(OUT / "independent-verification.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
print(json.dumps(result, indent=2))
if differences:
    raise SystemExit(1)
