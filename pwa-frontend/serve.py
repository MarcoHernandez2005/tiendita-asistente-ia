"""Servidor de desarrollo de la PWA.

Sirve los archivos estáticos y reenvía /api/* al backend, así la PWA y la API
quedan en el mismo origen y no hace falta configurar CORS en FastAPI.

Uso:
    python serve.py                       # PWA en :5173, backend en http://localhost:8000
    python serve.py --port 5173 --api http://localhost:8000
"""

import argparse
import functools
import http.server
import urllib.error
import urllib.request
from pathlib import Path

HOP_BY_HOP = {"connection", "keep-alive", "transfer-encoding", "upgrade", "content-encoding", "content-length"}


class Handler(http.server.SimpleHTTPRequestHandler):
    api_base = "http://localhost:8000"

    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".webmanifest": "application/manifest+json",
        ".svg": "image/svg+xml",
    }

    def end_headers(self):
        # Que el navegador no se quede con versiones viejas mientras desarrollamos.
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _proxy(self):
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        req = urllib.request.Request(self.api_base + self.path, data=body, method=self.command)
        if self.headers.get("Content-Type"):
            req.add_header("Content-Type", self.headers["Content-Type"])
        try:
            with urllib.request.urlopen(req, timeout=15) as res:
                status, headers, data = res.status, res.headers, res.read()
        except urllib.error.HTTPError as e:
            status, headers, data = e.code, e.headers, e.read()
        except (urllib.error.URLError, TimeoutError) as e:
            self.send_error(502, f"Backend no disponible: {e}")
            return
        self.send_response(status)
        for k, v in headers.items():
            if k.lower() not in HOP_BY_HOP:
                self.send_header(k, v)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.startswith("/api/"):
            return self._proxy()
        return super().do_GET()

    def do_POST(self):
        if self.path.startswith("/api/"):
            return self._proxy()
        self.send_error(405)

    do_PATCH = do_POST  # PATCH /api/fiados/{id}/pagar


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=5173)
    p.add_argument("--api", default="http://localhost:8000")
    args = p.parse_args()
    Handler.api_base = args.api.rstrip("/")
    handler = functools.partial(Handler, directory=str(Path(__file__).parent))
    with http.server.ThreadingHTTPServer(("", args.port), handler) as srv:
        print(f"PWA en http://localhost:{args.port}  ->  /api/* a {Handler.api_base}")
        srv.serve_forever()


if __name__ == "__main__":
    main()
