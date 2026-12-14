"""Isolated bridge for a single profile page or an explicit local terminal action."""
import hashlib
import json
import logging
import os
import re
import sys
import tempfile
import time
from importlib import metadata
from pathlib import Path

PROVIDER = 'xiaohongshu-cli'
SESSION, ENVIRONMENT, LIMITED, VERIFY, INVALID = 77, 78, 79, 80, 81


class Stop(SystemExit):
    """Also stop inside the QR helper's catch-and-retry blocks."""


def canonical(name):
    return re.sub(r'[-_.]+', '-', name).lower()


def prepare():
    root = Path(sys.prefix).resolve()
    if sys.prefix == sys.base_prefix or root != Path.cwd().resolve() or sys.version_info < (3, 10):
        raise Stop(ENVIRONMENT)
    installed = list(metadata.distributions())
    readers = [d for d in installed if canonical(d.name) in {PROVIDER, 'xhs-cli'}]
    if len(readers) != 1 or canonical(readers[0].name) != PROVIDER or readers[0].version != '0.6.4':
        raise Stop(ENVIRONMENT)
    dist = readers[0]
    if not any(e.group == 'console_scripts' and e.name == 'xhs' and e.value == 'xhs_cli.cli:cli'
               for e in dist.entry_points):
        raise Stop(ENVIRONMENT)
    lock = os.environ.get('RED_CLI_LOCK')
    if lock:
        expected = {line.split()[0] for line in Path(lock).read_text(encoding='utf8').splitlines() if line.strip()}
        actual = {f'{canonical(d.name)}=={d.version}' for d in installed}
        if sys.version_info[:3] != (3, 12, 13) or not expected or not expected.issubset(actual):
            raise Stop(ENVIRONMENT)
    import qrcode
    from xhs_cli import client, cookies, qr_login, command_normalizers
    if not all(callable(x) for x in (qrcode.QRCode, qr_login.qrcode_login, client.XhsClient,
                                    command_normalizers.normalize_xhs_user_payload)):
        raise Stop(ENVIRONMENT)
    for module in (client, cookies, qr_login, command_normalizers):
        entry = dist.locate_file('xhs_cli/' + module.__name__.split('.')[-1] + '.py').resolve()
        if not entry.is_relative_to(root) or Path(module.__file__).resolve() != entry:
            raise Stop(ENVIRONMENT)
    return client, cookies, qr_login


def single_request_client(base):
    class Reader(base):
        def _request_with_retry(self, method, url, **kwargs):
            self._rate_limit_delay()
            try:
                response = self._http.request(method, url, follow_redirects=False, **kwargs)
            except Exception:
                raise Stop(1) from None
            self._mark_request()
            if response.status_code in (461, 471):
                raise Stop(VERIFY)
            if response.status_code == 401:
                raise Stop(SESSION)
            if response.status_code in (403, 429):
                raise Stop(LIMITED)
            if 300 <= response.status_code < 400:
                location = response.headers.get('location', '').lower()
                if 'verify' in location or 'captcha' in location:
                    raise Stop(VERIFY)
                if 'login' in location:
                    raise Stop(SESSION)
            if not 200 <= response.status_code < 300:
                raise Stop(1)
            try:
                body = response.json()
            except ValueError:
                raise Stop(INVALID) from None
            if not isinstance(body, dict):
                raise Stop(INVALID)
            code = body.get('code')
            if code in (-100, 401):
                raise Stop(SESSION)
            if code in (300012, 403, 429):
                raise Stop(LIMITED)
            if code in (461, 471):
                raise Stop(VERIFY)
            if body.get('success') is not True or body.get('error') or code not in (None, 0):
                raise Stop(1)
            self._merge_response_cookies(response)
            return response
    return Reader


def session_file():
    return Path(os.environ['RED_CLI_HOME']) / 'profile-session.json'


def validate_session(saved):
    if not isinstance(saved, dict) or not all(isinstance(saved.get(k), str) and saved[k] for k in ('a1', 'web_session')):
        raise Stop(SESSION)
    stamp = saved.get('saved_at')
    if not isinstance(stamp, (int, float)) or not 0 <= time.time() - stamp <= 7 * 86400:
        raise Stop(SESSION)
    return {k: v for k, v in saved.items() if k != 'saved_at'}


