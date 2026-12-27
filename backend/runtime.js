'use strict';
// Print only endpoint fields, or create a private runtime configuration.
var fs=require('fs'), model=require('./model'), a=process.argv.slice(2);
if(a[0]==='recover'){
    require('./storage').recover(a[1],a[2]);
    process.exit(0);
}
var c=JSON.parse(fs.readFileSync(a[1],'utf8'));
var o=c.outbounds[0],v=o.settings.vnext[0], h=model.host(v.address),p=Number(v.port);
if(o.protocol!=='vless'||p<1||p>65535||p%1!==0)throw Error('Invalid endpoint');
if(a[0]==='endpoint'){
    console.log(h+' '+p);
}
else if(a[0]==='runtime'){

    v.address=model.host(a[2]);

    if(!/^(wlan0|wlan1|eth0)$/.test(a[3]))throw Error('Invalid interface');

    o.streamSettings=o.streamSettings||{};
    o.streamSettings.sockopt=o.streamSettings.sockopt||{};
    o.streamSettings.sockopt.interface=a[3];
  // Older saved profiles retain their original config; only runtime drops the open proxy.

    c.inbounds=c.inbounds.filter(function(i){
        return i.protocol==='tun';
    });

    if(c.inbounds.length!==1)throw Error('Expected one TUN inbound');

    c.inbounds.forEach(function(i){
        if(i.protocol==='tun'&&i.settings&&typeof i.settings.autoOutboundsInterface==='string')i.settings.autoOutboundsInterface=a[3];
    });

    fs.writeFileSync(a[4],JSON.stringify(c),{mode:384});
}else throw Error('Invalid action');
