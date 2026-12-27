import gzip,http.server,os,sys,functools
class H(http.server.SimpleHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def log_message(self,*a): pass
    def do_GET(self):
        p=self.translate_path(self.path)
        if os.path.isdir(p): p=os.path.join(p,'index.html')
        if not os.path.isfile(p): return self.send_error(404)
        b=open(p,'rb').read(); t=self.guess_type(p); z=p.endswith(('.js','.json','.html','.css','.wasm','.ttf'))
        if z: b=gzip.compress(b,6)
        self.send_response(200); self.send_header('Content-Type',t); self.send_header('Content-Length',str(len(b)))
        if z: self.send_header('Content-Encoding','gzip')
        self.end_headers(); self.wfile.write(b)
http.server.ThreadingHTTPServer(('127.0.0.1',8765),functools.partial(H,directory=sys.argv[1])).serve_forever()
