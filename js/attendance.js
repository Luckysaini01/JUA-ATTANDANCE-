// attendance.js

document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('attendanceForm');
    if (!form) return;

    // Guard when the attendance view is shown: require student data.
    document.addEventListener('viewchange', () => {
        if (App.current !== 'attendance') return;
        const studentData = Storage.getStudentData();
        if (!studentData || !studentData.enrollment) {
            App.showView('home');
            return;
        }
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const pinInput = document.getElementById('attendancePin');
        const pin = pinInput.value.trim();

        UI.clearError('pinError');

        if (pin.length !== 6 || !/^\d{6}$/.test(pin)) {
            UI.showError('pinError', 'PIN must be exactly 6 digits.');
            return;
        }

        const studentData = Storage.getStudentData();
        if (!studentData || !studentData.enrollment) {
            App.showView('home');
            return;
        }

        UI.showLoader('Verifying PIN...');

        const result = await API.markAttendance(studentData.enrollment, pin);

        UI.hideLoader();

        if (result.success) {
            // Save receipt data (merge server response so name/course/branch/
            // semester/batch are always present, even for returning students)
            sessionStorage.setItem('attendanceSuccessData', JSON.stringify({
                ...studentData,
                ...result.data,
                day: result.data.day,
                status: result.data.status,
                timestamp: result.data.timestamp
            }));
            // Clear standard flow data
            Storage.clearStudentData();
            // Show receipt
            App.showView('success');
        } else {
            UI.showError('pinError', result.message || 'Verification failed. Please try again.');
            pinInput.value = ''; // clear for retry
        }
    });
});
