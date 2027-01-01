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
    const rows = [], hidden = [], hiddenColumns = [];
    // Formatting methods are chainable. Keep real values and verify range sizes.
    const chain = obj => new Proxy(obj,{get(target,key,proxy){
      return key in target ? target[key] : () => proxy;
    }});
    return sheets[name] = chain({
      getDataRange:()=>({getValues:()=>rows}),
      appendRow:r=>rows.push(r),getLastRow:()=>rows.length,
      getLastColumn:()=>Math.max(0,...Array.from(rows,r=>r?.length||0)),
      hideColumns(i){hiddenColumns[i]=true;},
      showColumns(i){hiddenColumns[i]=false;},
      isColumnHiddenByUser(i){return !!hiddenColumns[i];},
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
  const mail=[];
  ctx.MailApp={getRemainingDailyQuota:()=>10,sendEmail:(...args)=>mail.push(args)};
  props.DLperson_d08=JSON.stringify({name:"Tester",enabled:true,email:"tester@example.invalid"});
  assert.equal(ctx.notifyDecision_(ctx.findDept("d08"),"грудень 2026","approved"),"off");
  props.DLdecisions="1";
  const snapshot={month:11,year:2026,halfMode:"full",employees:[{id:"a",name:"Test"}],records:{a:{1:"Р",2:"В"}},holidays:[],notes:{a:{1:"x".repeat(41000),2:"x".repeat(41000)}},signerHead:"A"};
  const request=(action,extra={})=>post({deptId:"d08",pin:"d08",periodLabel:"грудень 2026",action,...extra});
  const hr={pin:"d10"}, submit=()=>request("tsSubmit",{snapshot}), info=()=>request("dlStatus").review;
  const draft={employees:snapshot.employees,records:{"2026-12":snapshot.records},notes:{},holidays:{},signerHead:"A"};
  const save=(deptData,periodLabel="грудень 2026")=>request("save",{deptData,periodLabel,force:true});
  assert.equal(save(draft).status,"ok");
  const modified=structuredClone(draft);
  modified.records["2026-12"].a[1]="ВД";
  assert.equal(request("sync").status,"error");
  assert.equal(request("tsExport").status,"error");
  assert.equal(submit().status,"ok");
  assert.equal(submit().status,"error");
  const old=info().version;
  assert.equal(save(modified).status,"locked");
  assert.equal(save({...draft,hours:{"2026-12":{a:{1:5}}}},"січень 2027").status,"locked");
  assert.equal(save(modified,"січень 2027").status,"locked");
  assert.equal(save({...draft,notes:{"2026-12":{a:{1:"note"}}}},"січень 2027").status,"locked");
  assert.equal(save({...draft,holidays:{"2026-12":[5]}},"січень 2027").status,"locked");
  assert.equal(save({...draft,records:{...draft.records,"2027-01":{a:{1:"ВД"}}}},"січень 2027").status,"ok");
  assert.equal(save({...draft,signerHead:"B"}).status,"locked");
  assert.equal(request("dlStatus").locks["2026-12"],31);
  assert.equal(request("tsApprove",{version:old}).status,"pin");
  assert.equal(request("tsExport").status,"error");
  assert.equal(request("tsWithdraw",{version:old}).status,"ok");
  assert.equal(submit().status,"ok");
  assert.equal(request("tsApprove",{...hr,version:old}).status,"error");
  const returned=info().version;
  const comments=[{id:"a",day:1,text:"Перевірте години"}];
  assert.equal(request("tsReturn",{...hr,version:returned,comments:[{id:"bad",day:1,text:"x"}]}).status,"error");
  assert.equal(request("tsReturn",{...hr,version:returned,comments,reason:"fix"}).notice,"sent");
  assert.equal(info().comments[0].text,comments[0].text);
  assert.equal(mail.length,1);
  assert.equal(mail[0][0],"tester@example.invalid");
  assert(!mail[0][2].includes(comments[0].text));
  snapshot.hours={a:{1:6.5,2:4}};
  assert.equal(info().reason,"fix");
  assert.equal(save(modified).status,"ok");
  assert.equal(save(draft).status,"ok");
  assert.equal(request("tsExport").status,"error");
  assert.equal(submit().status,"ok");
  const archive=request("tsVersion",{version:returned});
  assert.equal(archive.versions.length,3);
  assert.equal(archive.snapshot.hours.a[1],8);
  assert.equal(archive.review.comments[0].text,comments[0].text);
  assert.equal(request("tsVersion",{version:returned,deptId:"d01",pin:"d01"}).status,"error");
  const compare=request("tsReview",hr);
  assert.equal(compare.previous.hours.a[1],8);
  assert.equal(compare.snapshot.hours.a[1],6.5);
  assert.equal(compare.snapshot.hours.a[2],0);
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
  assert.equal(mail.length,2);
  assert.equal(decision.notice,"sent");
  assert.equal(sheets[ctx.findDept("d08").sheetName].getRange(17,45).getValues()[0][0],6.5);
  ctx.MailApp.getRemainingDailyQuota=()=>0;
  assert.equal(save(modified).status,"locked");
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
  assert.equal(request("tsApprove",{...half,...hr,version:pending.review.version}).notice,"failed");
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
  assert.equal(request("dlStatus").locks["2026-12"],15);
  assert.equal(save(modified).status,"locked");
  const second=structuredClone(draft);
  second.records["2026-12"].a[16]="ВД";
  assert.equal(save(second).status,"ok");
  assert(report.isRowHiddenByUser(17));
  assert.equal(request("tsExport").status,"error");
  assert.equal(request("tsRevoke",approval).status,"error");
  assert.equal(request("tsExport",half).status,"ok");
  assert.equal(ctx.sentStamps(ss,"грудень 2026")[7],"");
  assert.equal(sheets["Сумарний"].getRange(2,3).getValues()[0][0],"");
  assert.match(sheets[ctx.findDept("d08").sheetName].getRange(5,1).getValues()[0][0],/СКАСОВАНО/);
  assert.equal(request("tsWithdraw",{version:old}).status,"error");
  assert.equal(request("tsWithdraw",{version:approval.version}).status,"ok");
  const summary=sheets["Зведення"], totalsSheet=sheets["Сумарний"];
  const halfStart=report.getRange(1,1,report.getLastRow(),1).getValues().findIndex(r=>r[0]==="#2026-12-1")+1;
  assert(halfStart>17);
  for(const row of [1,5,17]) assert(report.isRowHiddenByUser(row));
  assert(!report.isRowHiddenByUser(halfStart));
  assert(totalsSheet.isRowHiddenByUser(2));
  assert(!totalsSheet.isRowHiddenByUser(3));
  assert(summary.isColumnHiddenByUser(3));
  assert(!summary.isColumnHiddenByUser(4));
  report.showRows(5,1);
  assert.equal(request("dlStatus",{refreshReport:true}).review.stage,"withdrawn");
  assert(report.isRowHiddenByUser(5));
  ctx.updateSummary(ss,ctx.findDept("d01"),"грудень 2026","test");
  assert.equal(request("dlStatus",{refreshReport:true}).review.stage,"withdrawn");
  assert(!summary.isColumnHiddenByUser(3));
  assert.equal(ctx.sentStamps(ss,"грудень 2026")[0],"test");
  assert.equal(request("tsWithdraw",{version:approval.version}).status,"error");
  assert.equal(request("tsExport").status,"error");
  assert.equal(request("tsExport",half).status,"ok");
  snapshot.halfMode="full";
  assert.equal(submit().status,"ok");
  assert.equal(request("tsApprove",{...hr,version:info().version}).status,"ok");
  assert.equal(request("tsRevoke",approval).status,"error");
  assert.equal(request("tsExport").status,"ok");
  assert.equal(request("overview",hr).rows.find(r=>r.id==="d08").worked,2);
  assert(!totalsSheet.isRowHiddenByUser(2));
  assert(!report.isRowHiddenByUser(17));
  assert.equal(request("tsExport",half).status,"ok");
  // Виправлення кадрами перед погодженням
  assert.equal(request("tsRevoke",{...hr,version:info().version}).status,"ok");
  assert.equal(submit().status,"ok");
  const sent=request("tsReview",hr), fixed=structuredClone(sent.snapshot);
  fixed.records.a[2]="В"; fixed.hours.a[2]=0;
  const payload={version:sent.review.version,snapshot:fixed};
  assert.equal(request("tsApproveEdited",payload).status,"pin");
  assert.equal(request("tsApproveEdited",{...hr,...payload,snapshot:{...fixed,employees:[]}}).status,"error");
  assert.equal(request("tsApproveEdited",{...hr,...payload}).status,"ok");
  assert.equal(info().stage,"approved");
  assert.equal(request("tsExport").snapshot.records.a[2],"В");
  const after=request("tsReview",hr);
  assert.equal(after.previous.records.a[2],sent.snapshot.records.a[2]);
  assert.equal(request("tsApproveEdited",{...hr,...payload}).status,"error");
  // Хто відсутній
  assert.equal(request("dayStatus",{date:"2026-12-01"}).status,"pin");
  assert.equal(request("dayStatus",{...hr,date:"x"}).status,"error");
  const absent=structuredClone(draft);
  absent.vacations=[{empId:"a",code:"В",from:"2027-03-01",to:"2027-03-05"}];
  assert.equal(request("save",{deptId:"d02",pin:"d02",deptData:absent,periodLabel:"березень 2027",force:true}).status,"ok");
  const day=request("dayStatus",{...hr,date:"2027-03-02"});
  assert.equal(day.people.filter(p=>p.code==="В").length,1);
  assert(day.missing.length>0);
  console.log("Workflow checks passed");
}
