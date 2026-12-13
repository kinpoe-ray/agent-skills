"""Run only user-posts from one pinned, isolated distribution, with saved sessions only."""

import re
import sys
from importlib import metadata
from pathlib import Path

VERSIONS = {"xhs-cli": "0.1.4", "xiaohongshu-cli": "0.6.4"}


# The first-page CLI catches Exception and rewrites every failure as exit 1.
class SessionRequired(SystemExit):
    pass


def require_session(*args, **kwargs):
    raise SessionRequired()


def deny(*args, **kwargs):
    raise RuntimeError("unavailable")


def browser_only(event, args):
    # Camoufox launches via local pipes. Do not let Python fetch missing browser/model assets.
    if event == "socket.connect" and isinstance(args[1], tuple) and args[1][0] not in ("127.0.0.1", "::1"):
        deny()


def prepare(provider):
    if sys.prefix == sys.base_prefix or Path(sys.prefix).resolve() != Path.cwd().resolve():
        deny()
    installed = [d for d in metadata.distributions() if d.name in VERSIONS]
    if len(installed) != 1 or installed[0].name != provider or installed[0].version != VERSIONS[provider]:
        deny()
    dist = installed[0]
    entry = dist.locate_file("xhs_cli/cli.py").resolve()
    if not entry.is_relative_to(Path(sys.prefix).resolve()):
        deny()
    if not any(e.group == "console_scripts" and e.name == "xhs" and e.value == "xhs_cli.cli:cli"
               for e in dist.entry_points):
        deny()
    if provider == "xhs-cli":
        sys.addaudithook(browser_only)
        if metadata.version("camoufox") != "0.5.9":
            deny()
        from camoufox import fpgen_model, pkgman
        pkgman.camoufox_path(download_if_missing=False)
        if not fpgen_model.is_pinned():
            deny()

    from xhs_cli import cli
    if Path(cli.__file__).resolve() != entry:
        deny()
    if provider == "xhs-cli":
        from xhs_cli import auth
        cli.get_cookie_string = lambda: auth.get_saved_cookie_string() or require_session()
        auth._extract_browser_cookies = require_session
    else:
        from xhs_cli import cookies
        from xhs_cli.commands import reading
        # Includes TTL refresh and the retry after SessionExpiredError. Never switch accounts.
        cookies.extract_browser_cookies = require_session
        reading.save_index_from_notes = lambda notes: None
    return cli.cli


def main():
    provider, user = sys.argv[1:]
    cursor = sys.stdin.read(4097)
    if provider not in VERSIONS or not re.fullmatch("[a-f0-9]{24}", user):
        deny()
    args = ["user-posts", user, "--json"]
    if cursor:
        if provider != "xiaohongshu-cli" or len(cursor) > 4096 or not cursor.isprintable():
            deny()
        args.append("--cursor=" + cursor)
    try:
        command = prepare(provider)
    except Exception:
        return 78
    try:
        command.main(args=args, standalone_mode=False)
    except SessionRequired:
        return 77
    return 0


if __name__ == "__main__":
    try:
        status = main()
    except (Exception, SystemExit):
        status = 1
    sys.exit(status)