def saved_session():
    file = session_file()
    if file.is_symlink() or not file.is_file():
        raise Stop(SESSION)
    try:
        return validate_session(json.loads(file.read_text(encoding='utf8')))
    except (OSError, ValueError):
        raise Stop(SESSION) from None


def show_account(reader, session, expected=None):
    from xhs_cli.command_normalizers import normalize_xhs_user_payload
    with reader(dict(session)) as api:
        info = api.get_self_info()
    user = normalize_xhs_user_payload(info)
    basic = info.get('basic_info') or {}
    ids = {v for v in (info.get('user_id'), info.get('userid'), basic.get('user_id')) if v}
    if user['guest'] or len(ids) != 1 or (expected is not None and expected not in ids):
        raise Stop(SESSION)
    nickname = ''.join(c for c in str(user['nickname']) if c.isprintable())[:48]
    print(f"本机账号 {nickname}（ID 末四位 {str(user['id'])[-4:]!r}）", flush=True)


def scan(reader, qr):
    confirmed = None

    class LoginClient(reader):
        def check_qr_status(self, *args, **kwargs):
            nonlocal confirmed
            status = super().check_qr_status(*args, **kwargs)
            if status.get('codeStatus') == qr.QR_CONFIRMED:
                confirmed = status.get('userId')
            return status

    previous = qr.XhsClient, qr.save_cookies
    qr.XhsClient = LoginClient
    qr.save_cookies = lambda *_: None
    print('请在小红书 App 内扫码并核对账号。二维码和会话仅供本人在本机使用。', flush=True)
    try:
        session = qr.qrcode_login(prefer_browser_assisted=False, on_status=lambda _: None, timeout_s=180)
    finally:
        qr.XhsClient, qr.save_cookies = previous
    if not confirmed:
        raise Stop(SESSION)
    return {**session, 'saved_at': time.time()}, confirmed


def login(reader, cookies, qr, legacy):
    file = session_file()
    if file.is_symlink():
        raise Stop(SESSION)
    if legacy:
        saved, expected = cookies.load_saved_cookies(), None
    else:
        saved, expected = scan(reader, qr)
    session = validate_session(saved)
    show_account(reader, session, expected)
    file.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd, name = tempfile.mkstemp(dir=file.parent, prefix='.session-')
    try:
        with os.fdopen(fd, 'w', encoding='utf8') as stream:
            json.dump(saved, stream)
        os.replace(name, file)
    finally:
        Path(name).unlink(missing_ok=True)
    print('本机会话已保存。读取主页仍需单独授权。')


def run(action):
    if action in ('--login', '--use-saved', '--account') and not (sys.stdin.isatty() and sys.stdout.isatty()):
        raise Stop(SESSION)
    try:
        client, cookies, qr = prepare()
    except Exception:
        raise Stop(ENVIRONMENT) from None
    if action == '--check':
        print('.'.join(map(str, sys.version_info[:3])))
        return
    reader = single_request_client(client.XhsClient)
    if action in ('--login', '--use-saved'):
        return login(reader, cookies, qr, action == '--use-saved')
    if action == '--account':
        return show_account(reader, saved_session())
    if not re.fullmatch('[a-f0-9]{24}', action):
        raise Stop(INVALID)
    request = json.loads(sys.stdin.read(65537) or '{}')
    cursor = request.get('cursor', '')
    if not isinstance(cursor, str) or len(cursor) > 4096 or (cursor and not cursor.isprintable()):
        raise Stop(INVALID)
    session = saved_session()
    tag = hashlib.sha256(session['web_session'].encode()).hexdigest()
    if cursor and request.get('session_tag') != tag:
        raise Stop(SESSION)
    with reader(session) as api:
        data = api.get_user_notes(action, cursor=cursor)
    print(json.dumps({'ok': True, 'schema_version': '1', 'session_tag': tag, 'data': data}, ensure_ascii=False))


def main():
    logging.disable(logging.CRITICAL)
    if len(sys.argv) != 3 or sys.argv[1] != PROVIDER:
        return ENVIRONMENT
    try:
        run(sys.argv[2])
    except Stop as exc:
        return exc.code
    except (Exception, SystemExit):
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
