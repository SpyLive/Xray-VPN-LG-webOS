(function(){
'use strict';
var loopback=location.protocol==='http:'&&location.hostname==='127.0.0.1'&&location.port==='8767',fileTv=location.protocol==='file:'||(!/^https?:$/.test(location.protocol)&&!!(window.PalmSystem||window.PalmServiceBridge)),tv=fileTv||loopback,token='',busy=false,state={},bridge=null,ready=false,manageMode=false,editField='',keyboardVisible=false,selected='',editing='',sig='',last=null,expires=0,init=false,inflight='',pending=null,installAttempted=false;
var $=function(id){return document.getElementById(id);};
function text(id,v){$(id).textContent=v===undefined?'—':String(v);}
function show(id,on){$(id).hidden=!on;}
function msg(s){text('message',s);show('message',!!s);if(!$('importBox').hidden)text('formMessage',s);}
function modal(){var ids=['logBox','panelInfo','importBox'];for(var i=0;i<ids.length;i++)if(!$(ids[i]).hidden)return $(ids[i]);return null;}
function showModal(id){['logBox','panelInfo','importBox'].forEach(function(n){show(n,n===id);});}

function ipc(command,cb,timeout){
 var done=false,timer,local,finish=function(e,r){if(done)return;done=true;clearTimeout(timer);if(bridge===local)bridge=null;cb(e,r);};
 timer=setTimeout(function(){if(done)return;done=true;clearTimeout(timer);if(bridge===local)bridge=null;try{if(local&&local.cancel)local.cancel();}catch(e){}cb('Homebrew IPC не отвечает. Нажмите Обновить.');},timeout||120000);
 try{local=new window.PalmServiceBridge();bridge=local;local.onservicecallback=function(raw){var r;try{r=JSON.parse(raw);}catch(e){finish('Некорректный ответ IPC');return;}if(!r.returnValue){finish('Ошибка Homebrew IPC');return;}finish(null,r.stdoutString||'');};
 local.call('luna://org.webosbrew.hbchannel.service/exec',JSON.stringify({command:command}));}catch(e){finish('Homebrew IPC недоступен');}
}
function req(action,data,cb){
 var x=new XMLHttpRequest(),done=false,finish=function(e,r){if(done)return;done=true;cb(e,r);};
 try{
 x.open('POST',fileTv?'http://127.0.0.1:8767/api':'/api',true);x.timeout=action==='status'?8000:180000;
 x.setRequestHeader('Content-Type','application/json');x.setRequestHeader('X-Xray-Token',token);
 x.onreadystatechange=function(){if(x.readyState!==4)return;var r;try{r=JSON.parse(x.responseText);}catch(e){finish(tv?'Локальный API недоступен':'Нет ответа панели');return;}finish(x.status===200?null:r.error||'Ошибка доступа',r);};
 x.onerror=function(){finish(tv?'Нет соединения с локальным API':'Нет соединения с панелью');};x.ontimeout=function(){finish('Тайм-аут. Проверьте статус перед повтором команды.');};x.send(JSON.stringify({action:action,data:data||{}}));
 }catch(e){finish(tv?'Локальный API недоступен в этом WebKit':'Ошибка запроса');}
}
function bytes(n){n=Number(n)||0;return n>=1048576?(n/1048576).toFixed(2)+' МиБ':(n/1024).toFixed(1)+' КиБ';}
function time(n){n=Math.max(0,Math.floor(n));return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(function(x){return ('0'+x).slice(-2);}).join(':');}
function updateButtons(){var valid=!!selected,protectedId=selected==='original',active=selected===state.active;$('activate').disabled=!valid||active;$('rename').disabled=!valid||protectedId;$('edit').disabled=!valid||protectedId||active;$('remove').disabled=!valid||protectedId||active;$('export').disabled=!valid;}
function syncProfiles(){var bs=$('profiles').children;for(var i=0;i<bs.length;i++){var b=bs[i];b.className=(b.profileId===state.active?'active ':'')+(b.profileId===selected?'selected':'');b.textContent=b.profileName+(b.profileId===state.active?' ✓':'');}updateButtons();}
function choose(id){selected=id;syncProfiles();}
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
 var signature=JSON.stringify(profiles);if(signature!==sig){sig=signature;var parent=$('profiles'),focused=document.activeElement&&document.activeElement.profileId,restore=null;while(parent.firstChild)parent.removeChild(parent.firstChild);profiles.forEach(function(p){var b=document.createElement('button');b.profileId=p.id;b.profileName=p.name;b.onfocus=function(){choose(p.id);};b.onclick=function(){choose(p.id);if(!manageMode&&p.id!==state.active)run('activate',{id:p.id});};parent.appendChild(b);if(focused===p.id)restore=b;});if(restore)restore.focus();}syncProfiles();
}
function drawQR(rows){var c=$('qr'),ctx=c.getContext('2d'),n=rows.length,scale=Math.floor(c.width/(n+8)),offset=Math.floor((c.width-n*scale)/2);ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#111';for(var y=0;y<n;y++)for(var x=0;x<n;x++)if(rows[y].charAt(x)==='1')ctx.fillRect(offset+x*scale,offset+y*scale,scale,scale);}
function fieldLabel(id){var v=$(id).value||'';text(id+'Nav',id==='profileName'?(v||'Введите название'):(v?'Введено '+v.length+' символов':id==='localKey'?'Ввести ключ':'Введите ссылку или JSON'));}
function endEdit(focus){if(!editField)return;var id=editField;editField='';keyboardVisible=false;fieldLabel(id);show(id,false);show(id+'Nav',true);if(focus)$(id+'Nav').focus();if($(id).blur)$(id).blur();}
function beginEdit(id){endEdit(false);editField=id;show(id+'Nav',false);show(id,true);$(id).focus();}
function openForm(id){showModal('importBox');text('formMessage','');show('formHint',tv);['profileName','profileData'].forEach(function(n){fieldLabel(n);show(n+'Nav',tv);show(n,!tv);});$(id+(tv?'Nav':'')).focus();}
function closeForm(){endEdit(false);show('importBox',false);$('profileData').value='';$('profileName').value='';editing='';$('add').focus();}
function login(code){token=code;show('login',false);show('dash',true);run('status');}
function run(a,d,quiet){
 if(tv&&!ready&&!busy){if(a==='status')bootstrap(!quiet);else msg('Сначала восстановите связь с локальным API: Обновить');return;}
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
  if(err||!r||r.error){var e=err||(r&&r.error)||'Нет ответа';msg(e);if(a==='logs')text('diagnostic',e);if(a==='panel-start'||a==='panel-stop')text('panelError',e);if(a==='status'){if(tv){ready=false;text('state','Нет связи с локальным API');$('lamp').className='';showSetup();}else text('state','Ошибка получения статуса');if(!tv&&e==='Неверный код'){token='';show('login',true);show('dash',false);text('loginError',e);}}return;}
  if(!quiet)msg(r.message||'Готово');
  if(a==='status'){render(r);return;}
  if(a==='logs'){text('diagnostic',r.logs||'Журнал пока пуст');$('diagnostic').scrollTop=0;$('diagnostic').focus();return;}
  if(a==='panel-start'){text('panelError','Панель доступна 15 минут');text('panelAddress',r.url);text('panelCode','Код: '+r.token);text('fingerprint',r.fingerprint);expires=r.expires;try{drawQR(r.qr);show('qr',true);}catch(e){text('panelError','QR не отрисован. Используйте адрес и код вручную.');}$('panelStop').focus();return;}
  if(a==='panel-stop'){show('panelInfo',false);expires=0;$('panel').focus();return;}
  if(a==='export'){editing='';text('formTitle','Экспорт JSON / редактирование копии');$('profileName').value=r.name;$('profileData').value=r.value;openForm('profileData');if(d.edit){editing=d.id;text('formTitle','Редактирование профиля');}return;}
  if(a==='import'||a==='edit')closeForm();
  if(a==='activate'&&r.active){state.active=r.active;syncProfiles();}
  if(typeof r.autostart==='boolean'){state.autostart=r.autostart;text('auto','Автозапуск: '+(r.autostart?'вкл.':'выкл.'));}
  if(typeof r.notifications==='boolean'){state.notifications=r.notifications;text('notify','Уведомления: '+(r.notifications?'вкл.':'выкл.'));}
  setTimeout(function(){run('status',{},true);},100);
  }finally{if(pending){var q=pending;pending=null;run(q.a,q.d);}}
 });
}
$('refresh').onclick=function(){if(tv&&!ready&&!busy)bootstrap(true);else run('status');};$('toggle').onclick=function(){run('toggle-vpn');};$('restart').onclick=function(){run('restart');};$('auto').onclick=function(){run('toggle-auto');};$('notify').onclick=function(){run('notifications');};$('logs').onclick=function(){run('logs');};$('closeLogs').onclick=function(){show('logBox',false);$('logs').focus();};$('panel').onclick=function(){run('panel-start');};$('panelStop').onclick=function(){run('panel-stop');};
$('add').onclick=function(){editing='';text('formTitle','Импорт профиля');$('profileName').value='';$('profileData').value='';openForm('profileName');};
$('manageMode').onclick=function(){manageMode=!manageMode;this.setAttribute('aria-pressed',String(manageMode));text('manageMode',manageMode?'Выбор для правки: вкл.':'Выбор для правки');};$('profileNameNav').onclick=function(){beginEdit('profileName');};$('profileDataNav').onclick=function(){beginEdit('profileData');};$('activate').onclick=function(){if(selected&&selected!==state.active)run('activate',{id:selected});};$('rename').onclick=function(){var n=prompt('Новое название',name());if(n)run('rename',{id:selected,name:n});};$('edit').onclick=function(){run('export',{id:selected,edit:true});};$('remove').onclick=function(){if(confirm('Удалить '+name()+'?'))run('delete',{id:selected});};$('export').onclick=function(){run('export',{id:selected});};
$('import').onclick=function(){run(editing?'edit':'import',{id:editing,name:$('profileName').value,value:$('profileData').value});};$('cancel').onclick=closeForm;
$('file').onchange=function(){var f=this.files&&this.files[0];if(!f)return;if(f.size>65536){msg('Файл слишком большой');return;}var reader=new FileReader();reader.onload=function(){$('profileData').value=reader.result;};reader.readAsText(f);};
$('sign').onclick=function(){var c=$('token').value;$('token').value='';login(c);};
function saveToken(v){
 token=v;
 try{window.localStorage.setItem('xray-local-token-v1',v);}catch(e){}
}
function storedToken(){try{return window.localStorage.getItem('xray-local-token-v1')||'';}catch(e){return '';}}
function showSetup(){
 show('setupBox',true);if(editField!=='localKey'){show('localKey',false);show('localKeyNav',true);}show('localSetup',fileTv);show('localFallback',fileTv&&/^[a-f0-9]{64}$/.test(token));
}
function provision(){
 if(busy||!fileTv)return;
 busy=true;init=true;inflight='install';installAttempted=true;msg('Установка или восстановление локального API…');
 ipc('/bin/sh /media/developer/apps/usr/palm/applications/org.xrayvpn.lg/backend/install.sh && cat /media/developer/xray-vpn/ui/local-token',function(e,s){
  busy=false;init=false;inflight='';
  var key=!e&&s.match(/(?:^|\n)([a-f0-9]{64})(?:\r?\n|$)/);
  if(e||s.indexOf('UI_READY')<0||!key){ready=false;pending=null;text('state','Локальный API не настроен');msg(e||'Установка не подтверждена');showSetup();return;}
  saveToken(key[1]);bootstrap(false);
 },120000);
}
function bootstrap(explicit){
 if(busy)return;
 if(!/^[a-f0-9]{64}$/.test(token)){
  ready=false;text('state','Локальный API не настроен');showSetup();msg('Выполните настройку API или введите ключ.');return;
 }
 init=true;busy=true;inflight='status';
 if(!ready)msg('Проверка локального API…');
 req('status',{},function(e,r){
  busy=false;init=false;inflight='';
  if(e||!r||!r.state||r.apiVersion!=='1.1.0'){ready=false;pending=null;text('state','Нет связи с локальным API');$('lamp').className='';msg(e||'Требуется обновление локальных компонентов');showSetup();return;}
  ready=true;if(editField==='localKey')endEdit(false);show('setupBox',false);render(r);msg('');if(pending){var q=pending;pending=null;run(q.a,q.d);}
 });
}
$('localSetup').onclick=provision;
$('localKeyNav').onclick=function(){beginEdit('localKey');};
$('localConnect').onclick=function(){var v=$('localKey').value.trim();endEdit(false);$('localKey').value='';text('localKeyNav','Ввести ключ');if(!/^[a-f0-9]{64}$/.test(v)){msg('Нужен локальный ключ из 64 шестнадцатеричных символов');return;}saveToken(v);bootstrap(true);};
$('localFallback').onclick=function(){if(fileTv&&/^[a-f0-9]{64}$/.test(token))location.replace('http://127.0.0.1:8767/#local='+token);};
if(tv){
 var localFragment=loopback&&(location.hash||'').match(/^#local=([a-f0-9]{64})$/);
 if(localFragment){saveToken(localFragment[1]);try{history.replaceState(null,'',location.pathname);}catch(e){location.hash='';}}
 else token=storedToken();
 if(!/^[a-f0-9]{64}$/.test(token)&&fileTv&&!installAttempted)provision();else bootstrap(true);
}else{
 show('login',true);show('dash',false);show('fileBox',true);show('panel',false);
 var fragment=location.hash.match(/^#token=([a-f0-9]{32})$/);
 if(fragment){try{history.replaceState(null,'',location.pathname);}catch(e){location.hash='';}login(fragment[1]);}else $('token').focus();
}
function consume(e){e.preventDefault();if(e.stopPropagation)e.stopPropagation();}
function formMove(k,a){
 var n=a&&a.id, target=null;
 if(n==='profileNameNav'){if(k===40)target='profileDataNav';}
 else if(n==='profileDataNav'){if(k===38)target='profileNameNav';if(k===40)target='import';}
 else if(n==='import'||n==='cancel'){if(k===38)target='profileDataNav';if(k===37)target='import';if(k===39)target='cancel';}
 else target='profileNameNav';
 if(target)$(target).focus();
}
document.addEventListener('keyboardStateChange',function(e){if(!tv||!editField)return;keyboardVisible=!!(e.detail&&e.detail.visibility);if(!keyboardVisible)endEdit(true);});
function resume(){if(!tv||document.hidden||document.webkitHidden||busy)return;if(ready)run('status',{},true);else bootstrap(false);}
document.addEventListener('visibilitychange',resume);document.addEventListener('webkitvisibilitychange',resume);document.addEventListener('webOSRelaunch',resume);
document.addEventListener('keydown',function(e){
 var k=e.keyCode,a=document.activeElement||$('refresh');
 if(tv&&editField){if(k===461||k===27||k===9||(k===13&&(editField==='profileName'||editField==='localKey')&&!keyboardVisible)){endEdit(true);consume(e);return;}if(!keyboardVisible&&(k===38||k===40)){var field=editField+'Nav';endEdit(true);if(field==='localKeyNav'){if(k===40)$('localConnect').focus();}else formMove(k,$(field));consume(e);}return;}
 if((k===461||k===27)&&tv){if(!$('logBox').hidden){show('logBox',false);$('logs').focus();consume(e);return;}if(!$('panelInfo').hidden){run('panel-stop');consume(e);return;}if(!$('importBox').hidden){closeForm();consume(e);return;}if(window.PalmSystem&&window.PalmSystem.platformBack)window.PalmSystem.platformBack();else window.close();return;}
 if(tv&&k===13&&a.tagName==='BUTTON'&&!a.disabled){if(a.click)a.click();else if(a.onclick)a.onclick();consume(e);return;}
 if(document.activeElement===$('diagnostic')&&(k===38||k===40)){var log=$('diagnostic');if(k===38&&log.scrollTop===0)$('closeLogs').focus();else log.scrollTop+=k===38?-90:90;consume(e);return;}
 if([37,38,39,40].indexOf(k)<0)return;
 if(tv&&!$('importBox').hidden){formMove(k,a);consume(e);return;}
 if(/INPUT|TEXTAREA/.test(a.tagName))return;
 var all=(modal()||document).querySelectorAll('button,input,textarea,[tabindex]'),r=a.getBoundingClientRect(),best=null,score=Infinity;for(var i=0;i<all.length;i++){var b=all[i];if(b===a||b.disabled||b.hidden||!b.offsetWidth)continue;var q=b.getBoundingClientRect(),dx=(q.left+q.right-r.left-r.right)/2,dy=(q.top+q.bottom-r.top-r.bottom)/2,major=k===37?-dx:k===39?dx:k===38?-dy:dy,minor=k===37||k===39?Math.abs(dy):Math.abs(dx);if(major>0&&major+minor*3<score){score=major+minor*3;best=b;}}if(best){best.focus();consume(e);}
},true);
setInterval(function(){if(!busy&&!init&&!modal()&&token)run('status',{},true);},5000);
setInterval(function(){if(expires){var left=Math.ceil((expires-Date.now())/1000);if(left<=0){expires=0;show('panelInfo',false);$('panel').focus();msg('Время доступа к веб-панели истекло');}else text('panelTimer','Доступ ещё '+time(left));}},1000);
if(tv)$('refresh').focus();
}());
