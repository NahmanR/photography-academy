#!/usr/bin/env python3
"""Parse the authoritative Hebrew Markdown curriculum into browser-ready data."""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from urllib.parse import parse_qs, urlparse


def plain(value: str) -> str:
    value = re.sub(r"<a\s+[^>]*></a>", "", value)
    value = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", value)
    value = value.replace("**", "").replace("\\|", "|")
    value = re.sub(r"\s+", " ", value)
    return value.strip(" .\n")


def duration_seconds(value: str | None) -> int | None:
    if not value:
        return None
    parts = [int(part) for part in value.strip().split(":")]
    if len(parts) == 2:
        return parts[0] * 60 + parts[1]
    if len(parts) == 3:
        return parts[0] * 3600 + parts[1] * 60 + parts[2]
    return None


def youtube_id(url: str) -> str | None:
    parsed = urlparse(url)
    if parsed.netloc in {"youtu.be", "www.youtu.be"}:
        return parsed.path.strip("/").split("/")[0] or None
    if "youtube.com" in parsed.netloc:
        if parsed.path == "/watch":
            return parse_qs(parsed.query).get("v", [None])[0]
        if parsed.path.startswith(("/embed/", "/shorts/")):
            return parsed.path.split("/")[2]
    return None


def field(block: str, label: str) -> str:
    match = re.search(rf"^- \*\*{re.escape(label)}:\*\* (.+)$", block, re.M)
    return plain(match.group(1)) if match else ""


def bold_line(block: str, label: str) -> str:
    match = re.search(rf"^\*\*{re.escape(label)}:\*\* (.+)$", block, re.M)
    return plain(match.group(1)) if match else ""


def section(block: str, start: str, end_labels: list[str]) -> str:
    start_match = re.search(rf"^\*\*{re.escape(start)}\*\*\s*$", block, re.M)
    if not start_match:
        return ""
    tail = block[start_match.end():]
    end_positions = []
    for label in end_labels:
        match = re.search(rf"^\*\*{re.escape(label)}(?::|\*\*)", tail, re.M)
        if match:
            end_positions.append(match.start())
    return tail[: min(end_positions) if end_positions else len(tail)].strip()


def parse_segments(value: str) -> list[dict]:
    segments = []
    pattern = re.compile(
        r"\[([0-9:]+)\]\((https://www\.youtube\.com/watch\?[^)]+[?&]t=(\d+)[^)]*)\)"
        r"\s+עד\s+([0-9:]+)"
    )
    for match in pattern.finditer(value):
        segments.append({
            "label": f"{match.group(1)}–{match.group(4)}",
            "start": int(match.group(3)),
            "end": duration_seconds(match.group(4)),
            "url": match.group(2),
        })
    return segments


def parse_video(number: int, title: str, url: str, block: str) -> dict:
    metadata = re.search(
        r"^- \*\*ערוץ:\*\* (.*?)\. \*\*שפה:\*\* (.*?)\. "
        r"\*\*תאריך פרסום:\*\* (.*?)\. \*\*רמת הסרטון:\*\* (.*?)(?:\.|$)",
        block,
        re.M,
    )
    durations = re.search(
        r"^- \*\*משך הסרטון המלא:\*\* ([0-9:]+)\. "
        r"\*\*משך שנכלל בשיעור:\*\* ([0-9:]+)\.",
        block,
        re.M,
    )
    parts_match = re.search(r"^- \*\*חלקים מומלצים:\*\* (.+)$", block, re.M)
    parts_raw = parts_match.group(1).strip() if parts_match else ""
    identifier = youtube_id(url)
    return {
        "order": number,
        "id": identifier,
        "title": plain(title),
        "url": url,
        "channel": plain(metadata.group(1)) if metadata else "",
        "language": plain(metadata.group(2)) if metadata else "",
        "publishedAt": plain(metadata.group(3)) if metadata else "",
        "level": plain(metadata.group(4)) if metadata else "",
        "fullDuration": durations.group(1) if durations else "",
        "fullDurationSeconds": duration_seconds(durations.group(1)) if durations else None,
        "selectedDuration": durations.group(2) if durations else "",
        "selectedDurationSeconds": duration_seconds(durations.group(2)) if durations else None,
        "content": field(block, "תוכן"),
        "reason": field(block, "הסיבה לבחירה"),
        "recommendedParts": plain(parts_raw),
        "segments": parse_segments(parts_raw),
        "currencyNote": field(block, "עדכניות והסתייגות"),
        "verification": field(block, "בדיקת פרטי מקור וזמינות מוצהרת"),
        "thumbnail": f"https://i.ytimg.com/vi/{identifier}/hqdefault.jpg" if identifier else "",
    }


