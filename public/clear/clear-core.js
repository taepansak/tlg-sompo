/* clear-core.js — จับคู่รายการเบี้ยกับก้อนเงินที่ใช้เคลียร์ (logic only) */
(function (G) {
  'use strict';
  const toS = v => Math.round(Number(v) * 100);           // satang
  const fromS = s => s / 100;
  const num = v => { if (v == null || v === '') return null; if (typeof v === 'number') return v; if (typeof v === 'object' && v.result != null) return num(v.result); const m = String(v).replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; };
  const txt = v => v == null ? '' : (typeof v === 'object' ? (v.richText ? v.richText.map(t => t.text).join('') : v.text != null ? String(v.text) : v.result != null ? String(v.result) : v instanceof Date ? '' : '') : String(v)).trim();
  const norm = s => txt(s).replace(/\s+/g, '').toLowerCase();

  /**
   * Read a premium remittance sheet. `cell(r,c)` returns the raw value at 1-based row/col.
   * Returns {cols, items:[{row, seq, insurer, com, name, plate, net, gross, comm, tax, k, kFile, start}], payments:[{label, amount, row}], headerRows:[]}
   */
  function parseSheet(cell, maxRow, maxCol) {
    // locate header: a row containing ลำดับ + ทะเบียน + (เบี้ยรวม | ค่าเบี้ย)
    let hdr = -1; const cols = {};
    for (let r = 1; r <= Math.min(maxRow, 40) && hdr < 0; r++) {
      const row = {}; for (let c = 1; c <= maxCol; c++) row[c] = norm(cell(r, c));
      const find = re => { for (let c = 1; c <= maxCol; c++) if (re.test(row[c])) return c; return 0; };
      if (find(/^ลำดับ/) && find(/ทะเบียน/) && find(/เบี้ยรวม|ค่าเบี้ย/)) {
        hdr = r;
        cols.seq = find(/^ลำดับ/); cols.insurer = find(/^บริษัท$/); cols.com = find(/^com$/); cols.name = find(/ผู้เอาประกัน/);
        cols.plate = find(/ทะเบียน/); cols.net = find(/เบี้ยสุทธิ/); cols.gross = find(/เบี้ยรวม/); cols.mkt = find(/ค่าใช้จ่าย|การตลาด/);
        cols.k = find(/^ค่าเบี้ยประกัน|ค่าเบี้ย$/); cols.start = find(/เริ่มคุ้มครอง|วันคุ้มครอง/);
      }
    }
    if (hdr < 0) throw new Error('ไม่พบหัวตาราง (ต้องมีคอลัมน์ ลำดับ / ทะเบียน / เบี้ยรวม)');
    // the sub-header row under it names com / ภาษี for the marketing columns
    cols.comm = cols.mkt; cols.tax = cols.mkt ? cols.mkt + 1 : 0;
    for (let c = 1; c <= maxCol; c++) { const t = norm(cell(hdr + 1, c)); if (t === 'com') cols.comm = c; if (t === 'ภาษี') cols.tax = c; }

    const items = [], headerRows = [hdr]; let payRow = -1;
    for (let r = hdr + 1; r <= maxRow; r++) {
      const rowTxt = []; for (let c = 1; c <= Math.min(maxCol, 12); c++) rowTxt.push(norm(cell(r, c)));
      if (rowTxt.some(t => t === 'ชำระโดย' || t === 'ชำระโดย:')) { payRow = r; break; }
      if (norm(cell(r, cols.seq)) === 'ลำดับ') { headerRows.push(r); continue; }
      const seq = num(cell(r, cols.seq)), gross = num(cell(r, cols.gross));
      if (seq == null || gross == null || typeof cell(r, cols.seq) === 'string' && !/^\d+$/.test(txt(cell(r, cols.seq)))) continue;
      const net = num(cell(r, cols.net)) || 0, com = num(cell(r, cols.com)) || 0, tax = num(cell(r, cols.tax)) || 0;
      const comm = Math.round(net * com) / 100;            // = G*D/100 rounded to satang
      const kCalc = fromS(toS(gross) - toS(comm) + toS(tax));
      const kFile = num(cell(r, cols.k));
      const s = cell(r, cols.start);
      items.push({ row: r, seq, insurer: txt(cell(r, cols.insurer)), com, name: txt(cell(r, cols.name)), plate: txt(cell(r, cols.plate)), net, gross, comm, tax, k: kCalc, kFile, start: s instanceof Date ? s : (s && s.result instanceof Date ? s.result : null) });
    }
    const payments = [];
    if (payRow > 0) {
      for (let r = payRow + 1; r <= Math.min(maxRow, payRow + 60); r++) {
        let label = '', amount = null, amtCol = 0;
        for (let c = 1; c <= maxCol; c++) {
          const v = cell(r, c); if (v == null || v === '') continue;
          if (typeof v === 'object' && v.formula && /sum/i.test(v.formula)) { label = ''; amount = null; break; }
          const n = num(v), t = txt(v);
          if (!label && t && /[ก-๙a-z]/i.test(t)) label = t;
          else if (label && t !== label && amount == null && (typeof v === 'number' || /^-?[\d,]+(\.\d+)?$/.test(t) || (typeof v === 'object' && typeof v.result === 'number'))) { amount = n; amtCol = c; }
        }
        if (/เงินเกิน|รวม|ยอด/.test(label) && !/เงินโอน|บัตร|เช็ค|โอน/.test(label)) continue;
        if (label && amount) payments.push({ label, amount, row: r, col: amtCol });
      }
    }
    return { cols, items, payments, headerRows, payRow };
  }

  /**
   * Allocate payments to items in order: a running balance pays each item's K.
   * When the balance is smaller than the item's K, the next payment(s) are added (top-up),
   * exactly as the manual sheet does (M = balance carried, N = new money, O = available, P = K, Q = O-P).
   */
  function allocate(items, payments) {
    let pi = 0, bal = 0, cur = null; const rows = [], use = payments.map((p, idx) => ({ ...p, idx, used: 0, first: null, last: null }));
    const take = it => { const p = use[pi++]; if (!p) return null; if (p.first == null) p.first = it.seq; return p; };
    items.forEach((it, i) => {
      const K = toS(it.k); const r = { ...it, carry: null, add: [], avail: 0, pay: K, left: 0, src: '', srcNew: '', short: false };
      if (i === 0) { const p = take(it); if (p) { bal = toS(p.amount); cur = p; } r.avail = bal; r.first = true; }
      else {
        r.carry = bal; let a = bal;
        while (a < K && pi < use.length) { const p = take(it); r.add.push(p); a += toS(p.amount); }
        r.avail = a;
      }
      r.src = cur ? cur.label : ''; r.srcIdx = cur ? cur.idx : -1;
      // spend: remainder of the current pool first, then the new money
      let need = K;
      if (cur) { const fromCur = Math.min(need, Math.max(0, r.first ? r.avail : r.carry)); cur.used += fromCur; need -= fromCur; cur.last = it.seq; }
      for (const p of r.add) { const x = Math.min(need, toS(p.amount)); p.used += x; need -= x; if (x > 0) p.last = it.seq; cur = p; }
      if (r.add.length) { r.srcNew = r.add.map(p => p.label).join(' + '); r.newIdx = r.add[r.add.length - 1].idx; }
      r.left = r.avail - K; bal = r.left; r.short = r.left < 0;
      if (!cur && r.add.length === 0) r.short = true;
      rows.push(r);
    });
    use.forEach(p => { p.used = fromS(p.used); p.left = fromS(toS(p.amount) - toS(p.used)); });
    const totalK = fromS(items.reduce((s, it) => s + toS(it.k), 0)), totalPay = fromS(payments.reduce((s, p) => s + toS(p.amount), 0));
    return { rows: rows.map(r => ({ ...r, carry: r.carry == null ? null : fromS(r.carry), avail: fromS(r.avail), pay: fromS(r.pay), left: fromS(r.left), addAmt: r.add.map(p => p.amount) })), payments: use, totalK, totalPay, excess: fromS(toS(totalPay) - toS(totalK)), unused: use.filter(p => p.first == null) };
  }

  /** write columns M–S into the original sheet (ExcelJS worksheet) + a summary sheet */
  function writeWorkbook(wb, ws, P, A) {
    const L = c => ws.getColumn(c).letter;
    const kL = L(P.cols.k || 11);
    const cM = 13, cN = 14, cO = 15, cP = 16, cQ = 17, cR = 18, cS = 19;
    const numFmt = '#,##0.00';
    const hdr = P.headerRows[0];
    const heads = { [cM]: 'ยอดยกมา', [cN]: 'เงินเข้าเพิ่ม', [cO]: 'ยอดใช้ได้', [cP]: 'ตัดค่าเบี้ย', [cQ]: 'คงเหลือ', [cR]: 'ชำระโดย', [cS]: 'ก้อนใหม่ที่เติม' };
    const hcell = ws.getRow(hdr).getCell(P.cols.k || 11);
    for (const c in heads) { const x = ws.getRow(hdr).getCell(+c); x.value = heads[c]; x.font = hcell.font; x.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; x.border = hcell.border; }
    // clear old M–S on data rows
    for (const it of P.items) for (let c = cM; c <= cS; c++) ws.getRow(it.row).getCell(c).value = null;
    let prev = null;
    A.rows.forEach((r, i) => {
      const row = ws.getRow(r.row), base = row.getCell(P.cols.k || 11);
      const set = (c, v, fmt) => { const x = row.getCell(c); x.value = v; x.font = base.font; x.border = base.border; if (fmt) x.numFmt = fmt; };
      if (i === 0) set(cO, r.avail, numFmt);
      else if (r.add.length) {
        set(cM, { formula: `${L(cQ)}${prev}`, result: r.carry }, numFmt);
        set(cN, r.addAmt.length === 1 ? r.addAmt[0] : { formula: r.addAmt.join('+'), result: r.addAmt.reduce((a, b) => a + b, 0) }, numFmt);
        set(cO, { formula: `SUM(${L(cM)}${r.row}:${L(cN)}${r.row})`, result: r.avail }, numFmt);
      } else set(cO, { formula: `${L(cQ)}${prev}`, result: r.avail }, numFmt);
      set(cP, { formula: `${kL}${r.row}`, result: r.pay }, numFmt);
      set(cQ, { formula: `${L(cO)}${r.row}-${L(cP)}${r.row}`, result: r.left }, numFmt);
      set(cR, r.src); if (r.srcNew) set(cS, r.srcNew);
      if (r.short) row.getCell(cQ).font = Object.assign({}, base.font, { color: { argb: 'FFC00000' }, bold: true });
      prev = r.row;
    });
    [cM, cN, cO, cP, cQ].forEach(c => { if ((ws.getColumn(c).width || 0) < 13) ws.getColumn(c).width = 13; });
    [cR, cS].forEach(c => { if ((ws.getColumn(c).width || 0) < 20) ws.getColumn(c).width = 20; });

    const old = wb.getWorksheet('สรุปการเคลียร์'); if (old) wb.removeWorksheet(old.id);
    const sm = wb.addWorksheet('สรุปการเคลียร์');
    sm.columns = [{ width: 6 }, { width: 26 }, { width: 15 }, { width: 15 }, { width: 15 }, { width: 18 }, { width: 22 }];
    const t = sm.addRow(['สรุปการเคลียร์เบี้ย — ' + ws.name]); t.font = { bold: true, size: 13 };
    sm.addRow([]);
    const h = sm.addRow(['ลำดับ', 'ก้อนเงิน', 'ยอดเงิน', 'ใช้ไป', 'คงเหลือ', 'ใช้กับรายการลำดับ', 'สถานะ']); h.font = { bold: true };
    h.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE3F0' } }; c.border = { bottom: { style: 'thin' } }; });
    A.payments.forEach((p, i) => {
      const x = sm.addRow([i + 1, p.label, p.amount, p.used, p.left, p.first == null ? '-' : (p.first === p.last ? String(p.first) : p.first + ' – ' + p.last), p.first == null ? 'ยังไม่ได้ใช้' : p.left > 0.004 ? 'เหลือ (เงินเกิน)' : 'ใช้หมด']);
      [3, 4, 5].forEach(c => x.getCell(c).numFmt = numFmt);
    });
    sm.addRow([]);
    const tot = [['รวมค่าเบี้ยที่ต้องชำระ', A.totalK], ['รวมเงินที่ชำระมา', A.totalPay], [A.excess >= 0 ? 'เงินเกิน (ยังไม่ใช้)' : 'เงินขาด', Math.abs(A.excess)]];
    tot.forEach(([l, v]) => { const x = sm.addRow(['', l, v]); x.getCell(3).numFmt = numFmt; x.font = { bold: true }; });
  }


  /**
   * Build a fresh clearing workbook that looks like the original: header rows, the kept items
   * (renumbered, own formulas), the total row, the payment block (current payments), then M–S.
   * Excluded items go to a second sheet "ไม่เคลียร์รอบนี้".
   */
  function buildClearBook(ExcelJS, src, P, keep, drop, pays) {
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(src.name, { pageSetup: Object.assign({}, src.pageSetup), properties: Object.assign({}, src.properties) });
    const cols = P.cols, hdr = P.headerRows[0], lastCol = Math.max(12, cols.start || 12);
    const L = c => ws.getColumn(c).letter;
    for (let c = 1; c <= Math.max(src.columnCount, 19); c++) { const w = src.getColumn(c).width; if (w) ws.getColumn(c).width = w; }
    const st = cell => JSON.parse(JSON.stringify(cell.style || {}));
    const copyRow = (sheet, sr, dr, maxC) => { const s = src.getRow(sr), d = sheet.getRow(dr); if (s.height) d.height = s.height; for (let c = 1; c <= maxC; c++) { const x = s.getCell(c), y = d.getCell(c); const v = x.value; y.value = v && typeof v === 'object' && (v.formula || v.sharedFormula) ? (v.result ?? null) : v; y.style = st(x); } };
    const copyHeader = sheet => {
      for (let r = 1; r <= hdr + 1; r++) copyRow(sheet, r, r, lastCol);
      for (const m of src.model.merges || []) { const mm = m.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/); if (!mm) continue; const r1 = +mm[2], r2 = +mm[4]; if (r2 <= hdr + 1 && sheet.getColumn(mm[3]).number <= lastCol) { try { sheet.mergeCells(m); } catch (e) {} } }
    };
    const tplItem = P.items[0].row;
    const writeItems = (sheet, list, start, keepSeq) => {
      list.forEach((it, i) => {
        const r = start + i, s = src.getRow(it.row), d = sheet.getRow(r); d.height = src.getRow(tplItem).height || 17.25;
        for (let c = 1; c <= lastCol; c++) d.getCell(c).style = st(s.getCell(c));
        const put = (c, v) => { if (c) d.getCell(c).value = v; };
        put(cols.seq, keepSeq ? it.seq : i + 1); put(cols.insurer, it.insurer); put(cols.com, it.com); put(cols.name, it.name); put(cols.plate, it.plate);
        put(cols.net, it.net); put(cols.gross, it.gross);
        if (cols.comm) put(cols.comm, { formula: `${L(cols.net)}${r}*${it.com}/100`, result: it.comm });
        if (cols.tax) put(cols.tax, it.tax || 0);
        put(cols.k, { formula: `${L(cols.gross)}${r}-${L(cols.comm)}${r}+${L(cols.tax)}${r}`, result: it.k });
        if (cols.start) { const v = s.getCell(cols.start).value; put(cols.start, v && v.result instanceof Date ? v.result : v); }
      });
      return start + list.length;
    };
    // find the original total row (คำว่า "รวม") to borrow its look
    const lastItem = P.items[P.items.length - 1].row; let totRow = 0;
    for (let r = lastItem + 1; r < (P.payRow > 0 ? P.payRow : lastItem + 6); r++) if (/รวม/.test(txt(src.getRow(r).getCell(cols.plate).value))) { totRow = r; break; }
    const writeTotal = (sheet, r, first, last) => {
      const d = sheet.getRow(r); if (totRow) { d.height = src.getRow(totRow).height; for (let c = 1; c <= lastCol; c++) d.getCell(c).style = st(src.getRow(totRow).getCell(c)); }
      d.getCell(cols.plate).value = 'รวม'; if (!totRow) d.getCell(cols.plate).font = { bold: true };
      for (const c of [cols.net, cols.gross, cols.comm, cols.tax, cols.k].filter(Boolean)) d.getCell(c).value = last >= first ? { formula: `SUM(${L(c)}${first}:${L(c)}${last})` } : 0;
    };

    // ---- main sheet
    copyHeader(ws);
    const first = hdr + 2, end = writeItems(ws, keep, first, false), last = end - 1, totR = end;
    writeTotal(ws, totR, first, last);
    // payment block
    const pr = P.payRow > 0 ? P.payRow : 0, p0 = P.payments[0] ? P.payments[0].row : 0;
    const sty = (r, c) => r ? st(src.getRow(r).getCell(c)) : {};
    let r = totR + 2;
    ws.getRow(r).getCell(3).value = 'ชำระโดย'; ws.getRow(r).getCell(3).style = sty(pr, 3); r += 2;
    const payStart = r;
    pays.forEach(p => {
      const d = ws.getRow(r); if (p0) d.height = src.getRow(p0).height;
      d.getCell(1).value = p.label; d.getCell(1).style = sty(p0, 1); d.getCell(5).value = Number(p.amount); d.getCell(5).style = sty(p0, 5);
      try { ws.mergeCells(r, 1, r, 3); } catch (e) {}
      r++;
    });
    let sumStyle = {}, exRow = 0;
    if (p0) { for (let x = P.payments[P.payments.length - 1].row + 1; x < P.payments[P.payments.length - 1].row + 6; x++) { const v = src.getRow(x).getCell(5).value; if (v && v.formula && /sum/i.test(v.formula)) { sumStyle = st(src.getRow(x).getCell(5)); break; } } for (let x = p0; x < p0 + 40; x++) if (/เงินเกิน/.test(txt(src.getRow(x).getCell(3).value))) { exRow = x; break; } }
    const sumR = r; ws.getRow(sumR).getCell(5).value = { formula: `SUM(E${payStart}:E${Math.max(payStart, r - 1)})` }; ws.getRow(sumR).getCell(5).style = Object.keys(sumStyle).length ? sumStyle : { numFmt: '#,##0.00', border: { bottom: { style: 'double' } } };
    const exR = sumR + 2, kL = L(cols.k);
    ws.getRow(exR).getCell(3).value = 'เงินเกิน'; ws.getRow(exR).getCell(3).style = sty(exRow, 3);
    ws.getRow(exR).getCell(5).value = { formula: `E${sumR}-${kL}${totR}` }; ws.getRow(exR).getCell(5).style = sty(exRow, 5);
    ws.getRow(exR).getCell(6).value = 'ยังไม่ใช้'; ws.getRow(exR).getCell(6).style = sty(exRow, 6);
    // M–S + summary sheet, computed on the new layout
    const P2 = parseSheet((rr, cc) => ws.getRow(rr).getCell(cc).value, ws.rowCount, Math.max(ws.columnCount, 12));
    const A2 = allocate(P2.items, pays);
    writeWorkbook(wb, ws, P2, A2);

    // ---- excluded sheet
    if (drop.length) {
      const xs = wb.addWorksheet('ไม่เคลียร์รอบนี้', { pageSetup: Object.assign({}, src.pageSetup) });
      for (let c = 1; c <= lastCol + 1; c++) { const w = src.getColumn(c).width; if (w) xs.getColumn(c).width = w; }
      copyHeader(xs);
      const t = xs.getRow(Math.max(1, hdr - 2)).getCell(cols.seq || 2); t.value = `รายการที่ไม่เคลียร์ในรอบนี้ (${drop.length} รายการ) — ลำดับตามไฟล์เดิม`; t.font = { bold: true, size: 11, color: { argb: 'FFC00000' } };
      const e = writeItems(xs, drop, hdr + 2, true);
      writeTotal(xs, e, hdr + 2, e - 1);
    }
    return { wb, A: A2 };
  }

  G.ClearCore = { parseSheet, allocate, writeWorkbook, buildClearBook, num, txt };
})(typeof window !== 'undefined' ? window : globalThis);
