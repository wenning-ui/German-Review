import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from pydantic import ValidationError

import server


class NoteTopicsTests(unittest.TestCase):
    def setUp(self):
        self.note_fields = {
            "word": "Tisch",
            "article": "der",
            "plural": "Tische",
            "pluralEnding": "-e",
            "meaning": "桌子",
            "autoFilled": {},
        }

    def test_parse_schema_accepts_empty_and_nonempty_topic_arrays(self):
        for topics in ([], ["家具"], ["家具", "居家"]):
            with self.subTest(topics=topics):
                response = server.NoteList.model_validate({
                    "notes": [{**self.note_fields, "topics": topics}],
                })
                self.assertEqual(response.notes[0].topics, topics)

    def test_parse_and_commit_schemas_reject_null_or_non_array_topics(self):
        for value in (None, "家具", 3):
            with self.subTest(value=value):
                with self.assertRaises(ValidationError):
                    server.ParsedNote.model_validate({**self.note_fields, "topics": value})
                with self.assertRaises(ValidationError):
                    server.CommitNote.model_validate({**self.note_fields, "topics": value})

    def test_commit_saves_empty_topics_and_preserves_existing_topics(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            data_path = Path(temp_dir) / "nouns.json"
            backup_path = Path(temp_dir) / "nouns.json.bak"
            old_noun = {
                "id": "noun-004", "word": "Alt", "article": "das", "plural": "Alte",
                "pluralEnding": "-e", "meaning": "舊資料", "topics": ["既有主題"],
                "example": "Das ist alt.", "exampleMeaning": "這是舊的。",
            }
            data_path.write_text(json.dumps([old_noun], ensure_ascii=False), encoding="utf-8")
            note = server.CommitNote.model_validate({**self.note_fields, "topics": []})
            duplicate = server.CommitNote.model_validate({**self.note_fields, "topics": ["重複"]})

            with patch.object(server, "DATA_FILE", data_path), patch.object(server, "BACKUP_FILE", backup_path):
                result = server.commit_notes([note, duplicate])

            saved = json.loads(data_path.read_text(encoding="utf-8"))
            self.assertEqual(result["added"], 1)
            self.assertEqual(len(result["nouns"]), 1)
            self.assertEqual(result["nouns"][0]["word"], "Tisch")
            self.assertEqual(saved[0], old_noun)
            self.assertEqual(saved[1]["topics"], [])
            self.assertEqual(saved[1]["id"], "noun-005")
            self.assertTrue(backup_path.is_file())


if __name__ == "__main__":
    unittest.main()
