"""Serve one named fixture on loopback for the lifetime of one command."""
import argparse
import mimetypes
import os
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import quote


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('fixture', type=Path)
    parser.add_argument('command', nargs=argparse.REMAINDER, help='Replace {url} in argv with the fixture URL')
    args = parser.parse_args()
    route = '/' + quote(args.fixture.name)
    data = args.fixture.read_bytes()

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path != route:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header('Content-Type', mimetypes.guess_type(args.fixture.name)[0] or 'application/octet-stream')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    with HTTPServer(('127.0.0.1', 0), Handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}{route}'
        command = [arg.replace('{url}', url) for arg in args.command]
        return subprocess.run(command, env={**os.environ, 'FIRECRAWL_CLOUD': 'off'}).returncode


if __name__ == '__main__':
    raise SystemExit(main())
