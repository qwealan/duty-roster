/**
 * Main application logic
 */

let workbookData = null;   // parsed original
let resultShifts = null;   // filled result
let meta = null;           // dates, days, fu, staff info

const statusEl = document.getElementById('status');
const previewEl = document.getElementById('preview');
const btnCompute = document.getElementById('btnCompute');
const btnDownload = document.getElementById('btnDownload');
const fileInput = document.getElementById('fileInput');

function setStatus(msg, type = 'info') {
  statusEl.textContent = msg;
  statusEl.className = 'text-sm ml-2 ' + (
    type === 'error' ? 'text-red-600' :
    type === 'success' ? 'text-emerald-600' :
    'text-slate-600'
  );
}

function shiftClass(val) {
  if (!val) return '';
  const v = String(val).toUpperCase();
  if (v === 'A' || v === 'AO' || v === 'HAOA') return 'shift-A';
  if (v === 'P' || v === 'HAOP') return 'shift-P';
  if (v === 'N') return 'shift-N';
  if (v === 'O' || v === 'DO') return 'shift-O';
  if (v === 'D' || v.startsWith('D5')) return 'shift-D';
  if (v === 'AL' || v === 'ML') return 'shift-AL';
  if (v.startsWith('DE') || v === 'SS') return 'shift-DE';
  return '';
}

/**
 * Parse the uploaded Excel into structured data
 * Expects structure similar to the original duty roster:
 * Row 1: title
 * Row 2: FU markers
 * Row 3: dates
 * Row 4: weekdays
 * Row 5+: staff data (Name | C.Name | Catg. | shifts...)
 * LEUNG Hoi Yan is excluded from staffing
 */
function parseWorkbook(wb) {
  const sheetName = wb.SheetNames.find(n => /duty|roster|更/i.test(n)) || wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const range = XLSX.utils.decode_range(ws['!ref']);

  // Read as array of arrays
  const data = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: false });

  // Find header rows (dates usually on row index 2, weekdays on 3)
  // Flexible detection
  let dateRowIdx = -1;
  let dayRowIdx = -1;
  let fuRowIdx = -1;
  let dataStartRow = -1;

  for (let r = 0; r < Math.min(10, data.length); r++) {
    const row = data[r] || [];
    // look for date-like cells (01/12, 02, 03 ...)
    const dateLike = row.filter(c => c && /^\d{1,2}(\/\d{1,2})?$/.test(String(c).trim())).length;
    if (dateLike >= 5 && dateRowIdx < 0) {
      dateRowIdx = r;
      // weekdays usually next row
      if (r + 1 < data.length) dayRowIdx = r + 1;
    }
    // FU markers
    const fuCount = row.filter(c => c && String(c).toUpperCase() === 'FU').length;
    if (fuCount >= 2) fuRowIdx = r;
  }

  if (dateRowIdx < 0) {
    // fallback: assume standard layout
    dateRowIdx = 2;
    dayRowIdx = 3;
    fuRowIdx = 1;
  }

  dataStartRow = Math.max(dateRowIdx, dayRowIdx) + 1;

  // Extract dates (from column 3 onwards typically)
  const dateRow = data[dateRowIdx] || [];
  let colStart = 0;
  // find first date-like cell
  for (let c = 0; c < dateRow.length; c++) {
    if (dateRow[c] && /^\d{1,2}/.test(String(dateRow[c]).trim())) {
      colStart = c;
      break;
    }
  }

  const dates = [];
  const days = [];
  const fuDays = [];
  for (let c = colStart; c < dateRow.length; c++) {
    if (dateRow[c] == null || dateRow[c] === '') break;
    dates.push(String(dateRow[c]).trim());
    days.push(dayRowIdx >= 0 && data[dayRowIdx] ? String(data[dayRowIdx][c] || '').trim() : '');
    const fuVal = fuRowIdx >= 0 && data[fuRowIdx] ? data[fuRowIdx][c] : null;
    fuDays.push(fuVal && String(fuVal).toUpperCase() === 'FU');
  }

  const nDays = dates.length;
  if (nDays < 5) throw new Error('無法辨識日期欄，請確認 Excel 格式與範本相近');

  // Staff rows
  const staff = [];
  for (let r = dataStartRow; r < data.length; r++) {
    const row = data[r] || [];
    const name = row[0] ? String(row[0]).trim() : '';
    if (!name) continue;
    // skip total / empty
    if (/total|合計|總計/i.test(name)) continue;

    const cname = row[1] ? String(row[1]).trim() : '';
    const catg = row[2] ? String(row[2]).trim() : 'Ptn.';
    const shifts = [];
    for (let i = 0; i < nDays; i++) {
      const val = row[colStart + i];
      shifts.push(val == null || val === '' ? null : String(val).trim());
    }

    // exclude LEUNG from active staffing (but keep in output)
    const isExcluded = /LEUNG\s*Hoi\s*Yan|梁鎧欣/i.test(name);

    staff.push({ name, cname, catg, shifts, isExcluded });
  }

  if (staff.length === 0) throw new Error('找不到員工資料列');

  return {
    sheetName,
    title: (data[0] && data[0][0]) ? String(data[0][0]) : 'Duty Roster',
    dates,
    days,
    fuDays,
    staff,
    colStart,
    originalWb: wb
  };
}

