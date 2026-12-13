from unittest.mock import patch
import os
import secrets
import time
import email
import email.policy

os.environ.update(
    MAILBOX="test@example.invalid",
    CHALLENGE_KEY=secrets.token_hex(32),
    SMTP_PASS="fixture",
)
import gateway as g

with patch("smtplib.SMTP_SSL") as smtp:
    sub = "Sign-up testing on device 0 for 10 TEST Code " + "1" * 64
    g.send(
        dict(
            to="user@gmail.com",
            subject=sub,
            body_plain="fixture",
            body_html="<p>fixture</p>",
        )
    )
    msg = smtp.return_value.__enter__.return_value.send_message.call_args.args[0]

    def check(sender="user@gmail.com", subject=sub, ref=msg["Message-ID"]):
        m = email.message_from_string(
            f"From: {sender}\r\nSubject: Re: {subject}\r\nIn-Reply-To: {ref}\r\n\r\nbody",
            policy=email.policy.default,
        )
        return g.matches(m)

    assert check()
    assert not check(sender="other@gmail.com")
    assert not check(subject=sub + " extra")
    assert not check(ref="<test@invalid>")
    assert not check(ref=msg["Message-ID"].replace("ew2.", "ew2.1"))
    assert not g.gmail("user@gmail.com\r\nbcc: user@gmail.com")
    print("Mock SMTP and reply checks passed")
