"""Types a password at a pretend login screen, so that the keyring opens as it
does after a real login.

    password.py SERVICE PERSON PASSWORD       SERVICE is a file in /etc/pam.d
"""
import ctypes
import sys
from ctypes import POINTER, byref, c_char_p, c_int, c_void_p


class Message(ctypes.Structure):
    _fields_ = [("style", c_int), ("text", c_char_p)]


class Answer(ctypes.Structure):
    _fields_ = [("text", c_void_p), ("code", c_int)]


Talk = ctypes.CFUNCTYPE(c_int, c_int, POINTER(POINTER(Message)), POINTER(POINTER(Answer)), c_void_p)


class Conversation(ctypes.Structure):
    _fields_ = [("talk", Talk), ("data", c_void_p)]


pam, libc = ctypes.CDLL("libpam.so.0"), ctypes.CDLL(None)
pam.pam_strerror.restype = c_char_p
libc.calloc.restype = libc.strdup.restype = c_void_p
service, person, password = (word.encode() for word in sys.argv[1:])


@Talk
def talk(count, messages, answers, _):
    # The other side frees all of it.
    given = ctypes.cast(libc.calloc(count, ctypes.sizeof(Answer)), POINTER(Answer))
    for i in range(count):
        if messages[i].contents.style in (1, 2):  # it asks something
            given[i].text = libc.strdup(password)
    answers[0] = given
    return 0


handle, conversation = c_void_p(), Conversation(talk, None)
code = pam.pam_start(service, person, byref(conversation), byref(handle))
for step in ("pam_authenticate", "pam_acct_mgmt", "pam_setcred", "pam_open_session"):
    code = getattr(pam, step)(handle, 2 if step == "pam_setcred" else 0)
    print(f"  {step}: {pam.pam_strerror(handle, code).decode()}")
sys.exit(code)
