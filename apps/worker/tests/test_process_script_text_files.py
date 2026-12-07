import os
import tempfile
from unittest.mock import MagicMock, patch

import pytest

# process_script_text_files instantiates MistralParser() at import time,
# which performs a network call: patch the Mistral client before importing.
with patch("mistral_parser.Mistral"):
    import process_script_text_files as pstf


def make_job(data=None, attempts=3, attempts_made=1, job_id="job-1"):
    job = MagicMock()
    job.id = job_id
    job.data = data if data is not None else {"importId": "imp-1", "files": ["a.txt"]}
    job.opts = {"attempts": attempts}
    job.attemptsMade = attempts_made
    return job


@pytest.fixture
def mocks():
    with (
        patch.object(pstf, "TRPCClient") as trpc_cls,
        patch.object(pstf, "StorageClient") as storage_cls,
        patch.object(pstf, "parser") as parser,
    ):
        trpc = trpc_cls.return_value
        trpc.query.side_effect = [
            {"genres": ["comedy", "drama"]},
            {"periods": ["ancient_greek"]},
        ]
        storage = storage_cls.return_value
        storage.download_json_if_exists.return_value = None  # no partials by default

        def fake_download(bucket, key, dest):
            with open(dest, "w", encoding="utf-8") as f:
                f.write("script text of " + key)

        storage.download_file.side_effect = fake_download
        parser.parse_script.return_value = ({"title": "A play"}, "csv-data")
        yield trpc, storage, parser


def test_success_uploads_results_and_reports_success(mocks):
    trpc, storage, parser = mocks
    pstf.process_script_text_files(make_job())

    assert storage.download_file.call_count == 1
    assert storage.upload_result.call_count == 2
    uploaded_keys = [c.args[2] for c in storage.upload_result.call_args_list]
    assert uploaded_keys == [
        os.path.join("imp-1", "result-lines.csv"),
        os.path.join("imp-1", "result-metadata.json"),
    ]
    result_calls = [
        c.args for c in trpc.mutate.call_args_list if c.args[0] == "worker/plays.setScriptImportResult"
    ]
    assert len(result_calls) == 1
    _, payload = result_calls[0]
    assert payload == {
        "importId": "imp-1",
        "result": {"success": True, "metadata": {"title": "A play"}},
    }


def test_success_reports_progress_stages(mocks):
    trpc, _, _ = mocks
    pstf.process_script_text_files(make_job())

    progress_calls = [
        c.args[1]["progress"]
        for c in trpc.mutate.call_args_list
        if c.args[0] == "worker/plays.setScriptImportProgress"
    ]
    # starts at 5, ends at 100, monotonically non-decreasing
    assert progress_calls[0] == 5
    assert progress_calls[-1] == 100
    assert progress_calls == sorted(progress_calls)
    assert all(c.args[1]["importId"] == "imp-1" for c in trpc.mutate.call_args_list)


def test_failure_on_non_final_attempt_does_not_report(mocks):
    trpc, _, parser = mocks
    parser.parse_script.side_effect = RuntimeError("LLM exploded")

    with pytest.raises(RuntimeError, match="LLM exploded"):
        pstf.process_script_text_files(make_job(attempts=3, attempts_made=1))

    # progress was reported, but no failure result on a non-final attempt
    assert not any(
        c.args[0] == "worker/plays.setScriptImportResult" for c in trpc.mutate.call_args_list
    )
    assert any(
        c.args[0] == "worker/plays.setScriptImportProgress" for c in trpc.mutate.call_args_list
    )


def test_failure_on_final_attempt_reports_error_status(mocks):
    trpc, _, parser = mocks
    parser.parse_script.side_effect = RuntimeError("LLM exploded")

    with pytest.raises(RuntimeError, match="LLM exploded"):
        pstf.process_script_text_files(make_job(attempts=3, attempts_made=2))

    result_calls = [
        c.args for c in trpc.mutate.call_args_list if c.args[0] == "worker/plays.setScriptImportResult"
    ]
    assert len(result_calls) == 1
    procedure, payload = result_calls[0]
    assert payload["importId"] == "imp-1"
    assert payload["result"]["success"] is False
    assert "LLM exploded" in payload["result"]["error"]


