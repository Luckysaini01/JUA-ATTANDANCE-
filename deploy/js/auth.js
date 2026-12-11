// auth.js

document.addEventListener('DOMContentLoaded', () => {
    // Handle admin login
    const loginForm = document.getElementById('adminLoginForm');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const pin = document.getElementById('adminPin').value.trim();
            UI.clearError('loginError');

            if (!pin) {
                UI.showError('loginError', 'Please enter PIN');
                return;
            }

            const isMockUrl = !CONFIG || !CONFIG.APPS_SCRIPT_WEB_APP_URL ||
                /YOUR_|YOUR_REAL_URL/i.test(CONFIG.APPS_SCRIPT_WEB_APP_URL) ||
                !/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(CONFIG.APPS_SCRIPT_WEB_APP_URL);
            if (isMockUrl) {
                if (!/^\d{6}$/.test(pin)) {
                    UI.showError('loginError', 'Demo Admin PIN must be exactly 6 digits');
                    return;
                }
            } else if (!/^\d{8}$/.test(pin)) {
                UI.showError('loginError', 'Live Admin PIN must be exactly 8 digits');
                return;
            }

            UI.showLoader('Authenticating...');

            const res = await API.adminLogin(pin);

            UI.hideLoader();

            if (res.success) {
                sessionStorage.setItem('adminToken', res.data.token);
                // Also store a fake admin name for audit logs
                sessionStorage.setItem('adminName', 'System Admin');
                App.showView('admin');
            } else {
                let message = res.message || 'Invalid Admin PIN';
                if (/SPREADSHEET_ID/i.test(message)) {
                    message = 'Backend setup incomplete: add SPREADSHEET_ID and ADMIN_PIN in Apps Script Script Properties';
                }
                UI.showError('loginError', message);
            }
        });
    }

    // Handle logout globally
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            // Invalidate the server-side admin session (if any)
            try { await API.logout(); } catch (err) {}
            sessionStorage.removeItem('adminToken');
            sessionStorage.removeItem('adminName');
            App.showView('admin-login');
        });
    }
});

function getAdminName() {
    return sessionStorage.getItem('adminName') || 'Admin';
}
