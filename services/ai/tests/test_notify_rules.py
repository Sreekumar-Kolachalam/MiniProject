from datetime import date, datetime, time

from app.notify.rules import (
    IST,
    announcement_drafts,
    daily_plan_drafts,
    deadline_drafts,
    recipients_for,
    render,
    shift_for_quiet_hours,
)

TODAY = date(2026, 12, 1)


def at(*a: int) -> datetime:
    return datetime(*a, tzinfo=IST)


def test_daily_plan_at_7_only_for_students_with_tasks():
    drafts = daily_plan_drafts(
        {"u1": [{"kind": "study", "minutes": 60, "topic": "COCOMO"}], "u2": []}, TODAY
    )
    assert [(d.user_id, d.key, d.send_at) for d in drafts] == [
        ("u1", "daily:u1:2026-12-01", at(2026, 12, 1, 7, 0))
    ]
    assert drafts[0].payload["total_minutes"] == 60


ANN = {"id": "a1", "title": "IA-2", "deadline": "2026-12-12T23:59:00+05:30", "college_id": "c1",
       "subject": {"code": "BCS501", "branch": "CSE", "semester": 5}, "state": "confirmed",
       "author_id": "author"}  # fmt: skip


def test_deadline_alerts_3_days_1_day_and_morning_of():
    sent = {}
    for day in range(8, 14):
        now = at(2026, 12, day, 6, 0)
        for d in deadline_drafts([ANN], {"a1": ["u1"]}, now):
            sent[d.key] = d.send_at
    assert sent == {
        "deadline:a1:u1:3d": at(2026, 12, 9, 7, 0),
        "deadline:a1:u1:1d": at(2026, 12, 11, 7, 0),
        "deadline:a1:u1:0d": at(2026, 12, 12, 7, 0),
    }


def test_no_alert_long_after_it_was_due():
    assert deadline_drafts([ANN], {"a1": ["u1"]}, at(2026, 12, 14, 9, 0)) == []


def test_newly_trusted_announcements_go_to_everyone_but_the_author():
    drafts = announcement_drafts([ANN], {"a1": ["u1", "author"]}, at(2026, 12, 1, 9, 0))
    assert [d.key for d in drafts] == ["announce:a1:u1"]


def test_recipients_are_the_subjects_students_in_that_college():
    students = [
        {"id": "match", "college_id": "c1", "branch": "CSE", "semester": 5},
        {"id": "other-sem", "college_id": "c1", "branch": "CSE", "semester": 3},
        {"id": "other-college", "college_id": "c2", "branch": "CSE", "semester": 5},
    ]
    assert recipients_for(ANN, students) == ["match"]
    assert recipients_for({**ANN, "subject": None}, students) == ["match", "other-sem"]


def test_quiet_hours_move_the_message_to_when_they_end():
    seven = at(2026, 12, 1, 7, 0)
    assert shift_for_quiet_hours(seven, None, None) == seven
    assert shift_for_quiet_hours(seven, time(6, 0), time(9, 0)) == at(2026, 12, 1, 9, 0)
    assert shift_for_quiet_hours(seven, time(22, 0), time(8, 0)) == at(
        2026, 12, 1, 8, 0
    )  # overnight
    late = at(2026, 12, 1, 23, 0)
    assert shift_for_quiet_hours(late, time(22, 0), time(8, 0)) == at(2026, 12, 2, 8, 0)
    assert shift_for_quiet_hours(seven, time(22, 0), time(6, 0)) == seven


def test_message_text():
    subject, text = render("daily_plan", {"total_minutes": 90, "tasks": [
        {"kind": "study", "topic": "COCOMO", "minutes": 60, "subject": "BCS501"},
        {"kind": "pyq", "topic": None, "minutes": 30, "subject": "BCS501"}]})  # fmt: skip
    assert subject == "Your StudyPilot plan for today"
    assert "• Study: COCOMO (60 min) · BCS501" in text and "• Pyq: past papers (30 min)" in text
    subject, text = render(
        "deadline", {"title": "IA-2", "deadline": ANN["deadline"], "days_left": 1}
    )
    assert subject == "Deadline tomorrow: IA-2" and "Sat 12 Dec, 11:59 PM" in text
