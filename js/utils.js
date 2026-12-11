// utils.js

// UI Utils
const UI = {
    showLoader: (text) => {
        const overlay = document.getElementById('loaderOverlay');
        const loaderText = document.getElementById('loaderText');
        if (overlay) {
            if (loaderText && text) loaderText.textContent = text;
            overlay.classList.remove('hidden');
        }
    },
    hideLoader: () => {
        const overlay = document.getElementById('loaderOverlay');
        if (overlay) overlay.classList.add('hidden');
    },
    showError: (elementId, message) => {
        const el = document.getElementById(elementId);
        if (el) {
            el.textContent = message;
            el.style.display = 'block';
        }
    },
    clearError: (elementId) => {
        const el = document.getElementById(elementId);
        if (el) {
            el.textContent = '';
            el.style.display = 'none';
        }
    },
    showToast: (message, type = 'info') => {
        const toast = document.getElementById('toast');
        if (!toast) return;
        
        toast.textContent = message;
        toast.style.background = type === 'error' ? 'var(--danger-color)' : (type === 'success' ? 'var(--success-color)' : '#333');
        toast.classList.remove('hidden');
        
        setTimeout(() => {
            toast.classList.add('hidden');
        }, 3000);
    }
};

// Data Storage Utils
const Storage = {
    setStudentData: (data) => {
        sessionStorage.setItem('ju_student_data', JSON.stringify(data));
    },
    getStudentData: () => {
        const data = sessionStorage.getItem('ju_student_data');
        if (!data) return null;
        try {
            return JSON.parse(data);
        } catch (e) {
            // Corrupted/old data should not break the page
            sessionStorage.removeItem('ju_student_data');
            return null;
        }
    },
    clearStudentData: () => {
        sessionStorage.removeItem('ju_student_data');
    }
};
