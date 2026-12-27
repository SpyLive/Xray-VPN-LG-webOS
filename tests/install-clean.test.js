'use strict';
// Fresh install in an empty fake TV root. The test substitutes only platform
// tools and an inert x86 shell core, never runs real routes or writes system hooks.
// The production ARM payload checksum is independently verified by package_test.py.
var fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process'),assert=require('assert');
var src=path.join(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'xray-clean-')),B=tmp+'/base',A=tmp+'/app',D=B+'/ui',hooks=tmp+'/init.d';
function write(p,s,m){fs.writeFileSync(p,s,{mode:m||384});}
function read(p){return fs.readFileSync(p,'utf8');}
try{
 fs.cpSync(src+'/app',A,{recursive:true});fs.mkdirSync(A+'/backend');fs.mkdirSync(A+'/backend/payload');
 ['controller.js','model.js','panel.js','runtime.js','status.js','storage.js','http-common.js','control','QR-LICENSE.txt','local-api.js'].forEach(function(n){fs.copyFileSync(src+'/backend/'+n,A+'/backend/'+n);});
 fs.cpSync(src+'/backend/QRCode',A+'/backend/QRCode',{recursive:true});
 write(A+'/backend/payload/xray-vpn','#!/bin/sh\necho "$1" >> "'+tmp+'/vpn-calls"\n',448);
 write(A+'/backend/payload/xray','#!/bin/sh\n[ "$1" = version ] && echo "Xray 26.10.21 mock"\n',448);
 write(A+'/backend/local-service','#!/bin/sh\necho "$1" >> "'+tmp+'/api-calls"\n',448);
 fs.mkdirSync(tmp+'/mockbin');
 write(tmp+'/mockbin/id','#!/bin/sh\necho 0\n',448);
 write(tmp+'/mockbin/sha256sum','#!/bin/sh\nread expected file\n[ "$expected" = 8a61913315449f3eca8ba0e8e7e4a3c36d764f42f8b7ebd62df7ea60de6d5d05 ] && [ "$file" = "$XRAY_VPN_APP/backend/payload/xray" ] && [ ! -e "'+tmp+'/bad-core" ]\n',448);
 var env=Object.assign({},process.env,{PATH:tmp+'/mockbin:'+process.env.PATH,XRAY_VPN_BASE:B,XRAY_VPN_APP:A,XRAY_VPN_HOOK_DIR:hooks,XRAY_VPN_NODE:process.execPath,XRAY_VPN_TUN_DEVICE:'/dev/null'});
 function run(){return cp.spawnSync('/bin/sh',[src+'/backend/install.sh'],{env:env,encoding:'utf8',timeout:15000});}
 assert.ok(!fs.existsSync(B));
 // Non-root and absent TUN must fail before creating any base directory.
 write(tmp+'/mockbin/id','#!/bin/sh\necho 1000\n',448);
 var r=run();assert.notEqual(r.status,0);assert.ok(r.stdout.indexOf('XRAY_SETUP_BEGIN')>=0);assert.ok(r.stdout.indexOf('XRAY_SETUP_ERROR:root')>=0);assert.ok(!fs.existsSync(B));
 write(tmp+'/mockbin/id','#!/bin/sh\necho 0\n',448);
 env.XRAY_VPN_TUN_DEVICE=tmp+'/missing';r=run();assert.notEqual(r.status,0);assert.ok(r.stdout.indexOf('XRAY_SETUP_ERROR:tun')>=0);assert.ok(!fs.existsSync(B));
 env.XRAY_VPN_TUN_DEVICE='/dev/null';
 write(tmp+'/bad-core','1');r=run();assert.notEqual(r.status,0);assert.ok(r.stdout.indexOf('XRAY_SETUP_ERROR:core')>=0);assert.ok(!fs.existsSync(B+'/bin/xray'));assert.ok(!fs.existsSync(hooks));
 fs.unlinkSync(tmp+'/bad-core');
 r=run();assert.equal(r.status,0,r.stderr+' '+r.stdout);assert.ok(r.stdout.indexOf('UI_READY')>=0);
 assert.equal(read(D+'/release').trim(),require('../app/appinfo.json').version);
 var token=read(D+'/local-token').trim();assert.ok(/^[a-f0-9]{64}$/.test(token));assert.ok(r.stdout.indexOf(token)<0);assert.equal(fs.statSync(D+'/local-token').mode&511,384);
 assert.ok(!fs.existsSync(B+'/state/enabled'));assert.ok(!fs.existsSync(hooks+'/95-xray-vpn'));assert.ok(!fs.existsSync(tmp+'/vpn-calls'));
 assert.equal(fs.readdirSync(D+'/profiles').length,0);
 assert.ok(read(hooks+'/96-xray-vpn-api').indexOf(D+'/local-service start')>=0);
 r=run();assert.equal(r.status,0);assert.equal(read(D+'/local-token').trim(),token);
 console.log('PASS: clean install, root/TUN/core refusal, no default VPN/profile, private token and idempotent retry');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
