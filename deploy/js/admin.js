// admin.js

document.addEventListener('DOMContentLoaded', () => {
    // Navigation logic (admin dashboard lives in the #view-admin section)
    const navLinks = document.querySelectorAll('.nav-links a[data-target]');
    navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();

            // Remove active from all
            navLinks.forEach(l => l.classList.remove('active'));
            document.querySelectorAll('.view-section').forEach(s => s.classList.remove('active'));

            // Add active to clicked
            link.classList.add('active');
            const targetId = link.getAttribute('data-target');
            document.getElementById(targetId).classList.add('active');

            // Load specific data based on view
            loadViewData(targetId);
        });
    });

    // Initialize the dashboard each time the admin view is shown
    document.addEventListener('viewchange', () => {
        if (App.current !== 'admin') return;
        loadDashboardStats();
        populateDaySelects();
        loadSheetLink();
    });

    // Refresh dashboard stats periodically while the Dashboard is visible.
    setInterval(() => {
        const dashboard = document.getElementById('dashboard');
        if (App.current === 'admin' && dashboard && dashboard.classList.contains('active')) {
            loadDashboardStats(true);
        }
    }, 15000);

    document.addEventListener('visibilitychange', () => {
        const dashboard = document.getElementById('dashboard');
        if (!document.hidden && App.current === 'admin' && dashboard && dashboard.classList.contains('active')) {
            loadDashboardStats(true);
        }
    });
});

function loadViewData(view) {
    if (view === 'dashboard') loadDashboardStats();
    else if (view === 'attendance-control') loadAttendanceSettings();
    else if (view === 'students') loadStudents();
    else if (view === 'settings') loadSheetLink();
}

// --- SETTINGS ---
async function loadSheetLink() {
    const linkEl = document.getElementById('sheetLink');
    const urlText = document.getElementById('sheetUrlText');
    if (!linkEl) return;
    
    UI.showLoader('Loading sheet info...');
    const res = await API.getSpreadsheetInfo();
    UI.hideLoader();
    
    if (res.success && res.data && res.data.url) {
        linkEl.href = res.data.url;
        if (urlText) urlText.textContent = res.data.url;
    } else {
        // Fall back to a safe, generic destination if the backend is not configured.
        linkEl.href = "https://docs.google.com/spreadsheets/";
        if (urlText) urlText.textContent = (res.message || 'Spreadsheet not configured yet.');
    }
}

function normalizeDayValue(value) {
    const match = String(value || '').trim().match(/^Day[- ]?(\d{1,2})$/i);
    if (!match) return 'Day-01';
    const dayNumber = Number(match[1]);
    if (dayNumber < 1 || dayNumber > 21) return 'Day-01';
    return `Day-${String(dayNumber).padStart(2, '0')}`;
}

function populateDaySelects(selectedDay = 'Day-01') {
    const normalizedSelectedDay = normalizeDayValue(selectedDay);
    const daySelects = [document.getElementById('adminCurrentDaySelect'), document.getElementById('manualDaySelect')];
    daySelects.forEach(sel => {
        if (!sel) return;
        sel.innerHTML = '';
        for(let i=1; i<=21; i++) {
            const day = `Day-${i.toString().padStart(2, '0')}`;
            const opt = document.createElement('option');
            opt.value = day;
            opt.textContent = day;
            sel.appendChild(opt);
        }
        sel.value = normalizedSelectedDay;
    });
}

// --- DASHBOARD ---
let dashboardStatsRequestInFlight = false;

