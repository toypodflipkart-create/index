// Static dashboard source
// Data is embedded in data.js as window.RECEIPT_DATA, so this dashboard works offline/opening index.html directly.
let rawData = [];
let filteredData = [];
let modalRows = [];
let currentModalType = '';
let sortMode = 'date_desc';
let recordsShown = 100;
const RECORDS_PAGE = 100;
const fmtMoney = n => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(n || 0);
const byId = id => document.getElementById(id);

function escapeHtml(value){
  return String(value ?? '').replace(/[&<>'"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));
}
function groupSum(data,keyFn){return data.reduce((acc,r)=>{const k=keyFn(r)||'Unknown'; acc[k]=(acc[k]||0)+r.amount; return acc;},{});}
function groupCount(data,keyFn){return data.reduce((acc,r)=>{const k=keyFn(r)||'Unknown'; acc[k]=(acc[k]||0)+1; return acc;},{});}
function topEntries(obj,n=10){return Object.entries(obj).sort((a,b)=>b[1]-a[1]).slice(0,n)}
function allEntries(obj){return Object.entries(obj).sort((a,b)=>b[1]-a[1])}
function unique(data,key){return [...new Set(data.map(r=>r[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b));}
function monthName(m){const [y,mo]=m.split('-'); return new Date(+y,+mo-1,1).toLocaleString('en-IN',{month:'short',year:'numeric'});}
function monthEndDate(month){
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).toISOString().slice(0,10);
}
function fmtDateShort(d){
  if(!d) return '-';
  const [y,m,day] = d.split('-').map(Number);
  if(!y) return d;
  return new Date(y,m-1,day).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'});
}
function showToast(msg){
  const t = byId('toast');
  if(!t) return;
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(()=>t.classList.add('hidden'), 2200);
}

/* ---------------- Theme ---------------- */
function applyTheme(theme){
  document.documentElement.setAttribute('data-theme', theme);
  try{ localStorage.setItem('receiptDashboardTheme', theme); }catch(e){}
}
function initTheme(){
  let theme = 'light';
  try{
    const saved = localStorage.getItem('receiptDashboardTheme');
    if(saved){ theme = saved; }
    else if(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches){ theme = 'dark'; }
  }catch(e){}
  applyTheme(theme);
  const toggleTheme = ()=>{
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    renderChart();
  };
  [byId('themeToggle'), byId('themeToggleDesktop')].forEach(btn=>{
    if(btn) btn.addEventListener('click', toggleTheme);
  });
}

/* ---------------- Mobile filter sheet ---------------- */
function initFilterSheet(){
  const sheet = byId('filterSheet');
  const backdrop = byId('filterBackdrop');
  const openBtn = byId('filterToggle');
  const closeBtn = byId('filterClose');
  const applyBtn = byId('applyFilterBtn');
  if(!sheet || !openBtn) return;
  const open = ()=>{
    sheet.classList.add('open');
    backdrop.classList.add('open');
    openBtn.setAttribute('aria-expanded','true');
  };
  const close = ()=>{
    sheet.classList.remove('open');
    backdrop.classList.remove('open');
    openBtn.setAttribute('aria-expanded','false');
  };
  openBtn.addEventListener('click', open);
  if(closeBtn) closeBtn.addEventListener('click', close);
  if(backdrop) backdrop.addEventListener('click', close);
  if(applyBtn) applyBtn.addEventListener('click', close);
}
function updateFilterDot(){
  const q=byId('searchInput').value, p=byId('partyFilter').value, t=byId('toFilter').value;
  const dot = byId('filterDot');
  if(!dot) return;
  dot.classList.toggle('hidden', !(q||p||t));
}

/* ---------------- Quick date chips ---------------- */
function initQuickChips(){
  const chips = document.querySelectorAll('#quickChips .chip');
  chips.forEach(chip=>{
    chip.addEventListener('click', ()=>{
      const dates = rawData.map(r=>r.date).filter(Boolean).sort();
      if(!dates.length) return;
      const today = new Date();
      const y = today.getFullYear(), m = today.getMonth();
      let from, to;
      const range = chip.dataset.range;
      if(range === 'all'){ from = dates[0]; to = dates[dates.length-1]; }
      else if(range === 'month'){ from = new Date(y,m,1).toISOString().slice(0,10); to = new Date(y,m+1,0).toISOString().slice(0,10); }
      else if(range === 'lastmonth'){ from = new Date(y,m-1,1).toISOString().slice(0,10); to = new Date(y,m,0).toISOString().slice(0,10); }
      else if(range === 'year'){ from = new Date(y,0,1).toISOString().slice(0,10); to = new Date(y,11,31).toISOString().slice(0,10); }
      byId('heroFromDate').value = from;
      byId('heroToDate').value = to;
      chips.forEach(c=>c.classList.toggle('active', c===chip));
      syncMonthFromDates();
      applyFilters();
    });
  });
}
function syncMonthFromDates(){
  const monthEl = byId('heroMonthFilter');
  if (!monthEl) return;
  const from = byId('heroFromDate').value;
  const to = byId('heroToDate').value;
  const m = from ? from.slice(0,7) : '';
  monthEl.value = (m && to === monthEndDate(m)) ? m : '';
}

function setupFilters(){
  for(const p of unique(rawData,'party')) byId('partyFilter').insertAdjacentHTML('beforeend',`<option>${escapeHtml(p)}</option>`);
  for(const t of unique(rawData,'to')) byId('toFilter').insertAdjacentHTML('beforeend',`<option>${escapeHtml(t)}</option>`);
  ['searchInput','partyFilter','toFilter'].forEach(id=>byId(id).addEventListener('input',()=>{ updateFilterDot(); applyFilters(); }));
  ['heroFromDate','heroToDate'].forEach(id=>byId(id).addEventListener('input',()=>{ syncMonthFromDates(); clearActiveChip(); applyFilters(); }));
  byId('heroMonthFilter').addEventListener('change',()=>{
    const month = byId('heroMonthFilter').value;
    const dates = rawData.map(r=>r.date).filter(Boolean).sort();
    if(month){
      const monthDates = dates.filter(d=>d.startsWith(month));
      byId('heroFromDate').value = monthDates[0] || `${month}-01`;
      byId('heroToDate').value = monthDates[monthDates.length-1] || monthEndDate(month);
    } else if(dates.length){
      byId('heroFromDate').value = dates[0];
      byId('heroToDate').value = dates[dates.length-1];
    }
    clearActiveChip();
    applyFilters();
  });

  byId('resetBtn').addEventListener('click',()=>{
    ['searchInput','partyFilter','toFilter','heroMonthFilter'].forEach(id=>{ const el=byId(id); if(el) el.value=''; });
    const dates = rawData.map(r=>r.date).filter(Boolean).sort();
    if (dates.length) {
      byId('heroFromDate').value = dates[0];
      byId('heroToDate').value = dates[dates.length-1];
    }
    document.querySelectorAll('#quickChips .chip').forEach(c=>c.classList.toggle('active', c.dataset.range==='all'));
    updateFilterDot();
    applyFilters();
    showToast('Filters reset');
  });

  byId('sortSelect').addEventListener('change', ()=>{
    sortMode = byId('sortSelect').value;
    recordsShown = RECORDS_PAGE;
    renderTable();
  });
  byId('loadMoreBtn').addEventListener('click', ()=>{
    recordsShown += RECORDS_PAGE;
    renderTable();
  });
  byId('exportBtn').addEventListener('click', exportFilteredCsv);
}
function clearActiveChip(){
  document.querySelectorAll('#quickChips .chip').forEach(c=>c.classList.remove('active'));
}

function setupModal(){
  const openAreas = [
    { id: 'monthlyTrendOpen', type: 'monthly' },
    { id: 'topPartiesOpen', type: 'parties' },
    { id: 'amountSentOpen', type: 'sentTo' }
  ];

  openAreas.forEach(({ id, type }) => {
    const title = byId(id);
    const wholeCard = title ? title.closest('.card') : null;
    if (!wholeCard) return;

    wholeCard.classList.add('popup-click-card');
    wholeCard.setAttribute('role', 'button');
    wholeCard.setAttribute('tabindex', '0');
    wholeCard.setAttribute('aria-label', title.querySelector('h2')?.textContent + ' full data');

    wholeCard.addEventListener('click', () => openModal(type));
    wholeCard.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openModal(type);
      }
    });
  });

  byId('modalClose').addEventListener('click',closeModal);
  document.querySelector('[data-close-modal]').addEventListener('click',closeModal);
  byId('modalSearch').addEventListener('input',renderModalRows);
  document.addEventListener('keydown', e=>{ if(e.key === 'Escape') closeModal(); });
}

