"""Serve only ephemeral integration files to the assigned tunnel peers."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        peers = {"/fixture.tar.gz": "10.77.45.3", "/result.json": "10.77.45.3",
                 "/cut": "10.77.45.4"}
        if peers.get(self.path) != self.client_address[0]:
            return self.send_error(403)
        path = Path("www") / self.path[1:]
        if not path.is_file():
            self.send_response(404)
            self.end_headers()
            return
        with path.open("rb") as data:
            self.send_response(200)
            self.send_header("Content-Length",str(path.stat().st_size))
            self.end_headers()
            shutil.copyfileobj(data,self.wfile)

    def log_message(self, *args):
        pass


ThreadingHTTPServer(("10.77.45.1",19977),Handler).serve_forever()
