import pathlib
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "helper"))
import setup


class SetupTest(unittest.TestCase):
    def test_selects_python312_from_newer_interpreter(self):
        with patch.object(setup.sys, "executable", "/python314"), patch.object(setup.shutil, "which", return_value="/python312"), patch.object(setup, "python_version", side_effect=lambda p: {"/python314": "3.14", "/python312": "3.12"}.get(str(p))):
            self.assertEqual(setup.python312(), "/python312")

    def test_wrong_explicit_python_has_actionable_error(self):
        with patch.object(setup, "python_version", return_value="3.14"):
            with self.assertRaisesRegex(RuntimeError, "Python 3.12"):
                setup.python312("/python314")

    def test_preserves_incompatible_environment_and_creates_side_by_side(self):
        with tempfile.TemporaryDirectory() as temp:
            runtime = pathlib.Path(temp)
            original = runtime / "venv"
            original.mkdir()
            (original / "existing").write_text("leave me")
            def version(p):
                return "3.14" if "venv-py312" not in str(p) else "3.12"
            with patch.object(setup, "python_version", side_effect=version), patch.object(setup, "python312", return_value="/python312"), patch.object(setup.subprocess, "run") as run:
                result = setup.compatible_environment(runtime)
            self.assertEqual(result, setup.env_python(runtime / "venv-py312"))
            self.assertEqual((original / "existing").read_text(), "leave me")
            run.assert_called_once_with(["/python312", "-m", "venv", str(runtime / "venv-py312")], check=True)

    def test_reuses_partial_but_compatible_environment(self):
        with tempfile.TemporaryDirectory() as temp:
            runtime = pathlib.Path(temp)
            (runtime / "venv").mkdir()
            with patch.object(setup, "python_version", return_value="3.12"), patch.object(setup.subprocess, "run") as run:
                self.assertEqual(setup.compatible_environment(runtime), setup.env_python(runtime / "venv"))
                run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
