"""Tests for the render-play-tts job (#326): skip cached lines, render +
upload + upsert on miss, mark failed on error."""

import hashlib
from unittest.mock import MagicMock, patch

import pytest
from bullmq import Job

from render_play_tts import render_play_tts, sha256_hex


def make_job(data):
    job = MagicMock(spec=Job)
    job.data = data
    job.id = "job-1"
    return job


LINES = [
    {"lineId": "l1", "text": "To be or not to be", "lineType": "chartext", "characters": []},
    {"lineId": "l2", "text": "Hello world", "lineType": "chartext", "characters": []},
]


def make_client(existing_clips):
    client = MagicMock()

    def query(proc, params=None):
        if proc == "worker/tts.listPlayLines":
            return {"playId": 211, "voice": "default", "lines": LINES}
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