/* ---------------- Bottom tabs / sidebar active-section tracking ---------------- */
function initSectionNav(){
  const navLinks = [...document.querySelectorAll('[data-nav]')];
  const sections = navLinks.map(a=>byId(a.dataset.nav)).filter(Boolean);
  if(!sections.length) return;
  const setActive = (id)=>{
    navLinks.forEach(a=>a.classList.toggle('active', a.dataset.nav === id));
  };
  const io = new IntersectionObserver((entries)=>{
    entries.forEach(entry=>{
      if(entry.isIntersecting){ setActive(entry.target.id); }
    });
  }, { rootMargin: '-40% 0px -50% 0px', threshold: 0 });
  sections.forEach(s=>io.observe(s));
}

function applyFilters(){
  const q=byId('searchInput').value.toLowerCase();
  const p=byId('partyFilter').value;
  const t=byId('toFilter').value;
  const from=byId('heroFromDate').value;
  const toDate=byId('heroToDate').value;

  filteredData=rawData.filter(r=>{
    const d = r.date || '';
    return (!q||`${r.party} ${r.to} ${r.narration}`.toLowerCase().includes(q))
      && (!p||r.party===p)
      && (!t||r.to===t)
      && (!from||d>=from)
      && (!toDate||d<=toDate);
  });
  recordsShown = RECORDS_PAGE;
  updateFilterDot();
  render();
}
function render(){
  const total=filteredData.reduce((s,r)=>s+r.amount,0), count=filteredData.length;
  byId('kpiTotal').textContent=fmtMoney(total); byId('kpiCount').textContent=count.toLocaleString('en-IN');
  byId('kpiParties').textContent=new Set(filteredData.map(r=>r.party).filter(Boolean)).size.toLocaleString('en-IN');
  byId('kpiAverage').textContent=fmtMoney(count?total/count:0);
  const dates=filteredData.map(r=>r.date).filter(Boolean).sort();
  const visibleRangeText = dates.length ? `${fmtDateShort(dates[0])} → ${fmtDateShort(dates[dates.length-1])}` : 'No date found';
  const rangeBox = byId('dateRangeBox');
  if (rangeBox) rangeBox.setAttribute('title', visibleRangeText);
  const heroRange = byId('heroRangeText');
  if (heroRange) heroRange.textContent = `Showing ${count.toLocaleString('en-IN')} entries · ${visibleRangeText}`;
  renderResearch(total,count); renderBars(); renderChart(); renderTable();
  if(!byId('dataModal').classList.contains('hidden')) openModal(currentModalType, true);
}
function renderResearch(total,count){
  const partyTop=topEntries(groupSum(filteredData,r=>r.party),1)[0]||['-',0];
  const toTop=topEntries(groupSum(filteredData,r=>r.to),1)[0]||['-',0];
  const monthly=topEntries(groupSum(filteredData,r=>(r.date||'').slice(0,7)),1)[0]||['-',0];
  byId('researchText').textContent=`This data shows ${count.toLocaleString('en-IN')} receipt entries with a total value of ${fmtMoney(total)}. The highest contributing party is ${partyTop[0]} with ${fmtMoney(partyTop[1])}. The biggest receiver/payment destination is ${toTop[0]} with ${fmtMoney(toTop[1])}.`;
  byId('insightList').innerHTML = [`Peak month: ${monthly[0]==='-'?'-':monthName(monthly[0])} (${fmtMoney(monthly[1])})`,`Top party share: ${total?((partyTop[1]/total)*100).toFixed(1):0}% of filtered amount`,`Average receipt size: ${fmtMoney(count?total/count:0)}`].map(x=>`<div class="insight">${escapeHtml(x)}</div>`).join('');
}
function renderBars(){
  makeBars('partyBars', topEntries(groupSum(filteredData,r=>r.party),10));
  makeBars('toBars', topEntries(groupSum(filteredData,r=>r.to),10));
}
function makeBars(id, entries){
  const max=Math.max(...entries.map(e=>e[1]),1);
  byId(id).innerHTML=entries.map(([k,v])=>`<div class="bar-row"><div class="bar-label" title="${escapeHtml(k)}">${escapeHtml(k)}</div><div class="bar-track"><div class="bar-fill" style="width:${(v/max)*100}%"></div></div><div class="bar-value">${fmtMoney(v)}</div></div>`).join('') || '<p>No records found.</p>';
}

