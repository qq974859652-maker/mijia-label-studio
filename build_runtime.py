"""Package this Windows x64 Python and complete dependencies for offline use.

python build_runtime.py [--index-url https://pypi.tuna.tsinghua.edu.cn/simple]
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import sysconfig
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index-url", default="https://pypi.org/simple")
    args = parser.parse_args()
    if sys.platform != "win32" or sysconfig.get_platform() != "win-amd64":
        parser.error("Build and validate this Windows runtime on Windows x64.")
    source = Path(sys.base_prefix)
    version = f"{sys.version_info.major}.{sys.version_info.minor}"
    tag = f"{sys.version_info.major}{sys.version_info.minor}"
    if not (source / "Lib" / "encodings").is_dir():
        parser.error("Build with a full CPython installation containing the standard library.")
    temp_root = Path(tempfile.gettempdir()).resolve()
    with tempfile.TemporaryDirectory(prefix="mijia-runtime-", dir=temp_root) as folder:
        stage = Path(folder).resolve()
        if stage.parent != temp_root or not stage.name.startswith("mijia-runtime-"):
            raise RuntimeError("Unexpected staging directory")
        runtime = stage / "runtime"
        runtime.mkdir()
        print(f"Packaging local CPython {sys.version.split()[0]} x64 and its license", flush=True)
        for name in ("python.exe", "pythonw.exe", "python3.dll", f"python{tag}.dll", "LICENSE.txt"):
            shutil.copyfile(source / name, runtime / name)
        for path in source.glob("vcruntime*.dll"):
            shutil.copyfile(path, runtime / path.name)
        shutil.copytree(source / "DLLs", runtime / "DLLs", ignore=shutil.ignore_patterns("__pycache__", "*.pdb"))
        with zipfile.ZipFile(runtime / f"python{tag}.zip", "w", zipfile.ZIP_DEFLATED) as library:
            for directory, folders, files in os.walk(source / "Lib"):
                folders[:] = [name for name in folders if name not in {"site-packages", "__pycache__"}]
                for name in files:
                    path = Path(directory) / name
                    library.write(path, path.relative_to(source / "Lib").as_posix())
        (runtime / f"python{tag}._pth").write_text(f"python{tag}.zip\n.\nDLLs\n..\n", encoding="ascii")
        print(f"Installing complete cp{tag} / win_amd64 wheel dependencies", flush=True)
        subprocess.run([
            sys.executable, "-m", "pip", "install", "--disable-pip-version-check",
            "--no-compile", "--timeout", "30", "--retries", "1",
            "--index-url", args.index_url, "--python-version", version,
            "--platform", "win_amd64", "--implementation", "cp", "--abi", f"cp{tag}",
            "--only-binary=:all:", "--target", str(runtime), "-r", str(ROOT / "requirements.txt"),
        ], check=True)
        python = runtime / "python.exe"
        print("Checking isolated native imports (no Bluetooth access)", flush=True)
        check = (
            "import sys, json, importlib.metadata as m; "
            "import aiohttp, PIL.Image, cryptography.hazmat.primitives.ciphers; "
            "import bleak.backends.winrt.client, bleak.backends.winrt.scanner, winrt._winrt; "
            f"assert sys.flags.isolated and sys.version_info[:2] == {tuple(sys.version_info[:2])}; "
            "print(json.dumps({'python':sys.version,'packages':{d.metadata['Name']:d.version "
            "for d in m.distributions()}},ensure_ascii=True))"
        )
        result = subprocess.run([str(python), "-B", "-c", check], cwd=stage, check=True, text=True, capture_output=True)
        info = json.loads(result.stdout)
        (runtime / "runtime-info.json").write_text(json.dumps(info, indent=2) + "\n", encoding="utf-8")
        print(result.stdout.strip(), flush=True)
        for name in ("protocol.py", "server.py", "test_protocol.py"):
            shutil.copyfile(ROOT / name, stage / name)
        subprocess.run([str(python), "-B", str(stage / "test_protocol.py")], cwd=stage, check=True)
        print("Packaging runtime, including licenses and package metadata", flush=True)
        built = stage / "runtime-win64.zip"
        with zipfile.ZipFile(built, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as output:
            for path in sorted(runtime.rglob("*")):
                if path.is_file():
                    output.write(path, path.relative_to(runtime).as_posix())
        digest = hashlib.sha256(built.read_bytes()).hexdigest()
        # Publish only a fully validated archive; preserve any earlier release on build failure.
        pending = ROOT / "runtime-win64.zip.tmp"
        shutil.copyfile(built, pending)
        os.replace(pending, ROOT / "runtime-win64.zip")
        (ROOT / "runtime-win64.sha256").write_text(digest + "\n", encoding="ascii")
        print(f"Built runtime-win64.zip ({built.stat().st_size / 1024 / 1024:.1f} MiB)\nSHA256 {digest}", flush=True)


if __name__ == "__main__":
    main()
