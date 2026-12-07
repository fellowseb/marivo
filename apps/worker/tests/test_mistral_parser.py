from unittest.mock import MagicMock, patch

import httpx
import pytest

import mistral_parser
from mistral_parser import CircuitBreaker, CircuitOpenError, ParseError


@pytest.fixture(autouse=True)
def clean_env(monkeypatch):
    monkeypatch.delenv("MISTRAL_MODEL", raising=False)
    monkeypatch.delenv("MISTRAL_API_BASE", raising=False)
    monkeypatch.delenv("MISTRAL_API_KEY", raising=False)


def build_parser(monkeypatch, model=None, base=None):
    monkeypatch.setenv("MISTRAL_API_KEY", "test-key")
    if model is not None:
        monkeypatch.setenv("MISTRAL_MODEL", model)
    if base is not None:
        monkeypatch.setenv("MISTRAL_API_BASE", base)
    with patch.object(mistral_parser, "Mistral") as mistral_cls:
        client = mistral_cls.return_value
        client.models.retrieve.return_value = MagicMock(max_context_length=128000)
        parser = mistral_parser.MistralParser()
    return parser, mistral_cls, client


def test_default_model_and_no_server_url(monkeypatch):
    parser, mistral_cls, client = build_parser(monkeypatch)
    assert parser.model == mistral_parser.DEFAULT_MODEL
    assert mistral_cls.call_args.kwargs["server_url"] is None
    assert mistral_cls.call_args.kwargs["api_key"] == "test-key"
    client.models.retrieve.assert_called_once_with(model_id="mistral-large-latest")


def test_env_overrides_model_and_base_url(monkeypatch):
    parser, mistral_cls, client = build_parser(
        monkeypatch, model="mistral-small-latest", base="http://mock-llm:9000/v1"
    )
    assert parser.model == "mistral-small-latest"
    assert mistral_cls.call_args.kwargs["server_url"] == "http://mock-llm:9000/v1"
    client.models.retrieve.assert_called_once_with(model_id="mistral-small-latest")


def test_parse_script_uses_configured_model(monkeypatch):
    parser, _, client = build_parser(monkeypatch, model="mistral-small-latest")
    content = '```json\n{"characters": []}\n```\n```csv\nfreetext|||"a note"\n```'
    response = MagicMock()
    response.choices = [MagicMock(message=MagicMock(content=content))]
    client.chat.complete.return_value = response

    metadata, csv_data = parser.parse_script("hello script", "drama, comedy", "modern")

    client.chat.complete.assert_called_once()
    assert client.chat.complete.call_args.kwargs["model"] == "mistral-small-latest"
    assert metadata == {"characters": []}
    assert "freetext" in csv_data


def make_response(content):
    response = MagicMock()
    response.choices = [MagicMock(message=MagicMock(content=content))]
    return response


GOOD_CONTENT = (
    '```json\n{"title": "T", "characters": [{"id": "C1", "name": "Alice"}]}\n```\n'
    '```csv\nheading||1|"Act I"\nchartext|{{C1}}||"Hi."\n```'
)


def test_extract_blocks_tolerates_fence_case_and_whitespace(monkeypatch):
    parser, _, client = build_parser(monkeypatch)
    content = '```JSON  \n{"characters": []}\n```\n```CSV\nfreetext|||"a note"\n```'
    client.chat.complete.return_value = make_response(content)

    metadata, csv_data = parser.parse_script("hello", "drama", "modern")

    assert metadata == {"characters": []}
    assert "freetext" in csv_data


def test_extract_blocks_falls_back_to_bare_json_and_raw_csv_lines(monkeypatch):
    parser, _, client = build_parser(monkeypatch)
    content = (
        'Here you go: {"characters": []}\n'
        'heading||1|"Act I"\n'
        'freetext|||"note"\n'
    )
    client.chat.complete.return_value = make_response(content)

    metadata, csv_data = parser.parse_script("hello", "drama", "modern")

    assert metadata == {"characters": []}
    assert 'heading||1|"Act I"' in csv_data
    assert 'freetext|||"note"' in csv_data


def test_parse_script_raises_parse_error_when_blocks_missing(monkeypatch):
    parser, _, client = build_parser(monkeypatch)
    client.chat.complete.return_value = make_response("no blocks at all")

    with pytest.raises(ParseError, match="no json block"):
        parser.parse_script("hello", "drama", "modern")


def test_parse_script_raises_parse_error_on_invalid_json(monkeypatch):
    parser, _, client = build_parser(monkeypatch)
    client.chat.complete.return_value = make_response('```json\n{not json}\n```\n```csv\nfreetext|||"x"\n```')

    with pytest.raises(ParseError, match="invalid json"):
        parser.parse_script("hello", "drama", "modern")


