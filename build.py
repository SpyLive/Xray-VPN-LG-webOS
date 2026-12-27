#!/usr/bin/env python
# Python 2.7 / 3.x compatible reproducible AR member naming without slash.
from __future__ import print_function
import os, sys, shutil, tempfile, tarfile, gzip, json, struct, hashlib, re
BASE=os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(BASE,'app','appinfo.json')) as f: APP=json.load(f)
VERSION=APP['version']
if APP['id']!='org.xrayvpn.lg' or not re.match(r'^[0-9]+\.[0-9]+\.[0-9]+$',VERSION): raise ValueError('Invalid app ID/version')
OUT=os.path.abspath(sys.argv[1]) if len(sys.argv)>1 else os.path.join(BASE,'dist/org.xrayvpn.lg_'+VERSION+'_all.ipk')
def ar_write(out, files):
    with open(out,'wb') as f:
        f.write(b'!<arch>\n')
        for name,path in files:
            size=os.path.getsize(path)
            header=('%-16s%-12s%-6s%-6s%-8s%-10s`\n'%(name,0,0,0,'100644',size)).encode('ascii')
            assert len(header)==60
            f.write(header)
            with open(path,'rb') as src: shutil.copyfileobj(src,f)
            if size%2:f.write(b'\n')
def pack_tar(out, root, names):
    def norm(info):
        info.uid=info.gid=0;info.uname=info.gname='root';info.mtime=0
        return info
    with open(out,'wb') as raw:
        with gzip.GzipFile(filename='',mode='wb',fileobj=raw,mtime=0) as compressed:
            with tarfile.open(fileobj=compressed,mode='w',format=tarfile.USTAR_FORMAT) as tar:
                for name in names:tar.add(os.path.join(root,name),arcname=name,filter=norm)
def verify_arm(p):
    with open(p,'rb') as f: b=f.read(52)
    if len(b)!=52 or b[:6]!=b'\x7fELF\x01\x01' or struct.unpack('<H',b[18:20])[0]!=40: raise ValueError('Expected ARM ELF32 little endian')
    if os.path.getsize(p)<1000000:raise ValueError('Invalid Xray executable size')
    h=hashlib.sha256()
    with open(p,'rb') as f:
        for block in iter(lambda: f.read(1024*1024),b''): h.update(block)
    if h.hexdigest()!='8a61913315449f3eca8ba0e8e7e4a3c36d764f42f8b7ebd62df7ea60de6d5d05':raise ValueError('Xray ARMv7 SHA256 mismatch')
def build():
    core=os.path.join(BASE,'backend','payload','xray')
    if not os.path.isfile(core):raise ValueError('Place verified ARMv7 Xray core at backend/payload/xray')
    verify_arm(core)
    tmp=tempfile.mkdtemp()
    try:
        data=os.path.join(tmp,'data');ctrl=os.path.join(tmp,'ctrl')
        app=os.path.join(data,'usr/palm/applications/org.xrayvpn.lg');pkg=os.path.join(data,'usr/palm/packages/org.xrayvpn.lg')
        os.makedirs(pkg);os.makedirs(ctrl)
        shutil.copytree(os.path.join(BASE,'app'),app)
        shutil.copytree(os.path.join(BASE,'backend'),os.path.join(app,'backend'))
        for name in ('index.html','launcher.html','ui.js','launcher.js'):
            p=os.path.join(app,name)
            with open(p,'rb') as f: content=f.read()
            with open(p,'wb') as f: f.write(content.replace(b'__APP_VERSION__',VERSION.encode('ascii')))
        for p in ['backend/control','backend/local-service','backend/install.sh','backend/payload/xray-vpn','backend/payload/xray']:os.chmod(os.path.join(app,p),0o700 if p.endswith('/xray') else 0o755)
        with open(os.path.join(pkg,'packageinfo.json'),'w') as f:json.dump(dict(id='org.xrayvpn.lg',version=VERSION,app='org.xrayvpn.lg'),f)
        n=sum(os.path.getsize(os.path.join(root,x)) for root,dirs,files in os.walk(data) for x in files)
        with open(os.path.join(ctrl,'control'),'w') as f:f.write('Package: org.xrayvpn.lg\nVersion: %s\nSection: misc\nPriority: optional\nArchitecture: all\nMaintainer: Xray VPN Local\nInstalled-Size: %d\nDescription: Xray VPN for rooted LG webOS with ARMv7 core.\nwebOS-Package-Format-Version: 2\nwebOS-Packager-Version: custom-debian2\n'%(VERSION,(n+1023)//1024))
        with open(os.path.join(tmp,'debian-binary'),'wb') as f:f.write(b'2.0\n')
        pack_tar(os.path.join(tmp,'control.tar.gz'),ctrl,['control'])
        pack_tar(os.path.join(tmp,'data.tar.gz'),data,['usr'])
        if not os.path.isdir(os.path.dirname(OUT)):os.makedirs(os.path.dirname(OUT))
        ar_write(OUT,[(n,os.path.join(tmp,n)) for n in ('debian-binary','control.tar.gz','data.tar.gz')])
        print(OUT)
    finally:shutil.rmtree(tmp)
if __name__=='__main__':build()
