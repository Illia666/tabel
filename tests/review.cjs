const fs = require("node:fs"), vm = require("node:vm"), assert = require("node:assert/strict");
const source = fs.readFileSync(__dirname+"/../Code.gs","utf8");
const app = fs.readFileSync(__dirname+"/../js/app.js","utf8");
assert.equal(JSON.parse(app.match(/^const GOOGLE_APPS_SCRIPT_CODE = (.*);$/m)[1]),source);
const sheets = {}, props = {}, synced = [];
let serial = 0;
const ss = {
  getSheets:()=>Object.values(sheets),
  getSheetByName:name=>sheets[name],
  insertSheet(name){
    const rows = [], hidden = [];
    // Formatting methods are chainable. Keep real values and verify range sizes.
    const chain = obj => new Proxy(obj,{get(target,key,proxy){
      return key in target ? target[key] : () => proxy;
    }});
    return sheets[name] = chain({
      appendRow:r=>rows.push(r),getLastRow:()=>rows.length,
      getLastColumn:()=>Math.max(0,...Array.from(rows,r=>r?.length||0)),
      hideRows(first,n){for(let i=first;i<first+n;i++) hidden[i-1]=true;},
      showRows(first,n){for(let i=first;i<first+n;i++) hidden[i-1]=false;},
      isRowHiddenByUser(i){return !!hidden[i-1];},
      deleteRows(first,n){rows.splice(first-1,n);hidden.splice(first-1,n);},
      insertRowsBefore(first,n){
        rows.splice(first-1,0,...Array.from({length:n},()=>[]));
        hidden.splice(first-1,0,...Array(n).fill(false));
      },
      getMaxColumns:()=>60,getMaxRows:()=>1000,
      getRange(i,j,n=1,m=1){
        const range=chain({
          clearContent(){return range.setValues(Array.from({length:n},()=>Array(m).fill("")));},
          setValues(values){
            assert.equal(values.length,n);
            values.forEach((row,k)=>{
              assert.equal(row.length,m);
              row.forEach((v,l)=>{(rows[i-1+k]??=[])[j-1+l]=v;});
            });
            return range;
          },
          setValue(v){(rows[i-1]??=[])[j-1]=v;return range;},
          getValues(){return Array.from({length:n},(_,k)=>Array.from({length:m},(_,l)=>rows[i-1+k]?.[j-1+l]??""));}
        });
        return range;
      }
    });
  }
};
const ctx = vm.createContext({
  Utilities:{getUuid:()=>String(++serial),formatDate:()=>"2026-12-14 10:00"},
  Session:{getScriptTimeZone:()=>"Europe/Kyiv"},
  SpreadsheetApp:{BorderStyle:{SOLID_MEDIUM:1},flush(){},getActiveSpreadsheet:()=>ss},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})}
});
vm.runInContext(source,ctx);
const writeReport=ctx.handleSync;
Object.assign(ctx,{
  jsonOut:o=>o, getPinValue:id=>id, checkPin:(key,p,allowed)=>allowed.includes(p)?"":"pin",
  dlProps_:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v,getProperties:()=>props}),
  handleSync:(s,book,dept)=>{if(ctx.fail)throw Error("sync failure");const result=writeReport(s,book,dept);synced.push(s);return result;}
});
function post(body){return ctx.doPost({postData:{contents:JSON.stringify(body)}});}
module.exports={post,synced};
if(require.main===module){
  const snapshot={month:11,year:2026,halfMode:"full",employees:[{id:"a",name:"Test"}],records:{a:{1:"Р",2:"В"}},holidays:[],notes:{a:{1:"x".repeat(41000),2:"x".repeat(41000)}},signerHead:"A"};
  const request=(action,extra={})=>post({deptId:"d08",pin:"d08",periodLabel:"грудень 2026",action,...extra});
  const hr={pin:"d10"}, submit=()=>request("tsSubmit",{snapshot}), info=()=>request("dlStatus").review;
  assert.equal(request("sync").status,"error");
  assert.equal(request("tsExport").status,"error");
  assert.equal(submit().status,"ok");
  assert.equal(submit().status,"error");
  const old=info().version;
  assert.equal(request("tsApprove",{version:old}).status,"pin");
  assert.equal(request("tsExport").status,"error");
  assert.equal(request("tsWithdraw",{version:old}).status,"ok");
  assert.equal(submit().status,"ok");
  assert.equal(request("tsApprove",{...hr,version:old}).status,"error");
  assert.equal(request("tsReturn",{...hr,version:info().version,reason:"fix"}).status,"ok");
  assert.equal(info().reason,"fix");
  assert.equal(request("tsExport").status,"error");
  assert.equal(submit().status,"ok");
  const approval={...hr,version:info().version,snapshot:{}};
  ctx.fail=true;
  assert.equal(request("tsApprove",approval).status,"error");
  assert.equal(info().stage,"pending");
  ctx.fail=false;
  const decision=request("tsApprove",approval);
  assert.equal(decision.status,"ok",decision.message);
  assert.equal(sheets[ctx.findDept("d08").sheetName].getRange(1,1).getValues()[0][0],"#2026-12");
  const totals=request("overview",hr).rows.find(r=>r.id==="d08");
  assert.equal(totals.worked,1);
  assert.equal(totals.leave,1);
  assert.equal(totals.review.stage,"approved");
  assert.equal(request("tsApprove",approval).status,"error");
  assert.equal(synced.length,1);
  assert.equal(synced[0].notes.a[2],snapshot.notes.a[2]);
  assert.equal(request("tsExport").snapshot.signerHead,"A");
  assert.equal(request("tsWithdraw",approval).status,"error");
  assert.equal(request("tsExport",{periodLabel:"грудень 2026 (1-15)"}).status,"error");
  assert.equal(request("tsExport",{deptId:"d01",pin:"d01"}).status,"error");
  const half={periodLabel:"грудень 2026 (1-15)"};
  snapshot.halfMode="first_half";
  snapshot.records.a[16]="Р";
  assert.equal(request("tsSubmit",{...half,snapshot}).status,"ok");
  const pending=request("tsReview",{...half,...hr});
  assert.equal(pending.snapshot.records.a[16],undefined);
  assert.equal(request("tsApprove",{...half,...hr,version:pending.review.version}).status,"ok");
  assert.equal(request("overview",{...half,...hr}).rows.find(r=>r.id==="d08").worked,1);
  assert.equal(request("tsExport").snapshot.halfMode,"full");
  assert.equal(request("tsRevoke",{version:approval.version}).status,"pin");
  assert.equal(request("tsRevoke",{...hr,version:old}).status,"error");
  assert.equal(request("tsRevoke",approval).status,"ok");
  const report=sheets[ctx.findDept("d08").sheetName];
  assert(report.isRowHiddenByUser(1));
  assert(!report.isRowHiddenByUser(5));
  assert(report.isRowHiddenByUser(17));
  assert(!report.isRowHiddenByUser(report.getLastRow()));
  report.showRows(1,report.getLastRow());
  assert.equal(info().stage,"revoked");
  assert(report.isRowHiddenByUser(17));
  assert.equal(request("tsExport").status,"error");
  assert.equal(request("tsRevoke",approval).status,"error");
  assert.equal(request("tsExport",half).status,"ok");
  assert.equal(ctx.sentStamps(ss,"грудень 2026")[7],"");
  assert.equal(sheets["Сумарний"].getRange(2,3).getValues()[0][0],"");
  assert.match(sheets[ctx.findDept("d08").sheetName].getRange(5,1).getValues()[0][0],/СКАСОВАНО/);
  assert.equal(request("tsWithdraw",{version:old}).status,"error");
  assert.equal(request("tsWithdraw",{version:approval.version}).status,"ok");
  assert.equal(info().stage,"withdrawn");
  assert.equal(request("tsWithdraw",{version:approval.version}).status,"error");
  assert.equal(request("tsExport").status,"error");
  assert.equal(request("tsExport",half).status,"ok");
  snapshot.halfMode="full";
  assert.equal(submit().status,"ok");
  assert.equal(request("tsApprove",{...hr,version:info().version}).status,"ok");
  assert.equal(request("tsRevoke",approval).status,"error");
  assert.equal(request("tsExport").status,"ok");
  assert.equal(request("overview",hr).rows.find(r=>r.id==="d08").worked,2);
  assert(!report.isRowHiddenByUser(17));
  assert.equal(request("tsExport",half).status,"ok");
  console.log("Workflow checks passed");
}
