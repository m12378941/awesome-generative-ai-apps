import http.server, os, re, socketserver
DIR = os.path.dirname(os.path.abspath(__file__))
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*a,**k): super().__init__(*a,directory=DIR,**k)
    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin','*'); super().end_headers()
    def do_GET(self):
        path = self.translate_path(self.path)
        rng = self.headers.get('Range')
        if rng and os.path.isfile(path):
            size = os.path.getsize(path)
            m = re.match(r'bytes=(\d+)-(\d*)', rng)
            s = int(m.group(1)); e = int(m.group(2)) if m.group(2) else size-1
            e = min(e, size-1); ln = e-s+1
            self.send_response(206)
            self.send_header('Content-Type','video/mp4')
            self.send_header('Accept-Ranges','bytes')
            self.send_header('Content-Range',f'bytes {s}-{e}/{size}')
            self.send_header('Content-Length',str(ln))
            self.end_headers()
            with open(path,'rb') as f:
                f.seek(s); self.wfile.write(f.read(ln))
            return
        super().do_GET()
socketserver.ThreadingTCPServer.allow_reuse_address = True
with socketserver.ThreadingTCPServer(('0.0.0.0', 8000), H) as httpd:
    print('serving on 0.0.0.0:8000'); httpd.serve_forever()
