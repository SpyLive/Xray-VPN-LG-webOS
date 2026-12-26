(function(){
'use strict';
var tv=!!(window.PalmSystem||window.PalmServiceBridge)||location.protocol==='file:',token='',busy=false,state={},bridge=null,selected='',editing='',sig='',last=null,expires=0,init=false,inflight='',pending=null;
var $=function(id){return document.getElementById(id);};
function text(id,v){$(id).textContent=v===undefined?'—':String(v);}
function show(id,on){$(id).hidden=!on;}
function msg(s){text('message',s);show('message',!!s);}
function modal(){var ids=['logBox','panelInfo','importBox'];for(var i=0;i<ids.length;i++)if(!$(ids[i]).hidden)return $(ids[i]);return null;}
function showModal(id){['logBox','panelInfo','importBox'].forEach(function(n){show(n,n===id);});}
function hex(s){var b=unescape(encodeURIComponent(s)),o='',i;for(i=0;i<b.length;i++)o+=('0'+b.charCodeAt(i).toString(16)).slice(-2);return o;}
function ipc(command,cb,timeout){
 var done=false,timer,finish=function(e,r){if(done)return;done=true;clearTimeout(timer);bridge=null;cb(e,r);};
 timer=setTimeout(function(){finish('Нет ответа Homebrew');},timeout||180000);
 try{bridge=new window.PalmServiceBridge();bridge.onservicecallback=function(raw){var r;try{r=JSON.parse(raw);}catch(e){finish('Некорректный ответ IPC');return;}if(!r.returnValue){finish('Ошибка Homebrew IPC');return;}finish(null,r.stdoutString||'');};
 bridge.call('luna://org.webosbrew.hbchannel.service/exec',JSON.stringify({command:command}));}catch(e){finish('Homebrew IPC недоступен');}
}
function req(action,data,cb){
 if(tv){
  var args=action;
  if(action==='activate'){if(!/^(original|[a-f0-9]{24})$/.test(data.id)){cb('Неверный профиль');return;}args+=' '+data.id;}
  else if(['import','edit','rename','delete','export'].indexOf(action)>=0){try{var s=hex(JSON.stringify({action:action,data:data}));if(s.length>48000)throw Error('Для большого JSON используйте веб-панель');args='request-hex '+s;}catch(e){cb(e.message);return;}}
  if(!/^(status|start|stop|restart|enable|disable|notifications|logs|panel-start|panel-stop|activate (?:original|[a-f0-9]{24})|request-hex [a-f0-9]+)$/.test(args)){cb('Запрещённая команда');return;}
  ipc('/media/developer/xray-vpn/ui/control '+args,function(e,s){if(e){cb(e);return;}var r;try{r=JSON.parse(s);}catch(err){cb('Некорректный ответ backend');return;}cb(null,r);});
 }else{
  var x=new XMLHttpRequest(),done=false,finish=function(e,r){if(done)return;done=true;cb(e,r);};
  x.open('POST','/api',true);x.timeout=180000;x.setRequestHeader('Content-Type','application/json');x.setRequestHeader('X-Xray-Token',token);
  x.onreadystatechange=function(){if(x.readyState!==4)return;var r;try{r=JSON.parse(x.responseText);}catch(e){finish('Нет ответа панели');return;}finish(x.status===200?null:r.error||'Ошибка доступа',r);};
  x.onerror=function(){finish('Нет соединения с панелью');};x.ontimeout=function(){finish('Тайм-аут');};x.send(JSON.stringify({action:action,data:data||{}}));
 }
}
function bytes(n){n=Number(n)||0;return n>=1048576?(n/1048576).toFixed(2)+' МиБ':(n/1024).toFixed(1)+' КиБ';}
function time(n){n=Math.max(0,Math.floor(n));return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(function(x){return ('0'+x).slice(-2);}).join(':');}
function updateButtons(){var valid=!!selected,protectedId=selected==='original',active=selected===state.active;$('activate').disabled=!valid||active;$('rename').disabled=!valid||protectedId;$('edit').disabled=!valid||protectedId||active;$('remove').disabled=!valid||protectedId||active;$('export').disabled=!valid;}
function name(){var p=state.profiles||[];for(var i=0;i<p.length;i++)if(p[i].id===selected)return p[i].name;return '';}
function render(r){
 state=r;var names={CONNECTED:'VPN подключён',DIRECT:'VPN отключён',CONNECTING:'Подключение…',RETRYING:'Повторное подключение…',DEGRADED:'VPN недоступен'};
 text('state',names[r.state]||r.state||'Неизвестно');$('lamp').className=r.state==='CONNECTED'?'on':r.desired?'wait':'';
 text('endpoint',r.endpoint||'—');text('domain',r.domain||'');text('publicip',r.publicIP||'—');text('rx',bytes(r.rx));text('tx',bytes(r.tx));text('ram',r.ramKB?bytes(r.ramKB*1024):'—');
 var now=Date.now(),dt=last?(now-last.t)/1000:0,valid=last&&dt>0&&r.since===last.since&&r.state==='CONNECTED'&&r.rx>=last.rx&&r.tx>=last.tx;
 text('rxrate',valid?bytes((r.rx-last.rx)/dt)+'/с':'—');text('txrate',valid?bytes((r.tx-last.tx)/dt)+'/с':'—');last={rx:r.rx,tx:r.tx,t:now,since:r.since};
 text('uptime',r.since?'Сессия '+time(now/1000-r.since):'—');text('toggle',r.desired?'Отключить VPN':'Подключить');$('toggle').disabled=!r.desired&&!r.active;$('restart').disabled=!r.active;
 text('auto','Автозапуск: '+(r.autostart?'вкл.':'выкл.'));text('notify','Уведомления: '+(r.notifications?'вкл.':'выкл.'));
 var profiles=r.profiles||[];if(!profiles.some(function(p){return p.id===selected;}))selected=r.active||(profiles[0]&&profiles[0].id)||'';
 var signature=JSON.stringify([profiles,r.active,selected]);if(signature!==sig){sig=signature;var parent=$('profiles');while(parent.firstChild)parent.removeChild(parent.firstChild);profiles.forEach(function(p){var b=document.createElement('button');b.textContent=p.name+(p.id===r.active?' ✓':'');b.className=(p.id===r.active?'active ':'')+(p.id===selected?'selected':'');b.onclick=function(){selected=p.id;updateButtons();var bs=parent.querySelectorAll('button');for(var i=0;i<bs.length;i++)bs[i].className=bs[i].className.replace('selected','');b.className+=' selected';};parent.appendChild(b);});}updateButtons();
}
function drawQR(rows){var c=$('qr'),ctx=c.getContext('2d'),n=rows.length,scale=Math.floor(c.width/(n+8)),offset=Math.floor((c.width-n*scale)/2);ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#111';for(var y=0;y<n;y++)for(var x=0;x<n;x++)if(rows[y].charAt(x)==='1')ctx.fillRect(offset+x*scale,offset+y*scale,scale,scale);}
function closeForm(){show('importBox',false);$('profileData').value='';$('profileName').value='';editing='';$('add').focus();}
function login(code){token=code;show('login',false);show('dash',true);run('status');}
function run(a,d,quiet){
 if(busy){
  if(quiet)return;
  if(inflight==='status'&&!pending){pending={a:a,d:d||{}};msg('Команда в очереди…');}
  else msg('Дождитесь завершения текущей команды…');
  return;
 }
 if(a==='toggle-auto')a=state.autostart?'disable':'enable';
 if(a==='toggle-vpn')a=state.desired?'stop':'start';
 busy=true;inflight=a;
 if(!quiet)msg('Выполняется…');
 if(a==='logs'){showModal('logBox');text('diagnostic','Загрузка журнала…');$('closeLogs').focus();}
 if(a==='panel-start'){showModal('panelInfo');text('panelError','Запуск защищённой панели…');text('panelAddress','');text('panelCode','');text('fingerprint','');text('panelTimer','');show('qr',false);$('panelStop').focus();}

 req(a,d||{},function(err,r){
  busy=false;inflight='';
  try{
  if(err||!r||r.error){var e=err||(r&&r.error)||'Нет ответа';msg(e);if(a==='logs')text('diagnostic',e);if(a==='panel-start'||a==='panel-stop')text('panelError',e);if(a==='status'){text('state','Ошибка получения статуса');if(!tv&&e==='Неверный код'){token='';show('login',true);show('dash',false);text('loginError',e);}}return;}
  if(!quiet)msg(r.message||'Готово');
  if(a==='status'){render(r);return;}
  if(a==='logs'){text('diagnostic',r.logs||'Журнал пока пуст');$('diagnostic').scrollTop=0;$('diagnostic').focus();return;}
  if(a==='panel-start'){text('panelError','Панель доступна 15 минут');text('panelAddress',r.url);text('panelCode','Код: '+r.token);text('fingerprint',r.fingerprint);expires=r.expires;try{drawQR(r.qr);show('qr',true);}catch(e){text('panelError','QR не отрисован. Используйте адрес и код вручную.');}$('panelStop').focus();return;}
  if(a==='panel-stop'){show('panelInfo',false);expires=0;$('panel').focus();return;}
  if(a==='export'){editing='';showModal('importBox');text('formTitle','Экспорт JSON / редактирование копии');$('profileName').value=r.name;$('profileData').value=r.value;$('profileData').focus();if(d.edit){editing=d.id;text('formTitle','Редактирование профиля');}return;}
  if(a==='import'||a==='edit')closeForm();
  if(typeof r.autostart==='boolean'){state.autostart=r.autostart;text('auto','Автозапуск: '+(r.autostart?'вкл.':'выкл.'));}
  if(typeof r.notifications==='boolean'){state.notifications=r.notifications;text('notify','Уведомления: '+(r.notifications?'вкл.':'выкл.'));}
  setTimeout(function(){run('status',{},true);},100);
  }finally{if(pending){var q=pending;pending=null;run(q.a,q.d);}}
 });
}
$('refresh').onclick=function(){run('status');};$('toggle').onclick=function(){run('toggle-vpn');};$('restart').onclick=function(){run('restart');};$('auto').onclick=function(){run('toggle-auto');};$('notify').onclick=function(){run('notifications');};$('logs').onclick=function(){run('logs');};$('closeLogs').onclick=function(){show('logBox',false);$('logs').focus();};$('panel').onclick=function(){run('panel-start');};$('panelStop').onclick=function(){run('panel-stop');};
$('add').onclick=function(){editing='';text('formTitle','Импорт профиля');$('profileName').value='';$('profileData').value='';showModal('importBox');$('profileName').focus();};
$('activate').onclick=function(){if(selected&&confirm('Активировать профиль '+name()+'?'))run('activate',{id:selected});};$('rename').onclick=function(){var n=prompt('Новое название',name());if(n)run('rename',{id:selected,name:n});};$('edit').onclick=function(){run('export',{id:selected,edit:true});};$('remove').onclick=function(){if(confirm('Удалить '+name()+'?'))run('delete',{id:selected});};$('export').onclick=function(){run('export',{id:selected});};
$('import').onclick=function(){run(editing?'edit':'import',{id:editing,name:$('profileName').value,value:$('profileData').value});};$('cancel').onclick=closeForm;
$('file').onchange=function(){var f=this.files&&this.files[0];if(!f)return;if(f.size>65536){msg('Файл слишком большой');return;}var reader=new FileReader();reader.onload=function(){$('profileData').value=reader.result;};reader.readAsText(f);};
$('sign').onclick=function(){var c=$('token').value;$('token').value='';login(c);};
if(tv){
 init=true;msg('Подготовка приложения…');busy=true;
 ipc('/bin/sh /media/developer/apps/usr/palm/applications/org.xrayvpn.lg/backend/install.sh',function(e,s){busy=false;init=false;if(e||s.indexOf('UI_READY')<0){text('state','Требуется установка');msg(e||s||'Ошибка инициализации');return;}run('status');},180000);
}else{
 show('login',true);show('dash',false);show('fileBox',true);show('panel',false);
 var fragment=location.hash.match(/^#token=([a-f0-9]{32})$/);
 if(fragment){try{history.replaceState(null,'',location.pathname);}catch(e){location.hash='';}login(fragment[1]);}else $('token').focus();
}
document.addEventListener('keydown',function(e){
 var k=e.keyCode;if((k===461||k===27)&&tv){if(!$('logBox').hidden){show('logBox',false);$('logs').focus();e.preventDefault();return;}if(!$('panelInfo').hidden){run('panel-stop');e.preventDefault();return;}if(!$('importBox').hidden){closeForm();e.preventDefault();return;}if(window.PalmSystem&&window.PalmSystem.platformBack)window.PalmSystem.platformBack();else window.close();return;}
 if(document.activeElement===$('diagnostic')&&(k===38||k===40)){var log=$('diagnostic');if(k===38&&log.scrollTop===0)$('closeLogs').focus();else log.scrollTop+=k===38?-90:90;e.preventDefault();return;}
 if([37,38,39,40].indexOf(k)<0||/INPUT|TEXTAREA/.test(document.activeElement.tagName))return;
 var a=document.activeElement||$('refresh'),all=(modal()||document).querySelectorAll('button,input,textarea,[tabindex]'),r=a.getBoundingClientRect(),best=null,score=Infinity;for(var i=0;i<all.length;i++){var b=all[i];if(b===a||b.disabled||!b.offsetWidth)continue;var q=b.getBoundingClientRect(),dx=(q.left+q.right-r.left-r.right)/2,dy=(q.top+q.bottom-r.top-r.bottom)/2,major=k===37?-dx:k===39?dx:k===38?-dy:dy,minor=k===37||k===39?Math.abs(dy):Math.abs(dx);if(major>0&&major+minor*3<score){score=major+minor*3;best=b;}}if(best){best.focus();e.preventDefault();}
});
setInterval(function(){if(!busy&&!init&&!modal()&&(tv||token))run('status',{},true);},3000);
setInterval(function(){if(expires){var left=Math.ceil((expires-Date.now())/1000);if(left<=0){expires=0;show('panelInfo',false);$('panel').focus();msg('Время доступа к веб-панели истекло');}else text('panelTimer','Доступ ещё '+time(left));}},1000);
if(tv)$('refresh').focus();
}());