async function loadDashboardStats(silent = false) {
    if (dashboardStatsRequestInFlight) return;

    dashboardStatsRequestInFlight = true;
    if (!silent) UI.showLoader('Loading stats...');

    try {
        const res = await API.getDashboardStats();
        if (res.success) {
            const stats = res.data || {};
            document.getElementById('statTotal').textContent = stats.totalStudents ?? 0;
            document.getElementById('statPresent').textContent = stats.present ?? 0;
            document.getElementById('statAbsent').textContent = stats.absent ?? 0;
            document.getElementById('statLeave').textContent = stats.leave ?? 0;
            document.getElementById('statNotMarked').textContent = stats.notMarked ?? 0;
            document.getElementById('statPercentage').textContent = (stats.attendancePercentage ?? 0) + '%';

            const status = document.getElementById('dashboardLiveStatus');
            if (status) {
                const mode = API.mockModeActive ? 'Demo data' : 'Live data';
                status.textContent = `${mode} · ${stats.currentDay || 'Day unavailable'} · Updated ${new Date().toLocaleTimeString()}`;
            }
        } else {
            const status = document.getElementById('dashboardLiveStatus');
            if (status) status.textContent = 'Update failed · retrying';
            if (!silent) UI.showToast(res.message || 'Failed to load stats', 'error');
        }
    } catch (error) {
        console.error('Failed to load dashboard stats:', error);
        const status = document.getElementById('dashboardLiveStatus');
        if (status) status.textContent = 'Connection error · retrying';
        if (!silent) UI.showToast('Failed to load stats', 'error');
    } finally {
        dashboardStatsRequestInFlight = false;
        if (!silent) UI.hideLoader();
    }
}

// --- ATTENDANCE CONTROL ---
// Shows a persistent warning on the Attendance Control page whenever the app is
// operating against the LOCAL mock instead of the real backend. A PIN generated
// in mock mode only exists in this browser — students hitting the real backend
// will get "Invalid attendance PIN". This banner prevents that confusion.
function updateModeBanner() {
    const banner = document.getElementById('modeBanner');
    if (!banner) return;
    if (API.mockModeActive) {
        banner.textContent = '⚠️ MOCK MODE — real backend ke actions fail ho rahe hain ("Request failed"), isliye app ab LOCAL mock data use kar rahi hai. Yahan generate kiya PIN sirf is browser mein valid hoga (students / Google Sheet ke liye nahi). Backend fix karke page refresh karo.';
        banner.className = 'mode-banner mode-banner-warn';
    } else {
        banner.textContent = '✅ LIVE MODE — real backend (Google Sheet) se connected. Yahan generate kiya PIN students ke liye valid hoga.';
        banner.className = 'mode-banner mode-banner-ok';
    }
}

async function loadAttendanceSettings() {
    populateDaySelects();
    UI.showLoader('Loading settings...');
    const res = await API.getSettings();
    UI.hideLoader();
    
    if (res.success) {
        const settings = res.data || {};
        document.getElementById('adminCurrentStatus').textContent = settings.attendanceStatus || 'UNKNOWN';
        document.getElementById('adminCurrentStatus').className = settings.attendanceStatus === 'OPEN' ? 'text-success' : 'text-danger';
        
        // Show the currently active PIN when the backend provides it (mock mode
        // returns currentPin; the real backend intentionally keeps it hidden).
        // Otherwise mask it until a new PIN is generated.
        document.getElementById('adminCurrentPin').textContent =
            settings.currentPin ? settings.currentPin : '******';

        const daySelect = document.getElementById('adminCurrentDaySelect');
        if(daySelect && settings.currentDay) {
            daySelect.value = normalizeDayValue(settings.currentDay);
        }
    }
    updateModeBanner();
}

