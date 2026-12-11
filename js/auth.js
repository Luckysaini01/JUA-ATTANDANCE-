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

            UI.showLoader('Authenticating...');

            const res = await API.adminLogin(pin);

            UI.hideLoader();

            if (res.success) {
                sessionStorage.setItem('adminToken', res.data.token);
                // Also store a fake admin name for audit logs
                sessionStorage.setItem('adminName', 'System Admin');
                App.showView('admin');
            } else {
                UI.showError('loginError', res.message || 'Invalid Admin PIN');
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
