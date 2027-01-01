// ===== Табель П-5: аркуш на підрозділ, збереження даних, зведення =====
var DEPARTMENTS = [
  { id: "d01", name: "Департамент розвитку сімейних форм виховання та усиновлення", short: "Сімейні форми та усиновлення" },
  { id: "d02", name: "Департамент надання соціальної підтримки у сфері захисту прав дітей", short: "Соціальна підтримка" },
  { id: "d03", name: "Департамент моніторингу та захисту прав дітей", short: "Моніторинг та захист прав" },
  { id: "d04", name: "Управління координації та методичного забезпечення з питань захисту прав дітей", short: "Координація та методзабезпечення" },
  { id: "d05", name: "Відділ запобігання дитячій бездоглядності та насильству стосовно дітей", short: "Запобігання бездоглядності" },
  { id: "d06", name: "Управління фінансового забезпечення, бухгалтерського обліку та звітності", short: "Фінанси та бухоблік" },
  { id: "d07", name: "Управління документообігу", short: "Документообіг" },
  { id: "d08", name: "Управління стратегічного розвитку, аналізу робочих процесів та міжнародного співробітництва", short: "Стратегічний розвиток" },
  { id: "d09", name: "Управління правового забезпечення", short: "Правове забезпечення" },
  { id: "d10", name: "Відділ управління персоналом", short: "Управління персоналом" },
  { id: "d11", name: "Відділ з питань цифрового розвитку та інновацій, цифрових трансформацій і цифровізації", short: "Цифровий розвиток" },
  { id: "d12", name: "Відділ матеріально-технічного та господарського забезпечення", short: "МТ та господарське забезпечення" },
  { id: "d13", name: "Сектор з кіберзахисту", short: "Кіберзахист" },
  { id: "d14", name: "Сектор внутрішнього аудиту", short: "Внутрішній аудит" },
  { id: "d15", name: "Сектор з питань публічних закупівель", short: "Публічні закупівлі" },
  { id: "d16", name: "Сектор з питань запобігання корупції", short: "Запобігання корупції" },
  { id: "d17", name: "Головний спеціаліст з мобілізаційної роботи", short: "Мобілізаційна робота" },
  { id: "d18", name: "Головний спеціаліст з режимно-секретної роботи", short: "Режимно-секретна робота" },
  { id: "d19", name: "Головний спеціаліст з охорони праці та цивільного захисту", short: "Охорона праці та ЦЗ" }
];

var SYNC_CHUNK = 40000;

// ---- Налаштування нагадувань і резервних копій ----
var BACKUP_FOLDER = "Резервні копії табеля";   // папка в Google Диску
var BACKUP_KEEP = 30;                          // скільки останніх копій зберігати
var MONTHS_NOM = ["січень", "лютий", "березень", "квітень", "травень", "червень", "липень", "серпень", "вересень", "жовтень", "листопад", "грудень"];

// ---------- PIN-коди підрозділів (перевіряються на сервері) ----------
// Кадрова панель і друк усіх підрозділів доступні за PIN відділу управління персоналом (d10).
// PIN-коди зберігаються у властивостях скрипта, а НЕ в коді.
// Один раз запустіть у редакторі функцію setupPins і перепишіть коди з журналу виконання.
var ADMIN_DEPT = "d10";

function setupPins() {
  var props = PropertiesService.getScriptProperties();
  var ids = DEPARTMENTS.map(function (d) { return d.id; }).concat(["head"]);
  var used = {};
  ids.forEach(function (id) {
    var pin;
    do {
      var n = parseInt(Utilities.getUuid().replace(/-/g, "").substring(0, 8), 16) % 1000000;
      pin = ("000000" + n).slice(-6);
    } while (used[pin]);
    used[pin] = true;
    props.setProperty("PIN_" + id, pin);
    Logger.log(id + ": " + pin);
  });
}

function getPinValue(id) {
  return PropertiesService.getScriptProperties().getProperty("PIN_" + id) || "";
}

// Повертає "" якщо PIN вірний, інакше текст помилки. Після 10 невдалих спроб — блокування на 10 хвилин.
function checkPin(key, pin, allowed) {
  var cache = CacheService.getScriptCache();
  var ck = "pinfail_" + key;
  var fails = Number(cache.get(ck) || 0);
  if (fails >= 10) return "Забагато невдалих спроб. Спробуйте через 10 хвилин";
  if (!pin) return "Введіть PIN-код";
  for (var i = 0; i < allowed.length; i++) {
    if (allowed[i] && String(allowed[i]) === String(pin)) { cache.remove(ck); return ""; }
  }
  cache.put(ck, String(fails + 1), 600);
  return "Невірний PIN-код";
}

function jsonOut(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function findDept(id) {
  for (var i = 0; i < DEPARTMENTS.length; i++) {
    if (DEPARTMENTS[i].id === id) {
      var n = String(i + 1);
      if (n.length < 2) n = "0" + n;
      return { id: id, index: i, name: DEPARTMENTS[i].name, sheetName: (n + " " + DEPARTMENTS[i].short).substring(0, 99) };
    }
  }
  return null;
}

function protectWarn(sh) {
  try {
    if (!sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) {
      sh.protect().setWarningOnly(true).setDescription("Заповнюється автоматично програмою «Табель»");
    }
  } catch (err) { /* не критично */ }
}

// ---------- Збереження даних підрозділу (прихований аркуш _data) ----------
function getDataSheet(ss) {
  var sh = ss.getSheetByName("_data");
  if (sh) return sh;
  sh = ss.insertSheet("_data");
  sh.getRange(1, 1, 1, 4).setValues([["dept", "updatedAt", "part", "json"]]);
  try {
    var all = ss.getSheets();
    if (all.length > 1) ss.setActiveSheet(all[0]);
    sh.hideSheet();
  } catch (err) { /* не критично: аркуш залишиться видимим */ }
  return sh;
}

function readDept(ss, deptId) {
  var sh=ss.getSheetByName("_data");
  if(!sh)return null;
  var vals=sh.getDataRange().getValues(), versions=new Map();
  for(var i=1;i<vals.length;i++){
    var row=vals[i];
    if(String(row[0])!==deptId)continue;
    var rev=String(row[1]);
    if(!versions.has(rev))versions.set(rev,[]);
    versions.get(rev).push({n:Number(row[2]),t:String(row[3])});
  }
  if(!versions.size)return null;
  var entries=Array.from(versions.entries()).reverse();
  for(var k=0;k<entries.length;k++){
    var parts=entries[k][1].sort(function(a,b){return a.n-b.n;});
    if(parts.some(function(p,n){return p.n!==n;}))continue;
    var json=parts.map(function(p){return p.t;}).join("");
    try{var value=JSON.parse(json);if(value&&Array.isArray(value.employees))return {updatedAt:entries[k][0],json:json};}catch(ignore){}
  }
  throw Error("Не вдалося прочитати дані підрозділу. Автоматичну заміну зупинено.");
}
function clearPrevious_(sh,id,limit){
  if(limit<2)return;
  var ids=sh.getRange(2,1,limit-1,1).getValues();
  for(var i=ids.length-1;i>=0;i--){
    if(String(ids[i][0])!==id)continue;
    var end=i;
    while(i>0&&String(ids[i-1][0])===id)i--;
    sh.deleteRows(i+2,end-i+1);
  }
}

function sameLeaveNorms_(before, after) {
  function snapshot(list) {
    return list.map(function(e) {
      return JSON.stringify([String(e.id), String(e.name), e.vacBase, e.vacExtra, e.vacDs, e.workYears]);
    }).sort().join("|");
  }
  return snapshot(before || []) === snapshot(after || []);
}
function saveDeptData(ss, deptId, deptData, baseRev, force, ownPin) {
  if (!deptData || typeof deptData !== "object") return { status: "error", message: "Немає даних для збереження" };
  var cur = readDept(ss, deptId);
  if (!ownPin) {
    var prior = cur ? JSON.parse(cur.json) : {};
    if (!sameLeaveNorms_(prior.employees, deptData.employees)) {
      return { status: "error", message: "Для зміни працівників або норм потрібен PIN підрозділу" };
    }
  }
  if (cur && !force && cur.updatedAt !== String(baseRev || "")) {
    return { status: "conflict", updatedAt: cur.updatedAt };
  }
  var json = JSON.stringify(deptData);
  var now = new Date().toISOString();
  var sh = getDataSheet(ss);
  var previousEnd=sh.getLastRow();
  var rows = [];
  for (var p = 0, idx = 0; p < json.length; p += SYNC_CHUNK, idx++) {
    rows.push([deptId, now, String(idx), json.substring(p, p + SYNC_CHUNK)]);
  }
  var start = sh.getLastRow() + 1;
  var need = start + rows.length - 1;
  if (sh.getMaxRows() < need) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows());
  var rng = sh.getRange(start, 1, rows.length, 4);
  rng.setNumberFormat("@");
  rng.setValues(rows);
  SpreadsheetApp.flush();
  try {clearPrevious_(sh,deptId,previousEnd);} catch(err){console.warn(err.message);}
  return { status: "ok", updatedAt: now };
}

function loadDeptData(ss, deptId) {
  var cur = readDept(ss, deptId);
  if (!cur) return { status: "ok", found: false };
  try {
    return { status: "ok", found: true, updatedAt: cur.updatedAt, data: JSON.parse(cur.json) };
  } catch (err) {
    return { status: "ok", found: false };
  }
}

