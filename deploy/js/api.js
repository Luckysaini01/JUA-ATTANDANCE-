// api.js
/**
 * API layer for the JU Orientation Attendance 2026 system.
 *
 * Matches the backend contract in google-apps-script/Code.gs:
 *  - Public actions : settings, verifyStudent, courses, register, attendance, adminLogin, logout
 *  - Admin actions  : stats, students, summary, generatePin, updateSettings,
 *                     updateAttendance, resetAttendance, createCourse, updateCourse, deleteCourse
 *  - Admin actions require a session token (returned by adminLogin) which is sent
 *    automatically in the request body / query string.
 */

// Shared mock state so the admin-generated attendance PIN is the SAME pin the
// student flow validates against. Persisted in localStorage so it is shared
// across tabs / windows of the same browser (mimicking the Google Sheet
// storage that the real backend uses). This makes an admin-generated PIN
// immediately valid for students.
//
// Mirrors the real backend's session-based PIN rules:
//  - Opening the portal auto-generates a fresh 6-digit PIN (valid for that
//    one session/day only).
//  - Closing the portal (or moving to a new day) invalidates the PIN.
const MOCK_STATE = {
    get attendancePin() {
        try {
            return localStorage.getItem('mockAttendancePin') || '';
        } catch (e) {
            return '';
        }
    },
    set attendancePin(value) {
        try {
            localStorage.setItem('mockAttendancePin', String(value));
        } catch (e) {}
    },
    get attendanceStatus() {
        try {
            return localStorage.getItem('mockAttendanceStatus') || 'CLOSED';
        } catch (e) {
            return 'CLOSED';
        }
    },
    set attendanceStatus(value) {
        try {
            localStorage.setItem('mockAttendanceStatus', String(value));
        } catch (e) {}
    },
    get currentDay() {
        try {
            return localStorage.getItem('mockCurrentDay') || 'Day-01';
        } catch (e) {
            return 'Day-01';
        }
    },
    set currentDay(value) {
        try {
            localStorage.setItem('mockCurrentDay', String(value));
        } catch (e) {}
    },
    // Simulated attendance records (enrollment -> Present/Absent/Leave), the
    // same way the Summary sheet stores them in the real backend. This makes
    // the demo dashboard reflect real student actions (marking present,
    // manual updates) instead of fixed placeholder numbers.
    get attendanceRecords() {
        try {
            const raw = localStorage.getItem('mockAttendanceRecords');
            return raw ? JSON.parse(raw) : {};
        } catch (e) {
            return {};
        }
    },
    set attendanceRecords(value) {
        try {
            localStorage.setItem('mockAttendanceRecords', JSON.stringify(value || {}));
        } catch (e) {}
    }
};

function generateMockPin_() {
    return String(Math.floor(100000 + Math.random() * 900000));
}

// Mock attendance records are scoped per day (like the real Summary sheet),
// so marking present on Day-01 does not block Day-02.
function mockRecordKey_(enrollment, day) {
    return (day || MOCK_STATE.currentDay) + '::' + enrollment;
}

// The seeded demo roster, mirroring what an admin would have in the Students
// sheet. Students registered during the demo are persisted in localStorage
// (mockStudents) and merged with this seed, so the dashboard counts them too.
const MOCK_STUDENTS = [
    { enrollmentNumber: 'JU0000000000', studentName: 'Demo Student', course: 'B.Tech', branch: 'CSE', semester: '1st Semester', batch: 'A1', mobile: '', email: '', registrationDate: '2026-08-01', registrationTime: '10:30:00', status: 'ACTIVE' }
];

// Live demo roster = seeded students + any students registered in the mock.
function getMockRoster_() {
    try {
        const raw = localStorage.getItem('mockStudents');
        if (raw) {
            const list = JSON.parse(raw);
            if (Array.isArray(list) && list.length) return list;
        }
    } catch (e) {}
    return MOCK_STUDENTS;
}

function saveMockRoster_(list) {
    try { localStorage.setItem('mockStudents', JSON.stringify(list || [])); } catch (e) {}
}

function getMockStudentByEnrollment_(enrollment) {
    return getMockRoster_().find(s => s.enrollmentNumber === enrollment) || null;
}

function getMockAttendanceCounts_() {
    const roster = getMockRoster_();
    const records = MOCK_STATE.attendanceRecords;
    let present = 0, absent = 0, leave = 0;
    roster.forEach(s => {
        const status = records[mockRecordKey_(s.enrollmentNumber)];
        if (status === 'Present') present++;
        else if (status === 'Absent') absent++;
        else if (status === 'Leave') leave++;
    });
    const total = roster.length;
    const notMarked = total - present - absent - leave;
    const percentage = total > 0 ? Math.round((present / total) * 10000) / 100 : 0;
    return { total, present, absent, leave, notMarked, percentage };
}

