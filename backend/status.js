'use strict';
// Read-only status path shared by HTTP, HTTPS and CLI. Never spawns a process.
var fs = require('fs');
function read(file) {
    try { return fs.readFileSync(file, 'utf8'); } catch (e) { return ''; }
}
function profile(file) {
    var p = JSON.parse(read(file));
    var o = p && p.config && p.config.outbounds && p.config.outbounds[0];
    var v = o && o.settings && o.settings.vnext && o.settings.vnext[0];
    if (!p || typeof p.name !== 'string' || !p.name || !o || o.protocol !== 'vless' ||
        !v || typeof v.address !== 'string' || !v.users || !v.users[0] ||
        typeof v.users[0].id !== 'string') throw Error('Повреждённый профиль');
    return p;
}
function list(dir) {
    var names;
    try { names = fs.readdirSync(dir); } catch (e) { return []; }
    return names.filter(function (name) {
        return /^(original|[a-f0-9]{24})\.json$/.test(name);
    }).map(function (name) {
        var id = name.slice(0, -5);
        try { return {id:id, name:profile(dir+'/'+name).name}; }
        catch (e) { return {id:id, name:'Повреждённый профиль ('+id+')', corrupt:true}; }
    });
}
function autoEnabled(hook) {
    try { return !!(fs.statSync(hook).mode & 73); } catch (e) { return false; }
}
function collect(base, opts) {
    opts = opts || {};
    var proc = opts.proc || '/proc', sys = opts.sys || '/sys';
    var s = base+'/state', d = base+'/ui', desired = fs.existsSync(s+'/enabled');
    var state = read(s+'/status').trim() || 'DIRECT';
    var spid=read(s+'/supervisor.pid').trim(), supervised=false;
    if (/^[1-9][0-9]*$/.test(spid) && Number(spid)>1) {
        var argv=read(proc+'/'+spid+'/cmdline').split('\u0000');
        supervised=argv.indexOf(base+'/bin/xray-vpn')>=0 && argv.indexOf('supervisor')>=0;
    }
    var pid = read(s+'/xray.pid').trim(), alive = false, ram = 0;
    if (/^[1-9][0-9]*$/.test(pid)) {
        try { alive = fs.readlinkSync(proc+'/'+pid+'/exe') === base+'/bin/xray'; } catch (e) {}
        if (alive) ram = Number((read(proc+'/'+pid+'/status').match(/VmRSS:\s*(\d+)/)||[])[1])||0;
    }
    // /proc/net/route is little-endian IPv4. Both /1 routes must exist on TUN.
    if (state === 'CONNECTED') {
        var routes = read(proc+'/net/route').split('\n').map(function (row) { return row.trim().split(/\s+/); });
        var half = function (dest) { return routes.some(function (r) { return r[0]==='xray0' && r[1]===dest && r[7]==='00000080' && (parseInt(r[3],16)&1); }); };
        if (!supervised || !alive || !half('00000000') || !half('00000080') || !desired) state = 'DEGRADED';
    }
    var v = {};
    if (fs.existsSync(base+'/config/client.json')) {
        try { v = JSON.parse(read(base+'/config/client.json')).outbounds[0].settings.vnext[0]; }
        catch (e) { state = 'DEGRADED'; }
    }
    var ip = read(s+'/server.ip').trim();
    return {state:state, desired:desired, supervisorRunning:supervised, autostart:autoEnabled(opts.hook||'/var/lib/webosbrew/init.d/95-xray-vpn'),
        domain:v.address||'', endpoint:v.address?((state==='CONNECTED'&&ip?ip:v.address)+':'+v.port):'',
        publicIP:state==='CONNECTED'?read(s+'/public.ip').trim():'', ramKB:ram,
        rx:Number(read(sys+'/class/net/xray0/statistics/rx_bytes'))||0,
        tx:Number(read(sys+'/class/net/xray0/statistics/tx_bytes'))||0,
        since:Number(read(s+'/connected.since'))||0, profiles:list(d+'/profiles'),
        active:read(d+'/active').trim(), notifications:fs.existsSync(s+'/notifications')};
}
exports.collect=collect;
exports.profile=profile;
exports.autoEnabled=autoEnabled;