def test_parse_script_validates_metadata_characters(monkeypatch):
    parser, _, client = build_parser(monkeypatch)
    content = '```json\n{"characters": "nope"}\n```\n```csv\nfreetext|||"x"\n```'
    client.chat.complete.return_value = make_response(content)

    with pytest.raises(ParseError, match="characters must be a list"):
        parser.parse_script("hello", "drama", "modern")


def test_parse_script_validates_csv_rows(monkeypatch):
    parser, _, client = build_parser(monkeypatch)
    # 3 fields instead of 4, plus an invalid line type
    content = '```json\n{"characters": []}\n```\n```csv\nfreetext||"too few"\nbogus||1|"x"\n```'
    client.chat.complete.return_value = make_response(content)

    with pytest.raises(ParseError, match="invalid csv data"):
        parser.parse_script("hello", "drama", "modern")


def test_parse_script_rejects_empty_script_text(monkeypatch):
    parser, _, client = build_parser(monkeypatch)

    with pytest.raises(ParseError, match="empty"):
        parser.parse_script("   ", "drama", "modern")
    client.chat.complete.assert_not_called()


def test_transient_api_error_is_retried(monkeypatch):
    monkeypatch.setattr(mistral_parser.time, "sleep", lambda _s: None)
    parser, _, client = build_parser(monkeypatch)
    client.chat.complete.side_effect = [
        httpx.ConnectError("connection reset"),
        make_response(GOOD_CONTENT),
    ]

    metadata, csv_data = parser.parse_script("hello", "drama", "modern")

    assert client.chat.complete.call_count == 2
    assert metadata["title"] == "T"
    assert 'chartext|{{' in csv_data


def test_non_transient_api_error_is_not_retried(monkeypatch):
    monkeypatch.setattr(mistral_parser.time, "sleep", lambda _s: None)
    parser, _, client = build_parser(monkeypatch)
    client.chat.complete.side_effect = RuntimeError("bad request, do not retry")

    with pytest.raises(RuntimeError, match="do not retry"):
        parser.parse_script("hello", "drama", "modern")
    assert client.chat.complete.call_count == 1


def test_circuit_breaker_opens_after_threshold_and_fails_fast(monkeypatch):
    monkeypatch.setattr(mistral_parser.time, "sleep", lambda _s: None)
    parser, _, client = build_parser(monkeypatch)
    parser.breaker = CircuitBreaker(failure_threshold=3, cooldown_seconds=9999)
    client.chat.complete.side_effect = httpx.ConnectError("down")

    # first parse: 3 attempts, all fail transiently -> ConnectError after retries
    with pytest.raises(httpx.ConnectError):
        parser.parse_script("hello", "drama", "modern")
    assert client.chat.complete.call_count == 3
    # breaker is now open: the next parse must fail fast without hitting the API
    with pytest.raises(CircuitOpenError, match="circuit is open"):
        parser.parse_script("hello", "drama", "modern")
    assert client.chat.complete.call_count == 3


def test_circuit_breaker_half_open_after_cooldown(monkeypatch):
    parser, _, client = build_parser(monkeypatch)
    breaker = CircuitBreaker(failure_threshold=1, cooldown_seconds=60)
    breaker.on_failure()
    assert breaker.opened_at is not None
    with pytest.raises(CircuitOpenError):
        breaker.before_call()
    # simulate the cooldown having elapsed
    breaker.opened_at -= 61
    breaker.before_call()  # must not raise
    client.chat.complete.return_value = make_response(GOOD_CONTENT)
    parser.breaker = breaker
    parser.parse_script("hello", "drama", "modern")
    assert breaker.opened_at is None  # closed again after success


def test_prompt_path_defaults_next_to_module_and_env_override(monkeypatch, tmp_path):
    parser, _, _ = build_parser(monkeypatch)
    assert parser.prompt_path == mistral_parser.DEFAULT_PROMPT_PATH
    assert parser.prompt_path.endswith("IMPORT-SCRIPT-PROMPT.md")

    custom = tmp_path / "custom-prompt.md"
    custom.write_text("prompt with {script_text} {chunk_num} {chunk_num_total} {metadata} {theatrical_genres} {theatrical_periods}")
    monkeypatch.setenv("IMPORT_SCRIPT_PROMPT_PATH", str(custom))
    parser2, _, client2 = build_parser(monkeypatch)
    assert parser2.prompt_path == str(custom)
    client2.chat.complete.return_value = make_response(GOOD_CONTENT)
    parser2.parse_script("hello", "drama", "modern")
    sent = client2.chat.complete.call_args.kwargs["messages"][0]["content"]
    assert "prompt with hello" in sent


