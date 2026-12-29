#!/usr/bin/env python3
# box.py FOLDER: a pretend box. It has nothing to sync, and a place for passwords. The certificate is in FOLDER.
import json
import ssl
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class Box(BaseHTTPRequestHandler):
    def say(self, status, what):
        body = json.dumps(what).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0]
        print(self.server.server_port, "GET", path, flush=True)
        if path == "/alive":
            self.say(200, "now")
        elif path == "/browser/records":
            self.say(200, {"records": [], "cursor": 0, "more": False})
        else:
            self.say(404, {})

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        path = self.path.split("?")[0]
        print(self.server.server_port, "POST", path, flush=True)
        if path == "/browser/records":
            self.say(200, {"records": [], "skipped": []})
        else:
            self.say(404, {})

    def log_message(self, *_):
        pass


for port in (443, 8443):
    server = ThreadingHTTPServer(("127.0.0.1", port), Box)
    secure = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    secure.load_cert_chain(f"{sys.argv[1]}/box.pem", f"{sys.argv[1]}/box.key")
    server.socket = secure.wrap_socket(server.socket, server_side=True)
    threading.Thread(target=server.serve_forever).start()
