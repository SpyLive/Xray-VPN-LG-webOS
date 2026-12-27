(function(){
    'use strict';
    var BASE='http://127.0.0.1:8767',KEY='xray-local-token-v1',busy=false,bridge=null,token='',attempt=0;
    var $=function(id){
        return document.getElementById(id);
    };
    function valid(v){
        return /^[a-f0-9]{64}$/.test(v);
    }
    function store(v){
        token=v;
        try{
            window.localStorage.setItem(KEY,v);
        }catch(e){
        }
    }
    function read(){
        try{
            return window.localStorage.getItem(KEY)||'';
        }catch(e){
            return '';
        }
    }
    function fail(message){
        busy=false;
        $('heading').textContent='Локальная служба недоступна';
        $('detail').textContent=message;
        $('recovery').hidden=false;
        $('retry').focus();
    }
    function loading(message){
        busy=true;
        $('heading').textContent='Запуск Xray VPN…';
        $('detail').textContent=message;
        $('recovery').hidden=true;
    }
    function probe(callback){

        var img=new Image(),done=false,timer;

        function finish(ok){
            if(done)return;
            done=true;
            clearTimeout(timer);
            img.onload=img.onerror=null;
            callback(ok);
        }

        img.onload=function(){
            finish(true);
        };
        img.onerror=function(){
            finish(false);
        };

        timer=setTimeout(function(){
            finish(false);
        },2500);

        img.src=BASE+'/ready-__APP_VERSION__.png'; // No CORS, token or privileged request.
    }
    function go(){
        location.replace(BASE+'/#local='+token);
    }
    function waitReady(n){

        probe(function(ok){
            if(ok){
                go();
                return;
            }
            if(n>0){
                setTimeout(function(){
                    waitReady(n-1);
                },500);
                return;
            }
            fail('API не запустился. Проверьте службу через SSH или повторите восстановление.');
        });
    }
    // Diagnostics are intentionally limited to fixed labels and numeric codes.
    // No raw response, command output, credential or profile is exposed.
    function ipcCode(r){
        var code=String(r.errorCode===undefined?'':r.errorCode);
        return /^-?[0-9]{1,9}$/.test(code)?' (код '+code+')':'';
    }
    function ipcClass(r){
        var err=typeof r.errorText==='string'?r.errorText:'';
        if(/denied method|permission|not permitted|access denied|not authorized|not allowed|unauthorized|forbidden|security/i.test(err))return 'DENIED';
        if(/unknown method|method.*(not found|not exist|not supported)/i.test(err))return 'METHOD';
        if(/service.*(not exist|not found|not available|not registered|not connected)|service unavailable/i.test(err))return 'SERVICE';
        if(/timed? out|timeout/i.test(err))return 'TIMEOUT';
        if(/invalid (json|payload|parameter|argument)|missing.*command/i.test(err))return 'PAYLOAD';
        return 'UNKNOWN';
    }
    function setupError(r){
        var stages={
            root:'Homebrew не предоставил root-доступ.',
            requirements:'Не найдены Node.js или flock.',
            manifest:'Не удалось прочитать версию установленного приложения.',
            tun:'Недоступно устройство TUN.',
            directories:'Не удалось подготовить каталог приложения.',
            lock:'Установка уже выполняется или блокировка недоступна.',
            core:'Не удалось проверить или установить Xray-core.',
            config:'Не удалось проверить существующий профиль.',
            stage:'Не удалось подготовить файлы обновления.',
            upgrade:'Не удалось обновить службу. Проверьте состояние предыдущей версии.',
            api:'Не удалось запустить локальный API.'
        };
        var out=typeof r.stdoutString==='string'?r.stdoutString:'';
        var m=out.match(/(?:^|\n)XRAY_SETUP_ERROR:([a-z]+)(?:\r?\n|$)/);
        var started=/(?:^|\n)XRAY_SETUP_BEGIN(?:\r?\n|$)/.test(out);
        var hasOutput=typeof r.stdoutString==='string'&&typeof r.stderrString==='string';
        var label=ipcClass(r),message;
        if(m&&Object.prototype.hasOwnProperty.call(stages,m[1]))message=stages[m[1]]+' [INSTALL:'+m[1]+']';
        else if(started)message='Установщик запущен, но не подтвердил завершение. [INSTALL:STARTED]';
        else if(hasOutput)message='Homebrew вернул результат команды, но запуск установщика не подтверждён. [EXEC:OUTPUT]';
        else if(label==='DENIED')message='Homebrew или Luna отклонили запрос. [IPC:DENIED]';
        else if(label==='METHOD')message='Метод Homebrew недоступен. [IPC:METHOD]';
        else if(label==='SERVICE')message='Служба Homebrew IPC недоступна. [IPC:SERVICE]';
        else if(label==='TIMEOUT')message='Истекло время ожидания IPC. [IPC:TIMEOUT]';
        else if(label==='PAYLOAD')message='IPC отклонил параметры запроса. [IPC:PAYLOAD]';
        else message='Homebrew IPC не подтвердил установку. [IPC:UNKNOWN]';
        return message+ipcCode(r);
    }
    function transient(r){
        // Never repeat a command which may already have run.
        return ipcClass(r)==='SERVICE'&&typeof r.stdoutString!=='string'&&typeof r.stderrString!=='string';
    }
    // Read-only public Homebrew status method. Only invoked after a failed
    // installation response; it does not change policy or retry installation.
    function diagnose(message){
        loading('Проверка статуса Homebrew…');
        var diagnostic,done=false,timer;
        function finish(status){
            if(done)return;
            done=true;
            clearTimeout(timer);
            bridge=null;
            fail(message+' Проверка Homebrew: '+status+'.');
        }
        timer=setTimeout(function(){
            finish('CHECK:TIMEOUT');
            try{if(diagnostic&&diagnostic.cancel)diagnostic.cancel();}catch(e){}
        },5000);
        try{
            diagnostic=new window.PalmServiceBridge();
            bridge=diagnostic;
            diagnostic.onservicecallback=function(raw){
                var r;
                if(done)return;
                try{r=JSON.parse(raw);}catch(e){finish('CHECK:INVALID');return;}
                if(!r||typeof r!=='object'){finish('CHECK:INVALID');return;}
                if(r.returnValue===true){finish('CHECK:OK');return;}
                if(r.returnValue===false&&r.errorCode===undefined&&r.errorText===undefined){finish('CHECK:ROOT_OFF');return;}
                finish('CHECK:'+ipcClass(r)+ipcCode(r));
            };
            diagnostic.call('luna://org.webosbrew.hbchannel.service/checkRoot','{}');
        }catch(e){finish('CHECK:BRIDGE');}
    }
    function provision(retry){

        if(busy)return;
        loading('Установка или восстановление локальных компонентов…');

        var done=false,timer;

        function finish(error,out){
            if(done)return;
            done=true;
            clearTimeout(timer);
            bridge=null;

            var key=!error&&out.match(/(?:^|\n)([a-f0-9]{64})(?:\r?\n|$)/);

            if(!key||out.indexOf('UI_READY')<0){
                diagnose(error||'Установка не подтверждена. [INSTALL:REPLY]');
                return;
            }
            store(key[1]);
            waitReady(12);

        }

        timer=setTimeout(function(){
            var b=bridge;
            finish('Homebrew IPC не отвечает. [IPC:TIMEOUT]','');
            try{
                if(b&&b.cancel)b.cancel();
            }catch(e){
            }
        },120000);

        try{
            bridge=new window.PalmServiceBridge();
            bridge.onservicecallback=function(raw){
                var r;
                if(done)return;
                try{
                    r=JSON.parse(raw);
                }catch(e){
                    finish('Некорректный ответ Homebrew IPC. [IPC:INVALID]','');
                    return;
                }
                if(!r||typeof r!=='object'){finish('Некорректный ответ Homebrew IPC. [IPC:INVALID]','');return;}
                // Service registration can lag behind app launch on older TVs.
                // Retry a transient transport failure once; never retry a denial.
                if(r.returnValue!==true&&!retry&&transient(r)){
                    if(done)return;
                    done=true;clearTimeout(timer);bridge=null;
                    loading('Ожидание запуска Homebrew…');
                    setTimeout(function(){busy=false;provision(true);},2000);
                    return;
                }
                finish(r.returnValue===true?null:setupError(r),typeof r.stdoutString==='string'?r.stdoutString:'');
            };

            bridge.call('luna://org.webosbrew.hbchannel.service/exec',JSON.stringify({command:'export PATH=/usr/sbin:/usr/bin:/sbin:/bin; /bin/sh /media/developer/apps/usr/palm/applications/org.xrayvpn.lg/backend/install.sh && cat /media/developer/xray-vpn/ui/local-token'}));
        }catch(e){
            finish('Homebrew IPC недоступен. [IPC:BRIDGE]','');
        }
    }
    function start(auto){

        if(busy)return;
        loading('Проверка локальной службы…');

        probe(function(ok){
            busy=false;
            if(ok&&valid(token)){
                go();
                return;
            }
            if(auto&&attempt===0){
                attempt++;
                provision();
                return;
            }
            fail(ok?'Введите локальный ключ или восстановите API.':'API не отвечает. Повторите проверку или восстановите API.');
        });
    }
    $('retry').onclick=function(){
        start(false);
    };
    $('repair').onclick=function(){provision(false);};
    $('connect').onclick=function(){
        if(busy)return;
        var v=$('key').value.trim();
        $('key').value='';
        if(!valid(v)){
            fail('Нужен ключ из 64 шестнадцатеричных символов.');
            return;
        }
        store(v);
        start(false);
    };
    document.addEventListener('keydown',function(e){

        if($('recovery').hidden)return;

        var a=document.activeElement,ids=['retry','repair','key','connect'],i=ids.indexOf(a&&a.id),k=e.keyCode;

        if(k===461||k===27){
            if(a===$('key')){
                $('connect').focus();
                e.preventDefault();
            }else if(window.PalmSystem&&window.PalmSystem.platformBack)window.PalmSystem.platformBack();
            return;
        }

        if(k===13&&a&&a.tagName==='BUTTON'){
            a.click();
            e.preventDefault();
            return;
        }

        if(k===38||k===40||((k===37||k===39)&&a!==$('key'))){
            $(''+ids[Math.max(0,Math.min(ids.length-1,i+(k===38||k===37?-1:1)))]).focus();
            e.preventDefault();
        }
    },true);
    token=read();
    start(true);
}());
