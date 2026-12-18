const zIds = ["zType","zTo","zToName","zHead","zPos","zName","zFrom","zDays","zYear","zBase","zAdd"];
const zKey = () => "zLog_" + state.currentDept;
function zRead() { try { return JSON.parse(localStorage.getItem(zKey())) || []; } catch (e) { return []; } }
function zWrite(list) { try { localStorage.setItem(zKey(), JSON.stringify(list.slice(0, 50))); } catch (e) {} zLogDraw(); }
function zRemember() {
  const emp = state.employees[zEl("zEmp").value]; if (!emp) return;
  const v = Object.fromEntries(zIds.map(i => [i, zEl(i).value]));
  v.help = zEl("zHelp").checked;
  v.zFormat = zEl("zFormat").value;
  v.zRecipient = zEl("zRecipient").value;
  zWrite([{ emp: emp.id, name: emp.name.split(",")[0], v }, ...zRead().filter(x => !(x.emp === emp.id && x.v.zFrom === v.zFrom && x.v.zType === v.zType))]);
}
function zLogDraw() {
  const list = zRead();
  zEl("zLog").innerHTML = list.length ? list.map((x, i) => `<div style="display:flex;gap:6px;margin-top:6px"><button class="btn btn-outline btn-sm" style="flex:1" onclick="zOpenSaved(${i})">${psEsc(cleanData(x.name))} · ${psEsc(x.v.zFrom)} · ${psEsc(x.v.zDays)} дн.</button><button class="btn btn-outline btn-sm" title="Видалити" onclick="zDrop(${i})">✕</button></div>`).join("") : "<p style='font-size:12px'>Тут з’являться заяви після друку або завантаження.</p>";
}
// хто з колег уже має відпустку на ці дати
function zOverlap() {
  const emp = state.employees[zEl("zEmp").value], from = zEl("zFrom").value;
  const d = new Date(from + "T12:00"); d.setDate(d.getDate() + parseInt(zEl("zDays").value, 10) - 1);
  if (!emp || isNaN(d)) return "";
  const to = d.toLocaleDateString("sv-SE");
  const names = (state.vacations || []).filter(v => v.empId !== emp.id && v.from <= to && v.to >= from)
    .map(v => (state.employees.find(e => e.id === v.empId) || { name: "" }).name.split(",")[0]).filter(Boolean);
  return names.length ? " · ⚠️ у ці дати вже відпустка: " + [...new Set(names)].join(", ") : "";
}
function zDrop(i) { const l = zRead(); l.splice(i, 1); zWrite(l); }
function zOpenSaved(i) {
  const x = zRead()[i], n = state.employees.findIndex(e => e.id === x.emp);
  if (n < 0) { alert("Цього працівника вже немає у списку"); return; }
  zEl("zEmp").value = n; zUpdate({ target: zEl("zEmp") });
  zIds.forEach(id => zEl(id).value = x.v[id] || "");
  zRestoreRecipient({ ...x.v, zRecipient: x.v.zRecipient || "other" });
  zEl("zFormat").value = x.v.zFormat === "askod" ? "askod" : "paper";
  zEl("zHelp").checked = !!x.v.help;
  zUpdate({ target: zEl("zYear") });
}
// Minimal uncompressed ZIP package for a native Word document. No CDNs or uploads.
function zZip(parts) {
  const enc = new TextEncoder(), chunks = [], entries = [];
  const bytes = size => new Uint8Array(size);
  const view = arr => new DataView(arr.buffer);
  const checksum = data => {
    let crc = -1;
    for (const ch of data) {
      crc ^= ch;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ -1) >>> 0;
  };
  let offset = 0, centralSize = 0;
  for (const [path, value] of Object.entries(parts)) {
    const name = enc.encode(path), data = enc.encode(value), crc = checksum(data);
    const local = bytes(30), l = view(local), central = bytes(46), c = view(central);
    l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true);
    l.setUint16(12, 33, true); // 1980-01-01
    l.setUint32(14, crc, true); l.setUint32(18, data.length, true);
    l.setUint32(22, data.length, true); l.setUint16(26, name.length, true);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
    c.setUint16(14, 33, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true);
    c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
    chunks.push(local, name, data); entries.push(central, name);
    offset += local.length + name.length + data.length; centralSize += central.length + name.length;
  }
  const end = bytes(22), e = view(end), count = entries.length / 2;
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, count, true); e.setUint16(10, count, true);
  e.setUint32(12, centralSize, true); e.setUint32(16, offset, true);
  return [...chunks, ...entries, end];
}
function zDocx(c) {
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const esc = val => psEsc(val).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "");
  const para = (line, properties, bold = false) => `<w:p><w:pPr>${properties}</w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>${bold ? '<w:b/>' : ''}<w:sz w:val="28"/></w:rPr><w:t xml:space="preserve">${esc(line)}</w:t></w:r></w:p>`;
  const spacing = '<w:spacing w:after="0" w:line="360" w:lineRule="auto"/>';
  const to = c.to.flatMap(line => line.split(/\r?\n/)).filter(Boolean)
    .map(line => para(line, spacing + '<w:ind w:left="4535"/>')).join("");
  const heading = para("ЗАЯВА", '<w:spacing w:before="400" w:after="240"/><w:jc w:val="center"/>', true);
  const body = [c.body, c.attachments].filter(Boolean).flatMap(line => line.split(/\r?\n/))
    .map(line => para(line, spacing + '<w:ind w:firstLine="709"/><w:jc w:val="both"/>')).join("");
  const parts = {
    "[Content_Types].xml": xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    "_rels/.rels": xml + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    "word/document.xml": xml + `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${to}${heading}${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="850" w:bottom="1134" w:left="1701" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`
  };
  return new Blob(zZip(parts), {type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
}
function zWord() {
  const c = zContent(); if (!c) { alert("Вкажіть дату початку та кількість днів"); return; }
  const a = document.createElement("a"), askod = zAskod();
  const blob = askod ? zDocx(c) : new Blob(["\ufeff" + zHtml().replace(".to{margin-left:50%}", ".to{margin-left:8cm}")], { type: "application/msword" });
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = `Заява${askod ? "_АСКОД" : ""}_${zEl("zName").value.trim().split(/\s+/)[0]}_${zEl("zFrom").value}.${askod ? "docx" : "doc"}`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  zSaveFormPrefs(); zRemember();
}
[7, 14, 24, 30].forEach(n => {
  const b = document.createElement("button");
  b.type = "button"; b.className = "btn btn-outline btn-sm"; b.textContent = n + " дн.";
  b.onclick = () => { zEl("zDays").value = n; zUpdate({ target: zEl("zDays") }); };
  zEl("zQuick").append(b);
});
// залишок щорічної основної відпустки за робочий рік (30 днів для держслужбовців)
function zBalance() {
  const emp = state.employees[zEl("zEmp").value], m = zEl("zYear").value.match(/(\d\d)\.(\d\d)\.(\d{4}).*?(\d\d)\.(\d\d)\.(\d{4})/);
  if (!emp || !m || zEl("zType").value > 1) return "";
  const lo = `${m[3]}-${m[2]}-${m[1]}`, hi = `${m[6]}-${m[5]}-${m[4]}`;
  const used = (state.vacations || []).filter(v => v.empId === emp.id && v.code === "В" && v.from >= lo && v.from <= hi && v.from !== zEl("zFrom").value)
    .reduce((t, v) => t + Math.round((new Date(v.to) - new Date(v.from)) / 864e5) + 1, 0);
  const left = 30 - used - (parseInt(zEl("zDays").value, 10) || 0);
  return ` · у графіку за цей період ще ${used} дн., після цієї заяви залишиться ${left} з 30` + (left < 0 ? " ⚠️ перевищення" : "");
}