/* ---------------- Chart with tooltip ---------------- */
let chartPoints = [];
function themeColor(varName){
  return getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
}
function renderChart(){
  const canvas=byId('monthChart'), ctx=canvas.getContext('2d'), dpr=devicePixelRatio||1;
  const rect=canvas.getBoundingClientRect(); canvas.width=rect.width*dpr; canvas.height=240*dpr; ctx.setTransform(1,0,0,1,0,0); ctx.scale(dpr,dpr); ctx.clearRect(0,0,rect.width,240);
  const entries=Object.entries(groupSum(filteredData,r=>(r.date||'').slice(0,7))).sort().filter(e=>e[0]);
  const lineColor = themeColor('--brand') || '#155eef';
  const axisColor = themeColor('--line') || '#d0d5dd';
  const mutedColor = themeColor('--muted') || '#667085';
  const pad=35, w=rect.width-pad*2, h=170, max=Math.max(...entries.map(e=>e[1]),1);
  ctx.strokeStyle=axisColor; ctx.beginPath(); ctx.moveTo(pad,20); ctx.lineTo(pad,190); ctx.lineTo(rect.width-pad,190); ctx.stroke();
  const bw=entries.length?Math.max(8,w/entries.length*.58):0;
  chartPoints = [];
  entries.forEach(([m,v],i)=>{
    const x=pad+(i+.22)*(w/entries.length), bh=(v/max)*h;
    ctx.fillStyle=lineColor; ctx.fillRect(x,190-bh,bw,bh);
    ctx.fillStyle=mutedColor; ctx.font='11px Arial'; ctx.save(); ctx.translate(x,210); ctx.rotate(-0.7); ctx.fillText(monthName(m),0,0); ctx.restore();
    chartPoints.push({x:x+bw/2, y:190-bh, w:bw, h:bh, month:m, value:v});
  });
  setupChartInteraction(canvas);
}
function setupChartInteraction(canvas){
  if(canvas._tooltipBound) return;
  canvas._tooltipBound = true;
  const tooltip = byId('chartTooltip');
  const wrap = canvas.closest('.chart-wrap');
  const showAt = (clientX, clientY)=>{
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    let closest = null, minDist = Infinity;
    chartPoints.forEach(p=>{
      const d = Math.abs(p.x - x);
      if(d < minDist){ minDist = d; closest = p; }
    });
    if(!closest || minDist > 40){ tooltip.classList.add('hidden'); return; }
    tooltip.innerHTML = `${escapeHtml(monthName(closest.month))}<small>${fmtMoney(closest.value)}</small>`;
    tooltip.style.left = closest.x + 'px';
    tooltip.style.top = (closest.y) + 'px';
    tooltip.classList.remove('hidden');
  };
  canvas.addEventListener('mousemove', e=>showAt(e.clientX, e.clientY));
  canvas.addEventListener('mouseleave', ()=>tooltip.classList.add('hidden'));
  canvas.addEventListener('touchstart', e=>{ const t=e.touches[0]; if(t) showAt(t.clientX, t.clientY); }, {passive:true});
  canvas.addEventListener('touchmove', e=>{ const t=e.touches[0]; if(t) showAt(t.clientX, t.clientY); }, {passive:true});
  canvas.addEventListener('touchend', ()=>setTimeout(()=>tooltip.classList.add('hidden'), 1200));
}

