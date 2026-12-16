"""Tests for the render-play-tts job (#326): skip cached lines, render +
upload + upsert on miss, mark failed on error, Mistral /v1/audio/speech
payload (voice_id + base64 audio_data response)."""

import base64
import hashlib
import os
from unittest.mock import MagicMock, patch

import pytest
from bullmq import Job

from render_play_tts import render_line_to_mp3, render_play_tts, sha256_hex


def make_job(data):
    job = MagicMock(spec=Job)
    job.data = data
    job.id = "job-1"
    return job


LINES = [
    {"lineId": "l1", "text": "To be or not to be", "lineType": "chartext", "characters": []},
    {"lineId": "l2", "text": "Hello world", "lineType": "chartext", "characters": []},
]


def make_client(existing_clips, announcements=None):
    client = MagicMock()

    def query(proc, params=None):
        if proc == "worker/tts.listPlayLines":
            return {
                "playId": 211,
                "voice": "default",
                "lines": LINES,
                "announcements": announcements or [],
            }
        if proc == "worker/tts.getExistingClips":
            return {"clips": existing_clips}
        if proc == "worker/tts.getUploadUrl":
            return {
                "url": "http://garage/signed",
                "bucket": "marivo-tts-cache",
                "key": params["key"],
            }
        raise AssertionError(f"unexpected query {proc}")

    client.query.side_effect = query
    return client


def test_sha256_matches_postgres_sha256():
    # encode(sha256(convert_to(text,'UTF8')),'hex') in PG == sha256 utf-8 hex
    assert sha256_hex("To be") == hashlib.sha256("To be".encode("utf-8")).hexdigest()


def test_skips_lines_with_ready_clip_at_current_hash():
    existing = [
        {"lineId": "l1", "textHash": sha256_hex(LINES[0]["text"]), "status": "ready"},
        {"lineId": "l2", "textHash": "stalehash", "status": "ready"},
    ]
    client = make_client(existing)
    with (
        patch("render_play_tts.TRPCClient", return_value=client),
        patch("render_play_tts.render_line_to_mp3", return_value=b"mp3") as render,
        patch("render_play_tts.requests.put") as put,
    ):
        render_play_tts(make_job({"uri": "u1"}))
    # l1 skipped (ready + current hash), l2 re-rendered (stale hash)
    assert render.call_count == 1
    assert render.call_args[0][0] == LINES[1]["text"]
    assert put.call_count == 1
    statuses = [c.args[1]["status"] for c in client.mutate.call_args_list]
    assert "ready" in statuses
    assert "pending" in statuses


def test_marks_clip_failed_on_render_error():
    client = make_client([])
    with (
        patch("render_play_tts.TRPCClient", return_value=client),
        patch("render_play_tts.render_line_to_mp3", side_effect=RuntimeError("boom")),
    ):
        render_play_tts(make_job({"uri": "u1"}))
    last = client.mutate.call_args_list[-1].args[1]
    assert last["status"] == "failed"
    assert "boom" in last["errorMessage"]


def test_missing_uri_raises():
    with patch("render_play_tts.TRPCClient", return_value=make_client([])):
        with pytest.raises(ValueError):
            render_play_tts(make_job({}))


def test_renders_section_announcements_as_clips():
    announcements = [{"lineId": "h1", "text": "Act I Scene 1"}]
    client = make_client([], announcements)
    with (
        patch("render_play_tts.TRPCClient", return_value=client),
        patch("render_play_tts.render_line_to_mp3", return_value=b"mp3") as render,
        patch("render_play_tts.requests.put"),
    ):
        render_play_tts(make_job({"uri": "u1"}))
    rendered_texts = [c.args[0] for c in render.call_args_list]
    assert "Act I Scene 1" in rendered_texts
    # the announcement clip is keyed by the heading's line id
    keys = [c.args[1]["audioKey"] for c in client.mutate.call_args_list]
    assert any("/lines/h1/" in k for k in keys)


def _fake_response(payload=None, content=b"", content_type="application/json"):
    resp = MagicMock()
    resp.headers = {"Content-Type": content_type}
    resp.json.return_value = payload or {}
    resp.content = content
    resp.raise_for_status = lambda: None
    return resp


def test_render_line_to_mp3_payload_and_base64_response():
    with (
        patch.dict(os.environ, {"MISTRAL_API_KEY": "k"}),
        patch("render_play_tts.requests.post") as post,
    ):
        post.return_value = _fake_response(
            {"audio_data": base64.b64encode(b"mp3-bytes").decode()}
        )
        out = render_line_to_mp3("Bonjour", "default")
    assert out == b"mp3-bytes"
    payload = post.call_args.kwargs["json"]
    assert payload["input"] == "Bonjour"
    assert payload["model"] == "voxtral-mini-tts-3-0"
    assert payload["response_format"] == "mp3"
    # logical "default" voice is mapped to a real preset voice_id
    assert payload["voice_id"] == "voice_592"


def test_render_line_to_mp3_passes_through_explicit_voice_and_binary_body():
    with (
        patch.dict(os.environ, {"MISTRAL_API_KEY": "k"}),
        patch("render_play_tts.requests.post") as post,
    ):
        post.return_value = _fake_response(content=b"binary", content_type="audio/mpeg")
        out = render_line_to_mp3("Hi", "voice_478")
    assert out == b"binary"
    assert post.call_args.kwargs["json"]["voice_id"] == "voice_478"


def test_render_line_to_mp3_requires_api_key():
    with patch.dict(os.environ, {}, clear=True):
        with pytest.raises(RuntimeError, match="MISTRAL_API_KEY"):
            render_line_to_mp3("x", "default")
