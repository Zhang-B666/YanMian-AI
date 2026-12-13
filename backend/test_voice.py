"""Exercise the voice boundary independently of the user's recordings and account."""

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import voice


class VoiceTest(unittest.TestCase):
    def setUp(self):
        api = FastAPI()
        api.include_router(voice.router)
        self.client = TestClient(api)
        self.addCleanup(self.client.close)

    def listen(self, raw):
        return self.client.post(
            "/api/voice/transcribe",
            files={"file": ("sample.pcm", raw, "application/octet-stream")},
        )

    def test_invalid_audio(self):
        for raw in (b"", bytes(6401), bytes(121 * 32000 + 2)):
            self.assertEqual(self.listen(raw).status_code, 400)

    def test_silence_and_transcription(self):
        with patch.object(voice, "transcribe", return_value="") as decode:
            self.assertEqual(self.listen(bytes(32000)).status_code, 422)
            decode.return_value = "先固定模型和测试集。"
            response = self.listen(bytes(32000))
            self.assertEqual(response.json(), {"text": decode.return_value})
            decode.assert_called_with(bytes(32000))

    def test_failure_hides_internal_errors(self):
        with patch.object(
            voice, "transcribe", side_effect=RuntimeError("internal path")
        ):
            response = self.listen(bytes(32000))
            self.assertEqual(response.status_code, 503)
            self.assertNotIn("internal path", response.text)

    def test_private_questions_never_cached(self):
        with (
            TemporaryDirectory() as temp,
            patch.object(voice, "voice_dir", Path(temp)),
            patch.object(
                voice, "neural_audio", return_value=b"RIFFdynamic"
            ) as generate,
        ):
            root = Path(temp)
            (root / "model.onnx").touch()
            (root / f"intro-{voice.speaker_id}.wav").write_bytes(b"RIFFopening")
            self.assertEqual(
                voice.synthesize(voice.Question(text=voice.opening())), b"RIFFopening"
            )
            self.assertEqual(
                voice.synthesize(voice.Question(text="说说你选修的课程。")),
                b"RIFFdynamic",
            )
            generate.assert_called_once_with("说说你选修的课程。")
            self.assertEqual(len(list(root.iterdir())), 2)

    def test_no_voice_pack(self):
        with (
            TemporaryDirectory() as temp,
            patch.object(voice, "voice_dir", Path(temp)),
            patch.object(voice, "system_voice", return_value=b"RIFFsystem"),
        ):
            self.assertEqual(
                voice.synthesize(voice.Question(text=voice.opening())), b"RIFFsystem"
            )

    def test_bilingual_playback(self):
        role = voice.EXAMINER
        with patch.object(voice, "synthesize", return_value=b"RIFF") as say:
            for english in (True, False):
                response = self.client.post(
                    "/api/voice/speak",
                    json={"role": role, "text": "问题", "english": english},
                )
                self.assertEqual(response.headers["content-type"], "audio/wav")
                self.assertEqual(say.call_args.args[0].role, role)
            response = self.client.post(
                "/api/voice/speak", json={"role": role, "text": ""}
            )
            self.assertEqual(response.status_code, 422)
            self.assertEqual(say.call_count, 2)