/* ---------------- Records table + mobile cards ---------------- */
function sortedFilteredData(){
  const data = filteredData.slice();
  if(sortMode === 'date_desc') data.sort((a,b)=>(b.date||'').localeCompare(a.date||''));
  else if(sortMode === 'date_asc') data.sort((a,b)=>(a.date||'').localeCompare(b.date||''));
  else if(sortMode === 'amount_desc') data.sort((a,b)=>(b.amount||0)-(a.amount||0));
  else if(sortMode === 'amount_asc') data.sort((a,b)=>(a.amount||0)-(b.amount||0));
  return data;
}
function renderTable(){
  const colorCount = filteredData.filter(r=>r.rowColor).length;
  byId('recordCount').textContent=`${filteredData.length.toLocaleString('en-IN')} records${colorCount ? ' • '+colorCount.toLocaleString('en-IN')+' Excel-colored lines' : ''}`;
  const sorted = sortedFilteredData();
  const visible = sorted.slice(0, recordsShown);
  byId('recordsBody').innerHTML = visible.map(r=>recordRowHtml(r)).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:26px">No records match your filters.</td></tr>';
  byId('recordCards').innerHTML = visible.map(r=>recordCardHtml(r)).join('') || '<p style="text-align:center;color:var(--muted);padding:20px 0">No records match your filters.</p>';
  const loadMore = byId('loadMoreBtn');
  if(sorted.length > recordsShown){
    loadMore.classList.remove('hidden');
    loadMore.textContent = `Load more (${(sorted.length - recordsShown).toLocaleString('en-IN')} remaining)`;
  } else {
    loadMore.classList.add('hidden');
  }
}
function recordRowHtml(r){
  const colorStyle = r.rowColor ? ` style="--excel-row-color:${r.rowColor}" class="excel-colored-row"` : '';
  return `<tr${colorStyle}><td>${escapeHtml(r.date)}</td><td>${escapeHtml(r.party)}</td><td>${fmtMoney(r.amount)}</td><td>${escapeHtml(r.to)}</td><td>${escapeHtml(r.narration||'-')}</td></tr>`;
}
function recordCardHtml(r){
  const colorStyle = r.rowColor ? ` style="--excel-row-color:${r.rowColor}"` : '';
  const colorClass = r.rowColor ? ' excel-colored-row' : '';
  return `<div class="record-card${colorClass}"${colorStyle}>
    <div class="record-card-top">
      <span class="record-card-party">${escapeHtml(r.party||'Unknown party')}</span>
      <span class="record-card-amount">${fmtMoney(r.amount)}</span>
    </div>
    <div class="record-card-meta">
      <span>${escapeHtml(fmtDateShort(r.date))}</span>
      <span>To: ${escapeHtml(r.to||'-')}</span>
    </div>
    ${r.narration ? `<div class="record-card-narration">${escapeHtml(r.narration)}</div>` : ''}
  </div>`;
}