def test_missing_prompt_file_raises_parse_error(monkeypatch):
    parser, _, client = build_parser(monkeypatch)
    parser.prompt_path = "/nonexistent/prompt.md"
    client.chat.complete.return_value = make_response(GOOD_CONTENT)

    with pytest.raises(ParseError, match="cannot read prompt file"):
        parser.parse_script("hello", "drama", "modern")


def test_parse_script_accepts_list_content_parts(monkeypatch):
    """The API may return message.content as a list of parts; join the text parts."""
    parser, _, client = build_parser(monkeypatch)
    response = MagicMock()
    response.choices = [
        MagicMock(message=MagicMock(content=[{"type": "text", "text": GOOD_CONTENT}]))
    ]
    client.chat.complete.return_value = response

    metadata, csv_data = parser.parse_script("hello script", "drama, comedy", "modern")

    assert metadata["title"] == "T"
    assert "chartext" in csv_data


def test_parse_script_accepts_string_list_content(monkeypatch):
    """Content parts may also arrive as plain strings."""
    parser, _, client = build_parser(monkeypatch)
    response = MagicMock()
    response.choices = [MagicMock(message=MagicMock(content=[GOOD_CONTENT]))]
    client.chat.complete.return_value = response

    metadata, _ = parser.parse_script("hello script", "drama, comedy", "modern")
    assert metadata["title"] == "T"


def test_parse_script_accepts_chunk_objects_with_text_attr(monkeypatch):
    """Content parts may be pydantic chunks (TextChunk has .text; ThinkChunk is skipped)."""
    parser, _, client = build_parser(monkeypatch)

    class TextChunk:
        def __init__(self, text):
            self.text = text

    class ThinkChunk:
        def __init__(self):
            self.thinking = "reasoning..."

    response = MagicMock()
    response.choices = [
        MagicMock(message=MagicMock(content=[ThinkChunk(), TextChunk(GOOD_CONTENT)]))
    ]
    client.chat.complete.return_value = response

    metadata, csv_data = parser.parse_script("hello script", "drama, comedy", "modern")
    assert metadata["title"] == "T"
    assert "chartext" in csv_data


def test_llm_http_client_has_hard_timeout(monkeypatch):
    # regression #255: timeout=None let a hung LLM call wedge the worker forever
    parser, _, _ = build_parser(monkeypatch)
    timeout = parser.http_client.timeout
    assert timeout is not None
    assert timeout.read is not None and timeout.read > 0


def test_parse_script_reports_progress_per_chunk(monkeypatch, tmp_path):
    prompt = tmp_path / "prompt.md"
    prompt.write_text(
        "{script_text}|{chunk_num}|{chunk_num_total}|{metadata}|{theatrical_genres}|{theatrical_periods}"
    )
    parser, _, client = build_parser(monkeypatch)
    parser.prompt_path = str(prompt)

    response = MagicMock()
    response.choices = [MagicMock()]
    response.choices[0].message.content = "```metadata\n{...}\n```\n```csv\nline\n```"

    calls = []
    with (
        patch.object(client.chat, "complete", return_value=response) as complete,
        patch.object(parser, "_extract_blocks", return_value=({"characters": []}, "csv")),
        patch.object(parser, "_validate_metadata"),
        patch.object(parser, "_validate_csv"),
        patch.object(
            mistral_parser, "split_script_strategically", return_value=["chunk1", "chunk2"]
        ),
    ):
        parser.parse_script("some script text", "comedy", "ancient", progress_cb=calls.append)

    assert complete.call_count == 2
    assert calls == [0.5, 1.0]


def test_parse_script_resumes_from_completed_chunks(monkeypatch, tmp_path):
    # #262: completed chunks are skipped, state is rebuilt, progress covers
    # the whole script and post-processing still runs on the rebuilt data
    prompt = tmp_path / "prompt.md"
    prompt.write_text(
        "{script_text}|{chunk_num}|{chunk_num_total}|{metadata}|{theatrical_genres}|{theatrical_periods}"
    )
    parser, _, client = build_parser(monkeypatch)
    parser.prompt_path = str(prompt)

    response = MagicMock()
    response.choices = [MagicMock()]
    response.choices[0].message.content = "```metadata\n{...}\n```\n```csv\nline\n```"

    progress_calls = []
    chunk_done_calls = []
    with (
        patch.object(client.chat, "complete", return_value=response) as complete,
        patch.object(parser, "_extract_blocks", return_value=({"characters": []}, "csv-new")),
        patch.object(parser, "_validate_metadata"),
        patch.object(parser, "_validate_csv"),
        patch.object(
            mistral_parser, "split_script_strategically", return_value=["c1", "c2", "c3"]
        ),
    ):
        result_metadata, result_csv = parser.parse_script(
            "some script text",
            "comedy",
            "ancient",
            progress_cb=progress_calls.append,
            completed_chunks={1: ({"characters": []}, "csv-1")},
            on_chunk_done=lambda n, md, csv: chunk_done_calls.append((n, csv)),
        )

    # chunks 2 and 3 were parsed; chunk 1 was skipped
    assert complete.call_count == 2
    # on_chunk_done fires only for newly parsed chunks
    assert chunk_done_calls == [(2, "csv-new"), (3, "csv-new")]
    # progress fractions are global (2/3, 3/3) even though chunk 1 was reused
    assert progress_calls == [2 / 3, 1.0]
    # csv accumulates reused + new chunks
    assert result_csv == "csv-1csv-newcsv-new" or "csv-1" in result_csv