async function updateStatus(status) {
    if(!confirm(`Are you sure you want to ${status} attendance?`)) return;
    
    UI.showLoader('Updating...');
    const res = await API.updateSettings({ 'Attendance Status': status });
    UI.hideLoader();
    
    const newPin = res.success && res.data && res.data.pin;

    if (res.success) {
        if (status === 'OPEN') {
            // Opening the portal auto-generates a fresh session PIN (backend
            // returns it in the response). Show it so the admin can share it.
            UI.showToast(newPin
                ? `Attendance is now OPEN — new session PIN: ${newPin}`
                : 'Attendance is now OPEN', 'success');
        } else {
            UI.showToast('Attendance is now CLOSED', 'success');
        }
    } else {
        UI.showToast(res.message, 'error');
    }
    // Always reload settings so the UI reflects the true sheet state, even
    // when the backend returns an error after the write already went through.
    await loadAttendanceSettings();
    // The public settings endpoint never exposes the PIN, so re-apply the PIN
    // returned by this admin-only call (otherwise the display would reset to
    // ****** right after opening).
    if (status === 'OPEN' && newPin) {
        document.getElementById('adminCurrentPin').textContent = newPin;
    }
    updateModeBanner();
    if (res.success && newPin && API.mockModeActive) {
        UI.showToast('⚠️ MOCK MODE — yeh PIN sirf is browser mein valid hai. Real backend se connect nahi hua.', 'error');
    }
}

async function generateNewPin() {
    if(!confirm('This will invalidate the current PIN immediately. Continue?')) return;
    
    UI.showLoader('Generating PIN...');
    let res = await API.generatePin();

    // Fallback for older Apps Script deployments where only generatePin fails.
    // Closing clears the old PIN; opening creates and returns a fresh session PIN.
    if (!res.success && /Request failed/i.test(res.message || '')) {
        const closeRes = await API.updateSettings({ 'Attendance Status': 'CLOSED' });
        if (closeRes.success) {
            res = await API.updateSettings({ 'Attendance Status': 'OPEN' });
        }
    }
    UI.hideLoader();
    
    if (res.success) {
        const newPin = res.data && res.data.pin;
        UI.showToast(newPin ? `New PIN generated: ${newPin}` : 'Attendance reopened. PIN backend se generate ho gaya.', 'success');
        document.getElementById('adminCurrentPin').textContent = newPin || '******';
        if (API.mockModeActive) {
            UI.showToast('⚠️ MOCK MODE — yeh PIN sirf is browser mein valid hai. Real backend se connect nahi hua, students ke liye kaam nahi karega.', 'error');
        }
    } else {
        const message = res.message || 'PIN generate nahi hua';
        const needsRedeploy = /Request failed/i.test(message);
        UI.showToast(needsRedeploy
            ? 'PIN generate nahi hua. Google Apps Script me updated Code.gs paste karke New version deploy karo.'
            : message, 'error');
    }
    updateModeBanner();
}

function copyPin() {
    const pin = document.getElementById('adminCurrentPin').textContent.trim();
    if (!pin || pin.includes('*')) {
        UI.showToast('Generate a new PIN first', 'error');
        return;
    }
    const done = () => UI.showToast('PIN copied to clipboard', 'info');
    const failed = () => UI.showToast('Failed to copy PIN', 'error');
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(pin).then(done).catch(failed);
    } else {
        // Fallback for non-HTTPS contexts (e.g. local testing)
        const ta = document.createElement('textarea');
        ta.value = pin;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
            document.execCommand('copy');
            done();
        } catch (err) {
            failed();
        }
        document.body.removeChild(ta);
    }
}

async function changeCurrentDay() {
    const newDay = normalizeDayValue(document.getElementById('adminCurrentDaySelect').value);
    if(!confirm(`Change current day to ${newDay}? This will affect all new attendance records.`)) return;
    
    UI.showLoader('Updating day...');
    const res = await API.updateSettings({ 'Current Day': newDay });
    UI.hideLoader();
    
    if (res.success) {
        UI.showToast(`Current day changed to ${newDay}`, 'success');
    } else {
        UI.showToast(res.message, 'error');
    }
}

// --- STUDENTS DIRECTORY ---
let allStudents = [];
async function loadStudents() {
    UI.showLoader('Loading students...');
    const res = await API.getStudents();
    UI.hideLoader();
    
    if (res.success) {
        allStudents = res.data || [];
        renderStudentsTable(allStudents);
    } else {
        UI.showToast('Failed to load students', 'error');
    }
}

