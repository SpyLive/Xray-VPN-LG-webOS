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
    function provision(){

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
                fail(error||'Установка не подтверждена.');
                return;
            }
            store(key[1]);
            waitReady(12);

        }

        timer=setTimeout(function(){
            var b=bridge;
            finish('Homebrew IPC не отвечает. Выполните установку через SSH.','');
            try{
                if(b&&b.cancel)b.cancel();
            }catch(e){
            }
        },120000);

        try{
            bridge=new window.PalmServiceBridge();
            bridge.onservicecallback=function(raw){
                var r;
                try{
                    r=JSON.parse(raw);
                }catch(e){
                    finish('Некорректный ответ Homebrew IPC','');
                    return;
                }
                finish(r.returnValue?null:'Ошибка Homebrew IPC',r.stdoutString||'');
            };

            bridge.call('luna://org.webosbrew.hbchannel.service/exec',JSON.stringify({command:'/bin/sh /media/developer/apps/usr/palm/applications/org.xrayvpn.lg/backend/install.sh && cat /media/developer/xray-vpn/ui/local-token'}));
        }catch(e){
            finish('Homebrew IPC недоступен. Используйте SSH.','');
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
    $('repair').onclick=provision;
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
