#!/usr/bin/env bash
# Never modify the caller's network or firewall. No physical interface exists in this namespace.
set -eu
cd "$(dirname "$0")/.."
exec unshare --user --map-root-user --net python3 - <<'PY'
import ctypes as c
import socket, subprocess

if socket.if_nameindex() != [(1, 'lo')]:
    raise RuntimeError('Expected a fresh network namespace')
def ip(*args):
    subprocess.run(['ip', *args], check=True)
ip('link', 'set', 'lo', 'up')
tests = [
    ('127.0.0.1', 80, False), ('10.0.0.2',443,False),
    ('169.254.169.254',80,False), ('168.63.129.16',443,False),
    ('192.0.2.10',5432,True), ('192.0.2.53',53,True),
    ('1.1.1.1',443,True), ('1.1.1.1',8080,False),
    ('::1',443,False), ('fd00::1',80,False), ('2001:db8::1',443,False),
    ('2606:4700:4700::1111',443,True)
]
servers = []
assigned = {'127.0.0.1','::1'}
def reaches(host,port):
    try:
        with socket.create_connection((host,port), timeout=0.25):
            return True
    except TimeoutError:
        return False
for host,port,expected in tests:
    if host not in assigned:
        ip('addr','add',host + ('/128' if ':' in host else '/32'),'dev','lo')
        assigned.add(host)
    servers.append(socket.create_server((host,port),family=socket.AF_INET6 if ':' in host else socket.AF_INET))
    if not reaches(host,port):
        raise RuntimeError('Fixture unreachable before policy')

lib = c.CDLL('libnftables.so.1')
lib.nft_ctx_new.restype = c.c_void_p
ctx = lib.nft_ctx_new(0)
lib.nft_run_cmd_from_filename.argtypes = [c.c_void_p, c.c_char_p]
if not ctx or lib.nft_run_cmd_from_filename(ctx,b'packages/status-worker/ops/egress.nft') != 0:
    raise RuntimeError('Could not apply policy')
# Recheck with fresh ephemeral source ports so established connections cannot satisfy the test.
for host,port,expected in tests:
    if reaches(host,port) != expected:
        raise RuntimeError('Policy mismatch for fixture ' + host + ' port ' + str(port))
print('Isolated nftables policy passed',len(tests),'IPv4/IPv6 TCP checks')
PY