const API = {
    _getToken: () => sessionStorage.getItem('adminToken') || '',

    // Becomes true (and stays true for this page session) once the app has
    // fallen back to the LOCAL mock instead of the real Apps Script backend.
    // The admin UI uses this to show a warning, because a PIN generated in
    // mock mode only exists in this browser and will NOT verify for students
    // hitting the real backend. Refresh the page to re-check the backend.
    mockModeActive: false,

    _makeRequest: async (method, action, payload = null, opts = {}) => {
        // --- MOCK MODE FOR LOCAL TESTING ---
        // If the URL hasn't been updated in config.js, we simulate the backend response
        if (!CONFIG || !CONFIG.APPS_SCRIPT_WEB_APP_URL ||
            /YOUR_|YOUR_REAL_URL/i.test(CONFIG.APPS_SCRIPT_WEB_APP_URL) ||
            !/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(CONFIG.APPS_SCRIPT_WEB_APP_URL)) {
            console.warn(`[MOCK MODE] Intercepted ${method} request for action: ${action}`);
            API.mockModeActive = true;
            return API._getMockResponse(action, payload);
        }
        // -----------------------------------

        // Once a request has fallen back to the local mock in this page
        // session, keep serving every later request from the mock directly
        // (fast + consistent) instead of paying a failed network round-trip
        // per action. The MOCK MODE banner tells the admin to refresh the
        // page once the real backend is fixed.
        if (API.mockModeActive) {
            return API._getMockResponse(action, payload);
        }

        try {
            let url = `${CONFIG.APPS_SCRIPT_WEB_APP_URL}?action=${encodeURIComponent(action)}`;
            const token = opts.auth ? API._getToken() : '';

            if (method === 'POST') {
                const postPayload = Object.assign({ action: action }, payload || {});
                if (opts.auth && token) postPayload.token = token;

                const response = await fetch(url, {
                    method: 'POST',
                    body: JSON.stringify(postPayload)
                });
                if (!response.ok) {
                    throw new Error('Network response was not ok');
                }
                const data = await response.json();
                return API._handleResponse(action, payload, data, opts);
            }

            // GET
            if (payload) {
                const params = new URLSearchParams(payload);
                url += `&${params.toString()}`;
            }
            if (opts.auth && token) {
                url += `&token=${encodeURIComponent(token)}`;
            }

            const response = await fetch(url, { method: 'GET' });
            if (!response.ok) {
                throw new Error('Network response was not ok');
            }
            const data = await response.json();
            return API._handleResponse(action, payload, data, opts);
        } catch (error) {
            console.error('API Error:', error);
            // The real backend is unreachable: fall back to the local mock for
            // public AND admin actions so the demo keeps working. The MOCK
            // MODE banner warns the admin that data / PINs are local-only
            // until the backend is reachable again.
            console.warn('[AUTOMATIC FALLBACK] Fetch failed. Falling back to local mock handling.');
            API.mockModeActive = true;
            return API._getMockResponse(action, payload);
        }
    },

    // IMPORTANT: When the live backend ANSWERS with a JSON error (e.g.
    // "Unknown action", "Request failed", "Spreadsheet access error"), that
    // error is surfaced to the caller instead of silently switching to the
    // local mock. A backend that replies is reachable and working — a
    // per-action failure almost always means the DEPLOYED Apps Script is an
    // older revision than google-apps-script/Code.gs (missing endpoints such
    // as spreadsheetInfo, or handlers that throw). Silently mocking those
    // responses is exactly what made the whole admin panel show MOCK MODE
    // even though most actions worked. Mock mode now only engages for the
    // placeholder URL (local testing) or a fetch/network failure — the two
    // cases where the backend is truly absent.
    _handleResponse: (action, payload, data, opts) => {
        // Session invalid/expired: drop the stored token and send the admin
        // back to the login screen. This keeps priority over the generic
        // handling below so admins always re-authenticate. Scoped to
        // authenticated requests so a student-flow response can never trigger
        // an admin-login redirect.
        if (opts && opts.auth && data && !data.success && data.message && /unauthorized|session expired/i.test(data.message)) {
            sessionStorage.removeItem('adminToken');
            sessionStorage.removeItem('adminName');
            if (typeof App !== 'undefined' && App.showView) {
                setTimeout(() => App.showView('admin-login'), 0);
            }
            return data || { success: false, message: 'Unexpected response from server' };
        }

        // Surface common backend-side errors with a console hint pointing at
        // the Apps Script deployment, but pass the response through unchanged
        // so callers can show the real message (toast) and act on it.
        if (data && !data.success && data.message && (
            data.message === 'Request failed' ||
            data.message === 'Unknown action' ||
            data.message.includes('Unknown action') ||
            data.message.includes('Spreadsheet access error') ||
            data.message.includes('Configure SPREADSHEET_ID')
        )) {
            console.warn(`[BACKEND ERROR] Apps Script replied: "${data.message}" for action "${action}". If this persists, redeploy google-apps-script/Code.gs (Deploy > Manage deployments > Edit > New version).`);
        }

        if (opts && opts.auth) {
            // Guard against a malformed/empty response so callers always
            // receive an object they can inspect.
            return data || { success: false, message: 'Unexpected response from server' };
        }
        return data;
    },

    // --- MOCK RESPONSES (match the new backend contract) ---
    _getMockResponse: async (action, payload) => {
        // Simulate network delay
        await new Promise(r => setTimeout(r, 600));

        const now = new Date().toISOString();
        const enrollment = (payload && (payload.enrollment || payload.enrollmentNumber)) ?
            String(payload.enrollment || payload.enrollmentNumber).trim().toUpperCase() : '';

        switch (action) {
            case 'verifyStudent': {
                const student = getMockStudentByEnrollment_(enrollment);
                if (student) {
                    return {
                        success: true,
                        message: 'Student verified',
                        data: { enrollmentNumber: student.enrollmentNumber, studentName: student.studentName, course: student.course, branch: student.branch, semester: student.semester, batch: student.batch, status: student.status }
                    };
                }
                return { success: false, message: 'Enrollment number not found' };
            }

            case 'register': {
                // Add the new student to the demo roster (persisted) so the
                // dashboard / students / summary reflect the registration.
                // `enrollment` is already normalized (trimmed + uppercased)
                // by _makeRequest, mirroring the real backend's normalizeEnrollment_.
                const roster = getMockRoster_().slice();
                if (!enrollment) {
                    return { success: false, message: 'Invalid enrollment number' };
                }
                if (roster.some(s => s.enrollmentNumber === enrollment)) {
                    return { success: false, message: 'Student is already registered' };
                }
                const newStudent = {
                    enrollmentNumber: enrollment,
                    studentName: payload ? payload.studentName : '',
                    course: payload ? payload.course : '',
                    branch: payload ? payload.branch : '',
                    semester: payload ? payload.semester : '',
                    batch: payload ? payload.batch : '',
                    mobile: payload ? payload.mobile : '',
                    email: payload ? payload.email : '',
                    registrationDate: now.slice(0, 10),
                    registrationTime: now.slice(11, 19),
                    status: 'ACTIVE'
                };
                roster.push(newStudent);
                saveMockRoster_(roster);
                return {
                    success: true,
                    message: 'Registration successful',
                    data: Object.assign({}, newStudent, { attendance: 'NOT MARKED' })
                };
            }

            case 'attendance':
                if (MOCK_STATE.attendanceStatus !== 'OPEN') {
                    return { success: false, message: 'Attendance is currently closed' };
                }
                if (!MOCK_STATE.attendancePin || !payload || !payload.pin || String(payload.pin) !== MOCK_STATE.attendancePin) {
                    return { success: false, message: 'Invalid attendance PIN' };
                }
                if (MOCK_STATE.attendanceRecords[mockRecordKey_(enrollment)]) {
                    return { success: false, message: 'Attendance has already been recorded for today' };
                }
                {
                    // Record the mark so the dashboard stats update automatically
                    // (mirrors the Summary sheet write in the real backend).
                    const records = MOCK_STATE.attendanceRecords;
                    records[mockRecordKey_(enrollment)] = 'Present';
                    MOCK_STATE.attendanceRecords = records;
                    const student = getMockStudentByEnrollment_(enrollment) || {};
                    return {
                        success: true,
                        message: 'Attendance marked successfully',
                        data: {
                            enrollmentNumber: enrollment,
                            studentName: student.studentName || 'Demo Student',
                            course: student.course || 'B.Tech',
                            branch: student.branch || 'CSE',
                            semester: student.semester || '1st Semester',
                            batch: student.batch || 'A1',
                            day: MOCK_STATE.currentDay,
                            status: 'Present',
                            timestamp: now
                        }
                    };
                }

            case 'courses':
                return {
                    success: true,
                    message: 'Courses loaded',
                    data: [
                        { course: 'B.Tech', branch: 'Computer Science and Engineering', semester: '1st Semester', batch: 'A1', active: 'ACTIVE' },
                        { course: 'B.Tech', branch: 'Information Technology', semester: '1st Semester', batch: 'A1', active: 'ACTIVE' },
                        { course: 'B.Tech', branch: 'Artificial Intelligence', semester: '1st Semester', batch: 'A1', active: 'ACTIVE' },
                        { course: 'B.Tech', branch: 'Electronics & Communication Engineering', semester: '1st Semester', batch: 'A1', active: 'ACTIVE' },
                        { course: 'B.Tech', branch: 'Mechanical Engineering', semester: '1st Semester', batch: 'A1', active: 'ACTIVE' },
                        { course: 'B.Tech', branch: 'Civil Engineering', semester: '1st Semester', batch: 'A1', active: 'ACTIVE' },
                        { course: 'BCA', branch: 'Bachelor of Computer Applications', semester: '1st Semester', batch: 'A1', active: 'ACTIVE' },
                        { course: 'MCA', branch: 'Master of Computer Applications', semester: '1st Semester', batch: 'A1', active: 'ACTIVE' },
                        { course: 'MBA', branch: 'Business Administration', semester: '1st Semester', batch: 'A1', active: 'ACTIVE' },
                        { course: 'B.Sc', branch: 'General', semester: '1st Semester', batch: 'A1', active: 'ACTIVE' },
                        { course: 'BA', branch: 'General', semester: '1st Semester', batch: 'A1', active: 'ACTIVE' }
                    ]
                };

            case 'settings': {
                const data = { orientationYear: '2026', currentDay: MOCK_STATE.currentDay, attendanceStatus: MOCK_STATE.attendanceStatus };
                // Expose the active PIN only while the portal is open (and only
                // in mock mode so the demo dashboard can show it).
                if (MOCK_STATE.attendanceStatus === 'OPEN') {
                    data.currentPin = MOCK_STATE.attendancePin;
                }
                return { success: true, message: 'Settings loaded', data: data };
            }

            case 'adminLogin':
                if (!payload || String(payload.pin) !== '246810') {
                    return { success: false, message: 'Invalid admin PIN' };
                }
                return { success: true, message: 'Admin login successful', data: { token: 'mock-token', expiresIn: 6 * 60 * 60 * 1000 } };

            case 'logout':
                return { success: true, message: 'Logged out successfully' };

            case 'stats': {
                const counts = getMockAttendanceCounts_();
                return {
                    success: true,
                    message: 'Stats loaded',
                    data: { totalStudents: counts.total, currentDay: MOCK_STATE.currentDay, present: counts.present, absent: counts.absent, leave: counts.leave, notMarked: counts.notMarked, attendancePercentage: counts.percentage }
                };
            }

            case 'spreadsheetInfo':
                return { success: false, message: 'Spreadsheet info is not available in Mock Mode' };

            case 'generatePin':
                MOCK_STATE.attendancePin = generateMockPin_();
                return {
                    success: true,
                    message: 'Attendance PIN generated',
                    data: { pin: MOCK_STATE.attendancePin, day: MOCK_STATE.currentDay }
                };

            case 'students':
                return {
                    success: true,
                    message: 'Students loaded',
                    data: getMockRoster_()
                };

            case 'summary':
                return {
                    success: true,
                    message: 'Summary loaded',
                    data: getMockRoster_().map(s => {
                        const status = MOCK_STATE.attendanceRecords[mockRecordKey_(s.enrollmentNumber)] || '';
                        const days = new Array(21).fill('');
                        const dayNum = parseInt(MOCK_STATE.currentDay.split('-')[1], 10);
                        if (status && dayNum >= 1 && dayNum <= 21) days[dayNum - 1] = status;
                        return {
                            enrollmentNumber: s.enrollmentNumber,
                            studentName: s.studentName,
                            course: s.course,
                            branch: s.branch,
                            semester: s.semester,
                            batch: s.batch,
                            days: days,
                            totalPresent: status === 'Present' ? 1 : 0,
                            totalAbsent: status === 'Absent' ? 1 : 0,
                            totalLeave: status === 'Leave' ? 1 : 0,
                            attendancePercentage: status === 'Present' ? 100 : 0
                        };
                    })
                };

            case 'updateAttendance': {
                const records = MOCK_STATE.attendanceRecords;
                const status = String((payload && payload.status) || '').toLowerCase();
                if (status === 'present' || status === 'absent' || status === 'leave') {
                    const day = (payload && payload.day) ? String(payload.day).trim() : MOCK_STATE.currentDay;
                    records[mockRecordKey_(enrollment, day)] = status.charAt(0).toUpperCase() + status.slice(1);
                }
                MOCK_STATE.attendanceRecords = records;
                return { success: true, message: 'Updated successfully (Mock Mode)' };
            }

            case 'resetAttendance': {
                const records = MOCK_STATE.attendanceRecords;
                if (enrollment) {
                    const day = (payload && payload.day) ? String(payload.day).trim() : MOCK_STATE.currentDay;
                    delete records[mockRecordKey_(enrollment, day)];
                }
                MOCK_STATE.attendanceRecords = records;
                return { success: true, message: 'Updated successfully (Mock Mode)' };
            }

            case 'updateSettings': {
                const settings = (payload && payload.settings) || {};
                let statusChanged = false;
                let newStatus = '';

                if (settings['Current Day']) {
                    const match = String(settings['Current Day']).trim().match(/^Day[- ]?(\d{1,2})$/i);
                    if (!match || Number(match[1]) < 1 || Number(match[1]) > 21) {
                        return { success: false, message: 'Invalid current day' };
                    }
                    MOCK_STATE.currentDay = 'Day-' + String(Number(match[1])).padStart(2, '0');
                    // A new day invalidates the old PIN.
                    MOCK_STATE.attendancePin = '';
                }

                if (settings['Attendance Status']) {
                    const status = String(settings['Attendance Status']).toUpperCase();
                    if (!['OPEN', 'CLOSED'].includes(status)) {
                        return { success: false, message: 'Attendance status must be OPEN or CLOSED' };
                    }
                    MOCK_STATE.attendanceStatus = status;
                    statusChanged = true;
                    newStatus = status;
                }

                // Session PIN rules: opening the portal (or a day change while
                // open) issues a fresh PIN; closing invalidates it.
                let generatedPin = '';
                if (MOCK_STATE.attendanceStatus === 'OPEN' && !MOCK_STATE.attendancePin) {
                    MOCK_STATE.attendancePin = generateMockPin_();
                    generatedPin = MOCK_STATE.attendancePin;
                } else if (statusChanged && newStatus === 'CLOSED') {
                    MOCK_STATE.attendancePin = '';
                }

                const data = {};
                if (generatedPin) data.pin = generatedPin;
                return { success: true, message: 'Settings updated', data: data };
            }

            case 'createCourse':
            case 'updateCourse':
            case 'deleteCourse':
                return { success: true, message: 'Updated successfully (Mock Mode)' };

            default:
                return { success: false, message: 'Unknown action' };
        }
    },
    // -----------------------

    // --- PUBLIC (no auth required) ---
    verifyStudent: (enrollment) => API._makeRequest('GET', 'verifyStudent', { enrollment }),
    registerStudent: (data) => API._makeRequest('POST', 'register', data),
    markAttendance: (enrollment, pin) => API._makeRequest('POST', 'attendance', { enrollmentNumber: enrollment, pin }),
    getCourses: () => API._makeRequest('GET', 'courses'),
    getSettings: () => API._makeRequest('GET', 'settings'),
    adminLogin: (pin) => API._makeRequest('POST', 'adminLogin', { pin }),
    logout: () => API._makeRequest('POST', 'logout', { token: API._getToken() }),

    // --- ADMIN (token attached automatically) ---
    getDashboardStats: () => API._makeRequest('GET', 'stats', null, { auth: true }),
    getStudents: () => API._makeRequest('GET', 'students', null, { auth: true }),
    getSummary: () => API._makeRequest('GET', 'summary', null, { auth: true }),
    generatePin: () => API._makeRequest('POST', 'generatePin', {}, { auth: true }),
    getSpreadsheetInfo: () => API._makeRequest('GET', 'spreadsheetInfo', null, { auth: true }),
    updateSettings: (settings) => API._makeRequest('POST', 'updateSettings', { settings }, { auth: true }),
    updateAttendance: (payload) => API._makeRequest('POST', 'updateAttendance', payload, { auth: true }),
    resetAttendance: (payload) => API._makeRequest('POST', 'resetAttendance', payload, { auth: true }),
    createCourse: (data) => API._makeRequest('POST', 'createCourse', data, { auth: true }),
    updateCourse: (data) => API._makeRequest('POST', 'updateCourse', data, { auth: true }),
    deleteCourse: (data) => API._makeRequest('POST', 'deleteCourse', data, { auth: true })
};