def parse_lesson(block: str, module_id: int) -> dict:
    heading = re.search(r"^#### שיעור (\d+): (.+)$", block, re.M)
    if not heading:
        raise ValueError("Lesson block has no heading")
    number = int(heading.group(1))
    metadata = re.search(
        r"\*\*מספר שיעור:\*\* \d+ · \*\*מודול:\*\* \d+, .*? · "
        r"\*\*סוג:\*\* (.*?) · \*\*רמת קושי:\*\* (.*?)\.",
        block,
    )
    overview = re.search(
        r"\*\*נושא מרכזי:\*\* (.*?)\. \*\*תוכנה:\*\* (.*?)\. "
        r"\*\*משך צפייה:\*\* ([0-9:]+)\.",
        block,
    )
    learning = {}
    for source_label, key in [
        ("תקציר והבנת העיקרון", "principle"),
        ("השימוש המקצועי", "professionalUse"),
        ("ניתוח מקצועי", "analysis"),
    ]:
        match = re.search(rf"^- \*\*{source_label}:\*\* (.+)$", block, re.M)
        learning[key] = plain(match.group(1)) if match else ""

    prereq_value = bold_line(block, "ידע מוקדם מומלץ")
    prereqs = [int(item) for item in re.findall(r"\[(\d+)\]", re.search(
        r"^\*\*ידע מוקדם מומלץ:\*\* (.+)$", block, re.M
    ).group(1) if re.search(r"^\*\*ידע מוקדם מומלץ:\*\* (.+)$", block, re.M) else "")]

    concepts_value = bold_line(block, "מושגים מרכזיים")
    concepts = [item.strip() for item in concepts_value.split(",") if item.strip()]

    videos_start = re.search(r"^\*\*סרטוני YouTube לפי סדר הצפייה\*\*\s*$", block, re.M)
    info_start = re.search(r"^\*\*מידע משלים:\*\*", block, re.M)
    videos = []
    if videos_start:
        video_end = info_start.start() if info_start else len(block)
        video_section = block[videos_start.end():video_end]
        headers = list(re.finditer(
            r"^\*\*(\d+)\. \[(.+?)\]\((https://(?:www\.)?youtube\.com/watch\?v=[^)]+)\)\*\*$",
            video_section,
            re.M,
        ))
        for index, match in enumerate(headers):
            body_end = headers[index + 1].start() if index + 1 < len(headers) else len(video_section)
            body = video_section[match.end():body_end]
            videos.append(parse_video(int(match.group(1)), match.group(2), match.group(3), body))

    info = ""
    if info_start:
        info_end = re.search(r"^\*\*סיכום השיעור\*\*", block[info_start.end():], re.M)
        raw = block[info_start.end(): info_start.end() + info_end.start() if info_end else len(block)]
        info = plain(raw)

    summary_block = section(block, "סיכום השיעור", ["קשר לשיעור הבא", "ניווט"])
    summary = [plain(line[2:]) for line in summary_block.splitlines() if line.startswith("- ")]

    return {
        "id": f"lesson-{number}",
        "number": number,
        "title": plain(heading.group(2)),
        "moduleId": module_id,
        "type": plain(metadata.group(1)) if metadata else "",
        "level": plain(metadata.group(2)) if metadata else "",
        "topic": plain(overview.group(1)) if overview else "",
        "software": plain(overview.group(2)) if overview else "",
        "duration": overview.group(3) if overview else "",
        "durationSeconds": duration_seconds(overview.group(3)) if overview else None,
        "learning": learning,
        "importance": bold_line(block, "חשיבות מקצועית"),
        "prerequisitesText": prereq_value,
        "prerequisites": prereqs,
        "concepts": concepts,
        "videos": videos,
        "additionalInfo": info,
        "summary": summary,
        "connectionNext": bold_line(block, "קשר לשיעור הבא"),
        "category": "צילום וקולנועיות" if module_id <= 6 else "עריכה ופוסט־פרודקשן",
    }


