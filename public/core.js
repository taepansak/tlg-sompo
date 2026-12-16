/* core.js — แปลงไฟล์สหกรณ์ → master template ซมโปะ (logic only, no DOM) */
(function (G) {
  'use strict';

  // ---------- master template ----------
  const MASTER_HEADERS = ['', 'ผู้เอาประกันภัย', 'ID CARD', 'เลขที่ ถนน หมู่ หมู่บ้าน', 'ตำบล', 'อำเภอ', 'จังหวัด', 'รหัสไปรษณีย์', 'ประเภท', 'EFFECTIVE_DATE', 'EXPIRTY_DATE', 'MAKE', 'MODEL', 'MODEL_YEAR', 'MOTOR_CODE', 'REDPLATE', 'ทะเบียน', 'ตัวเลข', 'จังหวัด', 'เลขถัง', 'CC/แรงม้า', 'ทุน', 'เบี้ยประเภท', 'เบี้ยพรบ.'];
  const OUT_KEYS = ['seq', 'name', 'id', 'addr', 'sub', 'dist', 'prov', 'zip', 'cover', 'start', 'end', 'make', 'model', 'year', 'motor', 'red', 'plateP', 'plateN', 'plateProv', 'vin', 'cc', 'sum', 'prem', 'cmi'];
  const COL_WIDTHS = [4.3, 30, 27.1, 22.3, 15.4, 19.1, 16.1, 12.7, 16, 15, 13.4, 9.1, 13, 13, 10.7, 12.1, 9.1, 13, 14.7, 21.4, 9.1, 13, 14, 13];

  // ---------- source field rules (order matters: specific → general) ----------
  const FIELD_LABELS = {
    name: 'ชื่อผู้เอาประกัน', namePrefix: 'คำนำหน้าชื่อ', nameSuffix: 'คำลงท้ายชื่อ', id: 'เลขบัตร / เลขนิติบุคคล',
    addr: 'ที่อยู่', subDist: 'ตำบล+อำเภอ (รวมช่อง)', sub: 'ตำบล/แขวง', dist: 'อำเภอ/เขต', prov: 'จังหวัด (ที่อยู่)', zip: 'รหัสไปรษณีย์',
    start: 'วันเริ่มคุ้มครอง', end: 'วันสิ้นสุดคุ้มครอง', make: 'ยี่ห้อ', model: 'รุ่น', year: 'ปีรถ', cc: 'CC / แรงม้า',
    plate: 'ทะเบียนรถ', plateProv: 'จังหวัดทะเบียน', red: 'ป้ายแดง (ใช่/ไม่ใช่)', vin: 'เลขตัวถัง', fuel: 'เชื้อเพลิง / ประเภทรถ', motorSrc: 'รหัสรถที่ส่งมา (อ้างอิง)',
    insurer: 'บริษัทประกัน', ignore: '— ไม่ใช้ —'
  };
  const RULES = [
    ['ignore', [], ['วันที่', 'date', 'วันที่แจ้ง', 'วันที่ส่ง', 'ลำดับ', 'no', 'ที่', 'orderno', 'order', 'หมายเหตุ', 'remark', 'สี', 'สีรถ', 'color', 'ที่นั่ง', 'seat']],
    ['nameSuffix', ['ชื่อท้าย', 'คำลงท้าย', 'ท้ายชื่อ', 'suffix'], []],
    ['namePrefix', ['นำหน้า', 'คำนำ', 'prefix'], []],
    ['plateProv', ['จังหวัดทะเบียน', 'จังหวัดจดทะเบียน', 'ทะเบียนจังหวัด', 'จวทะเบียน', 'plateprovince'], []],
    ['id', ['บัตร', 'idcard', 'ทะเบียนบริษัท', 'ทะเบียนนิติ', 'นิติบุคคล', 'ผู้เสียภาษี', 'taxid', 'เลขประจำตัว', 'ทะเบียนสหกรณ์', 'citizen'], ['id']],
    ['end', ['สิ้นสุด', 'ถึง', 'หมดอายุ', 'expir', 'enddate'], ['to', 'end']],
    ['start', ['คุ้มครอง', 'ครุ้มครอง', 'เริ่ม', 'effective', 'startdate', 'inception'], ['from', 'start']],
    ['vin', ['ตัวถัง', 'เลขถัง', 'ถัง', 'chassis', 'vin', 'คัสซี'], []],
    ['ignore', ['เครื่องยนต์', 'เลขเครื่อง', 'engine', 'ประเภทการใช้', 'การใช้รถ', 'ลักษณะการใช้', 'เบอร์', 'โทร', 'แฟกซ์', 'fax', 'เมล', 'mail', 'phone', 'tel'], []],
    ['motorSrc', ['รหัสประกัน', 'รหัสรถ', 'motorcode', 'รหัสการใช้'], []],
    ['fuel', ['เชื้อเพลิง', 'พลังงาน', 'fuel', 'ไฟฟ้า', 'ประเภทรถ', 'ชนิดรถ'], ['ev']],
    ['year', ['ปีรถ', 'ปีรุ่น', 'ปีผลิต', 'ปีจด', 'modelyear', 'year', 'ปีที่ผลิต'], ['ปี']],
    ['cc', ['cc', 'ซีซี', 'แรงม้า', 'กำลัง', 'kw', 'ความจุ'], []],
    ['make', ['ยี่ห้อ', 'ยีห้อ', 'make', 'brand'], []],
    ['model', ['รุ่น', 'model'], []],
    ['red', ['ป้ายแดง', 'redplate', 'ทะเบียนแดง'], ['red']],
    ['plate', ['ทะเบียน', 'plate', 'license'], []],
    ['zip', ['ไปรษณ', 'รหัสไปร', 'zip', 'postcode', 'postal'], []],
    ['subDist', ['แขวงเขต', 'ตำบลอำเภอ'], []],
    ['sub', ['ตำบล', 'แขวง', 'subdistrict', 'tambon'], []],
    ['dist', ['อำเภอ', 'เขต', 'district', 'amphur', 'amphoe'], []],
    ['prov', ['จังหวัด', 'province'], []],
    ['addr', ['ที่อยู่', 'address', 'เลขที่', 'บ้านเลขที่', 'ถนน'], []],
    ['name', ['ผู้เอาประกัน', 'ชื่อ', 'insured', 'name', 'สหกรณ์', 'ลูกค้า'], []],
    ['insurer', ['บประกัน', 'บริษัทประกัน', 'ประกัน', 'insurer'], []]
  ];

  const norm = s => String(s == null ? '' : s).toLowerCase().replace(/[\s.\-_/():#*,'"’]+/g, '');
  const RULES_N = RULES.map(([f, c, e]) => [f, c.map(norm), e.map(norm)]);

  function lev(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let p = Array.from({ length: n + 1 }, (_, i) => i);
    for (let i = 1; i <= m; i++) {
      const c = [i];
      for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      p = c;
    }
    return p[n];
  }
  const sim = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length, 1);

  /** guess the field for one header text. aliases = {normHeader: field} learned from user */
  function guessField(header, aliases) {
    const h = norm(header);
    if (!h) return { field: null, how: 'empty' };
    if (aliases && aliases[h]) return { field: aliases[h], how: 'learned' };
    for (const [f, cont, exact] of RULES_N) if (exact.includes(h)) return { field: f, how: 'exact' };
    for (const [f, cont] of RULES_N) if (cont.some(t => t && h.includes(t))) return { field: f, how: 'contains' };
    let best = null, bs = 0;
    for (const [f, cont, exact] of RULES_N) for (const t of cont.concat(exact)) {
      if (t.length < 3) continue;
      const s = Math.max(sim(h, t), h.length > t.length ? sim(h.slice(0, t.length), t) : 0);
      if (s > bs) { bs = s; best = f; }
    }
    if (bs >= 0.72) return { field: best, how: 'fuzzy' };
    return { field: 'ignore', how: 'unknown' };
  }

  // ---------- sheet analysis ----------
  const cellText = v => v == null ? '' : (v instanceof Date ? '' : String(v)).trim();

  function findHeaderRow(aoa) {
    let best = -1, bs = 0;
    for (let r = 0; r < Math.min(aoa.length, 25); r++) {
      const row = aoa[r] || [];
      let s = 0, filled = 0;
      for (const c of row) {
        const t = cellText(c); if (!t || t.length > 40) continue;
        filled++;
        const g = guessField(t);
        if (g.field && g.field !== 'ignore' && g.how !== 'fuzzy') s++;
      }
      if (filled >= 3 && s > bs) { bs = s; best = r; }
    }
    return bs >= 3 ? best : -1;
  }

  function isMasterLike(headersN) {
    return headersN.includes('motorcode') && (headersN.includes('effectivedate') || headersN.includes('expirtydate'));
  }

  /** returns {headerRow, columns:[{idx, header, field, how, cont}] , masterLike} */
  function analyzeSheet(aoa, aliases) {
    const hr = findHeaderRow(aoa);
    if (hr < 0) return { headerRow: -1, columns: [], masterLike: false };
    const row = aoa[hr] || [];
    const width = Math.max(row.length, ...aoa.slice(hr + 1, hr + 30).map(r => (r || []).length));
    const cols = []; let last = null;
    for (let i = 0; i < width; i++) {
      const t = cellText(row[i]);
      if (t) { const g = guessField(t, aliases); last = { idx: i, header: t, field: g.field, how: g.how, cont: 0 }; cols.push(last); }
      else if (last) cols.push({ idx: i, header: last.header + ' (ต่อ)', field: last.field, how: 'merged', cont: last.cont + 1, parent: last.idx });
    }
    // continuation columns that only carry dates (e.g. วันจดทะเบียน next to ทะเบียนรถ) are ignored at extraction time
    return { headerRow: hr, columns: cols, masterLike: isMasterLike(row.map(norm)) };
  }

  // ---------- value parsers ----------
  const THAI_MONTHS = { 'มค': 1, 'มกราคม': 1, 'กพ': 2, 'กุมภาพันธ์': 2, 'มีค': 3, 'มีนาคม': 3, 'เมย': 4, 'เมษายน': 4, 'พค': 5, 'พฤษภาคม': 5, 'มิย': 6, 'มิถุนายน': 6, 'กค': 7, 'กรกฎาคม': 7, 'สค': 8, 'สิงหาคม': 8, 'กย': 9, 'กันยายน': 9, 'ตค': 10, 'ตุลาคม': 10, 'พย': 11, 'พฤศจิกายน': 11, 'ธค': 12, 'ธันวาคม': 12 };
  function fixYear(y) {
    y = +y;
    if (y < 100) y = y >= 40 ? y + 2500 : y + 2000 + 543; // 2-digit years in Thai docs are พ.ศ. (69 → 2569)
    if (y > 2400) y -= 543;
    return y;
  }
  function mkDate(y, m, d) {
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) ? dt : null;
  }
  function parseDate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) {
      if (isNaN(v)) return null;
      let y = v.getUTCFullYear(); const m = v.getUTCMonth() + 1, d = v.getUTCDate();
      if (y > 2400) y -= 543;
      return mkDate(y, m, d);
    }
    if (typeof v === 'number') {
      if (v > 20000 && v < 80000) { const ms = Math.round((v - 25569) * 864e5); const dt = new Date(ms); return mkDate(fixYear(dt.getUTCFullYear()), dt.getUTCMonth() + 1, dt.getUTCDate()); }
      return null;
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
    if (m) return mkDate(fixYear(m[3]), +m[2], +m[1]);
    m = s.match(/^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})/);
    if (m) return mkDate(fixYear(m[1]), +m[2], +m[3]);
    m = s.match(/^(\d{1,2})\s*([ก-๙.]+)\s*(\d{2,4})/);
    if (m) { const mo = THAI_MONTHS[m[2].replace(/\./g, '')]; if (mo) return mkDate(fixYear(m[3]), mo, +m[1]); }
    return null;
  }
  const addYear = d => d ? mkDate(d.getUTCFullYear() + 1, d.getUTCMonth() + 1, d.getUTCDate()) || mkDate(d.getUTCFullYear() + 1, d.getUTCMonth() + 1, d.getUTCDate() - 1) : null;
  const fmtDate = d => d ? `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}` : '';
  const num = v => { if (typeof v === 'number') return v; const m = String(v || '').replace(/,/g, '').match(/\d+(\.\d+)?/); return m ? +m[0] : null; };

  // ---------- address ----------
  const PROVINCES = 'กรุงเทพมหานคร กระบี่ กาญจนบุรี กาฬสินธุ์ กำแพงเพชร ขอนแก่น จันทบุรี ฉะเชิงเทรา ชลบุรี ชัยนาท ชัยภูมิ ชุมพร เชียงราย เชียงใหม่ ตรัง ตราด ตาก นครนายก นครปฐม นครพนม นครราชสีมา นครศรีธรรมราช นครสวรรค์ นนทบุรี นราธิวาส น่าน บึงกาฬ บุรีรัมย์ ปทุมธานี ประจวบคีรีขันธ์ ปราจีนบุรี ปัตตานี พระนครศรีอยุธยา พะเยา พังงา พัทลุง พิจิตร พิษณุโลก เพชรบุรี เพชรบูรณ์ แพร่ ภูเก็ต มหาสารคาม มุกดาหาร แม่ฮ่องสอน ยโสธร ยะลา ร้อยเอ็ด ระนอง ระยอง ราชบุรี ลพบุรี ลำปาง ลำพูน เลย ศรีสะเกษ สกลนคร สงขลา สตูล สมุทรปราการ สมุทรสงคราม สมุทรสาคร สระแก้ว สระบุรี สิงห์บุรี สุโขทัย สุพรรณบุรี สุราษฎร์ธานี สุรินทร์ หนองคาย หนองบัวลำภู อ่างทอง อำนาจเจริญ อุดรธานี อุตรดิตถ์ อุทัยธานี อุบลราชธานี'.split(' ');
  const BKK_ZIP = { 'พระนคร': 10200, 'ดุสิต': 10300, 'หนองจอก': 10530, 'บางรัก': 10500, 'บางเขน': 10220, 'บางกะปิ': 10240, 'ปทุมวัน': 10330, 'ป้อมปราบศัตรูพ่าย': 10100, 'พระโขนง': 10260, 'มีนบุรี': 10510, 'ลาดกระบัง': 10520, 'ยานนาวา': 10120, 'สัมพันธวงศ์': 10100, 'พญาไท': 10400, 'ธนบุรี': 10600, 'บางกอกใหญ่': 10600, 'ห้วยขวาง': 10310, 'คลองสาน': 10600, 'ตลิ่งชัน': 10170, 'บางกอกน้อย': 10700, 'บางขุนเทียน': 10150, 'ภาษีเจริญ': 10160, 'หนองแขม': 10160, 'ราษฎร์บูรณะ': 10140, 'บางพลัด': 10700, 'ดินแดง': 10400, 'บึงกุ่ม': 10240, 'สาทร': 10120, 'บางซื่อ': 10800, 'จตุจักร': 10900, 'บางคอแหลม': 10120, 'ประเวศ': 10250, 'คลองเตย': 10110, 'สวนหลวง': 10250, 'จอมทอง': 10150, 'ดอนเมือง': 10210, 'ราชเทวี': 10400, 'ลาดพร้าว': 10230, 'วัฒนา': 10110, 'บางแค': 10160, 'หลักสี่': 10210, 'สายไหม': 10220, 'คันนายาว': 10230, 'สะพานสูง': 10240, 'วังทองหลาง': 10310, 'คลองสามวา': 10510, 'บางนา': 10260, 'ทวีวัฒนา': 10170, 'ทุ่งครุ': 10140, 'บางบอน': 10150 };
  const BKK_ALIASES = /^(กทม\.?|กรุงเทพฯ?|กรุงเทพ|bangkok)$/i;
  function cleanProv(p) {
    p = String(p || '').replace(/^(จังหวัด|จ\.)\s*/, '').trim();
    if (!p) return '';
    if (BKK_ALIASES.test(p) || p.startsWith('กรุงเทพ')) return 'กรุงเทพมหานคร';
    const hit = PROVINCES.find(x => x === p) || PROVINCES.find(x => sim(x, p) >= 0.8);
    return hit || p;
  }
  const expandAbbr = s => String(s || '').replace(/ถ\.\s*/g, 'ถนน').replace(/ซ\.\s*/g, 'ซอย').replace(/ม\.\s*(?=\d)/g, 'หมู่ ').replace(/\s+/g, ' ').trim();

  /** parse a free-text address. returns {line, sub, dist, prov, zip} */
  function parseAddress(text) {
    let s = ' ' + String(text || '').replace(/\s+/g, ' ') + ' ';
    const out = { line: '', sub: '', dist: '', prov: '', zip: '' };
    let m = s.match(/\b(\d{5})\b/); if (m) { out.zip = m[1]; s = s.replace(m[0], ' '); }
    const take = re => { const mm = s.match(re); if (mm) { s = s.replace(mm[0], ' '); return mm[1].trim(); } return ''; };
    out.sub = take(/(?:แขวง|ตำบล|ต\.)\s*([^\s]+)/);
    out.dist = take(/(?:เขต|อำเภอ|อ\.)\s*([^\s]+)/);
    out.prov = take(/(?:จังหวัด|จ\.)\s*([^\s]+)/);
    if (!out.prov) {
      const mm = s.match(/\s(กทม\.?|กรุงเทพมหานคร|กรุงเทพฯ?)\s/);
      if (mm) { out.prov = 'กรุงเทพมหานคร'; s = s.replace(mm[1], ' '); }
      else { const p = PROVINCES.find(x => s.includes(' ' + x + ' ')); if (p) { out.prov = p; s = s.replace(' ' + p + ' ', ' '); } }
    }
    out.prov = cleanProv(out.prov);
    out.line = expandAbbr(s);
    return out;
  }
  const stripPre = (s, re) => String(s || '').replace(re, '').trim();

  // ---------- plate / vin ----------
  function parsePlate(text) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    const m = s.match(/^(\d?\s?[ก-ฮ]{1,3})\s*[-\s]?\s*(\d{1,4})\s*(.*)$/);
    if (m) return { p: m[1].replace(/\s/g, ''), n: m[2], prov: m[3].trim() };
    return { p: s, n: '', prov: '' };
  }

  // ---------- EV detection ----------
  const DEFAULT_EV = {
    brands: ['BYD', 'NETA', 'ORA', 'AION', 'TESLA', 'DEEPAL', 'ZEEKR', 'XPENG', 'AVATR', 'WULING', 'GAC AION', 'ZEEKR', 'LEAPMOTOR', 'MG EP', 'VOLT'],
    models: ['EP', 'ZS EV', 'MG4', 'MG 4', 'ES', 'EV', 'E6', 'BZ4X', 'IONIQ', 'LEAF', 'EX30', 'C40', 'EV6', 'EV9', 'ATTO', 'DOLPHIN', 'SEAL', 'M6', 'E-VAN', 'ELECTRIC'],
    fuelEV: ['ไฟฟ้า', 'EV', 'BEV', 'ELECTRIC', 'แบตเตอรี่'],
    fuelICE: ['เบนซิน', 'ดีเซล', 'LPG', 'NGV', 'แก๊ส', 'ไฮบริด', 'HYBRID', 'GASOLINE', 'DIESEL', 'CNG']
  };
  const up = s => String(s || '').toUpperCase().trim();
  /** returns {code, why, sure} */
  function motorCode(r, ev) {
    ev = ev || DEFAULT_EV;
    const fuel = up(r.fuel);
    if (fuel) {
      if (ev.fuelICE.some(k => fuel.includes(up(k)))) return { code: '730', why: 'ช่องเชื้อเพลิง: ' + r.fuel, sure: true };
      if (ev.fuelEV.some(k => fuel.includes(up(k)))) return { code: 'E73', why: 'ช่องเชื้อเพลิง: ' + r.fuel, sure: true };
    }
    const mk = up(r.make), md = up(r.model), both = (mk + ' ' + md).trim();
    if (/ไฟฟ้า|ELECTRIC|\bKW\b/.test(up(r.ccRaw))) return { code: 'E73', why: 'ช่อง CC ระบุเป็นไฟฟ้า/kW', sure: true };
    if (ev.brands.some(b => both === up(b) || mk === up(b) || both.startsWith(up(b) + ' '))) return { code: 'E73', why: 'ยี่ห้อรถไฟฟ้า: ' + both, sure: true };
    if (md && ev.models.some(m => { const k = up(m); return md === k || new RegExp('(^|[\\s\\-])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[\\s\\-])').test(md); }))
      return { code: 'E73', why: 'รุ่นรถไฟฟ้า: ' + both, sure: true };
    if (mk || md) return { code: '730', why: 'ไม่ตรงรายชื่อรถไฟฟ้า → รถสันดาป', sure: true };
    return { code: '730', why: 'ไม่มีข้อมูลยี่ห้อ/รุ่น — ใส่ 730 ไว้ก่อน', sure: false };
  }

  // ---------- insured profiles ----------
  const normName = s => norm(s).replace(/สหกรณ์|จำกัด|บริษัท|ห้างหุ้นส่วน|หจก|บจก|coop|co|ltd/g, '');
  const digits = s => String(s || '').replace(/\D/g, '');
  function matchProfile(name, profiles, id) { const m = matchProfileEx(name, profiles, id); return m ? m.p : null; }
  function matchProfileEx(name, profiles, id) {
    const d = digits(id);
    if (d.length >= 10) { const byId = (profiles || []).find(p => digits(p.id) === d); if (byId) return { p: byId, how: 'id' }; }
    const n = normName(name); if (!n) return null;
    let best = null, bs = 0;
    for (const p of profiles || []) for (const cand of [p.name].concat(p.aliases || [])) {
      const s = sim(n, normName(cand)); if (s > bs) { bs = s; best = p; }
    }
    if (bs >= 0.82) return { p: best, how: bs === 1 ? 'exact' : 'fuzzy' };
    // short form inside the full name, e.g. "มังกรทองแท็กซี่" → "มังกรทองแท็กซี่มิเตอร์" — only if exactly one profile fits; flagged for checking
    if (n.length >= 6) {
      const hits = (profiles || []).filter(p => [p.name].concat(p.aliases || []).some(c => { const x = normName(c); return x.includes(n) || (x.length >= 6 && n.includes(x)); }));
      if (hits.length === 1) return { p: hits[0], how: 'partial' };
    }
    return null;
  }

  /** read a co-op master list sheet (ชื่อ, เลขผู้เสียภาษี, ที่อยู่, ตำบล, อำเภอ, จังหวัด, ไปรษณีย์) */
  function readProfileList(aoa) {
    const a = analyzeSheet(aoa, {}); if (a.headerRow < 0) return [];
    const col = f => { const c = a.columns.find(c => c.field === f && !c.cont); return c ? c.idx : -1; };
    const ix = { name: col('name'), id: col('id'), addr: col('addr'), sub: col('sub'), dist: col('dist'), prov: col('prov'), zip: col('zip') };
    if (ix.name < 0) return [];
    const out = [];
    for (let r = a.headerRow + 1; r < aoa.length; r++) {
      const row = aoa[r] || [], g = k => ix[k] < 0 || row[ix[k]] == null ? '' : String(row[ix[k]]).replace(/\s+/g, ' ').trim();
      const name = g('name'); if (!name) continue;
      out.push({ name, id: g('id'), addr: g('addr'), sub: stripPre(g('sub'), /^(แขวง|ตำบล|ต\.)\s*/), dist: stripPre(g('dist'), /^(เขต|อำเภอ|อ\.)\s*/), prov: cleanProv(g('prov')), zip: g('zip') });
    }
    return out;
  }
  /** 13-digit Thai ID / tax ID check digit */
  const idChecksumOk = id => { const d = String(id || '').replace(/\D/g, ''); if (d.length !== 13) return false; let s = 0; for (let i = 0; i < 12; i++) s += +d[i] * (13 - i); return (11 - s % 11) % 10 === +d[12]; };

  // ---------- extraction ----------
  const SOMPO_RE = /ซม|ชม|สม\s*โป|sompo|somp/i;

  /**
   * Extract target rows from one analysed sheet.
   * opts: {profiles, ev, defaults:{cover, red, ev:{cc,sum,prem,cmi}, ice:{cc,sum,prem,cmi}}, sheetLabel}
   */
  function extractRows(aoa, analysis, opts) {
    const out = [], skipped = [];
    const cols = analysis.columns.filter(c => c.field && c.field !== 'ignore');
    for (let r = analysis.headerRow + 1; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const get = {}; // field -> [values in order]
      for (const c of cols) {
        const v = row[c.idx];
        if (v == null || v === '') continue;
        (get[c.field] = get[c.field] || []).push({ v, cont: c.cont });
      }
      const first = f => (get[f] && get[f][0]) ? get[f][0].v : '';
      const texts = f => (get[f] || []).filter(x => !(x.v instanceof Date)).map(x => String(x.v).trim()).filter(Boolean);

      const vin = texts('vin').join('').replace(/[\s\-]/g, '').toUpperCase();
      const plateTxt = texts('plate').join(' ');
      const redCol = texts('red').join(' '), RED_RE = /ป้ายแดง|ทะเบียนแดง|red\s*plate/i;
      const isRed = RED_RE.test(plateTxt) || /^(y|yes|ใช่|มี|แดง|ป้ายแดง|1|true|✓)$/i.test(redCol.trim());
      const plateOk = isRed || /^\d?\s?[ก-ฮ]{1,3}\s*[-\s]?\s*\d{1,4}\b/.test(plateTxt) || (texts('plate').length >= 2 && /^\d{1,4}$/.test(texts('plate')[1]));
      const filled = Object.keys(get).length;
      if ((vin.length < 8 && !plateOk) || filled < 3) { if (row.some(v => v != null && String(v).trim())) skipped.push({ row: r + 1, why: 'ไม่มีเลขถัง/ทะเบียน (แถวสรุปหรือหัวกระดาษ)' }); continue; }
      const ins = texts('insurer').join(' ');
      if (ins && opts.onlySompo !== false && !SOMPO_RE.test(ins)) { skipped.push({ row: r + 1, why: 'บริษัทประกัน = ' + ins }); continue; }

      const flags = {};
      const flag = (k, lvl, msg) => { if (!flags[k] || flags[k].lvl === 'info' || lvl === 'err') flags[k] = { lvl, msg }; };

      // insured
      const srcName = [texts('namePrefix').join(' '), texts('name').join(' '), texts('nameSuffix').join(' ')].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
      const pm = matchProfileEx(srcName, opts.profiles, texts('id')[0]), prof = pm && pm.p;
      const adr = parseAddress(texts('addr').join(' '));
      const sd = texts('subDist').join(' ');
      if (sd) {
        const pa = parseAddress(sd);
        let sub = pa.sub, dist = pa.dist;
        if (!sub && !dist) { const parts = sd.split(/\s{2,}|\s+/).filter(Boolean); sub = parts[0] || ''; dist = parts.slice(1).join(' '); }
        adr.sub = adr.sub || sub; adr.dist = adr.dist || dist;
      }
      if (texts('sub').length) adr.sub = stripPre(texts('sub')[0], /^(แขวง|ตำบล|ต\.)\s*/);
      if (texts('dist').length) adr.dist = stripPre(texts('dist')[0], /^(เขต|อำเภอ|อ\.)\s*/);
      if (texts('prov').length) adr.prov = cleanProv(texts('prov')[0]);
      const zipSrc = num(first('zip')); if (zipSrc) adr.zip = String(Math.round(zipSrc));

      const o = { _src: opts.sheetLabel + ' แถว ' + (r + 1), _flags: flags, _row: r };
      if (prof) {
        o.name = prof.name.trim(); o.id = prof.id || texts('id')[0] || '';
        if (texts('id')[0] && prof.id && digits(texts('id')[0]) !== digits(prof.id)) flag('id', 'warn', 'ไฟล์ส่งมา ' + texts('id')[0] + ' — ใช้เลขจากรายชื่อสหกรณ์แทน');
        o.addr = prof.addr || adr.line; o.sub = prof.sub || adr.sub; o.dist = prof.dist || adr.dist; o.prov = prof.prov || adr.prov; o.zip = prof.zip || adr.zip;
        o._profile = prof.name;
        if (pm.how === 'partial') flag('name', 'warn', `ในไฟล์เขียน "${srcName}" — จับคู่กับ ${prof.name} จากชื่อบางส่วน ช่วยเช็ก`);
        else if (pm.how !== 'exact' && normName(srcName) !== normName(prof.name)) flag('name', 'info', `ในไฟล์เขียน "${srcName}" — ใช้ชื่อตามรายชื่อสหกรณ์แทน`);
      } else {
        o.name = srcName; o.id = texts('id')[0] || ''; o.addr = adr.line; o.sub = adr.sub; o.dist = adr.dist; o.prov = adr.prov; o.zip = adr.zip;
        if (srcName) flag('name', 'info', 'ยังไม่มีในรายชื่อผู้เอาประกัน — บันทึกไว้ใช้ครั้งหน้าได้');
      }
      if (!o.zip && o.prov === 'กรุงเทพมหานคร' && BKK_ZIP[o.dist]) { o.zip = String(BKK_ZIP[o.dist]); flag('zip', 'warn', 'เดารหัสไปรษณีย์จากเขต ' + o.dist); }
      if (!o.name) flag('name', 'err', 'ไม่มีชื่อผู้เอาประกัน');
      if (!o.id) flag('id', 'err', 'ไม่มีเลขบัตร/เลขนิติบุคคล');
      if (!o.addr) flag('addr', 'err', 'ไม่มีที่อยู่');
      if (!o.sub) flag('sub', 'warn', 'ไม่พบตำบล/แขวง');
      if (!o.dist) flag('dist', 'warn', 'ไม่พบอำเภอ/เขต');
      if (!o.prov) flag('prov', 'err', 'ไม่พบจังหวัด');
      if (!o.zip) flag('zip', 'err', 'ไม่มีรหัสไปรษณีย์');

      // car
      let make = texts('make').join(' '), model = texts('model').join(' ');
      if (!make && model) { // e.g. "รุ่นรถ: BYD" — brand sits in the model column
        const parts = model.split(/\s+/); make = parts.shift(); model = parts.join(' ');
      }
      o.make = make.toUpperCase(); o.model = model.toUpperCase();
      if (!o.make) flag('make', 'err', 'ไม่มียี่ห้อ');
      if (!o.model) flag('model', 'warn', 'ไม่มีรุ่นรถ');
      const yr = num(first('year')); o.year = yr ? fixYear(yr) : '';
      if (!o.year) flag('year', 'warn', 'ไม่มีปีรถ');

      const startV = (get.start || []).map(x => parseDate(x.v)).find(Boolean) || null;
      let endV = (get.end || []).map(x => parseDate(x.v)).find(Boolean) || null;
      o.start = startV; if (!startV) flag('start', 'err', 'อ่านวันเริ่มคุ้มครองไม่ได้: ' + (first('start') || 'ว่าง'));
      if (!endV && startV) { endV = addYear(startV); flag('end', 'warn', 'ไม่มีวันสิ้นสุด — ใส่ +1 ปีให้'); }
      o.end = endV; if (!endV) flag('end', 'err', 'ไม่มีวันสิ้นสุด');
      if (startV && endV && endV <= startV) flag('end', 'err', 'วันสิ้นสุดก่อนวันเริ่ม');

      // plate
      let pP = '', pN = '';
      const pParts = texts('plate');
      if (isRed) { pP = 'ป้ายแดง'; const m = plateTxt.replace(RED_RE, ' ').match(/(\d{1,4})\s*$/) || plateTxt.match(/(\d{1,4})/); pN = m ? m[1] : ''; o._red = true; }
      else if (pParts.length >= 2 && /^\d{1,4}$/.test(pParts[1]) && !/\d{2,}$/.test(pParts[0])) { pP = pParts[0].replace(/[\s\-]/g, ''); pN = pParts[1]; }
      else { const pp = parsePlate(plateTxt); pP = pp.p; pN = pp.n; if (pp.prov && !texts('plateProv').length) get._pprov = pp.prov; }
      o.plateP = pP; o.plateN = /^\d+$/.test(pN) ? +pN : pN;
      if (isRed) flag('plateP', 'info', 'ป้ายแดง — ใส่คำว่า "ป้ายแดง" ในช่องทะเบียน และ REDPLATE = Y');
      else if (!pP || !pN) flag('plateP', 'err', 'แยกทะเบียนไม่ได้: ' + plateTxt);
      let pprov = texts('plateProv')[0] || get._pprov || '';
      if (pprov) o.plateProv = cleanProv(pprov);
      else { o.plateProv = o.prov || 'กรุงเทพมหานคร'; flag('plateProv', 'warn', 'ไม่มีจังหวัดทะเบียน — ใช้ ' + o.plateProv); }

      o.vin = vin;
      if (!vin) flag('vin', 'err', 'ไม่มีเลขตัวถัง');
      else if (vin.length !== 17) flag('vin', 'warn', 'เลขถังมี ' + vin.length + ' หลัก (ปกติ 17)');

      // motor code & defaults
      const ccRaw = texts('cc').join(' ');
      const mc = motorCode({ make: o.make, model: o.model, fuel: texts('fuel').join(' '), ccRaw }, opts.ev);
      o.motor = mc.code; o._motorWhy = mc.why;
      if (!mc.sure) flag('motor', 'warn', mc.why);
      const src = String(first('motorSrc') || '').trim();
      if (src && src.toUpperCase() !== mc.code) o._motorWhy += ` (สหกรณ์ส่งมา ${src})`;
      o.motorAuto = true;
      applyDefaults(o, opts.defaults, ccRaw);
      out.push(o);
    }
    return { rows: out, skipped };
  }

  function applyDefaults(o, D, ccRaw) {
    const set = o.motor === 'E73' ? D.ev : D.ice;
    o.cover = D.cover; o.red = o._red ? 'Y' : D.red;
    if (ccRaw !== undefined) o._ccRaw = ccRaw;
    const srcCC = num(o._ccRaw);
    o.cc = set.cc === 'source' ? (srcCC || '') : set.cc;
    o.sum = set.sum; o.prem = set.prem; o.cmi = set.cmi;
    delete o._flags.prem; delete o._flags.cc;
    if (o.prem === '' || o.prem == null) o._flags.prem = { lvl: 'err', msg: 'ยังไม่ได้ตั้งเบี้ยสำหรับรหัส ' + o.motor + ' (ตั้งค่าด้านล่าง)' };
    if (o.cc === '' || o.cc == null) o._flags.cc = { lvl: 'warn', msg: 'ไม่มี CC/แรงม้า' };
  }

  function markDuplicates(rows) {
    const seen = {};
    rows.forEach((o, i) => { if (!o.vin) return; (seen[o.vin] = seen[o.vin] || []).push(i); });
    for (const k in seen) if (seen[k].length > 1) for (const i of seen[k]) rows[i]._flags.vin = { lvl: 'err', msg: 'เลขถังซ้ำ ' + seen[k].length + ' แถว' };
  }

  function toMatrix(rows) {
    return rows.map((o, i) => OUT_KEYS.map(k => k === 'seq' ? i + 1 : (o[k] == null ? '' : o[k])));
  }

  /** sheet → array of rows; date-formatted numbers become UTC Date objects (no timezone drift) */
  function sheetToAoa(XLSX, ws) {
    if (!ws || !ws['!ref']) return [];
    const R = XLSX.utils.decode_range(ws['!ref']); const aoa = [];
    for (let r = R.s.r; r <= Math.min(R.e.r, 5000); r++) {
      const row = [];
      for (let c = R.s.c; c <= Math.min(R.e.c, 80); c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        if (!cell || cell.v == null) { row.push(null); continue; }
        if (cell.t === 'd') row.push(new Date(Date.UTC(cell.v.getFullYear(), cell.v.getMonth(), cell.v.getDate())));
        else if (cell.t === 'n' && cell.z && XLSX.SSF.is_date(cell.z)) { const d = XLSX.SSF.parse_date_code(cell.v); row.push(new Date(Date.UTC(d.y, d.m - 1, d.d))); }
        else if (cell.t === 'e') row.push(null);
        else row.push(cell.v);
      }
      aoa.push(row);
    }
    while (aoa.length && aoa[aoa.length - 1].every(v => v == null || v === '')) aoa.pop();
    return aoa;
  }

  /** ISO 3779 VIN check digit (position 9) — catches most OCR misreads */
  function vinCheck(vin) {
    vin = String(vin || '').toUpperCase();
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return false;
    const T = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 };
    const W = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum = 0; for (let i = 0; i < 17; i++) { const ch = vin[i]; sum += (/\d/.test(ch) ? +ch : T[ch]) * W[i]; }
    const c = sum % 11; return (c === 10 ? 'X' : String(c)) === vin[8];
  }

  G.Core = { vinCheck, sheetToAoa, readProfileList, idChecksumOk, MASTER_HEADERS, OUT_KEYS, COL_WIDTHS, FIELD_LABELS, DEFAULT_EV, norm, guessField, analyzeSheet, extractRows, applyDefaults, motorCode, parseDate, parseAddress, parsePlate, matchProfile, markDuplicates, toMatrix, fmtDate, fixYear, BKK_ZIP };
})(typeof window !== 'undefined' ? window : globalThis);
