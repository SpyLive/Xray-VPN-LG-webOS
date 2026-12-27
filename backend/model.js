'use strict';
var url=require('url');
function fail(s){
    throw new Error(s);
}
function string(s,max){
    if(typeof s!=='string'||s.length>max||/[\x00-\x1f\x7f]/.test(s))fail('Недопустимое строковое значение');
    return s;
}
function host(s){
    s=string(s,253).toLowerCase();
    if(!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(s)||s.indexOf('..')!==-1)fail('Неверный IPv4 или домен');
    if(/^[0-9.]+$/.test(s)){
        var a=s.split('.');
        if(a.length!==4||a.some(function(x){
            return !/^(0|[1-9][0-9]{0,2})$/.test(x)||Number(x)>255;
        })||Number(a[0])===0||Number(a[0])===127||Number(a[0])>=224||s==='169.254.169.254')fail('Недопустимый IPv4');
    }
    return s;
}
function range(v){
    if(typeof v==='number'&&isFinite(v)&&v>=0&&v<=10000000&&Math.floor(v)===v)return v;
    if(typeof v==='string'&&/^\d{1,8}(-\d{1,8})?$/.test(v))return v;
    fail('Некорректный диапазон XHTTP');
}
function extra(e){
    var o={},keys=['xPaddingBytes','scMaxEachPostBytes','scMinPostsIntervalMs','scMaxBufferedPosts','scStreamUpServerSecs'];
    if(!e||typeof e!=='object'||Array.isArray(e))fail('Неверный extra');
    Object.keys(e).forEach(function(k){
        if(k==='mode')o.mode=mode(e[k]);else if(k==='xmux'){
            if(!e[k]||typeof e[k]!=='object'||Array.isArray(e[k]))fail('Неверный XMUX');
            o.xmux={};
            Object.keys(e[k]).forEach(function(m){
                if(['maxConcurrency','maxConnections','cMaxReuseTimes','hMaxRequestTimes','hMaxReusableSecs','hKeepAlivePeriod'].indexOf(m)<0)fail('Неподдерживаемый XMUX: '+m);
                o.xmux[m]=range(e[k][m]);
            });
        }else if(keys.indexOf(k)>=0)o[k]=range(e[k]);else fail('Неподдерживаемый extra: '+k);
    });
    return o;
}
function mode(v){
    if(['auto','packet-up','stream-up','stream-one'].indexOf(v)<0)fail('Неверный режим XHTTP');
    return v;
}
function parseLink(s){
    var u=url.parse(s,true),q=u.query;
    if(u.protocol!=='vless:'||!u.auth||!u.hostname)fail('Неверная VLESS-ссылка');
    if(u.auth.indexOf(':')>=0)fail('Неверный UUID');
    if(q.allowInsecure==='1'||q.allowInsecure==='true'||q.insecure==='1'||q.insecure==='true')fail('Небезопасный TLS запрещён');
    var st={network:q.type||'tcp',security:q.security||'none'};
    if(st.security==='tls'){
        st.tlsSettings={
            serverName:q.sni||u.hostname,
            fingerprint:q.fp||'chrome',
            allowInsecure:false
        };
        if(q.alpn!==undefined){
            if(typeof q.alpn!=='string')fail('Неверный ALPN');
            st.tlsSettings.alpn=q.alpn.split(',');
        }
    }
    if(st.security==='reality')st.realitySettings={
        serverName:q.sni,
        fingerprint:q.fp||'chrome',
        password:q.pbk,
        shortId:q.sid||'',
        spiderX:q.spx||''
    };
    if(st.network==='xhttp'){
        st.xhttpSettings={
            host:q.host||q.sni||u.hostname,
            path:q.path||'/',
            mode:q.mode||'auto'
        };
        if(q.extra)st.xhttpSettings.extra=JSON.parse(q.extra);
    }
    if(st.network==='ws')st.wsSettings={path:q.path||'/',headers:{Host:q.host||q.sni||u.hostname}};
    if(st.network==='grpc')st.grpcSettings={serviceName:q.serviceName||'',multiMode:q.mode==='multi'};
    return {
        protocol:'vless',
        settings:{vnext:[{
            address:u.hostname,
            port:Number(u.port),
            users:[{
                id:u.auth,
                encryption:q.encryption||'none',
                flow:q.flow||''
            }]
        }]},
        streamSettings:st
    };
}
function canonical(raw){
    if(typeof raw!=='string'||raw.length>65536)fail('Размер профиля превышен');
    var o;
    if(/^vless:\/\//i.test(raw.trim()))o=parseLink(raw.trim());else{
        var j=JSON.parse(raw);
        if(j.outbounds){
            if(!Array.isArray(j.outbounds)||j.outbounds.length!==1)fail('Нужен JSON с одним VLESS outbound');
            o=j.outbounds[0];
        }else o=j;
    }
    if(!o||o.protocol!=='vless'||!o.settings||!Array.isArray(o.settings.vnext)||o.settings.vnext.length!==1)fail('Нужен один VLESS endpoint');
    var v=o.settings.vnext[0],u=v.users&&v.users[0];
    if(!u||v.users.length!==1||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(u.id))fail('Неверный UUID');
    if(u.encryption&&u.encryption!=='none')fail('Неподдерживаемое VLESS encryption');
    var h=host(v.address),p=Number(v.port);
    if(!isFinite(p)||p<1||p>65535||Math.floor(p)!==p)fail('Неверный порт');
    var s=o.streamSettings||{},n=s.network||'tcp',sec=s.security;
    if(n==='raw')n='tcp';
    if(['tcp','xhttp','grpc','ws'].indexOf(n)<0||['tls','reality'].indexOf(sec)<0)fail('Поддерживаются TCP/XHTTP/gRPC/WS с TLS или REALITY');
    var st={
        network:n,
        security:sec,
        sockopt:{interface:'wlan0'}
    },user={id:u.id,encryption:'none'};
    if(u.flow){
        if(n!=='tcp'||u.flow!=='xtls-rprx-vision')fail('Недопустимый flow');
        user.flow=u.flow;
    }
    if(sec==='tls'){
        var t=s.tlsSettings||{};
        if(t.allowInsecure)fail('Небезопасный TLS запрещён');
        st.tlsSettings={
            serverName:host(t.serverName||h),
            fingerprint:string(t.fingerprint||'chrome',64),
            allowInsecure:false
        };
        if(t.alpn){
            if(!Array.isArray(t.alpn)||t.alpn.some(function(a){
                return ['h2','http/1.1'].indexOf(a)<0;
            }))fail('Неверный ALPN');
            st.tlsSettings.alpn=t.alpn;
        }
    }
else{
        var r=s.realitySettings||{},key=string(r.password||r.publicKey||'',128);
        if(!/^[A-Za-z0-9_-]{43}=?$/.test(key))fail('Неверный ключ REALITY');
        var sid=string(r.shortId||'',16);
        if(!/^([a-f0-9]{2}){0,8}$/i.test(sid))fail('Неверный shortId');
        st.realitySettings={
            serverName:host(r.serverName),
            fingerprint:string(r.fingerprint||'chrome',64),
            password:key,
            shortId:sid,
            spiderX:string(r.spiderX||'',1024)
        };
    }
    if(n==='xhttp'){
        var x=s.xhttpSettings||{};
        st.xhttpSettings={
            host:host(x.host||(st.tlsSettings||st.realitySettings).serverName),
            path:string(x.path||'/',2048),
            mode:mode(x.mode||'auto')
        };
        if(x.extra)st.xhttpSettings.extra=extra(x.extra);
    }
    if(n==='ws'){
        var w=s.wsSettings||{};
        st.wsSettings={path:string(w.path||'/',2048),headers:{Host:host((w.headers||{}).Host||h)}};
    }
    if(n==='grpc'){
        var g=s.grpcSettings||{};
        st.grpcSettings={serviceName:string(g.serviceName||'',512),multiMode:g.multiMode===true};
    }
    return {
        host:h,
        port:p,
        network:n,
        security:sec,
        config:{
            log:{
                loglevel:'warning',
                access:'none',
                error:'/media/developer/xray-vpn/log/error.log'
            },
            inbounds:[{
                tag:'tun-in',
                protocol:'tun',
                settings:{
                    name:'xray0',
                    mtu:1500,
                    gateway:['198.18.0.1/30'],
                    autoOutboundsInterface:'wlan0',
                    autoSystemDnsToGateway:false
                }
            }],
            outbounds:[{
                tag:'vpn',
                protocol:'vless',
                settings:{vnext:[{
                    address:h,
                    port:p,
                    users:[user]
                }]},
                streamSettings:st
            }]
        }
    };
}
module.exports={canonical:canonical,host:host};