def parse_module(block: str) -> tuple[dict, list[dict]]:
    heading = re.search(r"^### מודול (\d+): (.+)$", block, re.M)
    if not heading:
        raise ValueError("Module block has no heading")
    module_id = int(heading.group(1))
    metadata = re.search(
        r"\*\*רמה:\*\* (.*?)\. \*\*שיעורים:\*\* (\d+)\. "
        r"\*\*משך צפייה:\*\* ([0-9:]+)\.",
        block,
    )
    goals_match = re.search(
        r"\*\*מטרות הידע\*\*\s*(.*?)\s*\*\*רצף צפייה מומלץ:\*\*",
        block,
        re.S,
    )
    goals = []
    if goals_match:
        goals = [plain(line[2:]) for line in goals_match.group(1).splitlines() if line.startswith("- ")]

    lesson_anchors = list(re.finditer(r"<a id=\"l(\d+)\"></a>\s*\n#### שיעור", block))
    lessons = []
    for index, anchor in enumerate(lesson_anchors):
        start = anchor.start()
        end = lesson_anchors[index + 1].start() if index + 1 < len(lesson_anchors) else len(block)
        lessons.append(parse_lesson(block[start:end], module_id))

    module = {
        "id": module_id,
        "number": f"{module_id:02d}",
        "title": plain(heading.group(2)),
        "level": plain(metadata.group(1)) if metadata else "",
        "lessonCount": int(metadata.group(2)) if metadata else len(lessons),
        "duration": metadata.group(3) if metadata else "",
        "durationSeconds": duration_seconds(metadata.group(3)) if metadata else None,
        "goals": goals,
        "lessonIds": [lesson["number"] for lesson in lessons],
        "category": "צילום וקולנועיות" if module_id <= 6 else "עריכה ופוסט־פרודקשן",
        "software": sorted({lesson["software"] for lesson in lessons if lesson["software"] != "ללא"}),
    }
    return module, lessons


def parse_schedule(text: str, lessons_by_number: dict[int, dict]) -> list[dict]:
    schedule_start = text.index("## רמה ד׳: מסלול צפייה מומלץ ל־26 שבועות")
    schedule_end = text.index("## בקרת איכות", schedule_start)
    schedule = text[schedule_start:schedule_end]
    week_headers = list(re.finditer(r"<a id=\"w(\d+)\"></a>\s*\n#### שבוע (\d+): (.+)$", schedule, re.M))
    weeks = []
    for index, match in enumerate(week_headers):
        end = week_headers[index + 1].start() if index + 1 < len(week_headers) else len(schedule)
        block = schedule[match.start():end]
        header = re.search(r"\*\*משך צפייה:\*\* ([0-9:]+)\. \*\*הידע המרכזי:\*\* (.+)$", block, re.M)
        lesson_ids = [int(item) for item in re.findall(r"^\*\*\[(\d+)\]\(#l\d+\)\.", block, re.M)]
        weeks.append({
            "id": int(match.group(1)),
            "number": int(match.group(2)),
            "title": plain(match.group(3)),
            "duration": header.group(1) if header else "",
            "durationSeconds": duration_seconds(header.group(1)) if header else None,
            "knowledge": plain(header.group(2)) if header else "",
            "lessonIds": lesson_ids,
            "videoCount": sum(len(lessons_by_number[item]["videos"]) for item in lesson_ids),
        })
    return weeks


def build_video_library(lessons: list[dict]) -> list[dict]:
    unique: dict[str, dict] = {}
    for lesson in lessons:
        for video in lesson["videos"]:
            key = video["id"] or video["url"]
            if key not in unique:
                unique[key] = {
                    **{k: value for k, value in video.items() if k not in {"order", "selectedDuration", "selectedDurationSeconds", "recommendedParts", "segments"}},
                    "lessonIds": [],
                    "selections": [],
                }
            unique[key]["lessonIds"].append(lesson["number"])
            unique[key]["selections"].append({
                "lessonId": lesson["number"],
                "order": video["order"],
                "selectedDuration": video["selectedDuration"],
                "selectedDurationSeconds": video["selectedDurationSeconds"],
                "recommendedParts": video["recommendedParts"],
                "segments": video["segments"],
            })
    return list(unique.values())