function renderTable(meta, shiftsOverride = null) {
  const { dates, days, fuDays, staff } = meta;
  const nDays = dates.length;

  let html = '<table><thead><tr>';
  html += '<th class="name-col">Name</th><th>C. Name</th>';
  for (let d = 0; d < nDays; d++) {
    const fuCls = fuDays[d] ? 'fu-header' : '';
    html += `<th class="${fuCls}">${dates[d]}<br><span class="text-xs font-normal">${days[d] || ''}</span>${fuDays[d] ? '<br>FU' : ''}</th>`;
  }
  html += '</tr></thead><tbody>';

  staff.forEach((st, sIdx) => {
    const shifts = shiftsOverride ? shiftsOverride[sIdx] : st.shifts;
    html += '<tr>';
    html += `<td class="name-col">${st.name}${st.isExcluded ? ' <span class="text-xs text-orange-500">(不計)</span>' : ''}</td>`;
    html += `<td>${st.cname}</td>`;
    for (let d = 0; d < nDays; d++) {
      const val = shifts[d] || '';
      const cls = shiftClass(val);
      html += `<td class="${cls}">${val}</td>`;
    }
    html += '</tr>';
  });

  html += '</tbody></table>';
  previewEl.innerHTML = html;
}

fileInput.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  setStatus('讀取中…');
  btnCompute.disabled = true;
  btnDownload.disabled = true;
  resultShifts = null;

  try {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    meta = parseWorkbook(wb);
    workbookData = wb;

    renderTable(meta);
    setStatus(`已載入 ${meta.staff.length} 位同事，${meta.dates.length} 天。可按「開始運算填補」`, 'success');
    btnCompute.disabled = false;
  } catch (err) {
    console.error(err);
    setStatus('讀取失敗：' + err.message, 'error');
    previewEl.innerHTML = '<p class="text-red-500 py-8">無法解析此 Excel，請確認格式與範本相近</p>';
  }
});

