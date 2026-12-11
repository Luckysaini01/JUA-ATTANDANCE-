// router.js
/**
 * View router for the merged single-file version of the JU Check-In Portal.
 *
 * All pages now live inside one index.html as hidden <section> views.
 * Navigation happens by calling App.showView('name') instead of window.location.href.
 *
 * Views:
 *  - home          landing page -> pick Student Check-In or Admin Login
 *  - enroll        student enrollment-number form
 *  - register      student registration form
 *  - attendance    attendance PIN verification
 *  - success       attendance receipt
 *  - admin-login   admin PIN login
 *  - admin         admin dashboard
 *
 * Guards:
 *  - admin        -> requires an admin session token (else admin-login)
 *  - register     -> requires student data (else home)
 *  - attendance   -> requires student data (else home)
 *  - success      -> requires attendanceSuccessData (else home)
 */

const App = {
    views: ['home', 'enroll', 'register', 'attendance', 'success', 'admin-login', 'admin'],
    current: null,

    /**
     * Show one view by name and hide all others.
     * @param {string} name - one of App.views
     */
    showView(name) {
        if (!this.views.includes(name)) name = 'home';

        // Access guards
        if (name === 'admin' && !sessionStorage.getItem('adminToken')) {
            name = 'admin-login';
        }
        if ((name === 'register' || name === 'attendance') && !Storage.getStudentData()) {
            name = 'home';
        }
        if (name === 'success' && !sessionStorage.getItem('attendanceSuccessData')) {
            name = 'home';
        }

        // Toggle view sections
        document.querySelectorAll('.app-view').forEach((v) => v.classList.remove('active'));
        const target = document.getElementById('view-' + name);
        if (target) target.classList.add('active');

        // Body-level layout classes
        document.body.classList.toggle('admin-bg', name === 'admin-login');

        // Keep the hash in sync so refresh / deep-linking works (#admin-login, #admin, ...)
        if (window.location.hash !== '#' + name) {
            history.replaceState(null, '', '#' + name);
        }

        this.current = name;
        window.scrollTo(0, 0);

        // Notify views so they can initialize / re-populate when shown
        document.dispatchEvent(new CustomEvent('viewchange', { detail: { view: name } }));
    },

    go(name) {
        this.showView(name);
    },

    init() {
        const initial = (window.location.hash || '#home').replace('#', '');
        this.showView(initial);
    }
};

// --- Success receipt (previously success.html inline script) ---
function renderSuccessReceipt() {
    const receiptCard = document.getElementById('receiptCard');
    const dataStr = sessionStorage.getItem('attendanceSuccessData');
    if (!dataStr || !receiptCard) {
        App.showView('home');
        return;
    }

    let data;
    try {
        data = JSON.parse(dataStr);
    } catch (err) {
        sessionStorage.removeItem('attendanceSuccessData');
        App.showView('home');
        return;
    }

    // Escape student-controlled values before injecting into HTML (prevents XSS).
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const time = data.timestamp ? new Date(data.timestamp).toLocaleString() : '--';

    receiptCard.innerHTML = `
        <div class="receipt-row"><span class="receipt-label">Student:</span> <span class="receipt-val">${esc(data.name)}</span></div>
        <div class="receipt-row"><span class="receipt-label">Enrollment:</span> <span class="receipt-val">${esc(data.enrollment)}</span></div>
        <div class="receipt-row"><span class="receipt-label">Course:</span> <span class="receipt-val">${esc(data.course)}</span></div>
        ${data.branch ? `<div class="receipt-row"><span class="receipt-label">Branch:</span> <span class="receipt-val">${esc(data.branch)}</span></div>` : ''}
        ${data.semester ? `<div class="receipt-row"><span class="receipt-label">Semester:</span> <span class="receipt-val">${esc(data.semester)}</span></div>` : ''}
        ${data.batch ? `<div class="receipt-row"><span class="receipt-label">Batch:</span> <span class="receipt-val">${esc(data.batch)}</span></div>` : ''}
        <div class="receipt-row"><span class="receipt-label">Day:</span> <span class="receipt-val badge-day">${esc(data.day)}</span></div>
        <div class="receipt-row"><span class="receipt-label">Status:</span> <span class="receipt-val badge-success">${esc(data.status)}</span></div>
        <div class="receipt-row"><span class="receipt-label">Time:</span> <span class="receipt-val text-muted">${esc(time)}</span></div>
    `;
}

// View-specific init hooks
document.addEventListener('viewchange', (e) => {
    if (e.detail.view === 'success') renderSuccessReceipt();
});

document.addEventListener('DOMContentLoaded', () => App.init());