def parse_course(text: str) -> dict:
    title = plain(re.search(r"^# (.+)$", text, re.M).group(1))
    intro_lines = [plain(line) for line in text.splitlines()[2:6] if line.strip()]
    stats = re.search(
        r"\*\*(\d+) מודולים · (\d+) שיעורים: (\d+) ליבה ו־(\d+) העשרה · "
        r"(\d+) סרטונים ייחודיים · מסלול מומלץ של (\d+) שבועות\.\*\*",
        text,
    )
    total = re.search(r"\*\*זמן צפייה מומלץ כולל:\*\* ([^.]+)\.", text)
    total_hms_match = re.search(r"\*\*זמן צפייה מומלץ כולל:\*\* .*?\((?:.*?)\)", text)
    del total_hms_match

    detailed_start = text.index("## רמה ג׳: מודולים ושיעורים מפורטים")
    schedule_start = text.index("## רמה ד׳: מסלול צפייה מומלץ ל־26 שבועות")
    detailed = text[detailed_start:schedule_start]
    module_headers = list(re.finditer(r"<a id=\"m(\d+)\"></a>\s*\n### מודול", detailed))
    modules = []
    lessons = []
    for index, match in enumerate(module_headers):
        end = module_headers[index + 1].start() if index + 1 < len(module_headers) else len(detailed)
        module, module_lessons = parse_module(detailed[match.start():end])
        modules.append(module)
        lessons.extend(module_lessons)

    lessons.sort(key=lambda item: item["number"])
    lessons_by_number = {lesson["number"]: lesson for lesson in lessons}
    weeks = parse_schedule(text, lessons_by_number)
    videos = build_video_library(lessons)

    verification_match = re.search(
        r"\*\*אימות המקורות בוצע ב־([^*]+)\*\*(.*?)\n\n",
        text,
        re.S,
    )
    disclaimer = plain(verification_match.group(2)) if verification_match else ""

    data = {
        "schemaVersion": 1,
        "courseVersion": "2026-10-28.1",
        "course": {
            "title": title,
            "shortTitle": "Video Academy",
            "description": intro_lines[0] if intro_lines else "",
            "moduleCount": int(stats.group(1)) if stats else len(modules),
            "lessonCount": int(stats.group(2)) if stats else len(lessons),
            "coreCount": int(stats.group(3)) if stats else sum(lesson["type"] == "ליבה" for lesson in lessons),
            "enrichmentCount": int(stats.group(4)) if stats else sum(lesson["type"] == "העשרה" for lesson in lessons),
            "uniqueVideoCount": int(stats.group(5)) if stats else len(videos),
            "weekCount": int(stats.group(6)) if stats else len(weeks),
            "totalDuration": "30:44:40",
            "totalDurationSeconds": 110680,
            "coreDuration": "28:42:24",
            "enrichmentDuration": "2:02:16",
            "sourceVerifiedAt": "2026-10-28",
            "verificationDisclaimer": disclaimer,
            "learningMode": "צפייה, קריאה והבנה בלבד. ללא תרגילים, מטלות, מבחנים או פרויקטים.",
        },
        "modules": modules,
        "lessons": lessons,
        "videos": videos,
        "schedule": weeks,
    }

    assert len(modules) == 12, len(modules)
    assert len(lessons) == 87, len(lessons)
    assert len(videos) == 129, len(videos)
    assert len(weeks) == 26, len(weeks)
    assert [lesson["number"] for lesson in lessons] == list(range(1, 88))
    assert sorted(number for week in weeks for number in week["lessonIds"]) == list(range(1, 88))
    assert sum(lesson["durationSeconds"] or 0 for lesson in lessons) == 110680
    assert sum(1 for lesson in lessons if lesson["type"] == "ליבה") == 82
    assert sum(1 for lesson in lessons if lesson["type"] == "העשרה") == 5
    return data


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    data = parse_course(args.input.read_text(encoding="utf-8"))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(data, ensure_ascii=False, indent=2)
    args.output.write_text(f"window.COURSE_DATA = {payload};\n", encoding="utf-8")
    print(json.dumps({
        "modules": len(data["modules"]),
        "lessons": len(data["lessons"]),
        "videos": len(data["videos"]),
        "weeks": len(data["schedule"]),
        "bytes": args.output.stat().st_size,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()

