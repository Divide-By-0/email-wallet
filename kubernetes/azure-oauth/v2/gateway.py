import os
import threading
import time
import ssl
import smtplib
import imaplib
import email
import email.policy
import json
import urllib.request
import re
import hashlib
import hmac
import secrets
import collections
from email.message import EmailMessage
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

mail = os.environ["MAILBOX"]
context = ssl.create_default_context()
key = bytes.fromhex(os.environ["CHALLENGE_KEY"])
origin = "https://oauth.emailwallet.org"
base = "http://127.0.0.1:4500/api/"


def relay(path, body=None, timeout=60):
    with urllib.request.urlopen(
        urllib.request.Request(base + path, body, {"Content-Type": "application/json"}),
        timeout=timeout,
    ) as r:
        return r.read()


def tag(recipient, subject, stamp, salt):
    text = json.dumps([recipient.lower(), subject, stamp, salt]).encode()
    return hmac.new(key, text, hashlib.sha256).hexdigest()[:32]


def gmail(s):
    return isinstance(s, str) and re.fullmatch(
        r"[A-Za-z0-9._+%-]{1,64}@gmail\.com", s, re.I
    )


def send(d):
    to = d["to"]
    if not gmail(to):
        raise ValueError()
    msg = EmailMessage()
    msg["From"] = mail
    msg["To"] = to
    subject = d["subject"]
    msg["Subject"] = subject
    if subject.startswith(("Sign-up ", "Sign-in ")):
        stamp = str(int(time.time()))
        salt = secrets.token_hex(8)
        msg[
            "Message-ID"
        ] = f"<ew2.{stamp}.{salt}.{tag(to,subject,stamp,salt)}@emailwallet.org>"
    msg.set_content(d["body_plain"])
    if d.get("body_html"):
        msg.add_alternative(d["body_html"], subtype="html")
    with smtplib.SMTP_SSL("smtp.gmail.com", 465, context=context, timeout=20) as s:
        s.login(mail, os.environ["SMTP_PASS"])
        s.send_message(msg, from_addr=mail, to_addrs=[to])


def matches(msg):
    ref = re.fullmatch(
        r"<ew2\.(\d+)\.([0-9a-f]{16})\.([0-9a-f]{32})@emailwallet\.org>",
        str(msg.get("In-Reply-To", "")).strip(),
    )
    if not ref or not 0 <= time.time() - int(ref[1]) <= 86400:
        return False
    subject = re.sub("^Re: *", "", str(msg["Subject"]), flags=re.I)
    sender = email.utils.parseaddr(str(msg["From"]))[1]
    return gmail(sender) and hmac.compare_digest(
        ref[3], tag(sender, subject, ref[1], ref[2])
    )


def inbox():
    while True:
        try:
            with imaplib.IMAP4_SSL(
                "imap.gmail.com", ssl_context=context, timeout=30
            ) as im:
                im.login(mail, os.environ["IMAP_PASS"])
                im.select("INBOX")
                print("IMAP ready", flush=True)
                for _ in range(90):
                    ids = im.uid(
                        "search",
                        None,
                        "UNSEEN",
                        "HEADER",
                        "In-Reply-To",
                        '"ew2."',
                        "SMALLER",
                        "1048576",
                    )[1][0].split()
                    for uid in ids[:8]:
                        raw = im.uid("fetch", uid, "(BODY.PEEK[])")[1][0][1]
                        if not matches(
                            email.message_from_bytes(raw, policy=email.policy.default)
                        ):
                            continue
                        if relay("receiveEmail", raw) == b"Request processed":
                            im.uid("store", uid, "+FLAGS.SILENT", "(\\Seen)")
                            print("OAuth reply accepted for processing", flush=True)
                    time.sleep(12)
        except Exception as e:
            print("IMAP retry", type(e).__name__, flush=True)
            time.sleep(30)


limits = collections.defaultdict(collections.deque)
lock = threading.Lock()


def allow(k, count, period):
    with lock:
        now = time.monotonic()
        q = limits[k]
        while q and now - q[0] > period:
            q.popleft()
        if len(q) >= count:
            return False
        q.append(now)
        return True


class Gate(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def reply(self, status, body=b""):
        self.send_response(status)
        self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.reply(204)

    def do_GET(self):
        if self.path != "/api/relayerEmailAddr":
            return self.reply(404)
        try:
            self.reply(200, relay("relayerEmailAddr", timeout=4))
        except Exception:
            self.reply(503)

    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", "0"))
            internal = self.server.server_port == 4501
            if not 0 < size <= (2000000 if internal else 16384):
                return self.reply(413)
            raw = self.rfile.read(size)
            d = json.loads(raw)
            if internal:
                if self.path != "/mail":
                    return self.reply(404)
                send(d)
                return self.reply(200, b"ok")
            if self.headers.get("Origin", origin) != origin:
                return self.reply(403)
            if self.path not in [
                "/api/" + x
                for x in (
                    "signupOrIn",
                    "epheAddrStatus",
                    "executeEphemeralTx",
                    "isAccountCreated",
                )
            ]:
                return self.reply(404)
            if not isinstance(d, dict):
                return self.reply(400)
            if not allow("all", 600, 60):
                return self.reply(429)
            path = self.path[5:]
            if path == "signupOrIn":
                addr = d.get("email_addr")
                if not gmail(addr):
                    return self.reply(
                        400, b"Use a Gmail address for this testnet demo."
                    )
                if not re.fullmatch(
                    "[a-zA-Z0-9_.-]{1,60}", d.get("username") or "login"
                ):
                    return self.reply(400)
                if not re.fullmatch("0x[0-9a-fA-F]{40}", d.get("ephe_addr", "")):
                    return self.reply(400)
                allowances = d.get("token_allowances") or []
                if len(allowances) > 1 or any(
                    t != "TEST" or type(a) != int or not 0 < a <= 10000
                    for a, t in allowances
                ):
                    return self.reply(400)
                if not allow("signup", 25, 3600) or not allow(addr.lower(), 3, 900):
                    return self.reply(429)
            if path == "executeEphemeralTx" and not allow("execute", 60, 3600):
                return self.reply(429)
            self.reply(200, relay(path, raw))
        except (TypeError, ValueError, KeyError):
            self.reply(400)
        except Exception as e:
            print("Request failed", type(e).__name__, flush=True)
            self.reply(502)


if __name__ == "__main__":
    threading.Thread(target=inbox, daemon=True).start()
    threading.Thread(
        target=ThreadingHTTPServer(("127.0.0.1", 4501), Gate).serve_forever, daemon=True
    ).start()
    ThreadingHTTPServer(("0.0.0.0", 8080), Gate).serve_forever()
