import asyncio
import os
import time
from unittest.mock import MagicMock, patch

import pytest

# main.py imports process_script_text_files, which instantiates
# MistralParser() (network call) at import time: patch Mistral first.
with patch("mistral_parser.Mistral"):
    import main as worker_main


def make_job(attempts=3, attempts_made=1):
    job = MagicMock()
    job.id = "job-1"
    job.data = {"importId": "imp-1"}
    job.opts = {"attempts": attempts}
    job.attemptsMade = attempts_made
    return job


def test_process_runs_processor_with_job():
    job = make_job()
    with patch.object(worker_main, "process_script_text_files") as processor:
        asyncio.run(worker_main.process(job, "token"))
    processor.assert_called_once_with(job)


def test_process_raises_timeout_error_when_processor_hangs():
    job = make_job()

    def slow(_job):
        time.sleep(5)

    with (
        patch.object(worker_main, "process_script_text_files", side_effect=slow),
        patch.object(worker_main, "JOB_TIMEOUT_SECONDS", 0.2),
        patch.object(worker_main, "_report_failure_api") as report,
    ):
        with pytest.raises(TimeoutError, match="exceeded timeout"):
            asyncio.run(worker_main.process(job, "token"))
    # not the final attempt: the import must not be marked failed yet
    report.assert_not_called()


def test_process_timeout_on_final_attempt_reports_failure_to_api():
    # regression #255: a timeout escapes the processor, so without this the
    # import stays stuck in "processing_files" forever
    job = make_job(attempts=3, attempts_made=2)  # final run: attemptsMade == attempts - 1

    def slow(_job):
        time.sleep(5)

    with (
        patch.object(worker_main, "process_script_text_files", side_effect=slow),
        patch.object(worker_main, "JOB_TIMEOUT_SECONDS", 0.2),
        patch.object(worker_main, "_report_failure_api") as report,
    ):
        with pytest.raises(TimeoutError, match="exceeded timeout"):
            asyncio.run(worker_main.process(job, "token"))
    report.assert_called_once()
    args = report.call_args.args
    assert args[0] is job
    assert "timed out" in args[1]


def test_is_final_attempt_boundary_regression():
    # #257: BullMQ increments attemptsMade after a failure, so the final run
    # has attemptsMade == attempts - 1
    assert worker_main._is_final_attempt(make_job(attempts=3, attempts_made=1)) is False
    assert worker_main._is_final_attempt(make_job(attempts=3, attempts_made=2)) is True


def test_report_failure_api_calls_set_script_import_result():
    job = make_job()
    with (
        patch("main.TRPCClient") as trpc_cls,
        patch.dict(os.environ, {"API_URL": "http://api.test", "WORKER_API_KEY": "k"}),
    ):
        worker_main._report_failure_api(job, "some error")
    trpc_cls.return_value.mutate.assert_called_once_with(
        "worker/plays.setScriptImportResult",
        {"importId": "imp-1", "result": {"success": False, "error": "some error"}},
    )


def test_report_failure_api_swallows_api_errors():
    job = make_job()
    with (
        patch("main.TRPCClient") as trpc_cls,
        patch.dict(os.environ, {"API_URL": "http://api.test"}),
    ):
        trpc_cls.return_value.mutate.side_effect = ConnectionError("API down")
        worker_main._report_failure_api(job, "some error")  # must not raise


def test_process_propagates_processor_errors():
    job = make_job()
    with patch.object(
        worker_main, "process_script_text_files", side_effect=RuntimeError("boom")
    ):
        with pytest.raises(RuntimeError, match="boom"):
            asyncio.run(worker_main.process(job, "token"))