function exportFilteredCsv(){
  if(!filteredData.length){ showToast('No records to export'); return; }
  const header = ['Date','Party Name','Amount','To','Narration'];
  const rows = sortedFilteredData().map(r=>[r.date, r.party, r.amount, r.to, (r.narration||'').replace(/\n/g,' ')]);
  const csvEscape = v => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g,'""')}"` : s;
  };
  const csv = [header, ...rows].map(row=>row.map(csvEscape).join(',')).join('\r\n');
  const blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0,10);
  a.href = url;
  a.download = `receipts-export-${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Exported ${rows.length.toLocaleString('en-IN')} records`);
}

/* ---------------- Modal (popups for chart/bars) ---------------- */
function openModal(type, keepSearch=false){
  currentModalType = type;
  if(!keepSearch) byId('modalSearch').value = '';
  const total = filteredData.reduce((s,r)=>s+r.amount,0);
  if(type === 'monthly'){
    const sums = groupSum(filteredData,r=>(r.date||'').slice(0,7));
    const counts = groupCount(filteredData,r=>(r.date||'').slice(0,7));
    modalRows = Object.entries(sums).filter(e=>e[0]).sort((a,b)=>a[0].localeCompare(b[0])).map(([month,amount])=>({month, name:monthName(month), amount, count:counts[month]||0, share: total ? amount/total*100 : 0}));
    byId('modalTitle').textContent = 'Monthly Trend - Full Data';
    byId('modalEyebrow').textContent = 'Month wise summary';
    byId('modalSub').textContent = 'All months from the current filtered receipt data.';
  } else if(type === 'parties'){
    const sums = groupSum(filteredData,r=>r.party);
    const counts = groupCount(filteredData,r=>r.party);
    modalRows = allEntries(sums).map(([name,amount])=>({name, amount, count:counts[name]||0, share: total ? amount/total*100 : 0}));
    byId('modalTitle').textContent = 'Top Parties - Full Data';
    byId('modalEyebrow').textContent = 'Party wise summary';
    byId('modalSub').textContent = 'All parties ranked by amount from the current filtered data.';
  } else {
    const sums = groupSum(filteredData,r=>r.to);
    const counts = groupCount(filteredData,r=>r.to);
    modalRows = allEntries(sums).map(([name,amount])=>({name, amount, count:counts[name]||0, share: total ? amount/total*100 : 0}));
    byId('modalTitle').textContent = 'Amount Sent To - Full Data';
    byId('modalEyebrow').textContent = 'Receiver wise summary';
    byId('modalSub').textContent = 'All receiver/payment destination values from the current filtered data.';
  }
  renderModalRows();
  byId('dataModal').classList.remove('hidden');
  byId('dataModal').setAttribute('aria-hidden','false');
}
function renderModalRows(){
  const q = byId('modalSearch').value.toLowerCase();
  const rows = modalRows.filter(r => !q || `${r.name||''} ${r.month||''} ${r.amount||''} ${r.count||''}`.toLowerCase().includes(q));
  byId('modalCount').textContent = `${rows.length.toLocaleString('en-IN')} rows`;
  const max = Math.max(...rows.map(r=>r.amount),1);
  const label = currentModalType === 'monthly' ? 'Month' : currentModalType === 'parties' ? 'Party Name' : 'To / Receiver';
  byId('modalBody').innerHTML = `
    <div class="popup-table-wrap">
      <table class="popup-table">
        <thead><tr><th>${label}</th><th>Entries</th><th>Total Amount</th><th>Share</th><th>Visual</th></tr></thead>
        <tbody>
          ${rows.map(r=>`<tr><td>${escapeHtml(r.name)}</td><td>${(r.count||0).toLocaleString('en-IN')}</td><td>${fmtMoney(r.amount)}</td><td>${(r.share||0).toFixed(1)}%</td><td><div class="mini-track"><div class="mini-fill" style="width:${(r.amount/max)*100}%"></div></div></td></tr>`).join('') || '<tr><td colspan="5">No matching data found.</td></tr>'}
        </tbody>
      </table>
    </div>`;
}
function closeModal(){
  byId('dataModal').classList.add('hidden');
  byId('dataModal').setAttribute('aria-hidden','true');
}

