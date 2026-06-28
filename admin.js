/* ═══════════════════════════════════════════
   TENNISPRO ADMIN — admin.js
   ═══════════════════════════════════════════ */

// ════════════════════════════════
// KONSTANTA & STATE GLOBAL
// ════════════════════════════════
const VENUES = [
  'Arena Tenis Bogor',
  'Gor Padjajaran',
  'Lapangan Tennis Yasmin',
  'Tennis Taman Cimanggu'
];
const VENUE_SHORT = {
  'Arena Tenis Bogor':      'Arena Bogor',
  'Gor Padjajaran':         'Gor Padj.',
  'Lapangan Tennis Yasmin': 'Yasmin',
  'Tennis Taman Cimanggu':  'Cimanggu'
};
const COURT_TIMESLOTS = ['07:00','09:00','11:00','13:00','15:00','17:00','18:00','20:00'];
const MEMBERSHIP_PRICES = { Bronze: 250000, Silver: 500000, Elite: 800000 };
const SESSION_PRICE      = 150000;
const CANCEL_REFUND_PCT  = 30;

const PAGE_META = {
  dashboard:  { title: 'Dashboard',         sub: 'Ringkasan operasional TennisPro Academy' },
  bookings:   { title: 'Manajemen Booking', sub: 'Kelola semua booking lapangan' },
  refunds:    { title: 'Pusat Refund',       sub: 'Proses pengembalian dana pelanggan' },
  membership: { title: 'Membership',         sub: 'Data anggota aktif & distribusi paket' },
  customers:  { title: 'Pelanggan',          sub: 'Riwayat transaksi per pelanggan' },
  schedule:   { title: 'Jadwal Lapangan',    sub: 'Okupansi lapangan weekend mendatang' },
  analytics:  { title: 'Analitik',           sub: 'Tren dan performa akademi' }
};

let allBookings    = [];
let allMemberships = [];
let currentPage    = 'dashboard';
let gridDay        = 'Sabtu';
let scheduleDay    = 'Sabtu';
let refundTab      = 'Diproses';
let pendingAction  = null;
let toastTimer     = null;


// ════════════════════════════════
// UTILITY
// ════════════════════════════════
function formatRp(n) {
  return 'Rp ' + Number(n || 0).toLocaleString('id-ID');
}