def test_is_final_attempt_boundary_regression(mocks):
    # BullMQ increments attemptsMade after a failure, so during the final
    # run attemptsMade == attempts - 1 (#257): the old `>= attempts` check
    # never fired and the failure was never reported.
    assert pstf._is_final_attempt(make_job(attempts=3, attempts_made=0)) is False
    assert pstf._is_final_attempt(make_job(attempts=3, attempts_made=1)) is False
    assert pstf._is_final_attempt(make_job(attempts=3, attempts_made=2)) is True
    assert pstf._is_final_attempt(make_job(attempts=1, attempts_made=0)) is True


def test_missing_import_id_raises_without_reporting(mocks):
    trpc, _, _ = mocks
    with pytest.raises(ValueError, match="importId"):
        pstf.process_script_text_files(make_job(data={"files": ["a.txt"]}))
    trpc.mutate.assert_not_called()  # no progress either: import id is unknown


def test_failure_report_error_is_swallowed(mocks):
    trpc, _, parser = mocks
    parser.parse_script.side_effect = RuntimeError("LLM exploded")
    trpc.mutate.side_effect = ConnectionError("API down")

    # original error still propagates, reporting failure must not mask it
    with pytest.raises(RuntimeError, match="LLM exploded"):
        pstf.process_script_text_files(make_job(attempts=1, attempts_made=0))


def test_temp_dir_is_cleaned_up_on_failure(mocks):
    _, _, parser = mocks
    parser.parse_script.side_effect = RuntimeError("boom")
    created = []
    real_td = tempfile.TemporaryDirectory

    def spy(*args, **kwargs):
        td = real_td(*args, **kwargs)
        created.append(td.name)
        return td

    with patch.object(pstf.tempfile, "TemporaryDirectory", spy):
        with pytest.raises(RuntimeError):
            pstf.process_script_text_files(make_job())

    assert created, "expected a temp dir to have been created"
    assert not os.path.exists(created[0])


def test_parse_saves_partial_result_per_chunk(mocks):
    trpc, storage, parser = mocks

    def fake_parse(script_text, genres, periods, progress_cb=None, completed_chunks=None, on_chunk_done=None):
        assert completed_chunks == {}
        on_chunk_done(1, {"title": "A play", "characters": []}, "csv-1")
        progress_cb(0.5)
        on_chunk_done(2, {"title": "A play", "characters": []}, "csv-2")
        progress_cb(1.0)
        return {"title": "A play"}, "csv-1\ncsv-2"

    parser.parse_script.side_effect = fake_parse
    pstf.process_script_text_files(make_job())

    partial_uploads = [
        c.args[2] for c in storage.upload_result.call_args_list if "partial" in c.args[2]
    ]
    assert partial_uploads == [
        os.path.join("imp-1", "partial", "chunk-0001.json"),
        os.path.join("imp-1", "partial", "chunk-0002.json"),
    ]


def test_resume_loads_partials_and_skips_completed_chunks(mocks):
    trpc, storage, parser = mocks
    # pretend the script splits into 2 chunks so both partials are probed
    with patch.object(pstf, "split_script_strategically", return_value=["c1", "c2"]):
        storage.download_json_if_exists.side_effect = [
            {"chunk": 1, "metadata": {"title": "A play", "characters": []}, "csv_data": "csv-1"},
            None,  # chunk 2 missing (404)
        ]

        seen = {}

        def fake_parse(script_text, genres, periods, progress_cb=None, completed_chunks=None, on_chunk_done=None):
            seen["completed"] = completed_chunks
            progress_cb(1.0)  # only chunk 2 remains -> global fraction 1.0 at the end
            return {"title": "A play"}, "csv-1\ncsv-2"

        parser.parse_script.side_effect = fake_parse
        pstf.process_script_text_files(make_job())

    # both partials were probed; the completed one was passed to the parser
    assert storage.download_json_if_exists.call_count == 2
    assert seen["completed"] == {1: ({"title": "A play", "characters": []}, "csv-1")}
