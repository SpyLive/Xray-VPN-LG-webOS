'use strict';
var fs=require('fs'),cp=require('child_process'),crypto=require('crypto'),model=require('./model'),QR=require('./QRCode');
var B='/media/developer/xray-vpn',D=B+'/ui',S=B+'/state',C=B+'/config/client.json',V=B+'/bin/xray-vpn',P=D+'/profiles',NODE='/usr/bin/node';
function read(p){try{return fs.readFileSync(p,'utf8');}catch(e){return '';}}
function write(p,s){
 var t=p+'.new-'+crypto.randomBytes(8).toString('hex'),fd;
 try{
  fd=fs.openSync(t,'wx',384);
  var b=new Buffer(s,'utf8'),n=0;while(n<b.length){var w=fs.writeSync(fd,b,n,b.length-n,null);if(!w)throw Error('Ошибка записи');n+=w;}fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
  fs.renameSync(t,p);
  fd=fs.openSync(require('path').dirname(p),'r');fs.fsyncSync(fd);
 }finally{
  if(fd!==undefined)fs.closeSync(fd);
  try{fs.unlinkSync(t);}catch(e){if(e.code!=='ENOENT')throw e;}
 }
}
function json(p){return JSON.parse(read(p));}
function cmd(p,a,ms){var r=cp.spawnSync(p,a,{encoding:'utf8',timeout:ms||60000,maxBuffer:512*1024});if(r.error||r.status!==0)throw new Error('Команда завершилась ошибкой: '+p);return r.stdout||'';}
function service(a){return cmd(V,[a]);}
function executable(name){var dirs=['/usr/bin','/bin','/sbin','/usr/sbin'];for(var i=0;i<dirs.length;i++){var p=dirs[i]+'/'+name;try{if(fs.statSync(p).mode&73)return p;}catch(e){}}throw new Error('Для веб-панели не найдена утилита '+name);}
function panelCmd(p,a,ms){var r=cp.spawnSync(p,a,{encoding:'utf8',timeout:ms||10000,maxBuffer:65536});if(r.error||r.status!==0)throw new Error('Ошибка '+p.split('/').pop()+': '+String(r.stderr||r.error||'код '+r.status).trim().slice(0,350));return r.stdout||'';}
function autoEnabled(){try{return !!(fs.statSync('/var/lib/webosbrew/init.d/95-xray-vpn').mode&73);}catch(e){return false;}}