// ---------- Зведення (хто надіслав табель) та Сумарний ----------
function updateSummary(ss, dept, periodLabel, stamp) {
  var sh = ss.getSheetByName("Зведення");
  if (!sh) {
    sh = ss.insertSheet("Зведення");
    sh.getRange(1, 1, 1, 2).setValues([["№", "Підрозділ"]]).setFontWeight("bold").setBackground("#e9eff7");
    var rows = [];
    for (var i = 0; i < DEPARTMENTS.length; i++) rows.push([i + 1, DEPARTMENTS[i].name]);
    sh.getRange(2, 1, rows.length, 2).setValues(rows);
    sh.getRange(rows.length + 3, 2).setValue("Зелений — табель надіслано (дата й час останньої синхронізації), червоний — ще не надіслано.").setFontStyle("italic");
    sh.setColumnWidth(1, 32);
    sh.setColumnWidth(2, 540);
    sh.setFrozenRows(1);
    sh.setFrozenColumns(2);
    protectWarn(sh);
  }
  var lastCol = sh.getLastColumn();
  var headers = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  var col = 0;
  for (var h = 2; h < headers.length; h++) {
    if (String(headers[h]) === periodLabel) { col = h + 1; break; }
  }
  if (!col) {
    col = lastCol + 1;
    sh.getRange(1, col).setNumberFormat("@").setValue(periodLabel).setFontWeight("bold").setBackground("#e9eff7").setHorizontalAlignment("center");
    sh.setColumnWidth(col, 125);
    sh.getRange(2, col, DEPARTMENTS.length, 1).setBackground("#fde2e2");
  }
  sh.showColumns(col);
  sh.getRange(dept.index + 2, col).setNumberFormat("@").setValue(stamp).setBackground("#dcfce7").setHorizontalAlignment("center");
}

function updateTotals(ss, dept, periodLabel, t, stamp) {
  var sh = ss.getSheetByName("Сумарний");
  if (!sh) {
    sh = ss.insertSheet("Сумарний");
    sh.getRange(1, 1, 1, 12).setValues([[
      "Період", "Підрозділ", "Працівників", "Відпрацьовано днів", "Навчальні відпустки", "Щорічні / адмін. відпустки",
      "Декретні", "Без збереження", "Тимчасова непрацездатність", "Відрядження", "Інші", "Оновлено"
    ]]).setFontWeight("bold").setBackground("#e9eff7").setWrap(true).setVerticalAlignment("middle");
    sh.setFrozenRows(1);
    sh.setColumnWidth(1, 130);
    sh.setColumnWidth(2, 420);
    protectWarn(sh);
  }
  var last = sh.getLastRow();
  var row = 0;
  if (last >= 2) {
    var keys = sh.getRange(2, 1, last - 1, 2).getValues();
    for (var i = 0; i < keys.length; i++) {
      if (String(keys[i][0]) === periodLabel && String(keys[i][1]) === dept.name) { row = i + 2; break; }
    }
  }
  if (!row) row = last + 1;
  sh.showRows(row,1);
  sh.getRange(row, 1, 1, 2).setNumberFormat("@");
  sh.getRange(row, 12).setNumberFormat("@");
  sh.getRange(row, 1, 1, 12).setValues([[
    periodLabel, dept.name, t.count, t.worked, t.study, t.leave, t.maternity, t.unpaid, t.sick, t.trip, t.other, stamp
  ]]);
}

// ---------- Точки входу ----------
// ---------- Кадрова панель: хто надіслав табель за період ----------
function sentStamps(ss, periodLabel) {
  var res = [];
  for (var i = 0; i < DEPARTMENTS.length; i++) res.push("");
  var sh = ss.getSheetByName("Зведення");
  if (!sh || sh.getLastColumn() < 3) return res;
  var hdr = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  var col = 0;
  for (var h = 2; h < hdr.length; h++) { if (String(hdr[h]) === periodLabel) { col = h + 1; break; } }
  if (!col) return res;
  var vals = sh.getRange(2, col, DEPARTMENTS.length, 1).getValues();
  for (var k = 0; k < vals.length; k++) res[k] = String(vals[k][0] || "");
  return res;
}

function handleOverview(ss, periodLabel) {
  var st = sentStamps(ss, periodLabel);
  var tot = {};
  var sh = ss.getSheetByName("Сумарний");
  if (sh && sh.getLastRow() >= 2) {
    var v = sh.getRange(2, 1, sh.getLastRow() - 1, 12).getValues();
    for (var i = 0; i < v.length; i++) { if (String(v[i][0]) === periodLabel) tot[String(v[i][1])] = v[i]; }
  }
  var rows = [];
  for (var d = 0; d < DEPARTMENTS.length; d++) {
    var t = tot[DEPARTMENTS[d].name];
    rows.push({
      id: DEPARTMENTS[d].id, name: DEPARTMENTS[d].name, sentAt: st[d],
      hasTotals: !!t, count: t ? t[2] : 0, worked: t ? t[3] : 0, study: t ? t[4] : 0, leave: t ? t[5] : 0,
      maternity: t ? t[6] : 0, unpaid: t ? t[7] : 0, sick: t ? t[8] : 0, trip: t ? t[9] : 0, other: t ? t[10] : 0
    });
  }
  return { status: "ok", rows: rows };
}

// ---------- Щоденна резервна копія таблиці ----------
function dailyBackup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var file = DriveApp.getFileById(ss.getId());
  var it = DriveApp.getFoldersByName(BACKUP_FOLDER);
  var folder = it.hasNext() ? it.next() : DriveApp.createFolder(BACKUP_FOLDER);
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
  file.makeCopy(ss.getName() + " - копія " + stamp, folder);
  var files = [];
  var fi = folder.getFiles();
  while (fi.hasNext()) files.push(fi.next());
  files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  for (var i = BACKUP_KEEP; i < files.length; i++) files[i].setTrashed(true);
}

// ---------- Запустіть ОДИН РАЗ вручну: створює розклад (щодня о 3:00 — резервна копія таблиці) ----------
function installTriggers() {
  var all = ScriptApp.getProjectTriggers();
  for (var i = 0; i < all.length; i++) {
    var fn = all[i].getHandlerFunction();
    if (fn === "dailyBackup") ScriptApp.deleteTrigger(all[i]);
  }
  ScriptApp.newTrigger("dailyBackup").timeBased().everyDays(1).atHour(3).create();
}

function doGet(e) {
  return jsonOut({ status: "ready", message: "Табель Apps Script активний (аркуш на підрозділ, збереження даних)" });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOut({ status: "error", message: "Порожній POST-запит" });
    }
    var data = JSON.parse(e.postData.contents);
    var action = data.action || "sync";
    if (["load","dlStatus","wfHistory","overview","headOverview","dlGet","dayStatus"].indexOf(action)<0) {
      if (!lock.tryLock(25000)) return jsonOut({status:"error",message:"Сервер зайнятий. Повторіть збереження за кілька секунд."});
      locked=true;
    }
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var pin = String(data.pin || "");
    if (["overview","dlGet","dlSave"].indexOf(action)>=0) {
      var pe = checkPin("__admin", pin, [getPinValue(ADMIN_DEPT)]);
      if (pe) return jsonOut({ status: "pin", message: pe });
      if(action!=="overview")return jsonOut(dlSettings_(data));
      return jsonOut(dlOverview_(ss, String(data.periodLabel || "")));
    }
    if (action === "headOverview" || action === "bonusAll" || action === "bonusApprove") {
      var ph = checkPin("__head", pin, [getPinValue("head")]);
      if (ph) return jsonOut({ status: "pin", message: ph });
      if (action === "headOverview") return jsonOut(dlOverview_(ss, String(data.periodLabel || "")));
      if (action === "bonusAll") return jsonOut(bonusAll(ss, String(data.period || "")));
      return jsonOut(bonusApprove(ss, data));
    }
    if (action === "dayStatus") {
      var pd = checkPin("__day", pin, [getPinValue(ADMIN_DEPT), getPinValue("head")]);
      if (pd) return jsonOut({ status: "pin", message: pd });
      return jsonOut(dayStatus_(ss, String(data.date || "")));
    }
    var dept = findDept(data.deptId);
    if (!dept) return jsonOut({ status: "error", message: "Невідомий підрозділ" });
    var pe2 = checkPin(dept.id, pin, [getPinValue(dept.id), getPinValue(ADMIN_DEPT)]);
    if (pe2) return jsonOut({ status: "pin", message: pe2 });

    var who=wfWho_(data,pin===String(getPinValue(dept.id))?dept.short:"Кадри");
    if(action==="wfHistory")return jsonOut(wfHistory_(ss,dept.id,data.offset));
    if(action==="wfCard")return jsonOut({status:"ok",items:bonusRows(getBonusSheet(ss)).filter(function(r){return String(r[1])===dept.id&&String(r[3])===String(data.employee);}).map(bonusObj)});
    if (action === "bonusLoad") return jsonOut(bonusLoad(ss, dept, String(data.period || "")));
    if (action === "bonusSave") return jsonOut(bonusSave(ss, dept, data));
    if (action === "bonusWithdraw") return jsonOut(bonusWithdraw(ss, dept, String(data.period || "")));
    if(action==="dlStatus"){
      var period=dlParse_(String(data.periodLabel||""));
      if(!period)return jsonOut({status:"error"});
      var sent=sentStamps(ss,period.label)[dept.index],first=dlProps_().getProperty(dlFirst_(period,dept.id));
      var review=reviews_(ss,period.label)[dept.id];
      // Старі скасовані табелі ще можуть бути розгорнуті.
      if(review && (["revoked","returned"].indexOf(review.stage)>=0 || (review.stage==="withdrawn" && data.refreshReport===true)) && lock.tryLock(1000)){
        locked=true;
        review=reviews_(ss,period.label)[dept.id];
        if(review && ["revoked","returned"].indexOf(review.stage)>=0)
          hideReport_(ss,dept,period.label,review.stage);
        else if(review && review.stage==="withdrawn" && data.refreshReport===true)
          unpublishReport_(ss,dept,period.label,"withdrawn");
      }
      if(review) sent=["pending","approved"].indexOf(review.stage)>=0?review.submitted:"";
      var locks=lockedDays_(ss,dept.id);
      var frozen=review && ["pending","approved"].indexOf(review.stage)>=0 ? readSnapshot_(ss,review) : null;
      return jsonOut({status:"ok",locks:locks,frozen:frozen,review:!review && sent?{stage:"legacy"}:reviewInfo_(review),sentAt:sent,firstAt:first?dlPretty_(first):"",timing:dlStatus_(period,sent,first,dlTime_(new Date()))});
    }
    if (action === "load") return jsonOut(loadDeptData(ss, dept.id));
    if(action==="save"){
      var prior=readDept(ss,dept.id),before=prior?JSON.parse(prior.json):{};
      if(data.deptData && changesLockedDays_(before,data.deptData,lockedDays_(ss,dept.id),data.periodLabel))
        return jsonOut({status:"locked",message:"Табель уже подано або погоджено. Оновіть статус перед редагуванням."});
      var saved=saveDeptData(ss,dept.id,data.deptData,data.baseRev,data.force,pin===String(getPinValue(dept.id)));
      if(saved.status==="ok")wfLog_(ss,dept.id,who,before,data.deptData);
      return jsonOut(saved);
    }
    if (["tsReview","tsApprove","tsApproveEdited","tsRevoke","tsReturn"].indexOf(action)>=0 && pin!==getPinValue(ADMIN_DEPT))
      return jsonOut({status:"pin",message:"Потрібен PIN відділу кадрів"});
    if (["tsSubmit","tsReview","tsWithdraw","tsApprove","tsApproveEdited","tsRevoke","tsReturn","tsExport","tsVersion"].indexOf(action)>=0)
      return jsonOut(reviewAction_(ss,dept,data));
    if(action==="sync") throw Error("Пряма синхронізація вимкнена. Подайте табель на погодження.");
    return jsonOut({ status: "error", message: "Невідома дія: " + action });
  } catch (err) {
    return jsonOut({ status: "error", message: err.message });
  } finally {
    if (locked) {try { SpreadsheetApp.flush(); } finally { lock.releaseLock(); }}
  }
}

