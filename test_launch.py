r"""Portable Windows/UNC launcher smoke check; never accesses Bluetooth.

python -B test_launch.py [--source \\server\share\project]
Refuses to run when port 8765 is occupied. A portable package gets a PATH
without Python. A source-only checkout uses the test runner's Python 3.12 x64.
"""
import argparse
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

from PIL import Image

ROOT = Path(__file__).resolve().parent
URL = 'http://127.0.0.1:8765'
HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def source_logs(source):
    folder = source / '.logs'
    return {str(p.relative_to(folder)): (p.stat().st_size, p.stat().st_mtime_ns,
            hashlib.sha256(p.read_bytes()).hexdigest())
            for p in folder.rglob('*') if p.is_file()} if folder.exists() else {}


def request(path, data=None):
    body = None if data is None else json.dumps(data).encode('utf-8')
    req = urllib.request.Request(URL + path, data=body,
        headers={} if body is None else {'Content-Type': 'application/json'})
    with HTTP.open(req, timeout=10) as response:
        return response.read()


def run(command, env, cwd, timeout=180):
    # A background Windows service can inherit pipe handles; a file lets CMD exit normally.
    output_file = Path(cwd) / f'launcher-{time.time_ns()}.log'
    with output_file.open('wb') as output:
        with subprocess.Popen(command, env=env, cwd=cwd, stdout=output, stderr=subprocess.STDOUT,
                              stdin=subprocess.DEVNULL) as proc:
            try:
                proc.wait(timeout)
            except subprocess.TimeoutExpired:
                # CMD launches PowerShell and pip; stop the complete test-owned tree on timeout.
                taskkill = Path(env['SystemRoot']) / 'System32' / 'taskkill.exe'
                subprocess.run([str(taskkill), '/PID', str(proc.pid), '/T', '/F'], capture_output=True)
                raise
            result = subprocess.CompletedProcess(command, proc.returncode)
    result.stdout, result.stderr = output_file.read_bytes(), b''
    if result.returncode:
        output = (result.stdout + result.stderr).decode('mbcs', errors='replace')
        raise AssertionError(f'Launcher exited {result.returncode}:\n{output}')
    return result