function profileId(id){if(id!=='original'&&!/^[a-f0-9]{24}$/.test(id))throw new Error('Неверный профиль');return id;}
function profile(p){
 var j=json(p);
 if(!j||typeof j.name!=='string'||!j.name||!j.config||!Array.isArray(j.config.outbounds)||!j.config.outbounds[0])throw Error('Повреждённый профиль');
 var o=j.config.outbounds[0],v=o.settings&&o.settings.vnext&&o.settings.vnext[0];
 if(o.protocol!=='vless'||!v||typeof v.address!=='string'||!v.users||!v.users[0]||typeof v.users[0].id!=='string')throw Error('Повреждённый профиль');
 return j;
}
function list(){
 return fs.readdirSync(P).filter(function(n){return /^(original|[a-f0-9]{24})\.json$/.test(n);}).map(function(n){
  var id=n.slice(0,-5);
  try{return {id:id,name:profile(P+'/'+n).name};}
  catch(e){return {id:id,name:'Повреждённый профиль ('+id+')',corrupt:true};}
 });
}
function proc(pid,exe){return /^[1-9][0-9]*$/.test(pid)&&read('/proc/'+pid+'/cmdline').indexOf(exe+'\u0000')!==-1;}
function status(){
 var out=service('status'),m=function(re){var a=out.match(re);return a?a[1]:'';},state=m(/^State: (.*)$/m),running=/^Xray: RUNNING/m.test(out),v={address:'',port:''};
 if(state==='CONNECTED'&&(!running||out.indexOf('0.0.0.0/1 dev xray0')<0||out.indexOf('128.0.0.0/1 dev xray0')<0))state='DEGRADED';
 if(fs.existsSync(C)){try{v=json(C).outbounds[0].settings.vnext[0];}catch(e){state='DEGRADED';}}
 var ip=m(/^Server IPv4: (.*)$/m),since=Number(read(S+'/connected.since'))||0;
 return {state:state||'DIRECT',desired:fs.existsSync(S+'/enabled'),autostart:autoEnabled(),domain:v.address,endpoint:v.address?((state==='CONNECTED'&&ip&&ip!=='UNKNOWN'?ip:v.address)+':'+v.port):'',publicIP:state==='CONNECTED'?(read(S+'/public.ip').trim()||''):'',ramKB:Number(m(/VmRSS:\s*(\d+)/)),rx:Number(read('/sys/class/net/xray0/statistics/rx_bytes')),tx:Number(read('/sys/class/net/xray0/statistics/tx_bytes')),since:since,profiles:list(),active:read(D+'/active').trim(),notifications:fs.existsSync(S+'/notifications')};
}
function test(cfg){var t=D+'/candidate-'+process.pid+'.json';write(t,JSON.stringify(cfg,null,2));try{cmd(B+'/bin/xray',['run','-test','-c',t],30000);}finally{fs.unlinkSync(t);}}
function activate(id){
 id=profileId(id);var p=profile(P+'/'+id+'.json'),cfg=p.config,was=fs.existsSync(S+'/enabled'),old=read(C),oldActive=read(D+'/active');
 test(cfg);
 try{
  service('stop');
  write(C,JSON.stringify(cfg,null,2));write(D+'/active',id);
  if(was){service('start');var until=Date.now()+90000,ok=false;while(Date.now()<until){if(read(S+'/status').trim()==='CONNECTED'){ok=true;break;}cmd('/bin/sleep',['1'],3000);}if(!ok)throw new Error('Новый профиль не подключился; восстановлен предыдущий');}
 }catch(e){try{service('stop');if(old)write(C,old);else if(fs.existsSync(C))fs.unlinkSync(C);write(D+'/active',oldActive);if(was&&old)service('start');}catch(rollback){throw new Error('Ошибка отката: проверьте службу через SSH');}throw e;}
 return {active:id,message:was?'Профиль подключён':'Профиль выбран. Подключите VPN.'};
}
function nameFor(d){
 var name=d.name;
 if(!name&&typeof d.value==='string'){var h=d.value.indexOf('#');if(h>=0)try{name=decodeURIComponent(d.value.slice(h+1));}catch(e){}}
 name=(name||'Новый профиль').trim();
 if(typeof name!=='string'||!name||name.length>80||/[\x00-\x1f]/.test(name))throw new Error('Неверное имя');
 return name;
}
function importProfile(d,edit){
 if(!d||typeof d.value!=='string'||!d.value.trim())throw new Error('Введите VLESS-ссылку или JSON');
 var name=nameFor(d),p=model.canonical(d.value),id=edit?profileId(d.id):crypto.randomBytes(12).toString('hex'),file=P+'/'+id+'.json';
 if(edit&&(id==='original'||read(D+'/active').trim()===id||!fs.existsSync(file)))throw new Error('Редактировать можно только неактивный профиль, кроме исходного');
 var template=p.config;
 if(fs.existsSync(P+'/original.json'))try{template=profile(P+'/original.json').config;}catch(e){/* Preserve damaged original; new profile uses safe defaults. */}
 if(!Array.isArray(template.outbounds)||template.outbounds.length!==1||template.outbounds[0].protocol!=='vless')throw new Error('Исходная конфигурация не соответствует одному VLESS outbound');
 var outbound=p.config.outbounds[0];outbound.tag=template.outbounds[0].tag||'vpn';
 if(template.outbounds[0].streamSettings&&template.outbounds[0].streamSettings.sockopt)outbound.streamSettings.sockopt=template.outbounds[0].streamSettings.sockopt;
 template.outbounds=[outbound];p.config=template;test(p.config);write(file,JSON.stringify({name:name,config:p.config}));
 return {message:edit?'Профиль обновлён':'Профиль импортирован. Выберите его в списке.'};
}
function manage(a,d){
 var id=profileId(d.id),f=P+'/'+id+'.json';
 if(a==='delete'){if(id==='original'||read(D+'/active').trim()===id)throw new Error('Нельзя удалить активный или исходный профиль');fs.unlinkSync(f);return {message:'Профиль удалён'};}
 var p=profile(f);
 if(a==='export')return {value:JSON.stringify(p.config.outbounds[0],null,2),name:p.name};
 if(id==='original')throw new Error('Исходный профиль защищён');
 if(a==='rename'){p.name=nameFor(d);write(f,JSON.stringify(p));return {message:'Профиль переименован'};}
 throw new Error('Неизвестная команда');
}
function panelStop(){
 var pid=read(D+'/panel.pid').trim();if(pid&&proc(pid,D+'/panel.js')){try{process.kill(Number(pid),'SIGTERM');}catch(e){}for(var t=0;t<3&&proc(pid,D+'/panel.js');t++)cmd(executable('sleep'),['1'],2000);if(proc(pid,D+'/panel.js'))throw new Error('Старая веб-панель не остановилась');}
 ['panel.pid','panel-auth.json'].forEach(function(n){try{fs.unlinkSync(D+'/'+n);}catch(e){}});
 return {message:'Веб-панель закрыта'};
}
function panelStart(){
 panelStop();var ipcmd=executable('ip'),rt=panelCmd(ipcmd,['-4','route','show','default']),m=rt.match(/\bdev (wlan0|wlan1|eth0)\b/);if(!m)throw new Error('Нет физического интерфейса');
 var a=panelCmd(ipcmd,['-4','addr','show','dev',m[1]]).match(/\binet (\d+\.\d+\.\d+\.\d+)\//);if(!a)throw new Error('Нет IPv4');
 var ip=a[1],token=crypto.randomBytes(16).toString('hex'),ssl=executable('openssl'),curl=executable('curl'),cf=D+'/tls.cnf';
 if(!fs.existsSync(D+'/tls.key')||!fs.existsSync(D+'/tls.crt')||read(D+'/tls.ip').trim()!==ip||cp.spawnSync(ssl,['x509','-checkend','3600','-noout','-in',D+'/tls.crt']).status!==0){
  write(cf,'[req]\nprompt=no\ndistinguished_name=dn\nx509_extensions=ext\n[dn]\nCN='+ip+'\n[ext]\nsubjectAltName=IP:'+ip+'\n');
  panelCmd(ssl,['req','-x509','-newkey','rsa:2048','-sha256','-nodes','-days','365','-config',cf,'-keyout',D+'/tls.key','-out',D+'/tls.crt'],30000);fs.chmodSync(D+'/tls.key',384);write(D+'/tls.ip',ip);
 }
 var fingerprint=panelCmd(ssl,['x509','-in',D+'/tls.crt','-noout','-fingerprint','-sha256']).trim(),expires=Date.now()+900000,u='https://'+ip+':8766/';
 write(D+'/panel-auth.json',JSON.stringify({ip:ip,token:token,expires:expires,wan:m[1],ipcmd:ipcmd}));
 var fd=fs.openSync(D+'/panel.log','w',384),ch=cp.spawn(NODE,[D+'/panel.js'],{detached:true,stdio:['ignore',fd,fd]});fs.closeSync(fd);ch.on('error',function(){});ch.unref();if(!ch.pid)throw new Error('Не удалось запустить Node HTTPS-панель');write(D+'/panel.pid',String(ch.pid));
 var ok=false,reason='';for(var i=0;i<8;i++){var r=cp.spawnSync(curl,['-4','-fsS','--noproxy','*','--cacert',D+'/tls.crt','--connect-timeout','1','--max-time','2',u],{encoding:'utf8',timeout:4000});if(r.status===0){ok=true;break;}reason=String(r.stderr||r.error||'код '+r.status).trim().slice(0,250);if(!proc(String(ch.pid),D+'/panel.js'))break;cmd(executable('sleep'),['1'],2000);}
 if(!ok){var log=read(D+'/panel.log').split('\n').filter(function(n){return /Error:|error:|EADDR|EACCES|SSL|TLS/i.test(n);}).slice(0,2).join(' ').slice(0,350);panelStop();throw new Error('HTTPS-панель не запустилась: '+(log||reason||'см. panel.log'));}
 var qr=new QR(5,1);qr.addData(u+'#token='+token);qr.make();var matrix=[];for(var y=0;y<qr.getModuleCount();y++){var row='';for(var x=0;x<qr.getModuleCount();x++)row+=qr.isDark(y,x)?'1':'0';matrix.push(row);}
 return {url:u,token:token,fingerprint:fingerprint,expires:expires,qr:matrix,message:'Панель доступна 15 минут'};
}
function run(a,d){
 if(a==='status')return status();
 if(a==='logs')return {logs:service('logs').replace(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/ig,'[UUID]').slice(-12000)};
 if(a==='activate')return activate(d.id);
 if(a==='import'||a==='edit')return importProfile(d,a==='edit');
 if(['rename','delete','export'].indexOf(a)>=0)return manage(a,d);
 if(a==='panel-start')return panelStart();if(a==='panel-stop')return panelStop();
 if(a==='notifications'){if(fs.existsSync(S+'/notifications'))fs.unlinkSync(S+'/notifications');else write(S+'/notifications','1');return {message:'Настройка уведомлений изменена',notifications:fs.existsSync(S+'/notifications')};}
 if(a==='enable'||a==='disable'){service(a);var on=autoEnabled();if(on!==(a==='enable'))throw new Error('Автозапуск не изменился: проверьте root и init.d');return {message:'Автозапуск '+(on?'включён':'выключен'),autostart:on};}
 if(['start','stop','restart'].indexOf(a)>=0){service(a);return {message:'Команда выполнена. Статус обновится.'};}
 throw new Error('Неизвестная команда');
}
function execute(a,d){try{process.stdout.write(JSON.stringify(run(a,d)));}catch(e){process.stdout.write(JSON.stringify({error:e.message||'Ошибка'}));}}
var action=process.argv[2],data={};
if(action==='activate')data.id=process.argv[3];
if(action==='request-hex'){
 try{var hex=process.argv[3];if(!/^(?:[a-f0-9]{2}){1,24000}$/.test(hex))throw Error('Слишком большой запрос');var j=JSON.parse(new Buffer(hex,'hex').toString('utf8'));if(['import','edit','rename','delete','export'].indexOf(j.action)<0)throw Error('Invalid action');execute(j.action,j.data||{});}catch(e){process.stdout.write(JSON.stringify({error:e.message}));}
}else if(['import','edit','rename','delete','export'].indexOf(action)>=0){
 var input='',size=0;process.stdin.setEncoding('utf8');process.stdin.on('data',function(chunk){size+=chunk.length;if(size<=131072)input+=chunk;});process.stdin.on('end',function(){try{if(size>131072)throw Error('Слишком большой запрос');execute(action,JSON.parse(input));}catch(e){process.stdout.write(JSON.stringify({error:e.message}));}});process.stdin.resume();
}else execute(action,data);