// Escape user-controlled values before injecting into innerHTML (prevents XSS).
function escapeHtml(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function renderStudentsTable(data) {
    const tbody = document.getElementById('studentsTableBody');
    tbody.innerHTML = '';
    
    const list = data || [];
    if (list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center">No students found</td></tr>';
        return;
    }
    
    list.forEach(s => {
        const status = s.status || s['Status'] || '-';
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${escapeHtml(s.enrollmentNumber || s['Enrollment Number'] || '-')}</td>
            <td>${escapeHtml(s.studentName || s['Student Name'] || '-')}</td>
            <td>${escapeHtml(s.course || s['Course'] || '-')}</td>
            <td>${escapeHtml(s.branch || s['Branch'] || '-')}</td>
            <td>${escapeHtml(s.semester || s['Semester'] || '-')}</td>
            <td>${escapeHtml(s.batch || s['Batch'] || '-')}</td>
            <td><span class="badge ${status === 'ACTIVE' ? 'badge-success' : ''}">${escapeHtml(status)}</span></td>
        `;
        tbody.appendChild(tr);
    });
}

function filterStudents() {
    const q = document.getElementById('studentSearch').value.toLowerCase();
    const filtered = allStudents.filter(s => {
        const enr = (s.enrollmentNumber || s['Enrollment Number'] || '').toLowerCase();
        const name = (s.studentName || s['Student Name'] || '').toLowerCase();
        return enr.includes(q) || name.includes(q);
    });
    renderStudentsTable(filtered);
}

// --- MANUAL ATTENDANCE ---
let currentManualStudent = null;

async function searchManualStudent() {
    const query = document.getElementById('manualSearch').value.trim().toUpperCase();
    if (!query) {
        UI.showToast('Enter enrollment number', 'error');
        return;
    }
    
    UI.showLoader('Searching...');
    // We use getStudents since it returns the student data
    const res = await API.getStudents();
    UI.hideLoader();
    
    if (res.success) {
        // Compare case-insensitively and ignore stray whitespace so that
        // manually-entered sheet data (lowercase, extra spaces) still matches.
        const student = (res.data || []).find(s => String(s.enrollmentNumber || '').trim().toUpperCase() === query);
        if (student) {
            currentManualStudent = student;
            document.getElementById('manualName').textContent = student.studentName;
            document.getElementById('manualDetails').textContent = 
                `${student.course} | ${student.branch || '-'} | ${student.semester} | ${student.batch}`;
            
            document.getElementById('manualTargetDay').textContent = document.getElementById('manualDaySelect').value;
            document.getElementById('manualResultContainer').style.display = 'block';
        } else {
            UI.showToast('Student not found', 'error');
            document.getElementById('manualResultContainer').style.display = 'none';
        }
    }
}

const manualDaySelectEl = document.getElementById('manualDaySelect');
if (manualDaySelectEl) {
    manualDaySelectEl.addEventListener('change', (e) => {
        const target = document.getElementById('manualTargetDay');
        if (target) target.textContent = e.target.value;
    });
}

async function updateManualAttendance(newStatus) {
    if (!currentManualStudent) return;
    const day = document.getElementById('manualDaySelect').value;
    const enrollmentNumber = currentManualStudent.enrollmentNumber;
    const actionText = newStatus === '' ? 'Clear' : `Mark ${newStatus}`;
    
    if(!confirm(`Are you sure you want to ${actionText} attendance for ${currentManualStudent.studentName} on ${day}?`)) return;
    
    UI.showLoader('Updating...');
    // "Clear" maps to resetAttendance (clears that day's cell); the rest use updateAttendance
    const res = newStatus === ''
        ? await API.resetAttendance({ enrollmentNumber, day })
        : await API.updateAttendance({ enrollmentNumber, day, status: newStatus, reason: '' });
    UI.hideLoader();
    
    if (res.success) {
        UI.showToast(`Attendance updated successfully`, 'success');
        // If on dashboard, reload stats in background
        loadDashboardStats();
    } else {
        UI.showToast(res.message, 'error');
    }
}
