"""Serve the team feedback site behind the HTTPS Nginx virtual host."""

import hashlib
import hmac
import html
import logging
import os
import re
import secrets
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from socketserver import ThreadingMixIn
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, HTTPRedirectHandler, build_opener


ORIGIN = 'https://feedback.yueyuntongxing.cloud'
COOKIE = '__Host-feedback-session'
LIFETIME = 8 * 60 * 60
MAX_BODY = 16 * 1024
CSP = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def login_page(error=''):
    notice = f'<p role="alert">{html.escape(error)}</p>' if error else ''
    return f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>团队登录 · 粤韵童行</title><style>
*{{box-sizing:border-box}}body{{margin:0;padding:1.25rem;background:#f3f7f5;color:#182723;font:1rem system-ui,sans-serif}}
main{{max-width:25rem;margin:10vh auto 0;padding:1.5rem;background:white;border:1px solid #cddcd5;border-radius:1rem}}
small{{color:#4d635c}}h1{{font-size:1.65rem;margin:.5rem 0 1.25rem}}
label{{display:block;font-weight:600;margin:.85rem 0 .35rem}}
input,button{{width:100%;padding:.7rem;border-radius:.45rem;font:inherit}}
input{{border:1px solid #88a99b}}button{{margin-top:1.25rem;border:0;background:#174d3a;color:white}}
p{{color:#963528}}</style></head><body><main><small>粤韵童行</small><h1>建议反馈</h1>
{notice}<form method="post" action="/">
<input type="hidden" name="action" value="login">
<label for="user">团队账号</label><input id="user" name="username" autocomplete="username" required maxlength="64">
<label for="password">密码</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="256">
<button type="submit">登录</button></form></main></body></html>'''


def verify_password(path, username, password):
    if not re.fullmatch(r'[A-Za-z0-9_][A-Za-z0-9_.@-]{0,63}', username):
        return False
    if not password or len(password) > 256 or any(char in password for char in '\x00\r\n'):
        return False
    result = subprocess.run(
        ['/usr/bin/htpasswd', '-vi', path, username], input=password.encode() + b'\n',
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=3, check=False,
    )
    return result.returncode == 0


def session_signature(key, value):
    return hmac.new(key, ('feedback-session:' + value).encode(), hashlib.sha256).hexdigest()


def make_session(key):
    value = f'{int(time.time()) + LIFETIME}.{secrets.token_hex(16)}'
    return f'{value}.{session_signature(key, value)}'


def active_session(key, header):
    try:
        cookie = SimpleCookie(header).get(COOKIE)
    except CookieError:
        return False
    if not cookie or not re.fullmatch(r'[0-9]{1,12}\.[0-9a-f]{32}\.[0-9a-f]{64}', cookie.value):
        return False
    expiry, _, signature = cookie.value.split('.')
    return int(expiry) > time.time() and hmac.compare_digest(signature, session_signature(key, cookie.value.rsplit('.', 1)[0]))


class FeedbackSite(ThreadingMixIn, HTTPServer):
    request_queue_size = 32

    def __init__(self, address, upstream, token, password_file, verify=verify_password):
        self.upstream = upstream
        self.token = token
        self.password_file = password_file
        self.verify = verify
        self.session_key = bytes.fromhex(token)
        self.workers = ThreadPoolExecutor(max_workers=8)
        self.slots = threading.BoundedSemaphore(16)
        super().__init__(address, FeedbackHandler)

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        future = self.workers.submit(self.process_request_thread, request, client_address)
        future.add_done_callback(lambda _: self.slots.release())

    def server_close(self):
        super().server_close()
        self.workers.shutdown()


class FeedbackHandler(BaseHTTPRequestHandler):
    timeout = 10

    def log_request(self, code='-', size='-'):
        pass

    def respond(self, status, body='', content_type='text/html', **headers):
        data = body.encode()
        self.send_response(status)
        self.send_header('Content-Type', f'{content_type}; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'private, no-store')
        self.send_header('Content-Security-Policy', CSP)
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Robots-Tag', 'noindex, nofollow')
        for name, value in headers.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path in ('/manage', '/manage/'):
            return self.respond(302, Location='/')
        if path != '/':
            return self.respond(404, '网页不存在。', 'text/plain')
        if not self.logged_in():
            return self.respond(200, login_page())
        self.forward()

    def do_POST(self):
        if self.path != '/':
            return self.respond(404, '网页不存在。', 'text/plain')
        origin = self.headers.get('Origin')
        if origin not in (None, ORIGIN) or self.headers.get('Sec-Fetch-Site') == 'cross-site':
            return self.respond(403, '请在反馈网页内提交。', 'text/plain')
        if self.headers.get_content_type() != 'application/x-www-form-urlencoded':
            return self.respond(415, '表单格式无效。', 'text/plain')
        length = self.headers.get('Content-Length', '')
        if not re.fullmatch(r'[0-9]{1,5}', length) or not 0 < int(length) <= MAX_BODY:
            return self.respond(400, '表单大小无效。', 'text/plain')
        body = self.rfile.read(int(length))
        try:
            fields = parse_qs(body.decode('utf-8'), max_num_fields=10)
        except ValueError:
            return self.respond(400, '表单格式无效。', 'text/plain')
        action = fields.get('action', ['reply'])[0]
        if action == 'login':
            return self.login(fields)
        if not self.logged_in():
            return self.respond(200, login_page('请重新登录后再发送回复。'))
        if action == 'logout':
            return self.redirect_with_cookie('', 0)
        self.forward(body)

    def logged_in(self):
        return active_session(self.server.session_key, self.headers.get('Cookie', ''))

    def login(self, fields):
        try:
            verified = self.server.verify(
                self.server.password_file, fields.get('username', [''])[0], fields.get('password', [''])[0],
            )
        except (OSError, subprocess.SubprocessError):
            logging.error('Feedback credential verifier unavailable')
            return self.respond(503, login_page('暂时无法登录，请稍后再试。'))
        if not verified:
            return self.respond(200, login_page('账号或密码不正确。'))
        self.redirect_with_cookie(make_session(self.server.session_key), LIFETIME)

    def redirect_with_cookie(self, value, age):
        cookie = f'{COOKIE}={value}; Max-Age={age}; Path=/; Secure; HttpOnly; SameSite=Lax'
        self.respond(303, Location='/', **{'Set-Cookie': cookie})

    def forward(self, body=None):
        query = urlsplit(self.path).query
        url = self.server.upstream + ('?' + query if query else '')
        headers = {'X-Feedback-Dashboard-Token': self.server.token}
        if body is not None:
            headers.update({'Content-Type': 'application/x-www-form-urlencoded', 'Origin': ORIGIN})
        try:
            try:
                response = build_opener(NoRedirect()).open(Request(url, data=body, headers=headers), timeout=8)
            except HTTPError as error:
                response = error
            with response:
                if body is not None and response.code == 303 and response.headers.get('Location') == '/manage/?replied=1':
                    return self.respond(303, Location='/?replied=1')
                if response.code == 200 and response.headers.get_content_type() == 'text/html':
                    data = response.read(2 * 1024 * 1024 + 1)
                    if len(data) <= 2 * 1024 * 1024:
                        # The CloudBase dashboard still uses its original internal route.
                        page = data.decode().replace('href="/manage/', 'href="/').replace('action="/manage/"', 'action="/"')
                        page = page.replace('</header>', '<form action="/" method="post" style="margin:0;padding:0;background:none">'
                                            '<button name="action" value="logout">退出登录</button></form></header>', 1)
                        return self.respond(200, page)
                if response.code in (400, 403, 409, 415) and body is not None:
                    return self.respond(response.code, html.escape(response.read(4096).decode()) + '<p><a href="/">返回反馈</a></p>')
        except (OSError, ValueError):
            logging.error('Feedback upstream request failed')
        self.respond(502, '暂时无法加载反馈。<p><a href="/">重试</a></p>')


if __name__ == '__main__':
    upstream = os.environ['FEEDBACK_UPSTREAM']
    credentials = Path(os.environ['CREDENTIALS_DIRECTORY'])
    token_config = (credentials / 'editor-token.conf').read_text()
    match = re.search(r'(?m)^\s*proxy_set_header\s+X-Feedback-Dashboard-Token\s+"?([0-9a-f]{64})"?\s*;', token_config)
    if not upstream.startswith('https://') or not match:
        raise SystemExit('Invalid feedback site configuration')
    with FeedbackSite(('127.0.0.1', 8791), upstream, match[1], str(credentials / 'editor.htpasswd')) as service:
        service.serve_forever()