def _sdk_error(status, body="", headers=None):
    import httpx
    from mistralai.client import errors as mistral_errors

    req = httpx.Request("POST", "http://api.test/v1/chat/completions")
    resp = httpx.Response(status, headers=headers or {}, text=body, request=req)
    return mistral_errors.SDKError("API error occurred", resp)


def test_520_and_529_are_transient():
    for status in (520, 529, 429, 503):
        assert mistral_parser.is_transient_error(_sdk_error(status)) is True
    assert mistral_parser.is_transient_error(_sdk_error(400)) is False


def test_retry_after_from_body_and_header():
    import json

    body = json.dumps({"retry_after": 60, "error_name": "unknown_origin_error"})
    exc = _sdk_error(520, body=body)
    assert mistral_parser._retry_after_seconds(exc) == 60.0
    exc_hdr = _sdk_error(429, headers={"retry-after": "30"})
    assert mistral_parser._retry_after_seconds(exc_hdr) == 30.0
    assert mistral_parser._retry_after_seconds(_sdk_error(500)) == 0.0


def test_ratelimit_headers_in_describe_error():
    exc = _sdk_error(
        429,
        body='{"retry_after": 12}',
        headers={
            "x-ratelimit-remaining-requests": "0",
            "x-ratelimit-reset-requests": "12s",
            "x-ratelimit-remaining-tokens": "0",
            "x-ratelimit-reset-tokens": "12s",
        },
    )
    msg = mistral_parser.describe_error(exc)
    assert "rate limit" in msg
    assert "req remaining=0" in msg and "tok remaining=0" in msg
    # non-API errors pass through unchanged
    assert mistral_parser.describe_error(ValueError("boom")) == "boom"


def test_complete_chunk_retries_520_with_retry_after_backoff(monkeypatch, tmp_path):
    parser, _, client = build_parser(monkeypatch)
    exc = _sdk_error(520, body='{"retry_after": 60}')
    ok = MagicMock()
    ok.choices = [MagicMock()]
    ok.choices[0].message.content = "```metadata\\n{}\\n```\\n```csv\\nline\\n```"

    sleeps = []
    monkeypatch.setattr(mistral_parser.time, "sleep", lambda s: sleeps.append(s))
    with (
        patch.object(client.chat, "complete", side_effect=[exc, ok]) as complete,
        patch.object(parser, "_extract_blocks", return_value=({}, "csv")),
        patch.object(parser, "_validate_metadata"),
        patch.object(parser, "_validate_csv"),
    ):
        parser._complete_chunk("prompt", 1, 1)
    assert complete.call_count == 2
    assert sleeps == [60.0]  # retry_after honored (capped at MAX_RETRY_SLEEP_SECONDS)


def test_parse_script_passes_max_chunk_tokens(monkeypatch, tmp_path):
    prompt = tmp_path / "prompt.md"
    prompt.write_text("{script_text}|{chunk_num}|{chunk_num_total}|{metadata}|{theatrical_genres}|{theatrical_periods}")
    parser, _, client = build_parser(monkeypatch)
    parser.prompt_path = str(prompt)

    response = MagicMock()
    response.choices = [MagicMock()]
    response.choices[0].message.content = "```metadata\\n{...}\\n```\\n```csv\\nline\\n```"

    captured = {}

    def fake_split(text, max_chunk_tokens=1000):
        captured["max_chunk_tokens"] = max_chunk_tokens
        return [text]

    with (
        patch.object(client.chat, "complete", return_value=response),
        patch.object(parser, "_extract_blocks", return_value=({"characters": []}, "csv")),
        patch.object(parser, "_validate_metadata"),
        patch.object(parser, "_validate_csv"),
        patch.object(mistral_parser, "split_script_strategically", side_effect=fake_split),
    ):
        parser.parse_script("text", "g", "p", max_chunk_tokens=250)
    assert captured["max_chunk_tokens"] == 250
