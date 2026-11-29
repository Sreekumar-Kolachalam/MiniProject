import pytest

from app.auth import bearer_token
from app.config import load_settings, parse_env_file, split_origins


def test_parse_env_file_skips_comments_and_blank_lines():
    text = "# comment\n\nSUPABASE_URL=http://x\nQUOTED='v'\nBROKEN\n"
    assert parse_env_file(text) == {"SUPABASE_URL": "http://x", "QUOTED": "v"}


def test_real_environment_wins_over_env_file():
    settings = load_settings(
        {"SUPABASE_URL": "http://real", "SUPABASE_ANON_KEY": "k"},
        "SUPABASE_URL=http://file\n",
    )
    assert settings.supabase_url == "http://real"


def test_missing_required_settings_raise():
    with pytest.raises(RuntimeError, match="SUPABASE_URL"):
        load_settings({}, "")


def test_split_origins():
    assert split_origins("http://a.com/, https://b.com,,") == ["http://a.com", "https://b.com"]


@pytest.mark.parametrize(
    ("header", "expected"),
    [("Bearer abc", "abc"), ("bearer abc", "abc"), ("Basic abc", None), ("", None), (None, None)],
)
def test_bearer_token(header, expected):
    assert bearer_token(header) == expected
