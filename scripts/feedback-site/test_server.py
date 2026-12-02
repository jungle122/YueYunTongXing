import http.client
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlencode

from server import COOKIE, ORIGIN, FeedbackSite


class Dashboard(BaseHTTPRequestHandler):
    def log_request(self, code='-', size='-'):
        pass

    def do_GET(self):
        self.server.calls.append((self.command, self.path, self.headers.get('X-Feedback-Dashboard-Token')))
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.end_headers()
        self.wfile.write(b'<header><a href="/manage/">Latest</a></header><form action="/manage/" method="post"></form>')

    def do_POST(self):
        self.server.calls.append((self.command, self.rfile.read(int(self.headers['Content-Length'])), self.headers.get('Origin')))
        self.send_response(303)
        self.send_header('Location', '/manage/?replied=1')
        self.end_headers()


class FeedbackSiteTest(unittest.TestCase):
    def setUp(self):
        dashboard = HTTPServer(('127.0.0.1', 0), Dashboard)
        self.calls = dashboard.calls = []
        self.token = 'a' * 64
        self.site = FeedbackSite(('127.0.0.1', 0), f'http://127.0.0.1:{dashboard.server_port}/dashboard',
                                 self.token, 'unused', lambda _, user, password: (user, password) == ('admin', 'test'))
        for service in (dashboard, self.site):
            thread = threading.Thread(target=service.serve_forever, kwargs={'poll_interval': 0.02})
            thread.start()
            self.addCleanup(thread.join)
            self.addCleanup(service.server_close)
            self.addCleanup(service.shutdown)

    def request(self, method='GET', path='/', fields=None, cookie='', origin=ORIGIN):
        conn = http.client.HTTPConnection('127.0.0.1', self.site.server_port, timeout=3)
        headers = {'Cookie': cookie, 'Origin': origin}
        body = None if fields is None else urlencode(fields)
        if body is not None:
            headers['Content-Type'] = 'application/x-www-form-urlencoded'
        try:
            conn.request(method, path, body=body, headers=headers)
            response = conn.getresponse()
            return response.status, {k.lower(): v for k, v in response.getheaders()}, response.read().decode()
        finally:
            conn.close()

    def test_anonymous_visitors_see_login_without_basic_challenge(self):
        status, headers, body = self.request(cookie=f'{COOKIE}=forged')
        self.assertEqual(status, 200)
        self.assertNotIn('www-authenticate', headers)
        self.assertIn('团队账号', body)
        self.assertEqual(self.request(path='/manage/')[1]['location'], '/')
        self.assertIn('请重新登录', self.request('POST', fields={'reply': 'private'})[2])
        self.assertEqual(self.calls, [])

    def test_login_reply_and_logout_stay_on_homepage(self):
        fields = {'action': 'login', 'username': 'admin', 'password': 'invalid'}
        self.assertIn('账号或密码不正确', self.request('POST', fields=fields)[2])
        fields['password'] = 'test'
        status, headers, _ = self.request('POST', fields=fields)
        self.assertEqual((status, headers['location']), (303, '/'))
        cookie = headers['set-cookie'].split(';', 1)[0]
        self.assertIn('Secure; HttpOnly; SameSite=Lax', headers['set-cookie'])
        _, _, page = self.request(path='/?page=2', cookie=cookie)
        self.assertIn('action="/"', page)
        self.assertIn('退出登录', page)
        self.assertNotIn('/manage/', page)
        self.assertEqual(self.calls[0], ('GET', '/dashboard?page=2', self.token))
        self.assertEqual(self.request('POST', fields={'reply': 'ok'}, cookie=cookie, origin='https://example.org')[0], 403)
        status, headers, _ = self.request('POST', fields={'reply': 'ok'}, cookie=cookie)
        self.assertEqual((status, headers['location']), (303, '/?replied=1'))
        self.assertEqual(self.calls[1], ('POST', b'reply=ok', ORIGIN))
        self.assertIn('Max-Age=0', self.request('POST', fields={'action': 'logout'}, cookie=cookie)[1]['set-cookie'])


if __name__ == '__main__':
    unittest.main()