btnCompute.addEventListener('click', () => {
  if (!meta) return;

  setStatus('運算中…');
  btnCompute.disabled = true;

  // Use setTimeout so UI can update
  setTimeout(() => {
    try {
      // Only schedule non-excluded staff
      const activeStaff = meta.staff.filter(s => !s.isExcluded);
      const activeNames = activeStaff.map(s => s.name);
      const originalShifts = activeStaff.map(s => s.shifts.slice());
      const fuDays = meta.fuDays;

      // Run scheduler
      const filled = scheduleRoster(originalShifts, fuDays, activeNames);

      // Build full result (include excluded staff with original shifts)
      resultShifts = meta.staff.map(st => {
        if (st.isExcluded) return st.shifts.slice();
        const idx = activeStaff.indexOf(st);
        return filled[idx];
      });

      // Coverage check (active only)
      const { summary, totalShort } = getCoverageSummary(filled, fuDays);

      renderTable(meta, resultShifts);

      if (totalShort === 0) {
        setStatus('✅ 運算完成！所有日子人手達標（3A+2P+1N，FU 有 D）。可下載結果。', 'success');
      } else {
        setStatus(`⚠️ 運算完成，但仍有 ${totalShort} 個短欠（可能因原有假期限制）。可下載後手動微調。`, 'error');
      }
      btnDownload.disabled = false;
    } catch (err) {
      console.error(err);
      setStatus('運算失敗：' + err.message, 'error');
    } finally {
      btnCompute.disabled = false;
    }
  }, 50);
});

btnDownload.addEventListener('click', () => {
  if (!meta || !resultShifts) return;

  // Build a new workbook
  const wb = XLSX.utils.book_new();

  // --- Duty Roster sheet ---
  const nDays = meta.dates.length;
  const aoa = [];

  // Title
  aoa.push([meta.title + ' [Updated]']);
  // FU row
  const fuRow = ['', '', ''];
  meta.fuDays.forEach(f => fuRow.push(f ? 'FU' : ''));
  aoa.push(fuRow);
  // Dates
  aoa.push(['Name', 'C. Name', 'Catg.', ...meta.dates]);
  // Weekdays
  aoa.push(['', '', '', ...meta.days]);

  // Staff
  meta.staff.forEach((st, sIdx) => {
    aoa.push([st.name, st.cname, st.catg, ...resultShifts[sIdx].map(v => v || '')]);
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Column widths
  ws['!cols'] = [
    { wch: 20 }, { wch: 12 }, { wch: 6 },
    ...Array(nDays).fill({ wch: 5 })
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'Duty Roster');

  // --- Summary sheet ---
  const sumAoa = [
    ['Name', 'C. Name', 'A / AO', 'P / HAO', 'N', 'Off (O / DO)', 'Annual Leave (AL)', 'Maternity Leave (ML)', 'Other (DE/D5/D/ss)', 'Total']
  ];

  let totals = [0, 0, 0, 0, 0, 0, 0, 0];
  meta.staff.forEach((st, sIdx) => {
    if (st.isExcluded) return; // optional: still include or skip
    const shifts = resultShifts[sIdx];
    const a = shifts.filter(s => s === 'A' || s === 'AO' || s === 'HAOA').length;
    const p = shifts.filter(s => s === 'P' || s === 'HAOP').length;
    const n = shifts.filter(s => s === 'N').length;
    const o = shifts.filter(s => s === 'O' || s === 'DO').length;
    const al = shifts.filter(s => s === 'AL').length;
    const ml = shifts.filter(s => s === 'ML').length;
    const other = shifts.filter(s => s && !['A','AO','HAOA','P','HAOP','N','O','DO','AL','ML'].includes(s)).length;
    const total = a + p + n + o + al + ml + other;
    sumAoa.push([st.name, st.cname, a, p, n, o, al, ml, other, total]);
    totals[0] += a; totals[1] += p; totals[2] += n; totals[3] += o;
    totals[4] += al; totals[5] += ml; totals[6] += other; totals[7] += total;
  });
  sumAoa.push(['Total (excl. LEUNG)', '', ...totals]);

  const sumWs = XLSX.utils.aoa_to_sheet(sumAoa);
  sumWs['!cols'] = Array(10).fill({ wch: 14 });
  sumWs['!cols'][0] = { wch: 20 };
  XLSX.utils.book_append_sheet(wb, sumWs, 'Shift Summary');

  // Download
  const outName = 'duty_roster_filled_' + new Date().toISOString().slice(0, 10) + '.xlsx';
  XLSX.writeFile(wb, outName);
  setStatus('已下載：' + outName, 'success');
});