function formatDate(val) {
  if (!val) return '—';
  try {
    return new Date(val).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch { return val; }
}

function timeAgo(ts) {
  if (!ts) return '';
  const diff = Date.now() - (typeof ts === 'number' ? ts : new Date(ts).getTime());
  const m = Math.floor(diff / 60000);
  if (m < 1)  return 'Baru saja';
  if (m < 60) return `${m} mnt lalu`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} jam lalu`;
  return `${Math.floor(h / 24)} hari lalu`;
}

function getWeekKey(ts) {
  const d = new Date(ts || 0);
  const s = new Date(d);
  s.setDate(d.getDate() - d.getDay());
  return s.toISOString().slice(0, 10);
}

function getUpcomingWeekend() {
  const now = new Date();
  const dow = now.getDay();
  let dSat = dow === 6 ? 0 : dow === 0 ? 6 : 6 - dow;
  let dSun = dow === 0 ? 0 : dow === 6 ? 1 : 7 - dow;
  const sat = new Date(now); sat.setDate(now.getDate() + dSat);
  const sun = new Date(now); sun.setDate(now.getDate() + dSun);
  return { sat, sun };
}

function qs(id) { return document.getElementById(id); }

function setText(id, val) {
  const el = qs(id);
  if (!el) return;
  el.textContent = val;
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 900);
}

// ════════════════════════════════
// TOAST
// ════════════════════════════════
function showToast(title, msg) {
  const box = qs('toastBox');
  qs('toastTitle').textContent = title;
  qs('toastMsg').textContent   = msg;
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), 3800);
}


// ════════════════════════════════
// LIVE CLOCK
// ════════════════════════════════
function tickClock() {
  const now  = new Date();
  const time = qs('clockTime');
  const date = qs('clockDate');
  if (time) time.textContent = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  if (date) date.textContent = now.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}


// ════════════════════════════════
// NAVIGASI
// ════════════════════════════════
function initNav() {
  document.querySelectorAll('.nav-item[data-page]').forEach(item => {
    item.addEventListener('click', () => navigateTo(item.dataset.page));
  });
}

function navigateTo(page) {
  currentPage = page;
  document.querySelectorAll('.nav-item').forEach(i => i.classList.toggle('active', i.dataset.page === page));
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + page));

  const meta = PAGE_META[page] || {};
  qs('topbarTitle').textContent = meta.title || page;
  qs('topbarSub').textContent   = meta.sub   || '';

  if (page === 'dashboard')  { updateKPIs(); renderCourtGrid(); renderActivityFeed(); }
  if (page === 'bookings')   renderBookingsTable();
  if (page === 'refunds')    renderRefundsTable();
  if (page === 'membership') renderMembershipPage();
  if (page === 'customers')  renderCustomersTable();
  if (page === 'schedule')   { updateScheduleDateRange(); renderScheduleGrid(); }
  if (page === 'analytics')  renderAnalytics();
}


// ════════════════════════════════
// ADMIN LOGIN / LOGOUT
// ════════════════════════════════
async function handleAdminLogin() {
  const email = qs('adminEmail').value.trim();
  const pass  = qs('adminPassword').value;
  const errEl = qs('loginError');
  const btn   = qs('loginBtn');

  errEl.classList.remove('show');
  if (!email || !pass) {
    errEl.textContent = 'Email dan password wajib diisi.';
    errEl.classList.add('show');
    return;
  }

  btn.disabled    = true;
  btn.textContent = 'Memverifikasi…';

  try {
    const snap = await window.getDocs(
      window.query(window.collection(window.db, 'admins'), window.where('email', '==', email))
    );
    if (snap.empty) throw new Error('Akun admin tidak ditemukan di database.');

    const adminData = snap.docs[0].data();
    if (adminData.password !== pass) throw new Error('Password salah. Coba lagi.');

    sessionStorage.setItem('adminLoggedIn', '1');
    sessionStorage.setItem('adminName',     adminData.nama || 'Admin');
    sessionStorage.setItem('adminEmail',    email);

    bootAdminUI(adminData.nama || 'Admin');
  } catch (err) {
    errEl.textContent = err.message || 'Login gagal. Periksa koneksi internet.';
    errEl.classList.add('show');
  } finally {
    btn.disabled    = false;
    btn.textContent = 'Masuk Dashboard';
  }
}

function bootAdminUI(nama) {
  qs('loginGate').style.display = 'none';
  qs('adminApp').classList.add('show');
  qs('adminNameLabel').textContent = nama;
  qs('adminAvatar').textContent    = nama.charAt(0).toUpperCase();
  initAdmin();
}

function handleAdminLogout() {
  sessionStorage.clear();
  qs('adminApp').classList.remove('show');
  qs('loginGate').style.display = 'flex';
  qs('adminPassword').value = '';
  // Reset state
  allBookings = []; allMemberships = [];
}


// ════════════════════════════════
// INIT & REALTIME LISTENER
// ════════════════════════════════
function initAdmin() {
  initNav();
  subscribeToData();
  updateScheduleDateRange();
  setInterval(tickClock, 1000);
  tickClock();
}

function subscribeToData() {
  // Booking listener
  window.onSnapshot(
    window.query(window.collection(window.db, 'bookings'), window.orderBy('timestamp', 'desc')),
    snap => {
      allBookings = snap.docs.map(d => ({ ...d.data(), _docId: d.id }));
      onDataRefresh();
    },
    err => console.error('Booking listener error:', err)
  );

  // Membership listener
  window.onSnapshot(
    window.query(window.collection(window.db, 'membership_payments'), window.orderBy('createdAt', 'desc')),
    snap => {
      allMemberships = snap.docs.map(d => ({ ...d.data(), _docId: d.id }));
      onDataRefresh();
    },
    err => console.error('Membership listener error:', err)
  );
}

function onDataRefresh() {
  updateBadges();
  // Re-render halaman yang sedang aktif
  if (currentPage === 'dashboard')  { updateKPIs(); renderCourtGrid(); renderActivityFeed(); }
  if (currentPage === 'bookings')   renderBookingsTable();
  if (currentPage === 'refunds')    renderRefundsTable();
  if (currentPage === 'membership') renderMembershipPage();
  if (currentPage === 'customers')  renderCustomersTable();
  if (currentPage === 'schedule')   renderScheduleGrid();
  if (currentPage === 'analytics')  renderAnalytics();
}


// ════════════════════════════════
// SIDEBAR BADGES
// ════════════════════════════════
function updateBadges() {
  const pendingRefunds = allBookings.filter(b => b.status === 'Dibatalkan' && b.refundStatus === 'Diproses');
  const activeBookings = allBookings.filter(b => b.status === 'Dikonfirmasi');
  const r = qs('navBadgeRefunds');
  const b = qs('navBadgeBookings');
  if (r) r.textContent = pendingRefunds.length || '';
  if (b) b.textContent = activeBookings.length  || '';
}


// ════════════════════════════════
// KPI CARDS (DASHBOARD)
// ════════════════════════════════
function updateKPIs() {
  const now = new Date();
  const thisMonth = d => d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();

  const bookingRevThisMonth = allBookings
    .filter(b => b.status === 'Dikonfirmasi' && b.timestamp && thisMonth(new Date(b.timestamp)))
    .reduce((s, b) => s + (b.price || SESSION_PRICE), 0);

  const memberRevThisMonth = allMemberships
    .filter(m => m.createdAt && thisMonth(new Date(m.createdAt)))
    .reduce((s, m) => s + (MEMBERSHIP_PRICES[m.paket] || 0), 0);

  const pendingRefunds = allBookings.filter(b => b.status === 'Dibatalkan' && b.refundStatus === 'Diproses');
  const totalRefund    = pendingRefunds.reduce((s, b) => s + (b.refundAmount || 0), 0);

  setText('kpiRevenue',        formatRp(bookingRevThisMonth + memberRevThisMonth));
  setText('kpiActiveBookings', allBookings.filter(b => b.status === 'Dikonfirmasi').length);
  setText('kpiMembers',        allMemberships.filter(m => m.status === 'Aktif').length);
  setText('kpiRefundPending',  formatRp(totalRefund));
  setText('kpiRefundLabel',    `Refund Tertunda (${pendingRefunds.length})`);
}


// ════════════════════════════════
// LIVE COURT GRID (signature element)
// ════════════════════════════════
function switchGridDay(day) {
  gridDay = day;
  qs('tabSabtu').classList.toggle('active',  day === 'Sabtu');
  qs('tabMinggu').classList.toggle('active', day === 'Minggu');
  renderCourtGrid();
}

function buildCourtGridHTML(bookings, targetGridId) {
  const bookedMap    = {};
  const cancelledMap = {};
  bookings.forEach(b => {
    const key = `${b.court}|${b.time}`;
    if (b.status === 'Dibatalkan') cancelledMap[key] = b;
    else bookedMap[key] = b;
  });

  let html = '';
  // Header baris pertama: kolom label + slot waktu
  html += '<div class="cg-head"></div>';
  COURT_TIMESLOTS.forEach(t => { html += `<div class="cg-head">${t}</div>`; });

  VENUES.forEach(venue => {
    html += `<div class="cg-venue-label">${VENUE_SHORT[venue] || venue}</div>`;
    COURT_TIMESLOTS.forEach(t => {
      const key = `${venue}|${t}`;
      const bk  = bookedMap[key];
      const cx  = cancelledMap[key];
      if (bk) {
        const firstName = (bk.userName || '').split(' ')[0] || '👤';
        const tip = `${bk.userName || bk.userEmail}\n${bk.coach}\n${bk.payment || ''}`;
        html += `<div class="cg-cell booked" title="${tip}">${firstName}</div>`;
      } else if (cx) {
        html += `<div class="cg-cell cancelled" title="Dibatalkan">✕</div>`;
      } else {
        html += `<div class="cg-cell"></div>`;
      }
    });
  });
  return html;
}

function renderCourtGrid() {
  const grid = qs('courtGrid');
  if (!grid) return;
  const filtered = allBookings.filter(b => b.date && b.date.startsWith(gridDay));
  grid.innerHTML  = buildCourtGridHTML(filtered, 'courtGrid');
}


// ════════════════════════════════
// ACTIVITY FEED (DASHBOARD)
// ════════════════════════════════
function renderActivityFeed() {
  const list = qs('activityList');
  if (!list) return;

  const events = [];

  allBookings.slice(0, 30).forEach(b => {
    const isCancelled = b.status === 'Dibatalkan';
    events.push({
      ts:   isCancelled && b.cancelledAt ? new Date(b.cancelledAt).getTime() : (b.timestamp || 0),
      type: isCancelled ? 'cancel' : 'confirm',
      icon: isCancelled ? '↩' : '✓',
      text: isCancelled
        ? `<strong>${b.userName || b.userEmail || '—'}</strong> membatalkan booking <span style="color:var(--muted)">${b.id || ''}</span>`
        : `<strong>${b.userName || b.userEmail || '—'}</strong> booking ${b.date || ''} jam ${b.time || ''}`
    });
  });

  allMemberships.slice(0, 15).forEach(m => {
    const ts = m.createdAt ? new Date(m.createdAt).getTime() : 0;
    events.push({
      ts,
      type: 'member',
      icon: '⭐',
      text: `<strong>${m.nama || m.email || '—'}</strong> berlangganan paket <strong>${m.paket}</strong>`
    });
  });

  events.sort((a, b) => b.ts - a.ts);
  const recent = events.slice(0, 14);

  if (!recent.length) {
    list.innerHTML = '<div class="activity-empty">Belum ada aktivitas.</div>';
    return;
  }

  list.innerHTML = recent.map(ev => `
    <div class="activity-item">
      <div class="activity-icon ${ev.type}">${ev.icon}</div>
      <div style="flex:1; min-width:0;">
        <div class="activity-text">${ev.text}</div>
        <div class="activity-time">${timeAgo(ev.ts)}</div>
      </div>
    </div>
  `).join('');
}


// ════════════════════════════════
// BOOKING TABLE
// ════════════════════════════════
function renderBookingsTable() {
  const tbody = qs('bookingsTableBody');
  if (!tbody) return;

  const q  = (qs('bookingSearch')?.value || '').toLowerCase();
  const sf = qs('bookingStatusFilter')?.value || 'all';

  const data = allBookings.filter(b => {
    const matchQ = !q ||
      (b.userName  || '').toLowerCase().includes(q) ||
      (b.userEmail || '').toLowerCase().includes(q) ||
      (b.id        || '').toLowerCase().includes(q);
    const matchS = sf === 'all' || b.status === sf;
    return matchQ && matchS;
  });

  if (!data.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="table-empty">Tidak ada booking yang sesuai filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = data.map(b => {
    const badgeClass = b.status === 'Dikonfirmasi' ? 'badge-confirmed' : 'badge-cancelled';
    const canCancel  = b.status === 'Dikonfirmasi';
    return `
      <tr>
        <td class="cell-mono">${b.id || '—'}</td>
        <td>
          <div class="cell-strong">${b.userName || '—'}</div>
          <div class="cell-muted" style="font-size:.73rem">${b.userEmail || ''}</div>
        </td>
        <td>
          ${b.date || '—'}<br>
          <span class="cell-muted" style="font-size:.76rem">${b.time || ''} WIB</span>
        </td>
        <td>${b.coach || '—'}</td>
        <td class="cell-muted" style="font-size:.82rem">${VENUE_SHORT[b.court] || b.court || '—'}</td>
        <td>${formatRp(b.price || SESSION_PRICE)}</td>
        <td><span class="badge ${badgeClass}">${b.status}</span></td>
        <td>
          ${canCancel
            ? `<button class="btn-row-action" onclick="openAdminCancelModal('${b._docId}')">Batalkan</button>`
            : ''}
        </td>
      </tr>
    `;
  }).join('');
}

function exportBookingsCSV() {
  const headers = ['ID','Nama','Email','Tanggal','Waktu','Coach','Lapangan','Harga','Status','Dibatalkan','Refund','Status Refund'];
  const rows = allBookings.map(b => [
    b.id || '', b.userName || '', b.userEmail || '',
    b.date || '', b.time || '', b.coach || '', b.court || '',
    b.price || SESSION_PRICE, b.status || '',
    b.cancelledAt || '', b.refundAmount || '', b.refundStatus || ''
  ]);
  const csv = [headers, ...rows]
    .map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `tennispro-bookings-${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  showToast('📥 Export Berhasil', `${allBookings.length} baris data diunduh.`);
}


// ════════════════════════════════
// MODAL: BATALKAN BOOKING (ADMIN)
// ════════════════════════════════
function openAdminCancelModal(docId) {
  const b = allBookings.find(x => x._docId === docId);
  if (!b) return;
  const price  = b.price || SESSION_PRICE;
  const refund = Math.round(price * CANCEL_REFUND_PCT / 100);
  pendingAction = { type: 'cancel', docId, price };

  qs('adminCancelDetail').innerHTML = `
    <div class="modal-detail-row"><span>Booking ID</span><span class="cell-mono">${b.id || '—'}</span></div>
    <div class="modal-detail-row"><span>Pelanggan</span><strong>${b.userName || b.userEmail || '—'}</strong></div>
    <div class="modal-detail-row"><span>Jadwal</span><span>${b.date || '—'} · ${b.time || ''} WIB</span></div>
    <div class="modal-detail-row"><span>Total Bayar</span><span>${formatRp(price)}</span></div>
  `;
  qs('adminCancelRefund').textContent = formatRp(refund);
  qs('adminCancelModal').classList.add('open');
}

function closeAdminCancelModal() {
  pendingAction = null;
  qs('adminCancelModal').classList.remove('open');
}

async function confirmAdminCancel() {
  if (!pendingAction || pendingAction.type !== 'cancel') return;
  const { docId, price } = pendingAction;
  const refundAmount = Math.round(price * CANCEL_REFUND_PCT / 100);
  const btn = qs('adminCancelConfirmBtn');
  btn.disabled = true; btn.textContent = 'Memproses…';
  try {
    await window.updateDoc(window.doc(window.db, 'bookings', docId), {
      status:           'Dibatalkan',
      cancelledAt:      new Date().toISOString(),
      refundPercentage: CANCEL_REFUND_PCT,
      refundAmount,
      refundStatus:     'Diproses'
    });
    closeAdminCancelModal();
    showToast('✅ Booking Dibatalkan', `Refund ${formatRp(refundAmount)} tercatat untuk diproses.`);
  } catch (err) {
    alert('❌ Gagal membatalkan: ' + err.message);
  } finally {
    btn.disabled = false; btn.textContent = 'Ya, Batalkan';
  }
}


// ════════════════════════════════
// REFUND CENTER
// ════════════════════════════════
function switchRefundTab(status) {
  refundTab = status;
  qs('refundTabPending').classList.toggle('active', status === 'Diproses');
  qs('refundTabDone').classList.toggle('active',    status === 'Selesai');
  renderRefundsTable();
}

function renderRefundsTable() {
  const cancelled = allBookings.filter(b => b.status === 'Dibatalkan' && b.refundAmount > 0);
  const pending   = cancelled.filter(b => b.refundStatus !== 'Selesai');
  const done      = cancelled.filter(b => b.refundStatus === 'Selesai');

  const totalPending = pending.reduce((s, b) => s + (b.refundAmount || 0), 0);
  setText('refundTotalPending', formatRp(totalPending));
  setText('refundCountPending', pending.length);

  const tbody = qs('refundsTableBody');
  if (!tbody) return;

  const data = refundTab === 'Diproses' ? pending : done;

  if (!data.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="table-empty">
      ${refundTab === 'Diproses' ? '🎉 Tidak ada refund tertunda saat ini.' : 'Belum ada refund yang diselesaikan.'}
    </td></tr>`;
    return;
  }

  tbody.innerHTML = data.map(b => `
    <tr>
      <td class="cell-mono">${b.id || '—'}</td>
      <td>
        <div class="cell-strong">${b.userName || '—'}</div>
        <div class="cell-muted" style="font-size:.73rem">${b.userEmail || ''}</div>
      </td>
      <td class="cell-muted">${b.cancelledAt ? formatDate(b.cancelledAt) : '—'}</td>
      <td>${formatRp(b.price || SESSION_PRICE)}</td>
      <td style="font-weight:700; color:var(--gold)">${formatRp(b.refundAmount)}</td>
      <td>
        <span class="badge ${b.refundStatus === 'Selesai' ? 'badge-confirmed' : 'badge-pending'}">
          ${b.refundStatus || 'Diproses'}
        </span>
      </td>
      <td>
        ${b.refundStatus !== 'Selesai'
          ? `<button class="btn-row-action green" onclick="openRefundDoneModal('${b._docId}')">Tandai Selesai</button>`
          : `<span class="cell-muted" style="font-size:.75rem">${b.refundCompletedAt ? formatDate(b.refundCompletedAt) : '✓'}</span>`}
      </td>
    </tr>
  `).join('');
}


// ════════════════════════════════
// MODAL: TANDAI REFUND SELESAI
// ════════════════════════════════
function openRefundDoneModal(docId) {
  const b = allBookings.find(x => x._docId === docId);
  if (!b) return;
  pendingAction = { type: 'refundDone', docId };

  qs('refundDoneDetail').innerHTML = `
    <div class="modal-detail-row"><span>Pelanggan</span><strong>${b.userName || b.userEmail || '—'}</strong></div>
    <div class="modal-detail-row"><span>Email</span><span class="cell-muted">${b.userEmail || '—'}</span></div>
    <div class="modal-detail-row"><span>Booking ID</span><span class="cell-mono">${b.id || '—'}</span></div>
    <div class="modal-detail-row"><span>Nominal Ditransfer</span><strong style="color:var(--gold)">${formatRp(b.refundAmount)}</strong></div>
  `;
  qs('refundDoneModal').classList.add('open');
}

function closeRefundDoneModal() {
  pendingAction = null;
  qs('refundDoneModal').classList.remove('open');
}

async function confirmRefundDone() {
  if (!pendingAction || pendingAction.type !== 'refundDone') return;
  const { docId } = pendingAction;
  const btn = qs('refundDoneConfirmBtn');
  btn.disabled = true; btn.textContent = 'Menyimpan…';
  try {
    await window.updateDoc(window.doc(window.db, 'bookings', docId), {
      refundStatus:       'Selesai',
      refundCompletedAt:  new Date().toISOString()
    });
    closeRefundDoneModal();
    showToast('💸 Refund Selesai', 'Status refund berhasil ditandai selesai.');
  } catch (err) {
    alert('❌ Gagal update: ' + err.message);
  } finally {
    btn.disabled = false; btn.textContent = 'Ya, Sudah Ditransfer';
  }
}


// ════════════════════════════════
// MEMBERSHIP PAGE
// ════════════════════════════════
function renderMembershipPage() {
  renderTierDistribution();
  renderMembershipTable();
  const totalRev = allMemberships.reduce((s, m) => s + (MEMBERSHIP_PRICES[m.paket] || 0), 0);
  setText('totalMembershipRevenue', formatRp(totalRev));
}

function renderTierDistribution() {
  const container = qs('tierDistribution');
  if (!container) return;

  const counts = { Bronze: 0, Silver: 0, Elite: 0 };
  allMemberships.forEach(m => { if (m.paket in counts) counts[m.paket]++; });
  const total = Object.values(counts).reduce((s, v) => s + v, 0) || 1;

  container.innerHTML = Object.entries(counts).map(([tier, count]) => `
    <div class="hbar-row">
      <div class="hbar-label">
        <span class="badge badge-tier-${tier}">${tier}</span>
      </div>
      <div class="hbar-track">
        <div class="hbar-fill" style="width:${Math.round(count / total * 100)}%"></div>
      </div>
      <div class="hbar-value">${count}</div>
    </div>
  `).join('');
}

function renderMembershipTable() {
  const tbody = qs('membershipTableBody');
  if (!tbody) return;

  const q    = (qs('memberSearch')?.value || '').toLowerCase();
  const data = allMemberships.filter(m =>
    !q || (m.nama || '').toLowerCase().includes(q) || (m.email || '').toLowerCase().includes(q)
  );

  if (!data.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="table-empty">Tidak ada member ditemukan.</td></tr>`;
    return;
  }

  tbody.innerHTML = data.map(m => `
    <tr>
      <td class="cell-strong">${m.nama || '—'}</td>
      <td class="cell-muted">${m.email || '—'}</td>
      <td><span class="badge badge-tier-${m.paket}">${m.paket || '—'}</span></td>
      <td class="cell-muted">${m.createdAt ? formatDate(m.createdAt) : '—'}</td>
    </tr>
  `).join('');
}


// ════════════════════════════════
// CUSTOMERS TABLE
// ════════════════════════════════
function renderCustomersTable() {
  const tbody = qs('customersTableBody');
  if (!tbody) return;

  const q = (qs('customerSearch')?.value || '').toLowerCase();

  // Aggregate per email
  const map = {};
  allBookings.forEach(b => {
    const key = b.userEmail || b.userName || 'unknown';
    if (!map[key]) map[key] = { nama: b.userName || '—', email: b.userEmail || '—', bookings: 0, spent: 0, membership: null };
    if (b.status !== 'Dibatalkan') {
      map[key].bookings++;
      map[key].spent += (b.price || SESSION_PRICE);
    }
  });
  allMemberships.forEach(m => {
    const key = m.email || m.nama || 'unknown';
    if (!map[key]) map[key] = { nama: m.nama || '—', email: m.email || '—', bookings: 0, spent: 0, membership: null };
    map[key].membership = m.paket;
    map[key].spent     += (MEMBERSHIP_PRICES[m.paket] || 0);
  });

  let data = Object.values(map).filter(c =>
    !q || c.nama.toLowerCase().includes(q) || c.email.toLowerCase().includes(q)
  );
  data.sort((a, b) => b.spent - a.spent);

  if (!data.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="table-empty">Tidak ada pelanggan ditemukan.</td></tr>`;
    return;
  }

  tbody.innerHTML = data.map(c => `
    <tr>
      <td class="cell-strong">${c.nama}</td>
      <td class="cell-muted">${c.email}</td>
      <td>${c.membership ? `<span class="badge badge-tier-${c.membership}">${c.membership}</span>` : '<span class="cell-muted">—</span>'}</td>
      <td>${c.bookings}</td>
      <td style="font-weight:700">${formatRp(c.spent)}</td>
    </tr>
  `).join('');
}


// ════════════════════════════════
// JADWAL LAPANGAN (FULL PAGE GRID)
// ════════════════════════════════
function updateScheduleDateRange() {
  const { sat, sun } = getUpcomingWeekend();
  const opts = { day: 'numeric', month: 'long', year: 'numeric' };
  const el = qs('scheduleDateRange');
  if (el) el.textContent = `${sat.toLocaleDateString('id-ID', opts)} & ${sun.toLocaleDateString('id-ID', opts)}`;
}

function switchScheduleDay(day) {
  scheduleDay = day;
  qs('tabSabtuFull').classList.toggle('active',  day === 'Sabtu');
  qs('tabMingguFull').classList.toggle('active', day === 'Minggu');
  renderScheduleGrid();
}

function renderScheduleGrid() {
  const grid = qs('scheduleGridFull');
  if (!grid) return;
  const filtered = allBookings.filter(b => b.date && b.date.startsWith(scheduleDay));
  grid.innerHTML  = buildCourtGridHTML(filtered, 'scheduleGridFull');
}


// ════════════════════════════════
// ANALITIK
// ════════════════════════════════
function renderAnalytics() {
  renderAnalyticsStats();
  renderRevenueBarChart();
  renderCoachPopularity();
  renderVenuePopularity();
}

function renderAnalyticsStats() {
  const total     = allBookings.length;
  const cancelled = allBookings.filter(b => b.status === 'Dibatalkan').length;
  const confirmed = allBookings.filter(b => b.status === 'Dikonfirmasi');
  const rate      = total > 0 ? Math.round(cancelled / total * 100) : 0;

  const weekSet = new Set();
  confirmed.filter(b => b.timestamp).forEach(b => weekSet.add(getWeekKey(b.timestamp)));
  const avgWeekly = weekSet.size > 0 ? Math.round(confirmed.length / weekSet.size) : 0;

  setText('statTotalBookings', total);
  setText('statCancelRate',    rate + '%');
  setText('statAvgWeekly',     avgWeekly);
}

function renderRevenueBarChart() {
  const container = qs('revenueBarChart');
  if (!container) return;

  const now = Date.now();
  const EIGHT_WEEKS = 8 * 7 * 86400000;

  // Build week buckets for last 8 weeks
  const weekMap = {};
  allBookings
    .filter(b => b.status === 'Dikonfirmasi' && b.timestamp && now - b.timestamp <= EIGHT_WEEKS)
    .forEach(b => {
      const wk = getWeekKey(b.timestamp);
      weekMap[wk] = (weekMap[wk] || 0) + (b.price || SESSION_PRICE);
    });
  allMemberships
    .filter(m => m.createdAt)
    .forEach(m => {
      const ts = new Date(m.createdAt).getTime();
      if (now - ts > EIGHT_WEEKS) return;
      const wk = getWeekKey(ts);
      weekMap[wk] = (weekMap[wk] || 0) + (MEMBERSHIP_PRICES[m.paket] || 0);
    });

  // Generate 8 week labels (oldest → newest)
  const weeks = [];
  for (let i = 7; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i * 7 - d.getDay()); // start of that week (Sunday)
    weeks.push(d.toISOString().slice(0, 10));
  }

  const values = weeks.map(w => weekMap[w] || 0);
  const maxVal = Math.max(...values, 1);

  container.innerHTML = values.map((v, i) => {
    const pct   = Math.round(v / maxVal * 100);
    const label = new Date(weeks[i]).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
    return `
      <div class="bar-col">
        <div class="bar-col-value">${v > 0 ? formatRp(v).replace('Rp ', '') : ''}</div>
        <div class="bar-fill" style="height:${Math.max(pct, v > 0 ? 5 : 0)}%"></div>
        <div class="bar-col-label">${label}</div>
      </div>
    `;
  }).join('');
}

function renderHBars(containerId, data) {
  const container = qs(containerId);
  if (!container) return;

  const sorted = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const maxVal = sorted[0]?.[1] || 1;

  if (!sorted.length) {
    container.innerHTML = '<div class="activity-empty" style="padding:1.5rem">Belum ada data.</div>';
    return;
  }

  container.innerHTML = sorted.map(([label, count]) => `
    <div class="hbar-row">
      <div class="hbar-label">${label}</div>
      <div class="hbar-track">
        <div class="hbar-fill" style="width:${Math.round(count / maxVal * 100)}%"></div>
      </div>
      <div class="hbar-value">${count}</div>
    </div>
  `).join('');
}

function renderCoachPopularity() {
  const map = {};
  allBookings.filter(b => b.status === 'Dikonfirmasi' && b.coach).forEach(b => {
    map[b.coach] = (map[b.coach] || 0) + 1;
  });
  renderHBars('coachPopularity', map);
}

function renderVenuePopularity() {
  const map = {};
  allBookings.filter(b => b.status === 'Dikonfirmasi' && b.court).forEach(b => {
    const short = VENUE_SHORT[b.court] || b.court;
    map[short] = (map[short] || 0) + 1;
  });
  renderHBars('venuePopularity', map);
}


// ════════════════════════════════
// EXPOSE GLOBALS (dipanggil dari HTML onclick)
// ════════════════════════════════
window.handleAdminLogin       = handleAdminLogin;
window.handleAdminLogout      = handleAdminLogout;
window.switchGridDay          = switchGridDay;
window.switchScheduleDay      = switchScheduleDay;
window.switchRefundTab        = switchRefundTab;
window.renderBookingsTable    = renderBookingsTable;
window.renderMembershipTable  = renderMembershipTable;
window.renderCustomersTable   = renderCustomersTable;
window.exportBookingsCSV      = exportBookingsCSV;
window.openAdminCancelModal   = openAdminCancelModal;
window.closeAdminCancelModal  = closeAdminCancelModal;
window.confirmAdminCancel     = confirmAdminCancel;
window.openRefundDoneModal    = openRefundDoneModal;
window.closeRefundDoneModal   = closeRefundDoneModal;
window.confirmRefundDone      = confirmRefundDone;


// ════════════════════════════════
// BOOT — DOMContentLoaded
// ════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  tickClock();
  setInterval(tickClock, 1000);

  // Jika session sebelumnya masih aktif, langsung masuk tanpa login ulang
  if (sessionStorage.getItem('adminLoggedIn')) {
    const nama = sessionStorage.getItem('adminName') || 'Admin';
    // Firebase module butuh sedikit waktu init sebelum subscribeToData bisa dijalankan
    setTimeout(() => bootAdminUI(nama), 500);
  }
});