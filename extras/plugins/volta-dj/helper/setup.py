import argparse
import hashlib
import pathlib
import shutil
import subprocess
import sys
import tempfile
import urllib.request

MODELS = {
    "kokoro-v1.0.onnx": "beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a",
    "voices-v1.0.bin": "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
}
RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/"


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def download(model_dir, name, expected):
    target = model_dir / name
    if target.is_file() and digest(target) == expected:
        return
    if target.exists():
        raise RuntimeError(f"Existing model has a different checksum: {target}. Move it aside first.")
    temp = None
    try:
        with tempfile.NamedTemporaryFile(dir=model_dir, delete=False) as out:
            temp = pathlib.Path(out.name)
            with urllib.request.urlopen(RELEASE + name, timeout=60) as response:
                total = 0
                while chunk := response.read(1024 * 1024):
                    total += len(chunk)
                    if total > 400 * 1024 * 1024:
                        raise RuntimeError("Model exceeds the expected download limit.")
                    out.write(chunk)
        if digest(temp) != expected:
            raise RuntimeError(f"Checksum mismatch: {name}")
        temp.replace(target)
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)


def install_plugin(source, target, update):
    if target.exists() and not update:
        raise RuntimeError(f"Plugin already exists at {target}. Use --update only after disabling it in Volta.")
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as temp:
        staged = pathlib.Path(temp) / "volta-dj"
        shutil.copytree(source, staged, ignore=shutil.ignore_patterns("__pycache__", ".venv", "*.onnx", "*.bin", "*.wav", "test"))
        old = pathlib.Path(temp) / "previous"
        if target.exists():
            target.rename(old)
        try:
            staged.rename(target)
        except OSError:
            if old.exists():
                old.rename(target)
            raise


def python_version(executable):
    try:
        result = subprocess.run([str(executable), "-c", "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')"], capture_output=True, text=True, timeout=10, check=True)
        return result.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return None


def python312(explicit=None):
    if explicit:
        candidates = [explicit]
    else:
        candidates = [sys.executable, shutil.which("python3.12")]
        if sys.platform == "darwin":
            candidates += ["/opt/homebrew/bin/python3.12", "/usr/local/bin/python3.12"]
    for candidate in candidates:
        if candidate and python_version(candidate) == "3.12":
            return str(candidate)
    raise RuntimeError("Kokoro requires Python 3.12 with the pinned Misaki Italian phonemizer. On macOS install it with `brew install python@3.12`, then rerun this script (or pass --python /opt/homebrew/bin/python3.12). Existing environments are not deleted.")


def env_python(env):
    return env / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")


def compatible_environment(runtime, explicit=None):
    original = runtime / "venv"
    if original.exists() and python_version(env_python(original)) == "3.12":
        return env_python(original)
    target = runtime / "venv-py312" if original.exists() else original
    if target.exists():
        if python_version(env_python(target)) != "3.12":
            raise RuntimeError(f"Existing environment at {target} is incomplete or incompatible. Move it aside and rerun setup without deleting it.")
        return env_python(target)
    executable = python312(explicit)
    runtime.mkdir(parents=True, exist_ok=True)
    if original.exists():
        print(f"Preserving incompatible environment at {original}; creating Python 3.12 environment at {target}.")
    subprocess.run([executable, "-m", "venv", str(target)], check=True)
    python = env_python(target)
    if python_version(python) != "3.12":
        raise RuntimeError("The newly created environment is not Python 3.12.")
    return python


def main():
    parser = argparse.ArgumentParser(description="Install the opt-in Volta DJ plugin and optional local Kokoro runtime.")
    parser.add_argument("--update", action="store_true", help="Replace an existing DJ plugin after it is disabled.")
    parser.add_argument("--python", help="Path to a compatible Python 3.12 interpreter for Kokoro.")
    parser.add_argument("--system-only", action="store_true", help="Install the plugin without downloading Kokoro or creating a virtual environment.")
    parser.add_argument("--config-dir", type=pathlib.Path, default=pathlib.Path.home() / ".config" / "ardia")
    args = parser.parse_args()
    root = args.config_dir.expanduser().resolve()
    target = root / "plugins" / "volta-dj"
    if target.exists() and not args.update:
        raise RuntimeError(f"Plugin already exists at {target}; disable it and use --update to replace it.")
    if not args.system_only:
        runtime = root / "volta-dj-runtime"
        python = compatible_environment(runtime, args.python)
        model_dir = runtime / "models"
        model_dir.mkdir(parents=True, exist_ok=True)
        requirements = pathlib.Path(__file__).with_name("requirements.txt")
        subprocess.run([str(python), "-m", "pip", "install", "-r", str(requirements)], check=True)
        for name, checksum in MODELS.items():
            download(model_dir, name, checksum)
        print(f"Python executable: {python}\nModel directory: {model_dir}")
    else:
        print(f"Python executable: {sys.executable}\nSelect System voice in the plugin settings.")
    install_plugin(pathlib.Path(__file__).resolve().parents[1], target, args.update)
    print(f"Plugin installed at: {target}\nOpen Volta Settings > Plugins and enable Volta DJ.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, OSError, subprocess.SubprocessError) as error:
        sys.exit(f"Volta DJ setup: {error}")