// ---------- Хто відсутній у вибраний день ----------
// Відмітка в табелі має перевагу; порожній день доповнюється з графіка відпусток.
function dayStatus_(ss, date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { status: "error", message: "Некоректна дата" };
  var month = date.slice(0, 7), day = Number(date.slice(8)), people = [], missing = [];
  DEPARTMENTS.forEach(function (d) {
    var data;
    try { var cur = readDept(ss, d.id); data = cur && JSON.parse(cur.json); } catch (err) { data = null; }
    if (!data) { missing.push(d.short); return; }
    var records = (data.records || {})[month] || {};
    (data.employees || []).forEach(function (e) {
      var code = String((records[e.id] || {})[day] || "").trim();
      if (!code) (data.vacations || []).forEach(function (v) {
        if (String(v.empId) === String(e.id) && v.from <= date && date <= v.to) code = v.code;
      });
      if (code && ["Р", "РС", "РВ", "ВЧ", "РН", "НУ"].indexOf(code) < 0)
        people.push({ name: String(e.name || "").split(",")[0], dept: d.short, code: code });
    });
  });
  return { status: "ok", people: people, missing: missing };
}

// ---------- Преміювання (аркуш "Премії") ----------
var BONUS_HEAD = ["Період", "ID підрозділу", "Підрозділ", "ID працівника", "Працівник", "Пропонований %", "Обґрунтування", "Узгоджений %", "Коментар голови", "Статус", "Оновлено"];

function getBonusSheet(ss) {
  var sh = ss.getSheetByName("Премії");
  if (sh) return sh;
  sh = ss.insertSheet("Премії");
  sh.getRange(1, 1, 1, 11).setValues([BONUS_HEAD]).setFontWeight("bold").setBackground("#e9eff7").setWrap(true).setVerticalAlignment("middle");
  sh.getRange("A:E").setNumberFormat("@");
  sh.getRange("G:G").setNumberFormat("@");
  sh.getRange("I:K").setNumberFormat("@");
  sh.setFrozenRows(1);
  sh.setColumnWidth(3, 300);
  sh.setColumnWidth(5, 280);
  sh.setColumnWidth(7, 420);
  sh.setColumnWidth(9, 220);
  protectWarn(sh);
  return sh;
}

function bonusRows(sh) {
  var last = sh.getLastRow();
  return last < 2 ? [] : sh.getRange(2, 1, last - 1, 11).getValues();
}

function bonusObj(r) {
  return {
    period: String(r[0]), deptId: String(r[1]), deptName: String(r[2]), empId: String(r[3]), name: String(r[4]),
    percent: r[5], reason: String(r[6] || ""), approved: r[7], comment: String(r[8] || ""), status: String(r[9] || "")
  };
}

function bonusLoad(ss, dept, period) {
  var vals = bonusRows(getBonusSheet(ss));
  var out = [];
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0]) === period && String(vals[i][1]) === dept.id) out.push(bonusObj(vals[i]));
  }
  return { status: "ok", rows: out };
}

function bonusSave(ss, dept, data) {
  var period = String(data.period || "");
  if (period.length !== 7) return { status: "error", message: "Некоректний період" };
  var items = Array.isArray(data.items) ? data.items : [];
  var sh = getBonusSheet(ss);
  var vals = bonusRows(sh);
  var idx = {};
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0]) === period && String(vals[i][1]) === dept.id) idx[String(vals[i][3])] = i;
  }
  var now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd.MM.yyyy HH:mm");
  var add = [], del = [], saved = 0, locked = 0;
  for (var k = 0; k < items.length; k++) {
    var it = items[k] || {};
    var empId = String(it.empId || "");
    if (!empId) continue;
    var has = idx.hasOwnProperty(empId);
    var ri = has ? idx[empId] : -1;
    if (has && String(vals[ri][9]) === "узгоджено") { locked++; continue; }
    if (it.percent === null || it.percent === undefined || it.percent === "") {
      if (has) del.push(ri + 2);
      continue;
    }
    var pct = Number(it.percent);
    if (!isFinite(pct) || pct < 0 || pct > 100) return { status: "error", message: "Відсоток має бути від 0 до 100" };
    var reason = String(it.reason || "").substring(0, 2000);
    var name = String(it.name || "").substring(0, 300);
    if (has) {
      sh.getRange(ri + 2, 5, 1, 3).setValues([[name, pct, reason]]);
      sh.getRange(ri + 2, 10, 1, 2).setValues([["на розгляді", now]]);
    } else {
      add.push([period, dept.id, dept.name, empId, name, pct, reason, "", "", "на розгляді", now]);
    }
    saved++;
  }
  if (add.length) {
    var start = sh.getLastRow() + 1;
    var need = start + add.length - 1;
    if (sh.getMaxRows() < need) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows());
    sh.getRange(start, 1, add.length, 11).setValues(add);
  }
  del.sort(function (a, b) { return b - a; });
  for (var d = 0; d < del.length; d++) sh.deleteRow(del[d]);
  return { status: "ok", saved: saved, locked: locked };
}

function bonusWithdraw(ss, dept, period) {
  if (period.length !== 7) return { status: "error", message: "Некоректний період" };
  var sh = getBonusSheet(ss);
  var vals = bonusRows(sh);
  var del = [], locked = 0;
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0]) === period && String(vals[i][1]) === dept.id) {
      if (String(vals[i][9]) === "узгоджено") locked++; else del.push(i + 2);
    }
  }
  del.sort(function (a, b) { return b - a; });
  for (var d = 0; d < del.length; d++) sh.deleteRow(del[d]);
  return { status: "ok", removed: del.length, locked: locked };
}

function bonusAll(ss, period) {
  var vals = bonusRows(getBonusSheet(ss));
  var out = [];
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0]) === period) out.push(bonusObj(vals[i]));
  }
  var order = {};
  for (var d = 0; d < DEPARTMENTS.length; d++) order[DEPARTMENTS[d].id] = d;
  for (var j = 0; j < out.length; j++) out[j]._i = j;
  out.sort(function (a, b) { return (order[a.deptId] - order[b.deptId]) || (a._i - b._i); });
  return { status: "ok", rows: out };
}

function bonusApprove(ss, data) {
  var period = String(data.period || "");
  if (period.length !== 7) return { status: "error", message: "Некоректний період" };
  var items = Array.isArray(data.items) ? data.items : [];
  var sh = getBonusSheet(ss);
  var vals = bonusRows(sh);
  var idx = {};
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0]) === period) idx[String(vals[i][1]) + "|" + String(vals[i][3])] = i;
  }
  var now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd.MM.yyyy HH:mm");
  var n = 0;
  for (var k = 0; k < items.length; k++) {
    var it = items[k] || {};
    var key = String(it.deptId || "") + "|" + String(it.empId || "");
    if (!idx.hasOwnProperty(key)) continue;
    var ri = idx[key];
    var ap = "";
    if (it.approvedPercent !== null && it.approvedPercent !== undefined && it.approvedPercent !== "") {
      ap = Number(it.approvedPercent);
      if (!isFinite(ap) || ap < 0 || ap > 100) return { status: "error", message: "Відсоток має бути від 0 до 100" };
    }
    var approved = !!it.approved;
    if (approved && ap === "") ap = vals[ri][5];
    sh.getRange(ri + 2, 8, 1, 4).setValues([[ap, String(it.comment || "").substring(0, 500), approved ? "узгоджено" : "на розгляді", now]]);
    n++;
  }
  return { status: "ok", updated: n };
}