function initStaticDashboard(){
  initTheme();
  rawData = Array.isArray(window.RECEIPT_DATA) ? window.RECEIPT_DATA : [];
  const dates = rawData.map(r=>r.date).filter(Boolean).sort();
  if (dates.length) {
    ['heroFromDate','heroToDate'].forEach(id=>{
      const el = byId(id);
      if (el) { el.min = dates[0]; el.max = dates[dates.length-1]; }
    });
    const monthEl = byId('heroMonthFilter');
    if (monthEl) {
      const months = [...new Set(dates.map(d=>d.slice(0,7)))].sort();
      monthEl.insertAdjacentHTML('beforeend', months.map(m=>`<option value="${m}">${monthName(m)}</option>`).join(''));
    }
    // Show full current data range in the top blue header by default.
    const heroFrom = byId('heroFromDate');
    const heroTo = byId('heroToDate');
    if (heroFrom) heroFrom.value = dates[0];
    if (heroTo) heroTo.value = dates[dates.length-1];
  }
  document.querySelectorAll('#quickChips .chip').forEach(c=>c.classList.toggle('active', c.dataset.range==='all'));
  setupFilters();
  setupModal();
  initFilterSheet();
  initQuickChips();
  initSectionNav();
  window.addEventListener('resize', ()=>{ clearTimeout(window._chartResizeT); window._chartResizeT = setTimeout(renderChart, 150); });
  applyFilters();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initStaticDashboard);
} else {
  initStaticDashboard();
}
