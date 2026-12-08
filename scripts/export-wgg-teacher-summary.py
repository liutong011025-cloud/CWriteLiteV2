"""Export teacher-facing CSV views from the verified two-day analysis."""
import csv
import json
import pathlib

root = pathlib.Path(__file__).resolve().parent.parent
out = root / "outputs/activity-20261025"
report = json.loads((out / "wgg-two-day-report.json").read_text(encoding="utf-8"))
names = json.loads((root / "outputs/activity-20261024/wgg-name-map.json").read_text(encoding="utf-8"))
users = {item["username"]: item for item in report["users"]}
headers = ["姓名", "账号", "两天状态", "有记录日期", "两天有效操作", "10月24日有效操作", "10月25日有效操作", "去重保存角色卡", "写作与修改段数", "去重正式保存作品"]
full_rows, no_record_rows = [], []
for username, name in sorted(names.items()):
    user = users.get(username)
    if user is None:
        full_rows.append([name, username, "本次导出未见记录", "", "", "", "", "", "", ""])
        no_record_rows.append([name, username, "本次导出未见记录"])
        continue
    dates = "、".join(day["date"] for day in user["byDay"] if day["observedEvents"] > 0)
    status = "有记录（未见计入统计的有效操作）" if user["meaningfulOperations"] == 0 else "有记录"
    full_rows.append([name, username, status, dates, user["meaningfulOperations"],
                      user["byDay"][0]["meaningfulOperations"] if user["byDay"][0]["observedEvents"] else "",
                      user["byDay"][1]["meaningfulOperations"] if user["byDay"][1]["observedEvents"] else "",
                      user["distinctSavedCharacters"], user["writingEditSegments"], user["distinctCompletedWorks"]])


def write_csv(filename, columns, rows):
    target = out / filename
    with target.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(columns)
        writer.writerows(rows)
    with target.open(encoding="utf-8-sig", newline="") as stream:
        restored = list(csv.reader(stream))
    assert len(restored) == len(rows) + 1
    assert restored[0] == columns
    return target


full_path = write_csv("wgg-32-student-summary.csv", headers, full_rows)
missing_path = write_csv("wgg-no-record.csv", ["姓名", "账号", "状态"], no_record_rows)
assert len(full_rows) == 32
assert len(no_record_rows) == 17
assert sum(row[4] for row in full_rows if isinstance(row[4], int)) == report["meaningfulOperations"]
assert sum(1 for row in full_rows if row[2].startswith("有记录")) == report["observedUsers"]
assert all(all(value == "" for value in row[3:]) for row in full_rows if row[2] == "本次导出未见记录")

notes = """WGG 两天平台使用统计说明

范围：北京时间2026年10月24日00:00:00—10月25日21:41:48.371，包含起止时刻。10月24日从零点开始，不沿用此前单日分析的上午10点起点。仅核对老师提供的WGG01—WGG32名单，使用两份平台导出Excel，按事件唯一编号去重。

概况：32人中15人有记录，17人本次导出未见记录；合计18,532条记录、5,572次有效操作。24日有14人、15,762条记录；25日有5人、2,770条记录。

覆盖缺口：10月24日22:53:39.691—23:04:55.728存在约11分16秒的录制空档。第二批在25日21:41:43.448停止，导出截止比停止时间晚约4.9秒。离线补传或记录失败也可能造成遗漏。“未见记录”不等于确认没有使用。

空白与0：日期按北京时间事件发生日期。未见记录的同学，其指标留空；某日无记录时，该日操作也留空。0表示已有记录中没有符合该项口径的操作。徐铸齐（wgg19）有记录，但有效操作为0。

有效操作：学生主动构思、写作、修改、AI求助、查看或处理AI建议，以及成功保存角色卡、正式保存作品和提交同伴反馈。排除一般导航、停顿、自动保存和提示、AI返回结果、强制段落检查、失败操作及仅预览或点击导出。

保存数量：角色卡与正式保存作品均按对象ID去重，重复保存只计一次。角色卡包含保存的预设卡，不称为原创角色数。写作与修改段数是记录的输入或修改片段，包括粘贴和AI辅助修改，不是字数或完成段落数。

解释限制：操作次数不代表作文质量、能力、动机、在线时长或实际投入时长。没有统一任务分母，因此不计算完成率。

复核：独立汇总的用户数、记录数、操作次数、各日操作、写作修改与去重保存数量一致。Excel有140个长payload单元格被截断；本表使用的状态、编码、变化量和对象ID另有独立列。

本次输出不包含学生作文正文、角色描述、生成提示词、密码或账号以外的联系方式。
"""
(out / "README-统计说明.txt").write_text(notes, encoding="utf-8-sig")
print(json.dumps({"files": [str(full_path), str(missing_path), str(out / "README-统计说明.txt")], "rosterRows": len(full_rows), "noRecordRows": len(no_record_rows), "meaningfulOperations": report["meaningfulOperations"], "validation": "passed"}, ensure_ascii=True, indent=2))
