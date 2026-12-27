'use strict';
// Actual HTTP + process supervision on Linux; controller and TV paths are mocked.
var fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process'),http=require('http'),assert=require('assert'),crypto=require('crypto');
var src=path.join(__dirname,'../backend'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'xray-local-')),key=crypto.randomBytes(32).toString('hex'),port=8767,ui=tmp+'/ui',version=require('../app/appinfo.json').version,service=ui+'/local-service';
function run(a){return cp.spawnSync(service,[a],{encoding:'utf8',timeout:15000});}
function delay(ms){return new Promise(function(r){setTimeout(r,ms);});}
function request(action,opt){
 opt=opt||{};return new Promise(function(resolve,reject){
  var h={'Host':'127.0.0.1:'+port,'Content-Type':'application/json','X-Xray-Token':key};
  Object.keys(opt.headers||{}).forEach(function(k){h[k]=opt.headers[k];});
  if(opt.noToken)delete h['X-Xray-Token'];
  var body=opt.body===undefined?JSON.stringify({action:action,data:opt.data||{}}):opt.body;
  var r=http.request({hostname:'127.0.0.1',port:port,path:opt.path||'/api',method:opt.method||'POST',headers:h},function(res){var out='';res.on('data',function(c){out+=c;});res.on('end',function(){resolve({code:res.statusCode,headers:res.headers,body:out});});});
  r.on('error',reject);r.setTimeout(3000,function(){r.destroy(Error('timeout'));});r.end(body);
 });
}
async function waitReady(){for(var i=0;i<60;i++){try{var r=await request('status');if(r.code===200)return r;}catch(e){}await delay(200);}throw Error('API did not start');}
function children(){var p=Number(fs.readFileSync(ui+'/local-supervisor.pid','utf8').trim());return cp.execFileSync('ps',['-eo','pid=,ppid=,args='],{encoding:'utf8'}).split('\n').map(function(l){return l.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/);}).filter(function(m){return m&&Number(m[2])===p&&m[3].indexOf(ui+'/local-api.js')>=0;}).map(function(m){return Number(m[1]);});}
async function main(){
 fs.mkdirSync(ui);fs.mkdirSync(tmp+'/bin');fs.mkdirSync(tmp+'/state');fs.writeFileSync(tmp+'/state/status','DIRECT');
 fs.writeFileSync(ui+'/local-token',key+'\n',{mode:384});fs.mkdirSync(ui+'/www');fs.writeFileSync(ui+'/www/index.html','test UI');fs.copyFileSync(path.join(__dirname,'../app/icon.png'),ui+'/www/icon.png');
 ['local-api.js','http-common.js','status.js'].forEach(function(n){fs.copyFileSync(src+'/'+n,ui+'/'+n);});
 fs.writeFileSync(ui+'/release',version);process.env.XRAY_VPN_UI=ui;process.env.XRAY_VPN_NODE=process.execPath;
 fs.writeFileSync(tmp+'/bin/xray-vpn','#!/bin/sh\n[ "$1" = ensure ] || exit 1\necho ensure >> "'+tmp+'/guardian-calls"\n',{mode:448});
 fs.writeFileSync(service,fs.readFileSync(src+'/local-service','utf8'),{mode:448});
 fs.writeFileSync(ui+'/control','#!/bin/sh\nexec '+process.execPath+' '+ui+'/mock.js "$@"\n',{mode:448});
 fs.writeFileSync(ui+'/mock.js',"var fs=require('fs'),a=process.argv[2];var d=fs.readFileSync(0,'utf8');fs.appendFileSync("+JSON.stringify(ui+'/calls')+",a+'\\n');if(a==='restart')setTimeout(function(){console.log(JSON.stringify({message:'done'}));},700);else console.log(JSON.stringify({state:'CONNECTED',action:a,data:d}));");
 assert.equal(run('start').status,0);var r=await waitReady();assert.equal(JSON.parse(r.body).apiVersion,version);
 for(var j=0;j<20&&!fs.existsSync(tmp+'/guardian-calls');j++)await delay(100);
 assert.equal(fs.readFileSync(tmp+'/guardian-calls','utf8'),'ensure\n');
 assert.equal(run('start').status,0);await delay(200);assert.equal(run('status').status,0);
 assert.equal((await request('status',{noToken:true})).code,401);
 assert.equal((await request('status',{headers:{'X-Xray-Token':'wrong'}})).code,401);
 assert.equal((await request('status',{headers:{Origin:'https://evil.example'}})).code,403);
 assert.equal((await request('status',{headers:{Host:'evil.example:8767'}})).code,403);
 assert.equal((await request('status',{headers:{Origin:'null'}})).code,403);
 assert.equal((await request('status',{headers:{Origin:'http://127.0.0.1:8767'}})).code,200);
 assert.equal((await request('status',{method:'OPTIONS',headers:{Origin:'null','Access-Control-Request-Method':'POST'},noToken:true,body:''})).code,403);
 assert.equal((await request('status',{path:'/ready-'+version+'.png',method:'GET',headers:{Origin:'null'},noToken:true,body:''})).code,200);
 assert.equal((await request('status',{path:'/ready-1.1.0.png',method:'GET',noToken:true,body:''})).code,404);
 assert.equal((await request('exec',{data:{command:'id'}})).code,400);
 assert.equal((await request('activate',{data:{id:';id'}})).code,400);
 assert.equal((await request('status',{body:'null'})).code,400);
 assert.equal((await request('status',{path:'/local-token',method:'GET',noToken:true,body:''})).code,404);
 assert.equal((await request('status',{path:'/',method:'GET',noToken:true,body:''})).body,'test UI');
 r=await request('import',{data:{value:'synthetic profile',name:'demo'}});assert.equal(JSON.parse(JSON.parse(r.body).data).value,'synthetic profile');
 var first=request('restart');await delay(160);assert.equal((await request('status')).code,200);assert.equal((await request('stop')).code,409);assert.equal((await first).code,200);
 var old=children();assert.equal(old.length,1);process.kill(old[0],'SIGKILL');await delay(3500);await waitReady();assert.notEqual(children()[0],old[0]);
 assert.equal(run('stop').status,0);assert.equal(run('status').status,1);
 var lifecycle=fs.readFileSync(ui+'/lifecycle.log','utf8');assert.ok(lifecycle.indexOf('API supervisor started')>=0);assert.ok(lifecycle.indexOf('API process exited')>=0);assert.ok(lifecycle.indexOf('API supervisor stopped')>=0);assert.ok(lifecycle.indexOf(key)<0);
 console.log('PASS: loopback HTTP, token, Host/Origin/CORS, allowlist, stdin, concurrency, supervised restart and stop');
}
main().catch(function(e){console.error(e);process.exitCode=1;}).finally(function(){try{run('stop');}catch(e){}fs.rmSync(tmp,{recursive:true,force:true});});
