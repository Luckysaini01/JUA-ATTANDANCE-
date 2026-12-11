// app.js (Enrollment view logic)

document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('enrollmentForm');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const enrollmentInput = document.getElementById('enrollmentNumber');
        const enrollment = enrollmentInput.value.trim().toUpperCase();

        UI.clearError('enrollmentError');

        if (!enrollment || enrollment.length < 2) {
            UI.showError('enrollmentError', 'Please enter a valid enrollment number');
            return;
        }

        UI.showLoader('Checking enrollment...');

        const result = await API.verifyStudent(enrollment);

        UI.hideLoader();

        if (result.success) {
            // Student exists in the sheet (registered or pre-loaded by admin)
            const d = result.data || {};
            Storage.setStudentData({
                enrollment: enrollment,
                name: d.studentName || d.name || '',
                course: d.course || ''
            });

            // Old backend flags with isRegistered; new backend returns the student record.
            // Either way, an existing student goes straight to attendance PIN verification.
            const isRegistered = result.isRegistered === true || !!d.enrollmentNumber || !!d.studentName || !!d.status;
            if (isRegistered) {
                App.showView('attendance');
            } else {
                // New student -> go to registration form
                App.showView('register');
            }
        } else if (result.message && /not found|available for registration/i.test(result.message)) {
            // Unknown enrollment -> open registration flow
            Storage.setStudentData({ enrollment: enrollment, name: '', course: '' });
            App.showView('register');
        } else {
            UI.showError('enrollmentError', result.message || 'Unable to process enrollment. Please try again.');
        }
    });
});