// ---------- Запис табеля місяця в аркуш підрозділу ----------
function handleSync(data, ss, dept) {
  var MONTHS_UA = [
    "січень", "лютий", "березень", "квітень", "травень", "червень",
    "липень", "серпень", "вересень", "жовтень", "листопад", "грудень"
  ];

  var year = Number(data.year || 2026);
  var month = Number(data.month !== undefined ? data.month : 10);
  var halfMode = data.halfMode || "full";
  var daysInMonth = new Date(year, month + 1, 0).getDate();
  var maxActiveDay = halfMode === "first_half" ? 15 : daysInMonth;

  var deptName = dept.name;
  var sheetName = dept.sheetName;

  var holidays = Array.isArray(data.holidays) ? data.holidays.map(Number) : [];
  var employees = Array.isArray(data.employees) ? data.employees : [];
  var records = data.records || {};
  var notes = data.notes || {};
  var signerHead = data.signerHead || "";
  var signerHr = data.signerHr || "";

  function pad2(n) { return String(n).padStart(2, "0"); }
  function isWeekendDay(d) {
    var dow = new Date(year, month, d).getDay();
    return dow === 0 || dow === 6;
  }
  function isNonWorking(d) {
    return isWeekendDay(d) || holidays.indexOf(d) !== -1;
  }

  var normWorkdays = 0;
  for (var d = 1; d <= maxActiveDay; d++) {
    if (!isNonWorking(d)) normWorkdays++;
  }

  // --- Аркуш підрозділу (створюється один раз, далі додаються місяці) ---
  var sh = ss.getSheetByName(sheetName);
  if (!sh) sh = ss.insertSheet(sheetName);

  // --- Розмір блоку місяця ---
  var deptRowsCount = 0;
  var prevDept = null;
  for (var i = 0; i < employees.length; i++) {
    var dc = String(employees[i].dept || "").replace(/\n+/g, " ").trim();
    if (dc !== prevDept) { deptRowsCount++; prevDept = dc; }
  }
  // 1 (мітка) + 14 (шапка) + рядки підрозділів + працівники + 1 порожній + 5 підписів + 2 відступ
  var blockRows = 1 + 14 + deptRowsCount + employees.length + 1 + 5 + 2;

  // --- Пошук існуючого блоку цього місяця за міткою у стовпці A ---
  var tag = "#" + year + "-" + pad2(month + 1) + (halfMode === "first_half" ? "-1" : "");
  var lastRow = sh.getLastRow();
  var start = 0;
  var nextStart = 0;
  if (lastRow > 0) {
    var colA = sh.getRange(1, 1, lastRow, 1).getValues();
    for (var r = 0; r < colA.length; r++) {
      var v = String(colA[r][0]);
      if (v === tag && !start) {
        start = r + 1;
      } else if (start && v.indexOf("#20") === 0) {
        nextStart = r + 1;
        break;
      }
    }
  }

  if (start) {
    var oldRows = nextStart ? (nextStart - start) : (lastRow - start + 1);
    if (sh.getMaxRows() <= oldRows) sh.insertRowsAfter(sh.getMaxRows(), 1);
    sh.getRange(start, 1, oldRows, sh.getMaxColumns()).breakApart();
    sh.deleteRows(start, oldRows);
    sh.insertRowsBefore(start, blockRows);
  } else {
    start = lastRow === 0 ? 1 : lastRow + 3;
    var needRows = start + blockRows - 1;
    if (sh.getMaxRows() < needRows) sh.insertRowsAfter(sh.getMaxRows(), needRows - sh.getMaxRows());
  }

  var dayStartCol = 4;
  var sumStartCol = dayStartCol + daysInMonth;
  var totalCols = sumStartCol + 10;
  if (sh.getMaxColumns() < totalCols) {
    sh.insertColumnsAfter(sh.getMaxColumns(), totalCols - sh.getMaxColumns());
  }

  sh.showRows(start,blockRows);
  var blk = sh.getRange(start, 1, blockRows, sh.getMaxColumns());
  blk.breakApart();
  blk.clear();
  blk.clearNote();
  sh.setRowHeights(start, blockRows, 21);
  blk.setFontFamily("Times New Roman").setFontSize(10);

  var R0 = start; // рядок з міткою; далі відносні рядки R0 + n

  // Мітка блоку (для повторної синхронізації того ж місяця)
  sh.getRange(R0, 1).setNumberFormat("@").setValue(tag).setFontColor("#ffffff").setFontSize(6);
  sh.setRowHeight(R0, 4);

  sh.getRange(R0 + 1, 1, 1, 3).merge().setValue("Назва підприємства:").setFontWeight("bold").setFontSize(10);
  sh.getRange(R0 + 1, 4, 1, 12).merge().setValue("Державна служба України у справах дітей")
    .setFontWeight("bold").setFontStyle("italic").setFontSize(11);

  sh.getRange(R0 + 2, 1, 1, 3).merge().setValue("Код ЄДРПОУ").setFontStyle("italic").setFontSize(9);
  sh.getRange(R0 + 2, 4, 1, 4).merge().setValue("45221108").setFontWeight("bold").setFontSize(10);

  var titleEndCol = Math.max(20, totalCols - 4);
  sh.getRange(R0 + 4, 1, 1, titleEndCol).merge()
    .setValue("ТАБЕЛЬ ОБЛІКУ ВИКОРИСТАННЯ РОБОЧОГО ЧАСУ")
    .setFontWeight("bold").setFontSize(12).setHorizontalAlignment("center").setVerticalAlignment("middle");

  var halfSuffix = halfMode === "first_half" ? " (за першу половину місяця)" : "";
  sh.getRange(R0 + 6, 1, 1, titleEndCol).merge()
    .setValue(MONTHS_UA[month] + " " + year + " року" + halfSuffix)
    .setFontWeight("bold").setFontSize(10).setHorizontalAlignment("center").setVerticalAlignment("middle");

  sh.getRange(R0 + 8, 1, 1, 12).merge()
    .setValue("Кількість робочих днів при 5-денному робочому тижні - " + normWorkdays)
    .setFontWeight("bold").setFontSize(10);

  var periodBoxStart = Math.max(dayStartCol + 20, totalCols - 8);
  var dateFillCol = periodBoxStart;
  var zvitStartCol = periodBoxStart + 3;
  var zvitEndCol = totalCols;

  sh.getRange(R0 + 7, dateFillCol, 3, 3).merge()
    .setValue("Дата\nзаповнення")
    .setFontWeight("bold").setFontSize(9).setHorizontalAlignment("center").setVerticalAlignment("middle")
    .setBorder(true, true, true, true, true, true);

  sh.getRange(R0 + 7, zvitStartCol, 1, zvitEndCol - zvitStartCol + 1).merge()
    .setValue("Звітний період")
    .setFontWeight("bold").setFontSize(9).setHorizontalAlignment("center").setVerticalAlignment("middle")
    .setBorder(true, true, true, true, true, true);

  var midZvit = zvitStartCol + Math.floor((zvitEndCol - zvitStartCol) / 2);
  sh.getRange(R0 + 8, zvitStartCol, 1, midZvit - zvitStartCol + 1).merge()
    .setValue("з").setFontWeight("bold").setFontSize(9).setHorizontalAlignment("center").setVerticalAlignment("middle")
    .setBorder(true, true, true, true, true, true);
  sh.getRange(R0 + 8, midZvit + 1, 1, zvitEndCol - midZvit).merge()
    .setValue("по").setFontWeight("bold").setFontSize(9).setHorizontalAlignment("center").setVerticalAlignment("middle")
    .setBorder(true, true, true, true, true, true);

  var dStartStr = "01." + pad2(month + 1) + "." + year;
  var dEndStr = pad2(maxActiveDay) + "." + pad2(month + 1) + "." + year;
  var fillStr = String(data.fillDate || "");
  var fm = fillStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (fm) fillStr = fm[3] + "." + fm[2] + "." + fm[1];

  sh.getRange(R0 + 9, zvitStartCol, 1, midZvit - zvitStartCol + 1).merge()
    .setNumberFormat("@").setValue(dStartStr).setFontSize(9).setHorizontalAlignment("center").setVerticalAlignment("middle")
    .setBorder(true, true, true, true, true, true);
  sh.getRange(R0 + 9, midZvit + 1, 1, zvitEndCol - midZvit).merge()
    .setNumberFormat("@").setValue(dEndStr).setFontSize(9).setHorizontalAlignment("center").setVerticalAlignment("middle")
    .setBorder(true, true, true, true, true, true);

  // Назва підрозділу над таблицею
  sh.getRange(R0 + 11, 1, 1, totalCols).merge()
    .setValue(deptName)
    .setFontWeight("bold").setFontSize(12).setHorizontalAlignment("center").setVerticalAlignment("middle").setWrap(true);
  sh.setRowHeight(R0 + 11, 36);

  var rTop = R0 + 12, rMid = R0 + 13, rBot = R0 + 14;

  sh.getRange(rTop, 1, 3, 1).merge().setValue("№\nп/п");
  sh.getRange(rTop, 2, 3, 1).merge().setValue("Таб. №\nСтать");
  sh.getRange(rTop, 3, 3, 1).merge().setValue("Прізвище, ім'я, по-батькові, посада");

  sh.getRange(rTop, dayStartCol, 1, daysInMonth).merge()
    .setValue("Відмітки про явки та неявки за числами місяця");

  for (var d = 1; d <= daysInMonth; d++) {
    var colD = dayStartCol + d - 1;
    var cRange = sh.getRange(rMid, colD, 2, 1).merge();
    cRange.setValue(d).setFontColor(isNonWorking(d) ? "#c00000" : "#000000");
  }

  sh.getRange(rTop, sumStartCol, 3, 1).merge().setValue("Всього відпрацьовано днів").setTextRotation(90);
  sh.getRange(rTop, sumStartCol + 1, 1, 8).merge().setValue("Всього неявок з причин за місяць");

  var absenceLabels = [
    "Учбова відпустка",
    "Адмін. відпустка",
    "Декретна відпустка",
    "Інші відпустки без збереження",
    "Тимчасова непрацездатність",
    "Відрядження",
    "Інші",
    "Святкові та вихідні дні"
  ];
  for (var aIdx = 0; aIdx < absenceLabels.length; aIdx++) {
    var aCol = sumStartCol + 1 + aIdx;
    sh.getRange(rMid, aCol).setValue(absenceLabels[aIdx]).setTextRotation(90);
    sh.getRange(rBot, aCol).setValue("Дні");
  }

  sh.getRange(rTop,totalCols,3,1).merge().setValue("Відпрацьовано годин").setTextRotation(90);
  sh.getRange(rTop, sumStartCol + 9, 3, 1).merge().setValue("Календарні дні").setTextRotation(90);

  sh.getRange(rTop, 1, 3, totalCols)
    .setFontWeight("bold").setFontSize(8.5)
    .setHorizontalAlignment("center").setVerticalAlignment("middle")
    .setWrap(true)
    .setBorder(true, true, true, true, true, true);
  sh.getRange(rTop, 1, 2, totalCols).setBackground("#f1f5f9");
  sh.getRange(rBot, 1, 1, totalCols).setBackground("#f8fafc");
  sh.getRange(rTop, 3, 3, 1).setFontColor("#1a3fa0");
  sh.getRange(rTop, dayStartCol, 1, daysInMonth).setFontColor("#1a3fa0");

  for (var d = 1; d <= daysInMonth; d++) {
    if (isNonWorking(d)) {
      sh.getRange(rMid, dayStartCol + d - 1, 2, 1).setBackground("#d9d9d9");
    }
  }

  sh.setRowHeight(rTop, 22);
  sh.setRowHeight(rMid, 92);
  sh.setRowHeight(rBot, 18);

  var curRow = R0 + 15;
  var tot = { count: 0, worked: 0, study: 0, leave: 0, maternity: 0, unpaid: 0, sick: 0, trip: 0, other: 0 };
  var lastDept = null;

  for (var eIdx = 0; eIdx < employees.length; eIdx++) {
    var emp = employees[eIdx];
    var deptClean = String(emp.dept || "").replace(/\n+/g, " ").trim();

    if (deptClean !== lastDept) {
      var deptRng = sh.getRange(curRow, 1, 1, totalCols).merge();
      deptRng.setValue(deptClean)
        .setFontWeight("bold").setFontSize(deptClean === deptName ? 12 : 9)
        .setHorizontalAlignment("center").setVerticalAlignment("middle")
        .setBackground("#ffffff")
        .setBorder(true, true, true, true, true, true);
      sh.setRowHeight(curRow, deptClean === deptName ? 24 : 18);
      lastDept = deptClean;
      curRow++;
    }

    var empRec = records[emp.id] || {};
    var empNotes = notes[emp.id] || {};
    var worked = 0, study = 0, leave = 0, maternity = 0, unpaidOther = 0, sick = 0, trip = 0, other = 0;

    for (var d = 1; d <= maxActiveDay; d++) {
      var code = String(empRec[d] || "").trim();
      if (["Р", "РС", "РВ", "ВЧ", "РН", "НУ"].indexOf(code) !== -1) worked++;
      else if (["Н", "НБ"].indexOf(code) !== -1) study++;
      else if (["В", "Д", "ДО", "НА", "ДБ", "Ч", "ТВ"].indexOf(code) !== -1) leave++;
      else if (["ВП", "ДД"].indexOf(code) !== -1) maternity++;
      else if (["БЗ"].indexOf(code) !== -1) unpaidOther++;
      else if (["ТН", "НН"].indexOf(code) !== -1) sick++;
      else if (["ВД"].indexOf(code) !== -1) trip++;
      else if (["К", "ІН", "І", "П", "ПР", "С", "НЗ", "ІВ"].indexOf(code) !== -1) other++;
    }

    tot.count++; tot.worked += worked; tot.study += study; tot.leave += leave; tot.maternity += maternity;
    tot.unpaid += unpaidOther; tot.sick += sick; tot.trip += trip; tot.other += other;

    var rowVals = [Number(emp.num) || emp.num, [Number(emp.tabNo) || emp.tabNo || "", emp.sex].filter(Boolean).join("\n"), String(emp.name || "").trim()];
    for (var d = 1; d <= daysInMonth; d++) {
      var mark = d <= maxActiveDay && empRec[d] ? empRec[d] : "";
      var markHours = mark ? workHours_(mark, ((data.hours||{})[emp.id]||{})[d]) : 0;
      rowVals.push(markHours ? mark + "\n" + markHours : mark);
    }
    rowVals.push(worked, study || "", leave || "", maternity || "", unpaidOther || "", sick || "", trip || "", other || "", "", maxActiveDay);

    var perDay=(data.hours||{})[emp.id]||{}, totalHours=0;
    for(var hd=1;hd<=maxActiveDay;hd++) totalHours+=workHours_(empRec[hd],perDay[hd]);
    rowVals.push(Math.round(totalHours*100)/100);
    var rRange = sh.getRange(curRow, 1, 1, totalCols);
    rRange.setValues([rowVals])
      .setFontSize(9)
      .setVerticalAlignment("middle")
      .setWrap(true)
      .setBorder(true, true, true, true, true, true);

    sh.getRange(curRow, 1, 1, 2).setHorizontalAlignment("center");
    sh.getRange(curRow, 3).setHorizontalAlignment("left").setFontSize(8.5).setFontColor("#1a3fa0");
    sh.getRange(curRow, dayStartCol, 1, daysInMonth + 10).setHorizontalAlignment("center");

    for (var d = 1; d <= daysInMonth; d++) {
      var cCell = sh.getRange(curRow, dayStartCol + d - 1);
      cCell.setBackground(isNonWorking(d) ? "#d9d9d9" : "#ffffff");
      if(d<=maxActiveDay){
        var detail=[empNotes[d],workHours_(empRec[d])?workHours_(empRec[d],perDay[d])+" год.":""].filter(Boolean);
        if(detail.length)cCell.setNote(detail.join("\n"));
      }
    }

    sh.setRowHeight(curRow, 40);
    curRow++;
  }

  // Товста рамка навколо таблиці
  sh.getRange(R0 + 12, 1, curRow - (R0 + 12), totalCols)
    .setBorder(true, true, true, true, null, null, "#000000", SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  // --- Підписи підрозділу ---
  curRow += 1;
  var footerStart = curRow;

  sh.getRange(curRow, 1, 1, 3).merge().setValue("Відповідальна особа").setFontSize(9);
  sh.getRange(curRow, 4, 1, 9).merge().setBorder(null, null, true, null, null, null);
  sh.getRange(curRow, dayStartCol + 12, 1, 8).merge().setValue(signerHead).setHorizontalAlignment("center").setFontSize(9)
    .setBorder(null, null, true, null, null, null);
  curRow++;

  sh.getRange(curRow, 1, 1, 3).merge().setValue("Керівник структурного підрозділу").setFontSize(9);
  sh.getRange(curRow, 4, 1, 9).merge().setBorder(null, null, true, null, null, null);
  sh.getRange(curRow, dayStartCol + 12, 1, 8).merge().setValue(signerHead).setHorizontalAlignment("center").setFontSize(9)
    .setBorder(null, null, true, null, null, null);
  curRow++;

  sh.getRange(curRow, 1, 1, 3).merge().setValue("Перевірили:").setFontSize(9);
  curRow++;

  sh.getRange(curRow, 1, 1, 3).merge().setValue("Працівник кадрової служби").setFontSize(9);
  sh.getRange(curRow, 4, 1, 9).merge().setBorder(null, null, true, null, null, null);
  sh.getRange(curRow, dayStartCol + 12, 1, 8).merge().setValue(signerHr).setHorizontalAlignment("center").setFontSize(9)
    .setBorder(null, null, true, null, null, null);
  curRow++;

  sh.getRange(curRow, 1, 1, 3).merge().setValue("Працівник відділу бухгалтерського обліку та звітності").setFontSize(9);
  sh.getRange(curRow, 4, 1, 9).merge().setBorder(null, null, true, null, null, null);
  sh.getRange(curRow, dayStartCol + 12, 1, 8).merge().setBorder(null, null, true, null, null, null);

  sh.getRange(footerStart, 1, 5, totalCols).setFontSize(11).setVerticalAlignment("bottom");
  sh.getRange(footerStart, 1, 5, 3).setWrap(true);
  sh.setRowHeights(footerStart, 5, 24);
  sh.setRowHeight(footerStart + 4, 36);

  sh.setColumnWidth(1, 28);
  sh.setColumnWidth(2, 34);
  sh.setColumnWidth(3, 130);
  for (var d = 1; d <= daysInMonth; d++) {
    sh.setColumnWidth(dayStartCol + d - 1, 22);
  }
  for (var s = 0; s < 10; s++) {
    sh.setColumnWidth(sumStartCol + s, 30);
  }

  sh.setColumnWidth(totalCols,48);
  sh.setHiddenGridlines(true);
  protectWarn(sh);
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd.MM.yyyy HH:mm");
  var periodLabel = MONTHS_UA[month] + " " + year + (halfMode === "first_half" ? " (1-15)" : "");
  var instant=dlTime_(new Date()), period=dlParse_(periodLabel);
  stamp=dlPretty_(instant);
  var previous=sentStamps(ss,periodLabel)[dept.index];
  updateTotals(ss, dept, periodLabel, tot, stamp);
  updateSummary(ss, dept, periodLabel, stamp);
  if(!previous && !dlProps_().getProperty(dlFirst_(period,dept.id)))dlProps_().setProperty(dlFirst_(period,dept.id),instant);
  return { status: "ok", sheet: sheetName, block: tag };
}


var DL_MONTHS = "січень лютий березень квітень травень червень липень серпень вересень жовтень листопад грудень".split(" ");
function dlTime_(dt) { return Utilities.formatDate(dt, "Europe/Kyiv", "yyyy-MM-dd HH:mm"); }
function dlDate_(n) { return new Date(n*86400000).toISOString().slice(0,10); }
function dlDay_(str) { return Date.parse(str.slice(0,10)+"T00:00:00Z")/86400000; }
function dlPretty_(str) {return str.slice(0,10).split("-").reverse().join(".")+str.slice(10);}
function dlPeriod_(y,m,half) {
  var day=Date.UTC(y,m+1,0)/86400000;
  if(half) day=Date.UTC(y,m,15)/86400000;
  var due=dlDate_(day)+" 12:00";
  return {label:DL_MONTHS[m]+" "+y+(half?" (1-15)":""),day:day,due:due,key:due.slice(0,10)};
}
function dlParse_(label) {
  var a=label.split(" "),m=DL_MONTHS.indexOf(a[0]);
  if(m<0 || !/^\d{4}$/.test(a[1])) return null;
  var p=dlPeriod_(+a[1],m,a.length===3);
  return p.label===label?p:null;
}
function dlProps_(){return PropertiesService.getScriptProperties();}
function dlFirst_(p,id){return "DLfirst_"+p.key+"_"+id;}
function dlStatus_(p,stamp,first,now) {
  if(!p) return "";
  if(first) return first<=p.due?"Вчасно":"Із запізненням";
  if(stamp) return "Подано";
  if(now>p.due) return "Прострочено";
  var n=p.day-dlDay_(now);
  return n===0?"Сьогодні до 12:00":n===1?"Завтра до 12:00":"Очікується";
}
function dlOverview_(ss,label){
  var r=handleOverview(ss,label),p=dlParse_(label),now=dlTime_(new Date());
  if(!p)return r;
  var props=dlProps_().getProperties(), reviews=reviews_(ss,label);
  r.deadline=dlPretty_(p.due);
  r.rows.forEach(function(row){
    var rev=reviews[row.id];
    row.review=reviewInfo_(rev);
    if(!rev && row.sentAt) row.review.stage="legacy";
    if(rev) {
      row.sentAt=["pending","approved"].indexOf(rev.stage)>=0?rev.submitted:"";
      if(rev.stage!=="approved") row.hasTotals=false;
    }
    var first=props[dlFirst_(p,row.id)];
    row.deadline=r.deadline;
    row.firstAt=first?dlPretty_(first):"";
    row.timing=dlStatus_(p,row.sentAt,first,now);
  });
  return r;
}
function dlContact_(id){return JSON.parse(dlProps_().getProperty("DLperson_"+id)||"{}");}
function dlSettings_(data){
  var props=dlProps_(),version=props.getProperty("DLrevision")||"";
  if(data.action==="dlSave"){
    if(version!==data.version)return {status:"error",message:"Налаштування змінилися. Відкрийте їх повторно."};
    var patch={},valid=function(v){return /^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(v)&&v.length<=254;};
    DEPARTMENTS.forEach(function(d){
      var c=data.contacts[d.id];
      if(!c||typeof c.name!=="string"||c.name.length>120||typeof c.email!=="string"||typeof c.lead!=="string"||
         (c.email&&!valid(c.email))||(c.lead&&!valid(c.lead))||(c.enabled&&(!c.name.trim()||!c.email)))throw Error("Перевірте дані: "+d.name);
      patch["DLperson_"+d.id]=JSON.stringify({name:c.name.trim(),email:c.email,lead:c.lead,enabled:!!c.enabled});
    });
    if(data.hr&&!valid(data.hr))throw Error("Перевірте адресу кадрів");
    var site=/^https:\/\/[^\s?#]+$/.test(data.site)?data.site:props.getProperty("DLsite");
    if(!site && data.active)throw Error("Для нагадувань про строки відкрийте сайт через HTTPS");
    if(site)patch.DLsite=site;
    patch.DLdecisions=data.decisions?"1":"0";
    patch.DLhr=data.hr||"";patch.DLrevision=Utilities.getUuid();patch.DLactive=data.active?"1":"0";
    patch.DLholidays=String(data.holidays||"").split(/[\s,;]+/).filter(Boolean).map(function(v){
      if(!/^\d{4}-\d\d-\d\d$/.test(v)||dlDate_(dlDay_(v))!==v)throw Error("Формат вихідного: РРРР-ММ-ДД");return v;
    }).join(",");
    if(patch.DLholidays.length>4000)throw Error("Забагато дат");
    props.setProperties(patch);
    version=patch.DLrevision;
  }
  var contacts={};DEPARTMENTS.forEach(function(d){contacts[d.id]=dlContact_(d.id);});
  return {status:"ok",contacts:contacts,decisions:props.getProperty("DLdecisions")==="1",version:version,hr:props.getProperty("DLhr")||"",active:props.getProperty("DLactive")==="1",
    holidays:props.getProperty("DLholidays")||"",installed:!!props.getProperty("DLbook"),last:props.getProperty("DLlast")||""};
}
function installTimesheetReminders(){
  var ss=SpreadsheetApp.getActiveSpreadsheet();
  if(!ss)throw Error("Запустіть з проєкту Google Таблиці");
  MailApp.getRemainingDailyQuota();
  ScriptApp.getProjectTriggers().forEach(function(t){if(t.getHandlerFunction()==="runTimesheetReminders")ScriptApp.deleteTrigger(t);});
  ScriptApp.newTrigger("runTimesheetReminders").timeBased().everyMinutes(5).create();
  dlProps_().setProperty("DLbook",ss.getId());
}
function dlStage_(p,now,holidays){
  var today=dlDay_(now),delta=today-p.day,time=now.slice(11);
  if(delta===-3||delta===-1)return time>="09:00"&&time<"18:00"?"before"+(-delta):"";
  if(delta===0){
    if(time>="12:01"&&time<"18:00")return "late";
    if(time>="10:00"&&time<"12:00")return "two";
    if(time>="09:00"&&time<"10:00")return "today";
  }
  if(delta>0&&time>="09:00"&&time<"18:00"){
    var next=p.day+1;
    while([0,6].indexOf(new Date(next*86400000).getUTCDay())>=0||holidays.indexOf(dlDate_(next))>=0)next++;
    if(today===next)return "lead";
  }
  return "";
}
function runTimesheetReminders(){
  var props=dlProps_(),now=dlTime_(new Date()),dates=now.split("-"),y=+dates[0],m=+dates[1]-1;
  props.setProperty("DLlast",now);
  if(props.getProperty("DLactive")!=="1")return;
  var holidays=(props.getProperty("DLholidays")||"").split(",");
  var periods=[dlPeriod_(y,m,true),dlPeriod_(y,m,false),dlPeriod_(m?y:y-1,m?m-1:11,false)];
  periods.forEach(function(p){
    var stage=dlStage_(p,now,holidays);
    if(!stage)return;
    var ss=SpreadsheetApp.openById(props.getProperty("DLbook"));
    var reviews=reviews_(ss,p.label), sent=sentStamps(ss,p.label), log=ss.getSheetByName("Журнал нагадувань");
    if(!log){log=ss.insertSheet("Журнал нагадувань");log.appendRow(["Час (Київ)","Період","Підрозділ","Етап","Одержувач","Результат","Ключ"]);}
    var done={};
    if(log.getLastRow()>1)log.getRange(2,6,log.getLastRow()-1,2).getValues().forEach(function(r){if(r[0]==="Надіслано"||r[0]==="В обробці")done[r[1]]=true;});
    DEPARTMENTS.forEach(function(d,i){
      if(reviews[d.id] ? ["pending","approved"].indexOf(reviews[d.id].stage)>=0 : sent[i])return;
      var c=dlContact_(d.id);
      if(!c.enabled)return;
      var recipients=stage==="lead"?[[c.lead,"Керівник"]]:[[c.email,"Відповідальний"]];
      if(stage==="late")recipients.push([props.getProperty("DLhr"),"Кадри"]);
      recipients.forEach(function(pair){
        var address=pair[0],key=[p.key,d.id,stage,pair[1]].join("/");
        if(!address||done[key]||(pair[1]==="Кадри"&&address.toLowerCase()===c.email.toLowerCase()))return;
        var lock=LockService.getScriptLock();
        if(!lock.tryLock(4000))return;
        try{
          if(props.getProperty("DLactive")!=="1"||props.getProperty(dlFirst_(p,d.id))||sentStamps(ss,p.label)[i]||
            dlStage_(p,dlTime_(new Date()),holidays)!==stage||!MailApp.getRemainingDailyQuota())return;
          var live=dlContact_(d.id);
          if(!live.enabled||address!==(stage==="lead"?live.lead:pair[1]==="Кадри"?props.getProperty("DLhr"):live.email))return;
          if(log.getLastRow()>1&&log.getRange(2,7,log.getLastRow()-1,1).createTextFinder(key).matchEntireCell(true).findNext())return;
          var late=stage==="late"||stage==="lead";
          var subject=(late?"Строк подання минув":"Нагадування про табель")+" — "+p.label;
          var body="Добрий день!\n\nТабель обліку робочого часу за "+p.label+" ще не подано.\nПідрозділ: "+d.name+
            "\nСтрок: "+dlPretty_(p.due)+" (Київ).\n\n"+(late?"Просимо якнайшвидше подати табель. Подання залишається відкритим.":"Просимо подати табель до зазначеного строку.")+
            "\n\n"+props.getProperty("DLsite")+"?dept="+d.id+"\n\nАвтоматичне повідомлення системи табелювання.";
          log.appendRow([now,p.label,d.name,stage,pair[1],"В обробці",key]);
          SpreadsheetApp.flush();
          var row=log.getLastRow();
          try{MailApp.sendEmail(address,subject,body);}
          catch(err){log.getRange(row,6,1,2).setValues([["Помилка відправлення",""]]);return;}
          log.getRange(row,6).setValue("Надіслано");
          SpreadsheetApp.flush();
        }finally{lock.releaseLock();}
      });
    });
  });
}

function wfSheet_(ss,name,headers){
  var sh=ss.getSheetByName(name);
  if(!sh){sh=ss.insertSheet(name);sh.appendRow(headers);sh.setFrozenRows(1);}
  return sh;
}
function wfAppend_(sh,rows){
  if(!rows.length)return;
  var start=sh.getLastRow()+1,more=start+rows.length-1-sh.getMaxRows();
  if(more>0)sh.insertRowsAfter(sh.getMaxRows(),more);
  sh.getRange(start,1,rows.length,rows[0].length).setNumberFormat("@").setValues(rows.map(function(row){return row.map(function(x){return String(x==null?"":x).replace(/^=/,"'=");});}));
}
function wfWho_(d,role){
  return role+" · "+(String(d.actor||"").trim().slice(0,100)||"ім’я не вказано");
}
function wfLog_(ss,id,who,before,after){
  var now=dlTime_(new Date()),changes=[];
  function add(field,a,b){if(a!==b)changes.push([now,id,who,field,a,b]);}
  function keys(a,b){return Object.keys(Object.assign({},a||{},b||{}));}
  var names=new Map();
  (before.employees||[]).concat(after.employees||[]).forEach(function(e){names.set(String(e.id),e.name.split(",")[0]);});
  ["records","notes","hours"].forEach(function(k){
    var a=before[k]||{},b=after[k]||{};
    keys(a,b).forEach(function(m){
      var l=a[m]||{},r=b[m]||{};
      keys(l,r).forEach(function(e){
        var p=l[e]||{},q=r[e]||{};
        keys(p,q).forEach(function(day){add((names.get(e)||e)+" · "+m+"-"+String(day).padStart(2,"0")+(k==="notes"?" · примітка":k==="hours"?" · години":""),p[day]||"",q[day]||"");});
      });
    });
  });
  function staff(d){return new Map((d.employees||[]).map(function(e){return [String(e.id),e];}));}
  var a=staff(before),b=staff(after);
  names.forEach(function(name,id){
    var x=a.get(id)||{},y=b.get(id)||{};
    Object.entries({name:"ПІБ, посада",sex:"Стать",tabNo:"Табельний №",vacBase:"Основна",vacExtra:"Додаткова",vacDs:"Стаж",workYears:"Робочі роки"}).forEach(function(pair){
      var key=pair[0];add(name+" · "+pair[1],JSON.stringify(x[key]??""),JSON.stringify(y[key]??""));
    });
  });
  function vacs(d){return (d.vacations||[]).map(function(v){return (names.get(String(v.empId))||v.empId)+" · "+[v.from,v.to,v.code,v.kind,v.yFrom,v.note,v.remark,v.aid,JSON.stringify(v.moves||[])].join(" ");});}
  var left=vacs(before),right=vacs(after),removed=left.filter(function(x){return !right.includes(x);}),added=right.filter(function(x){return !left.includes(x);});
  removed.forEach(function(v){add("Графік · вилучено",v,"");});
  added.forEach(function(v){add("Графік · додано","",v);});
  if(changes.length)wfAppend_(wfSheet_(ss,"Історія змін",["Київ","ID","Роль та вказане ім’я","Поле","Було","Стало"]),changes);
}
function wfHistory_(ss,id,offset){
  var sh=ss.getSheetByName("Історія змін"),items=[],end=sh?Math.min(Number(offset)||sh.getLastRow(),sh.getLastRow()):1;
  while(end>1&&items.length<100){
    var n=Math.min(end-1,500),rows=sh.getRange(end-n+1,1,n,6).getDisplayValues();
    for(var i=n-1;i>=0&&items.length<100;i--){end--;if(rows[i][1]===id)items.push(rows[i]);}
  }
  return {status:"ok",items:items,next:end>1?end:0};
}

// Один рядок на подання. Зміни статусу не переписують знімок.
var REVIEW_SHEET = "Погодження П-5";
function reviews_(ss,label) {
  var sh=ss.getSheetByName(REVIEW_SHEET), result={};
  if(sh && sh.getLastRow()>1) {
    sh.getRange(2,1,sh.getLastRow()-1,7).getValues().forEach(function(r,i){
      if(r[0]===label) result[r[1]]={row:i+2, version:r[2], submitted:r[3], stage:r[4], reason:r[5], chunks:Number(r[6])};
    });
  }
  return result;
}

function readSnapshot_(ss,r){
  var parts=ss.getSheetByName(REVIEW_SHEET).getRange(r.row,9,1,r.chunks).getValues()[0];
  return JSON.parse(parts.map(function(x){return x.slice(1);}).join(""));
}

function reviewInfo_(r) {
  if(!r) return {stage:"draft"};
  var detail=decisionDetails_(r);
  return {stage:r.stage,version:r.version,reason:detail.reason,comments:detail.comments,submitted:r.submitted};
}

function reviewAction_(ss,dept,d) {
  var label=String(d.periodLabel||""), p=dlParse_(label);
  if(!p) throw Error("Невірний період");
  var r=reviews_(ss,label)[dept.id], a=d.action;
  if(a==="tsSubmit") {
    if(r && (r.stage==="pending" || r.stage==="approved")) throw Error("Табель вже подано. Оновіть статус.");
    var s=d.snapshot;
    if(!s || !Number.isInteger(s.month) || s.month<0 || s.month>11 || !Number.isInteger(s.year) ||
       ["first_half","full"].indexOf(s.halfMode)<0 || dlPeriod_(s.year,s.month,s.halfMode==="first_half").label!==label ||
       !Array.isArray(s.employees) || !s.employees.length || !s.records || !s.notes || !Array.isArray(s.holidays) ||
       !String(s.signerHead||"").trim()) throw Error("Перевірте період, працівників та підпис керівника");
    if(d.baseRev!==undefined){
      var current=readDept(ss,dept.id);
      if((current?current.updatedAt:"")!==d.baseRev) throw Error("Дані змінилися. Оновіть табель перед поданням.");
    }
    s=reportSnapshot_(s);
    var sh=wfSheet_(ss,REVIEW_SHEET,["Період","Підрозділ","Версія","Подано","Стан","Причина","Частин","Рішення","Знімок"]);
    if(sh.getLastRow()===1 && ss.getSheets().length>1) sh.hideSheet();
    var json=JSON.stringify(s), now=dlTime_(new Date()), parts=[];
    for(var i=0;i<json.length;i+=SYNC_CHUNK) parts.push(":"+json.slice(i,i+SYNC_CHUNK));
    var row=[label,dept.id,Utilities.getUuid(),dlPretty_(now),"pending","",parts.length,""].concat(parts);
    if(row.length>sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(),row.length-sh.getMaxColumns());
    wfAppend_(sh,[row]);
    var first=dlFirst_(p,dept.id);
    if(!dlProps_().getProperty(first)) dlProps_().setProperty(first,now);
    return {status:"ok"};
  }
  if(!r) throw Error("Табель ще не подано");
  var sheet=ss.getSheetByName(REVIEW_SHEET);
  function snapshot(){return readSnapshot_(ss,r);}
  if(a==="tsVersion" || a==="tsReview"){
    var versions=reviewVersions_(ss,dept.id,label);
    if(a==="tsReview" && ["pending","approved"].indexOf(r.stage)<0) throw Error("Подання вже закрито");
    var index=d.version?versions.findIndex(function(v){return v.version===d.version;}):versions.length-1;
    return versionResponse_(ss,versions,index);
  }
  if(a==="tsExport"){
    if(r.stage!=="approved") throw Error("Табель недоступний");
    return {status:"ok",review:reviewInfo_(r),snapshot:snapshot()};
  }
  var required=a==="tsRevoke"?"approved":"pending";
  var withdrawRevoked=a==="tsWithdraw" && r.stage==="revoked";
  if((r.stage!==required && !withdrawRevoked) || r.version!==d.version) throw Error("Статус змінився. Оновіть список і перегляньте табель повторно.");
  if(a==="tsApproveEdited") return approveEdited_(ss,dept,label,r,d);
  var stage="withdrawn", reason="";
  if(a==="tsRevoke"){
    stage="revoked";
    reason=String(d.reason||"").trim().slice(0,1000);
  } else if(a==="tsReturn"){
    stage="returned";
    reason=String(d.reason||"").trim();
    if(!reason && d.comments && d.comments.length) reason="Виправте позначені клітинки";
    if(!reason || reason.length>1000) throw Error("Вкажіть причину до 1000 символів");
  } else if(a==="tsApprove"){
    var result=handleSync(snapshot(),ss,dept);
    if(result.status!=="ok") return result;
    SpreadsheetApp.flush();
    stage="approved";
  } else if(a!=="tsWithdraw") throw Error("Невідома дія");
  var detail=stage==="returned"?decisionText_(reason,d.comments||[],snapshot()):reason;
  if(stage!=="approved"){
    unpublishReport_(ss,dept,label,stage);
    SpreadsheetApp.flush();
  }
  sheet.getRange(r.row,5,1,4).setNumberFormat("@").setValues([[stage,detail.replace(/^=/,"'="),String(r.chunks),dlPretty_(dlTime_(new Date()))]]);
  SpreadsheetApp.flush();
  return {status:"ok",notice:stage==="withdrawn"?null:notifyDecision_(dept,label,stage)};
}

// Кадри виправляють і одразу погоджують: подана копія лишається в історії без змін.
function approveEdited_(ss,dept,label,r,d){
  var original=readSnapshot_(ss,r), s=d.snapshot;
  function ids(x){return JSON.stringify(x.employees.map(function(e){return e.id;}));}
  if(!s || s.year!==original.year || s.month!==original.month || s.halfMode!==original.halfMode ||
     !Array.isArray(s.employees) || !s.records || !s.notes || ids(s)!==ids(original) ||
     !String(s.signerHead||"").trim()) throw Error("Перевірте виправлений табель і підпис керівника");
  s.holidays=original.holidays;
  s.shortDays=original.shortDays;
  s=reportSnapshot_(s);
  var result=handleSync(s,ss,dept);
  if(result.status!=="ok") return result;
  var sh=ss.getSheetByName(REVIEW_SHEET), json=JSON.stringify(s), now=dlPretty_(dlTime_(new Date())), parts=[];
  for(var i=0;i<json.length;i+=SYNC_CHUNK) parts.push(":"+json.slice(i,i+SYNC_CHUNK));
  var note=("Кадри виправили табель перед погодженням. "+String(d.reason||"").trim()).trim().slice(0,1000);
  var row=[label,dept.id,Utilities.getUuid(),r.submitted,"approved",note,parts.length,now].concat(parts);
  if(row.length>sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(),row.length-sh.getMaxColumns());
  wfAppend_(sh,[row]);
  sh.getRange(r.row,5,1,4).setNumberFormat("@").setValues([["corrected","",String(r.chunks),now]]);
  SpreadsheetApp.flush();
  return {status:"ok",notice:notifyDecision_(dept,label,"approved")};
}

// Зберігаємо тільки поля форми П-5 і дні вибраного періоду.
function reportSnapshot_(s){
  var days=s.halfMode==="first_half"?15:new Date(s.year,s.month+1,0).getDate();
  function field(v){
    var t=String(v==null?"":v);
    if(/^\s*=/.test(t)) throw Error("Поля табеля не можуть містити формули");
    return t;
  }
  var records=Object.create(null), notes=Object.create(null), hours=Object.create(null);
  var employees=s.employees.map(function(e){
    var id=field(e.id);
    if(!id || records[id] || ["__proto__","constructor","prototype"].indexOf(id)>=0) throw Error("Перевірте ідентифікатори працівників");
    records[id]={};
    notes[id]={}; hours[id]={};
    for(var i=1;i<=days;i++){
      if(s.records[id] && s.records[id][i]) records[id][i]=field(s.records[id][i]);
      if(records[id][i]) hours[id][i]=workHours_(records[id][i],s.hours && s.hours[id] && s.hours[id][i]);
      if(s.notes[id] && s.notes[id][i]) notes[id][i]=field(s.notes[id][i]);
    }
    return {id:id,dept:field(e.dept),num:field(e.num),tabNo:field(e.tabNo),name:field(e.name),sex:["ч","ж"].indexOf(e.sex)>=0?e.sex:""};
  });
  return {year:s.year,month:s.month,halfMode:s.halfMode,fillDate:field(s.fillDate),
    signerHead:field(s.signerHead),signerHr:field(s.signerHr),employees:employees,records:records,notes:notes,hours:hours,
    holidays:s.holidays.filter(function(n){return Number.isInteger(n)&&n>0&&n<=31;}),
    shortDays:Math.max(0,Math.min(days,Number(s.shortDays)||0))};
}

// Зберігаємо мітку періоду для заміни блоку при повторному погодженні.
function hideReport_(ss,dept,label,stage){
  var sh=ss.getSheetByName(dept.sheetName);
  if(!sh || !sh.getLastRow()) return;
  var period=dlParse_(label);
  var tag="#"+period.key.slice(0,7)+(period.key.slice(-2)==="15"?"-1":"");
  var data=sh.getRange(1,1,sh.getLastRow(),1).getValues();
  var start=data.findIndex(function(row){return row[0]===tag;});
  if(start<0) return;
  var end=start+1;
  while(end<data.length && !/^#\d{4}-\d{2}(-1)?$/.test(data[end][0])){
    if(data[end++][0]==="Працівник відділу бухгалтерського обліку та звітності") break;
  }
  if(stage==="withdrawn"){
    // Межі блоку не охоплюють сусідній аванс або інший місяць.
    sh.hideRows(start+1,end-start);
    return;
  }
  var title=start+5;
  if(end<=title) return;
  var text=(stage==="revoked"?"ПОГОДЖЕННЯ СКАСОВАНО — ":"")+label+" — НА ДООПРАЦЮВАННІ";
  if(data[title-1][0]!==text){
    sh.getRange(title,1).setValue(text).setFontColor("#a32020").setBackground("#fee2e2");
  }
  if(sh.isRowHiddenByUser(title)) sh.showRows(title,1);
  if(!sh.isRowHiddenByUser(start+1)) sh.hideRows(start+1,4);
  if(!sh.isRowHiddenByUser(title+1)) sh.hideRows(title+1,end-title);
}

function unpublishReport_(ss,dept,label,stage){
  hideReport_(ss,dept,label,stage);
  var withdrawn=stage==="withdrawn";
  var summary=ss.getSheetByName("Зведення");
  if(summary && summary.getLastColumn()>2){
    var col=summary.getRange(1,1,1,summary.getLastColumn()).getValues()[0].indexOf(label);
    if(col>=2){
      var stamps=summary.getRange(2,col+1,DEPARTMENTS.length,1).getValues();
      summary.getRange(dept.index+2,col+1).setValue("").setBackground(withdrawn?null:"#fde2e2");
      if(withdrawn && !stamps.some(function(row,i){return i!==dept.index && !!row[0];}))
        summary.hideColumns(col+1);
    }
  }
  var totals=ss.getSheetByName("Сумарний");
  if(totals && totals.getLastRow()>1){
    var keys=totals.getRange(2,1,totals.getLastRow()-1,2).getValues();
    keys.forEach(function(row,i){
      if(row[0]!==label || row[1]!==dept.name) return;
      totals.getRange(i+2,3,1,10).clearContent();
      if(withdrawn) totals.hideRows(i+2,1);
    });
  }
}

// Обидва режими використовують спільні відмітки за 1–15 число.
function lockedDays_(ss,id){
  var sh=ss.getSheetByName(REVIEW_SHEET), latest={}, locks={};
  if(!sh || sh.getLastRow()<2) return locks;
  sh.getRange(2,1,sh.getLastRow()-1,5).getValues().forEach(function(row){
    if(row[1]===id) latest[row[0]]=row[4];
  });
  Object.keys(latest).forEach(function(label){
    if(["pending","approved"].indexOf(latest[label])<0) return;
    var period=dlParse_(label);
    if(!period) return;
    var key=period.key.slice(0,7);
    locks[key]=Math.max(locks[key]||0,Number(period.key.slice(-2)));
  });
  return locks;
}

function changesLockedDays_(before,after,locks,label){
  // Перевірка відбувається під тим самим блокуванням, що й подання, навіть для force.
  var period=dlParse_(String(label||""));
  if(period && locks[period.key.slice(0,7)]>=Number(period.key.slice(-2))) return true;
  if(!period && Object.keys(locks).length){
    // Старі клієнти без періоду можуть оновити норми відпусток, але не склад табеля.
    function roster(d){
      return JSON.stringify([d.signerHead,d.signerHr,(d.employees||[]).map(function(e){
        return [e.id,e.num,e.tabNo,e.dept,e.name];
      })]);
    }
    if(roster(before)!==roster(after)) return true;
  }
  return Object.keys(locks).some(function(key){
    var max=locks[key];
    function holidays(d){return ((d.holidays||{})[key]||[]).map(Number).filter(function(day){return day<=max;}).sort().join(",");}
    if(holidays(before)!==holidays(after)) return true;
    return ["records","notes","hours"].some(function(field){
      var a=(before[field]||{})[key]||{}, b=(after[field]||{})[key]||{};
      return Object.keys(Object.assign({},a,b)).some(function(id){
        for(var day=1;day<=max;day++){
          if(((a[id]||{})[day]??"")!==((b[id]||{})[day]??"")) return true;
        }
        return false;
      });
    });
  });
}

// Рішення кадрів зберігається окремо від незмінного знімка подання.
function decisionDetails_(r){
  var value=String(r.reason||"");
  if(value.indexOf("@P5:")===0){
    try { var o=JSON.parse(value.slice(4)); if(Array.isArray(o.comments)) return o; } catch(e){}
  }
  return {reason:value,comments:[]};
}
function decisionText_(reason,comments,s){
  if(!Array.isArray(comments)) throw Error("Перевірте зауваження");
  var days=s.halfMode==="first_half"?15:new Date(s.year,s.month+1,0).getDate();
  var ids=s.employees.map(function(e){return e.id;});
  var items=comments.map(function(c){
    var text=String(c.text||"").trim();
    if(!text || text.length>500 || ids.indexOf(c.id)<0 || !Number.isInteger(c.day) || c.day<1 || c.day>days)
      throw Error("Перевірте коментар і дату клітинки");
    return {id:c.id,day:c.day,text:text};
  });
  var result="@P5:"+JSON.stringify({reason:reason,comments:items});
  if(result.length>45000) throw Error("Скоротіть загальний обсяг коментарів");
  return result;
}
function reviewVersions_(ss,id,label){
  var sh=ss.getSheetByName(REVIEW_SHEET), list=[];
  if(sh && sh.getLastRow()>1) sh.getRange(2,1,sh.getLastRow()-1,8).getValues().forEach(function(row,i){
    if(row[0]===label && row[1]===id) list.push({row:i+2,version:row[2],submitted:row[3],stage:row[4],
      reason:row[5],chunks:Number(row[6]),decided:row[7]});
  });
  return list;
}
function versionResponse_(ss,list,index){
  if(index<0) throw Error("Версію не знайдено");
  return {status:"ok",review:reviewInfo_(list[index]),snapshot:readSnapshot_(ss,list[index]),
    previous:index>0?readSnapshot_(ss,list[index-1]):null,number:index+1,
    versions:list.map(function(v,i){return {number:i+1,version:v.version,stage:v.stage,submitted:v.submitted,decided:v.decided};})};
}
function notifyDecision_(dept,label,stage){
  try {
    var cfg=dlContact_(dept.id), props=dlProps_();
    if(!cfg.enabled || !cfg.email || props.getProperty("DLdecisions")!=="1") return "off";
    var result=stage==="approved"?"погоджено":stage==="revoked"?"погодження скасовано":"повернуто на доопрацювання";
    var link=props.getProperty("DLsite");
    var body=dept.name+"\nТабель за "+label+" — "+result+".\n"+
      (stage==="approved"?"Друк, PDF та Excel доступні в застосунку.":"Відкрийте табель, перегляньте зауваження та подайте виправлену версію.")+
      (link?"\n"+link+"?dept="+dept.id:"");
    if(!MailApp.getRemainingDailyQuota()) return "failed";
    MailApp.sendEmail(cfg.email,"Табель П-5 · "+label+" · "+result,body);
    return "sent";
  } catch(e){return "failed";}
}
function workHours_(code,override){
  if(["Р","РС","РВ","ВЧ","РН","НУ"].indexOf(code)<0) return 0;
  if(override==null) return 8;
  if(typeof override!=="number" || !Number.isFinite(override) || override<0 || override>24) throw Error("Години мають бути в межах від 0 до 24");
  return Math.round(override*100)/100;
}