def stop_owned(pid, app_root, powershell, env, cwd, portable):
    """Only stop the exact executable beneath this test's unique local cache."""
    executable = app_root / '.runtime' / ('python.exe' if portable else 'Scripts/python.exe')
    checked_env = env | {'MIJIA_TEST_PYTHON': str(executable)}
    script = rf'''$ErrorActionPreference='Stop'
      $p=Get-Process -Id {int(pid)} -ErrorAction SilentlyContinue
      if($p){{
        if([IO.Path]::GetFullPath($p.Path) -ine [IO.Path]::GetFullPath($env:MIJIA_TEST_PYTHON)){{
          throw 'Refusing to stop a process outside the test cache'
        }}
        & "$env:SystemRoot\System32\taskkill.exe" /PID $p.Id /T /F
        if ($LASTEXITCODE -ne 0) {{ throw 'Failed to stop test process tree' }}
      }}
      exit 0'''
    run([str(powershell), '-NoProfile', '-Command', script], checked_env, cwd, 20)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=ROOT)
    args = parser.parse_args()
    if os.name != 'nt':
        parser.error('This test requires Windows.')
    source = args.source.absolute()
    try:
        with socket.create_connection(('127.0.0.1', 8765), timeout=5):
            raise SystemExit('REFUSED: port 8765 is already in use; no existing process was stopped.')
    except ConnectionRefusedError:
        pass
    except OSError as exc:
        raise SystemExit(f'REFUSED: cannot establish whether port 8765 is free: {exc}')
    portable = (source / 'runtime-win64.zip').is_file()
    assert portable == (source / 'runtime-win64.sha256').is_file(), 'Incomplete portable archive'
    for name in ('start.ps1', '启动标签工坊.cmd', 'install.cmd', 'requirements.txt'):
        if not (source / name).is_file():
            raise SystemExit(f'Missing required package file: {source / name}')
    assert (source / 'start.ps1').read_bytes().startswith(b'\xef\xbb\xbf'), 'PowerShell 5 needs a UTF-8 BOM for Chinese messages'
    for name in ('启动标签工坊.cmd', 'install.cmd'):
        wrapper = (source / name).read_text(encoding='ascii').lower()
        assert '"%~dp0start.ps1" %*' in wrapper and 'if not "%mijia_exit%"=="0" pause' in wrapper
    before = source_logs(source)
    windows = Path(os.environ['SystemRoot'])
    powershell = windows / 'System32' / 'WindowsPowerShell' / 'v1.0' / 'powershell.exe'
    cmd = windows / 'System32' / 'cmd.exe'
    temp_parent = Path(tempfile.gettempdir()).resolve()
    stage = Path(tempfile.mkdtemp(prefix='mijia-launch-test-', dir=temp_parent)).resolve()
    assert stage.parent == temp_parent and stage.name.startswith('mijia-launch-test-')
    assert not str(stage).startswith('\\\\'), 'The test working directory must be local, not UNC'
    env = dict(os.environ)
    env['PATH'] = os.pathsep.join([str(windows / 'System32'), str(windows), str(powershell.parent)])
    if not portable:
        env['PATH'] += os.pathsep + str(Path(sys.executable).parent)
    env['LOCALAPPDATA'] = str(stage / 'profile')
    env.pop('PYTHONPATH', None)
    env.pop('PYTHONHOME', None)
    launcher = source / '启动标签工坊.cmd'
    # CMD's outer quote pair permits UNC paths, Unicode, and spaces in the source.
    launch_command = f'"{cmd}" /d /s /c ""{launcher}" -NoBrowser"'
    app_root = None
    success = False
    try:
        probe = subprocess.run([str(windows / 'System32' / 'where.exe'), 'python'],
            env=env, cwd=stage, capture_output=True)
        assert (probe.returncode != 0) == portable, 'Unexpected Python availability'
        first = run(launch_command, env, stage, timeout=180 if portable else 900)
        pid_files = list((stage / 'profile' / 'MijiaLabelStudio').glob('*/.logs/server.pid'))
        assert len(pid_files) == 1, 'Expected one local server PID: ' + (first.stdout + first.stderr).decode('mbcs', errors='replace')
        pid_file = pid_files[0]
        app_root = pid_file.parent.parent
        assert app_root.resolve().is_relative_to(stage), 'Unexpected local cache location'
        pid = int(pid_file.read_text(encoding='utf-8-sig').strip())
        assert (app_root / '.runtime' / ('python.exe' if portable else 'Scripts/python.exe')).is_file()
        assert (app_root / '.logs' / 'server.log').is_file()
        assert (app_root / '.logs' / 'server-error.log').is_file()
        status = json.loads(request('/api/status'))
        assert status['model'] == 'MJBQDYJ1-WC' and status['connected'] is False
        assert '标签工坊' in request('/').decode('utf-8')
        image = Image.new('RGB', (96, 80), 'white')
        image.putpixel((0, 0), (0, 0, 0))
        encoded = io.BytesIO()
        image.save(encoded, format='PNG')
        payload = {'image': 'data:image/png;base64,' + base64.b64encode(encoded.getvalue()).decode('ascii')}
        preview = json.loads(request('/api/preview', payload))
        assert (preview['width'], preview['height']) == (96, 80)
        result = Image.open(io.BytesIO(base64.b64decode(preview['image'].split(',')[1]))).convert('L')
        assert result.getpixel((0, 0)) == 0 and result.getpixel((1, 0)) == 255
        run(launch_command, env, stage)
        assert int(pid_file.read_text(encoding='utf-8-sig').strip()) == pid, 'Second launch started another server'
        assert json.loads(request('/api/status'))['connected'] is False
        assert source_logs(source) == before, 'Launching changed logs on the source NAS/share'
        success = True
        print(f'PASS: real CMD launch ({"portable" if portable else "source"}), local cache/logs, homepage/status/preview, same-PID reuse; no hardware accessed')
    finally:
        # Also recover the owned PID after a launcher/test error, without guessing from the port.
        pid_files = list((stage / 'profile' / 'MijiaLabelStudio').glob('*/.logs/server.pid'))
        for pid_file in pid_files:
            owned_root = pid_file.parent.parent.resolve()
            if not owned_root.is_relative_to(stage):
                raise RuntimeError('Refusing cleanup outside the test cache')
            stop_owned(int(pid_file.read_text(encoding='utf-8-sig').strip()), owned_root, powershell, env, stage, portable)
        if success:
            assert stage.parent == temp_parent and stage.name.startswith('mijia-launch-test-')
            # Native shutdown can release its log/DLL handles just after Stop-Process returns.
            for attempt in range(10):
                try:
                    shutil.rmtree(stage)
                    break
                except PermissionError:
                    if attempt == 9:
                        raise
                    time.sleep(.2)
        else:
            print(f'Test diagnostics retained in: {stage}')


if __name__ == '__main__':
    main()
