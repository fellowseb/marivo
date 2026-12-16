""""render-play-tts" job (#326): render every speakable line of a play's
script to mp3 with Mistral TTS, upload to the marivo-tts-cache Garage bucket
via a presigned PUT, and upsert the tts_audio_clips rows. Lines whose current
text hash already has a ready clip are skipped, so re-running after an edit
only re-renders the changed lines.
"""

import base64
import hashlib
import logging
import os

import requests
from bullmq import Job

from trpc_client import TRPCClient

logger = logging.getLogger("worker.render_play_tts")

MISTRAL_TTS_URL = "https://api.mistral.ai/v1/audio/speech"
TTS_MODEL = os.getenv("MISTRAL_TTS_MODEL", "voxtral-mini-tts-3-0")
# plays.tts_voice stores a logical name ("default" until a voice picker
# exists); the API needs a preset voice_id, so map the default here.
DEFAULT_VOICE_ID = os.getenv("MISTRAL_TTS_DEFAULT_VOICE", "voice_592")  # Marie (fr)
TTS_CACHE_BUCKET = "marivo-tts-cache"


def sha256_hex(text: str) -> str:
    # must match the API's encode(sha256(convert_to(text, 'UTF8')), 'hex')
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def render_line_to_mp3(text: str, voice: str) -> bytes:
    api_key = os.getenv("MISTRAL_API_KEY")
    if not api_key:
        raise RuntimeError("MISTRAL_API_KEY is not set")
    voice_id = DEFAULT_VOICE_ID if voice in ("", "default") else voice
    resp = requests.post(
        MISTRAL_TTS_URL,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        json={
            "model": TTS_MODEL,
            "input": text,
            "voice_id": voice_id,
            "response_format": "mp3",
        },
        timeout=120,
    )
    resp.raise_for_status()
    if "json" in resp.headers.get("Content-Type", ""):
        # the API answers JSON with base64 audio in "audio_data"
        data = resp.json()
        audio_b64 = data.get("audio_data")
        if not audio_b64:
            raise RuntimeError(f"TTS response missing audio_data: {str(data)[:500]}")
        return base64.b64decode(audio_b64)
    return resp.content


def _upsert(
    client: TRPCClient,
    play_id: int,
    line_id: str,
    text_hash: str,
    voice: str,
    key: str,
    *,
    status: str,
    bytes_: int | None = None,
    error: str = "",
) -> None:
    client.mutate(
        "worker/tts.upsertClip",
        {
            "playId": play_id,
            "lineId": line_id,
            "textHash": text_hash,
            "voice": voice,
            "bucket": TTS_CACHE_BUCKET,
            "audioKey": key,
            "bytes": bytes_,
            "durationMs": None,
            "status": status,
            "errorMessage": error,
        },
    )


def render_play_tts(job: Job) -> None:
    client = TRPCClient(
        os.getenv("API_URL"), use_superjson=True, api_key=os.getenv("WORKER_API_KEY")
    )
    payload = job.data or {}
    uri = payload.get("uri")
    if uri is None:
        raise ValueError("job payload is missing uri")
    log = logging.LoggerAdapter(logger, {"job_id": job.id, "play_uri": uri})

    info = client.query("worker/tts.listPlayLines", {"uri": uri})
    play_id = info["playId"]
    voice = info.get("voice") or "default"
    # section announcements (heading paths, keyed by the heading's line id) are
    # rendered like normal lines so the player can read them with the cloud
    # voice (#326)
    lines = [
        *info["lines"],
        *[
            {"lineId": a["lineId"], "text": a["text"], "lineType": "heading", "characters": []}
            for a in info.get("announcements", [])
        ],
    ]
    existing = {
        c["lineId"]: c
        for c in client.query(
            "worker/tts.getExistingClips", {"playId": play_id, "voice": voice}
        )["clips"]
    }
    log.info("render-play-tts: %d lines, %d cached", len(lines), len(existing))

    for line in lines:
        line_id = line["lineId"]
        text_hash = sha256_hex(line["text"])
        clip = existing.get(line_id)
        if clip and clip["textHash"] == text_hash and clip["status"] == "ready":
            continue
        key = f"plays/{play_id}/lines/{line_id}/{text_hash[:16]}.mp3"
        try:
            _upsert(client, play_id, line_id, text_hash, voice, key, status="pending")
            audio = render_line_to_mp3(line["text"], voice)
            upload = client.query("worker/tts.getUploadUrl", {"playId": play_id, "key": key})
            put = requests.put(
                upload["url"],
                data=audio,
                headers={"Content-Type": "audio/mpeg"},
                timeout=120,
            )
            put.raise_for_status()
            _upsert(
                client,
                play_id,
                line_id,
                text_hash,
                voice,
                key,
                status="ready",
                bytes_=len(audio),
            )
            log.info("rendered line %s (%d bytes)", line_id, len(audio))
        except Exception as e:  # noqa: BLE001 - one bad line must not kill the job
            log.exception("failed to render line %s", line_id)
            try:
                _upsert(
                    client,
                    play_id,
                    line_id,
                    text_hash,
                    voice,
                    key,
                    status="failed",
                    error=str(e)[:2000],
                )
            except Exception:
                log.exception("could not mark clip failed for line %s", line_id)
    log.info("render-play-tts done")
