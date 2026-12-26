#!/usr/bin/env python3
import sys, tarfile, io, hashlib, json
from pathlib import PurePosixPath
b=open(sys.argv[1],'rb').read()
assert b[:8]==b'!<arch>\n'
i=8; parts={}
while i<len(b):
 h=b[i:i+60];assert len(h)==60 and h[58:]==b'`\n'
 name=h[:16].decode().strip();assert '/' not in name
 n=int(h[48:58]);parts[name]=b[i+60:i+60+n];i+=60+n+n%2
assert list(parts)==['debian-binary','control.tar.gz','data.tar.gz']
assert parts['debian-binary']==b'2.0\n'
with tarfile.open(fileobj=io.BytesIO(parts['control.tar.gz']),mode='r:gz') as t:
 assert t.getnames()==['control']; assert b'webOS-Package-Format-Version: 2' in t.extractfile('control').read()
with tarfile.open(fileobj=io.BytesIO(parts['data.tar.gz']),mode='r:gz') as t:
 for f in t.getmembers():
  assert not f.name.startswith(('/', './')) and '..' not in PurePosixPath(f.name).parts
  assert f.isfile() or f.isdir();assert f.uid==f.gid==0
 app='usr/palm/applications/org.xrayvpn.lg/'
 x=t.extractfile(app+'backend/payload/xray').read()
 assert hashlib.sha256(x).hexdigest()=='8a61913315449f3eca8ba0e8e7e4a3c36d764f42f8b7ebd62df7ea60de6d5d05'
 assert x[:6]==b'\x7fELF\x01\x01' and x[18:20]==b'\x28\x00'
 assert t.getmember(app+'backend/payload/xray').mode==0o700
 assert t.getmember(app+'backend/local-service').mode==0o755
 assert t.getmember(app+'backend/local-api.js').isfile()
 assert json.load(t.extractfile(app+'appinfo.json'))['version']=='1.1.0'
 for n in t.getnames():
  assert not any(n.endswith(x) for x in ('client.json','local-token','panel-auth.json','tls.key','original.json'))
 print('PASS: AR package, control, safe tar paths, permissions, embedded ARM ELF SHA256, no private config files')
