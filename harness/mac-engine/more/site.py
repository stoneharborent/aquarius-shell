#!/usr/bin/env python3
# site.py: a few pretend pages for a walk through the browser
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LOOK = "<style>:root{color-scheme:light dark}body{font:17px/1.6 sans-serif;max-width:720px;margin:48px auto;padding:0 24px}td{padding:4px 28px 4px 0}button,select,input{font:inherit;padding:8px 14px}</style>"
PAGES = {
    "index.html": ("Call sheet, day 3", """<h1>Call sheet, day 3</h1><p>Tower and tide line. Sunset is at 4:52 PM, so the last setup has to be ready at 4:20.</p>
        <table><tr><td>2:00 PM<td>Crew at the parking lot<tr><td>2:30 PM<td>Scene 4, the tower<tr><td>4:20 PM<td>Scene 7, the tide line</table>
        <p><a href="permit.html">The permit</a> and <a href="order.html" target="_blank">the lens order</a></p>"""),
    "permit.html": ("Night permit", "<h1>Night permit</h1><p>For the beach north of the tower, until 10 PM.</p><p><a href='permit.pdf'>The signed one</a></p>"),
    "choose.html": ("Lens rental", "<h1>Lens rental</h1><select autofocus><option>40 mm<option>50 mm<option>65 mm<option>100 mm macro</select>"),
    "order.html": ("Lens order", """<h1>Lens order</h1><p>40 mm, three days.</p><button autofocus onclick="open('small.html', '', 'width=520,height=430')">Pay with your account</button>"""),
    "small.html": ("Sign in", "<h1>Sign in</h1><p><input placeholder='E-mail' autofocus></p><p><input type=password placeholder='Password'></p><button>Go on</button>"),
    "place.html": ("Tide table", "<h1>Tide table</h1><button autofocus onclick='navigator.geolocation.getCurrentPosition(() => {})'>The tide where I am</button>"),
    "fetch.html": ("Clips", "<h1>Clips</h1><p>The drone shots of day 2.</p><a href='clips.zip' autofocus id=a>All clips, 24 MB</a><script>document.querySelector('a').focus()</script>"),
}


def pdf():
    words = b"BT /F1 24 Tf 60 700 Td (Night permit) Tj 0 -40 Td /F1 13 Tf (For the beach north of the tower, until 10 PM.) Tj ET"
    parts = [b"<</Type/Catalog/Pages 2 0 R>>", b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
             b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
             b"<</Length %d>>stream\n%s\nendstream" % (len(words), words), b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"]
    text, places = b"%PDF-1.4\n", []
    for at, part in enumerate(parts):
        places.append(len(text))
        text += b"%d 0 obj%sendobj\n" % (at + 1, part)
    table = b"".join(b"%010d 00000 n \n" % place for place in places)
    return text + b"xref\n0 6\n0000000000 65535 f \n" + table + b"trailer<</Size 6/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF" % len(text)


class Site(BaseHTTPRequestHandler):
    def do_GET(self):
        name = self.path.lstrip("/").split("?")[0]
        if name == "clips.zip":
            self.send_response(200)
            self.send_header("Content-Type", "application/zip")
            self.send_header("Content-Length", str(24 << 20))
            self.end_headers()
            for _ in range(48):
                self.wfile.write(bytes(1 << 19))
                time.sleep(0.25)
            return
        kind, body = "text/html; charset=utf-8", None
        if name == "permit.pdf":
            kind, body = "application/pdf", pdf()
        elif name in PAGES:
            title, text = PAGES[name]
            body = f"<!doctype html><title>{title}</title>{LOOK}{text}".encode()
        self.send_response(200 if body else 404)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body or b"")))
        self.end_headers()
        self.wfile.write(body or b"")

    def log_message(self, *_):
        pass


ThreadingHTTPServer(("127.0.0.1", 8125), Site).serve_forever()
