'use strict';
// Durable replacement of private files; used for profiles and activation journal.
var fs=require('fs'), crypto=require('crypto'), path=require('path');
function syncDir(p){
    var fd=fs.openSync(path.dirname(p),'r');
    try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
}
function write(p,s){
    var t=p+'.new-'+crypto.randomBytes(8).toString('hex'),fd;
    try{
        fd=fs.openSync(t,'wx',384);
        var b=new Buffer(s,'utf8'),n=0;
        while(n<b.length){var w=fs.writeSync(fd,b,n,b.length-n,null);if(!w)throw Error('Ошибка записи');n+=w;}
        fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
        fs.renameSync(t,p);syncDir(p);
    }finally{
        if(fd!==undefined)fs.closeSync(fd);
        try{fs.unlinkSync(t);}catch(e){if(e.code!=='ENOENT')throw e;}
    }
}
function remove(p){
    try{fs.unlinkSync(p);}catch(e){if(e.code==='ENOENT')return;throw e;}
    syncDir(p);
}
function read(p){try{return fs.readFileSync(p,'utf8');}catch(e){return '';}}
function begin(base,old,active){
    write(base+'/state/activation.json',JSON.stringify({pid:process.pid,
        boot:read('/proc/sys/kernel/random/boot_id').trim(),old:old,active:active}));
}
function recover(base,proc){
    proc=proc||'/proc';
    var p=base+'/state/activation.json';
    if(!fs.existsSync(p))return false;
    var j=JSON.parse(fs.readFileSync(p,'utf8'));
    if(!j||typeof j.old!=='string'||typeof j.active!=='string'||typeof j.pid!=='number'||
        j.pid<2||Math.floor(j.pid)!==j.pid||typeof j.boot!=='string')throw Error('Invalid activation journal');
    var boot=read(proc+'/sys/kernel/random/boot_id').trim();
    // An active controller owns the journal; do not interfere with its trial.
    var cmd=read(proc+'/'+j.pid+'/cmdline');
    if((!boot||!j.boot||boot===j.boot)&&cmd.indexOf(base+'/ui/controller.js\u0000')!==-1)return false;
    // Uncommitted selection from an interrupted controller or previous boot.
    if(j.old){JSON.parse(j.old);write(base+'/config/client.json',j.old);}
    else remove(base+'/config/client.json');
    write(base+'/ui/active',j.active);
    remove(p);
    return true;
}
exports.write=write;
exports.remove=remove;
exports.begin=begin;
exports.recover=recover;
