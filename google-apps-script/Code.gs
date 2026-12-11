/*******************************************************
 * JU ORIENTATION ATTENDANCE 2026
 * Google Apps Script Backend
 *
 * Frontend: HTML + CSS + JavaScript
 * Backend : Google Apps Script
 * Database: Google Sheets
 *******************************************************/


/* =====================================================
   CONFIGURATION
   ===================================================== */

// Set SPREADSHEET_ID and ADMIN_PIN in Apps Script Script Properties.

// Orientation configuration
const ORIENTATION_DAYS = 21;

// Attendance PIN length
const PIN_LENGTH = 6;

// Admin session duration
const SESSION_DURATION_MS = 6 * 60 * 60 * 1000; // 6 hours

// Maximum PIN failures
const MAX_PIN_ATTEMPTS = 5;

// Temporary PIN lock duration
const PIN_LOCK_MS = 10 * 60 * 1000; // 10 minutes


/* =====================================================
   SHEET NAMES
   ===================================================== */

const SHEETS = {
  STUDENTS: 'Students',
  SETTINGS: 'Settings',
  SUMMARY: 'Summary',
  COURSES: 'Courses',
  AUDIT: 'AuditLog'
};


/* =====================================================
   EXPECTED HEADERS
   ===================================================== */

const STUDENT_HEADERS = [
  'Enrollment Number',
  'Student Name',
  'Course',
  'Branch',
  'Semester',
  'Batch',
  'Mobile',
  'Email',
  'Registration Date',
  'Registration Time',
  'Status',
  'Created At',
  'Updated At'
];

const SETTINGS_HEADERS = [
  'Setting Name',
  'Value'
];

const SUMMARY_HEADERS = [
  'Enrollment Number',
  'Student Name',
  'Course',
  'Branch',
  'Semester',
  'Batch',
  'Day-01',
  'Day-02',
  'Day-03',
  'Day-04',
  'Day-05',
  'Day-06',
  'Day-07',
  'Day-08',
  'Day-09',
  'Day-10',
  'Day-11',
  'Day-12',
  'Day-13',
  'Day-14',
  'Day-15',
  'Day-16',
  'Day-17',
  'Day-18',
  'Day-19',
  'Day-20',
  'Day-21',
  'Total Present',
  'Total Absent',
  'Total Leave',
  'Attendance Percentage'
];

const COURSE_HEADERS = [
  'Course',
  'Branch / Specialization',
  'Semester',
  'Batch',
  'Active'
];

const AUDIT_HEADERS = [
  'Timestamp',
  'Admin',
  'Action',
  'Enrollment',
  'Old Status',
  'New Status',
  'Reason'
];


/* =====================================================
   PUBLIC GET API
   ===================================================== */

function doGet(e) {

  try {

    const action = getParam_(e, 'action');

    if (!action) {
      return jsonResponse_({
        success: true,
        message: 'JU Orientation Attendance API is running',
        data: {
          status: 'online',
          year: getSetting_('Orientation Year') || '2026'
        }
      });
    }

    switch (action) {

      case 'settings':
        return handlePublicSettings_();

      case 'verifyStudent':
        return handleVerifyStudent_(e);

      case 'courses':
        return handleGetCourses_();

      case 'students':
        requireAdmin_(e);
        return handleGetStudents_(e);

      case 'summary':
        requireAdmin_(e);
        return handleGetSummary_(e);

      case 'stats':
        requireAdmin_(e);
        return handleGetStats_(e);

      case 'spreadsheetInfo':
        requireAdmin_(e);
        return handleGetSpreadsheetInfo_();

      default:
        return jsonError_('Unknown action');

    }

  } catch (err) {

    console.error(err);

    // Surface auth errors verbatim so the frontend can react (e.g. redirect
    // the admin to login when the session has expired) instead of receiving
    // a generic 'Request failed'.
    if (
      err &&
      (err.message === 'Unauthorized' ||
       err.message === 'Session expired')
    ) {
      return jsonError_(err.message);
    }

    return jsonError_(
      'Request failed: ' +
      (
        err && err.message
          ? err.message
          : 'Unknown server error'
      )
    );

  }

}


/* =====================================================
   PUBLIC POST API
   ===================================================== */

function doPost(e) {

  try {

    const body = parseBody_(e);
    const action = body.action || getParam_(e, 'action');

    if (!action) {
      return jsonError_('Action is required');
    }

    switch (action) {

      case 'register':
        return handleRegister_(body);

      case 'attendance':
        return handleAttendance_(body);

      case 'adminLogin':
        return handleAdminLogin_(body);

      case 'logout':
        return handleLogout_(body);

      case 'generatePin':
        requireAdmin_(body);
        return handleGenerateAttendancePin_(body);

      case 'updateAttendance':
        requireAdmin_(body);
        return handleUpdateAttendance_(body);

      case 'updateSettings':
        requireAdmin_(body);
        return handleUpdateSettings_(body);

      case 'createCourse':
        requireAdmin_(body);
        return handleCreateCourse_(body);

      case 'updateCourse':
        requireAdmin_(body);
        return handleUpdateCourse_(body);

      case 'deleteCourse':
        requireAdmin_(body);
        return handleDeleteCourse_(body);

      case 'resetAttendance':
        requireAdmin_(body);
        return handleResetAttendance_(body);

      default:
        return jsonError_('Unknown action');

    }

  } catch (err) {

    console.error(err);

    // Same as doGet: keep auth errors identifiable so the frontend can send
    // the admin back to the login screen instead of silently mocking a success.
    if (
      err &&
      (err.message === 'Unauthorized' ||
       err.message === 'Session expired')
    ) {
      return jsonError_(err.message);
    }

    return jsonError_(
      'Request failed: ' +
      (
        err && err.message
          ? err.message
          : 'Unknown server error'
      )
    );

  }

}


/* =====================================================
   DATABASE SETUP
   ===================================================== */

function setupDatabase() {

  const ss = getSpreadsheet_();

  createSheetIfMissing_(ss, SHEETS.STUDENTS, STUDENT_HEADERS);
  createSheetIfMissing_(ss, SHEETS.SETTINGS, SETTINGS_HEADERS);
  createSheetIfMissing_(ss, SHEETS.SUMMARY, SUMMARY_HEADERS);
  createSheetIfMissing_(ss, SHEETS.COURSES, COURSE_HEADERS);
  createSheetIfMissing_(ss, SHEETS.AUDIT, AUDIT_HEADERS);

  initializeSettings_();

  seedCoursesIfEmpty_();

  formatSheet_(ss.getSheetByName(SHEETS.STUDENTS));
  formatSheet_(ss.getSheetByName(SHEETS.SETTINGS));
  formatSheet_(ss.getSheetByName(SHEETS.SUMMARY));
  formatSheet_(ss.getSheetByName(SHEETS.COURSES));
  formatSheet_(ss.getSheetByName(SHEETS.AUDIT));

  return 'Database setup completed successfully';

}

// Seeds the Courses sheet with the standard course/branch list
// (only when the sheet has no data rows yet).
function seedCoursesIfEmpty_() {

  const sheet = getSpreadsheet_().getSheetByName(SHEETS.COURSES);

  if (!sheet || sheet.getLastRow() > 1) {
    return;
  }

  const seed = [
    ['B.Tech', 'Computer Science and Engineering', '1st Semester', 'A1', 'ACTIVE'],
    ['B.Tech', 'Information Technology', '1st Semester', 'A1', 'ACTIVE'],
    ['B.Tech', 'Artificial Intelligence', '1st Semester', 'A1', 'ACTIVE'],
    ['B.Tech', 'Electronics & Communication Engineering', '1st Semester', 'A1', 'ACTIVE'],
    ['B.Tech', 'Mechanical Engineering', '1st Semester', 'A1', 'ACTIVE'],
    ['B.Tech', 'Civil Engineering', '1st Semester', 'A1', 'ACTIVE'],
    ['BCA', 'Bachelor of Computer Applications', '1st Semester', 'A1', 'ACTIVE'],
    ['MCA', 'Master of Computer Applications', '1st Semester', 'A1', 'ACTIVE'],
    ['MBA', 'Business Administration', '1st Semester', 'A1', 'ACTIVE'],
    ['B.Sc', 'General', '1st Semester', 'A1', 'ACTIVE'],
    ['BA', 'General', '1st Semester', 'A1', 'ACTIVE']
  ];

  seed.forEach(function(row) {
    sheet.appendRow(row);
  });

}


/* =====================================================
   PUBLIC SETTINGS
   ===================================================== */

function handlePublicSettings_() {

  const data = {
    orientationYear: getSetting_('Orientation Year'),
    currentDay: getSetting_('Current Day'),
    attendanceStatus: getSetting_('Attendance Status')
  };

  // IMPORTANT:
  // Attendance PIN is intentionally NOT returned.

  return jsonResponse_({
    success: true,
    message: 'Settings loaded',
    data: data
  });

}


/* =====================================================
   VERIFY STUDENT
   ===================================================== */

function handleVerifyStudent_(e) {

  const enrollment =
    normalizeEnrollment_(
      getParam_(e, 'enrollment')
      || getParam_(e, 'enrollmentNumber')
    );

  if (!isValidEnrollment_(enrollment)) {
    return jsonError_('Invalid enrollment number');
  }

  const student = findStudentByEnrollment_(enrollment);

  if (!student) {
    return jsonResponse_({
      success: false,
      message: 'Enrollment number not found'
    });
  }

  return jsonResponse_({
    success: true,
    message: 'Student verified',
    data: {
      enrollmentNumber: student.enrollmentNumber,
      studentName: student.studentName,
      course: student.course,
      branch: student.branch,
      semester: student.semester,
      batch: student.batch,
      status: student.status
    }
  });

}


/* =====================================================
   REGISTER STUDENT
   ===================================================== */

function handleRegister_(body) {

  const lock = LockService.getScriptLock();

  lock.waitLock(10000);

  try {

    const enrollment =
      normalizeEnrollment_(body.enrollmentNumber);

    const name = cleanText_(body.studentName, 100);
    const course = cleanText_(body.course, 100);
    const branch = cleanText_(body.branch, 150);
    const semester = cleanText_(body.semester, 50);
    const batch = cleanText_(body.batch, 50);
    const mobile = cleanText_(body.mobile, 20);
    const email = cleanText_(body.email, 150);

    if (!isValidEnrollment_(enrollment)) {
      return jsonError_('Invalid enrollment number');
    }

    if (!name) {
      return jsonError_('Student name is required');
    }

    if (!course) {
      return jsonError_('Course is required');
    }

    if (!branch) {
      return jsonError_('Branch is required');
    }

    if (!semester) {
      return jsonError_('Semester is required');
    }

    if (!batch) {
      return jsonError_('Batch is required');
    }

    if (!isValidMobile_(mobile)) {
      return jsonError_('Invalid mobile number');
    }

    if (!isValidEmail_(email)) {
      return jsonError_('Invalid email address');
    }

    const existing = findStudentByEnrollment_(enrollment);

    if (existing) {

      return jsonResponse_({
        success: false,
        message: 'Student is already registered'
      });

    }

    if (findStudentByMobile_(mobile)) {
      return jsonError_('Mobile number is already registered');
    }

    if (findStudentByEmail_(email)) {
      return jsonError_('Email address is already registered');
    }

    const sheet =
      getSpreadsheet_().getSheetByName(SHEETS.STUDENTS);

    const now = new Date();

    const date =
      Utilities.formatDate(
        now,
        Session.getScriptTimeZone(),
        'yyyy-MM-dd'
      );

    const time =
      Utilities.formatDate(
        now,
        Session.getScriptTimeZone(),
        'HH:mm:ss'
      );

    sheet.appendRow([
      enrollment,
      name,
      course,
      branch,
      semester,
      batch,
      mobile,
      email,
      date,
      time,
      'ACTIVE',
      now,
      now
    ]);

    syncStudentToSummary_(enrollment);

    return jsonResponse_({
      success: true,
      message: 'Registration successful',
      data: {
        enrollmentNumber: enrollment,
        studentName: name,
        course: course,
        branch: branch,
        semester: semester,
        batch: batch,
        status: 'ACTIVE',
        attendance: 'NOT MARKED'
      }
    });

  } finally {

    lock.releaseLock();

  }

}


/* =====================================================
   ATTENDANCE
   ===================================================== */

function handleAttendance_(body) {

  const lock = LockService.getScriptLock();

  lock.waitLock(10000);

  try {

    const enrollment =
      normalizeEnrollment_(body.enrollmentNumber);

    const pin = String(body.pin || '').trim();

    if (!isValidEnrollment_(enrollment)) {
      return jsonError_('Invalid enrollment number');
    }

    if (!/^\d{6}$/.test(pin)) {
      return jsonError_('Attendance PIN must be 6 digits');
    }

    const student =
      findStudentByEnrollment_(enrollment);

    if (!student) {
      return jsonError_('Student not found');
    }

    if (String(student.status).toUpperCase() !== 'ACTIVE') {
      return jsonError_('Student account is not active');
    }

    const attendanceStatus =
      String(getSetting_('Attendance Status') || '')
        .toUpperCase();

    if (attendanceStatus !== 'OPEN') {
      return jsonError_('Attendance is currently closed');
    }

    const currentDay =
      getSetting_('Current Day');

    if (!/^Day-\d{2}$/i.test(currentDay)) {
      return jsonError_('Invalid current attendance day');
    }

    const existing =
      getAttendanceStatus_(
        enrollment,
        currentDay
      );

    if (existing) {

      return jsonResponse_({
        success: false,
        message: 'Attendance has already been recorded for today',
        data: {
          status: existing
        }
      });

    }

    if (isPinBlocked_(enrollment)) {
      return jsonError_(
        'Too many incorrect PIN attempts. Try again later.'
      );
    }

    const storedPin =
      getSetting_('Current Attendance PIN');

    if (!storedPin || pin !== String(storedPin)) {

      registerPinFailure_(enrollment);

      return jsonError_(
        'Invalid attendance PIN'
      );

    }

    clearPinFailures_(enrollment);

    setAttendanceStatus_(
      enrollment,
      currentDay,
      'Present'
    );

    return jsonResponse_({
      success: true,
      message: 'Attendance marked successfully',
      data: {
        enrollmentNumber: student.enrollmentNumber,
        studentName: student.studentName,
        course: student.course,
        branch: student.branch,
        semester: student.semester,
        batch: student.batch,
        day: currentDay,
        status: 'Present',
        timestamp: new Date().toISOString()
      }
    });

  } finally {

    lock.releaseLock();

  }

}


/* =====================================================
   ADMIN LOGIN
   ===================================================== */

function handleAdminLogin_(body) {

  const pin =
    String(body.pin || '').trim();

  if (!pin) {
    return jsonError_('Admin PIN is required');
  }

  if (isAdminPinBlocked_()) {
    return jsonError_(
      'Too many incorrect admin PIN attempts. Try again later.'
    );
  }

  if (pin !== getAdminPin_()) {
    registerAdminPinFailure_();
    return jsonError_('Invalid admin PIN');
  }

  // A successful login resets the failure counter.
  clearAdminPinFailures_();

  const token =
    createAdminSession_();

  return jsonResponse_({
    success: true,
    message: 'Admin login successful',
    data: {
      token: token,
      expiresIn: SESSION_DURATION_MS
    }
  });

}


/* =====================================================
   ADMIN LOGOUT
   ===================================================== */

function handleLogout_(body) {

  const token =
    String(body.token || '').trim();

  if (token) {
    deleteAdminSession_(token);
  }

  return jsonResponse_({
    success: true,
    message: 'Logged out successfully'
  });

}


/* =====================================================
   GENERATE ATTENDANCE PIN
   ===================================================== */

function handleGenerateAttendancePin_(body) {

  const token =
    String(body.token || '').trim();

  const currentDay =
    getSetting_('Current Day');

  if (!currentDay) {
    return jsonError_('Current day is not configured');
  }

  const newPin =
    generateSecurePin_();

  setSetting_(
    'Current Attendance PIN',
    newPin
  );

  setSetting_(
    'Last PIN Generated At',
    new Date().toISOString()
  );

  setSetting_(
    'PIN Day',
    currentDay
  );

  audit_(
    'ADMIN',
    'GENERATE_ATTENDANCE_PIN',
    '',
    '',
    '',
    'Attendance PIN generated for ' + currentDay
  );

  return jsonResponse_({
    success: true,
    message: 'Attendance PIN generated',
    data: {
      pin: newPin,
      day: currentDay
    }
  });

}


/* =====================================================
   ADMIN UPDATE ATTENDANCE
   ===================================================== */

function handleUpdateAttendance_(body) {

  const enrollment =
    normalizeEnrollment_(body.enrollmentNumber);

  const day =
    normalizeDay_(body.day);

  const newStatus =
    normalizeAttendanceStatus_(body.status);

  const reason =
    cleanText_(body.reason, 300);

  if (!isValidEnrollment_(enrollment)) {
    return jsonError_('Invalid enrollment number');
  }

  if (!day) {
    return jsonError_('Invalid attendance day');
  }

  if (!newStatus) {
    return jsonError_(
      'Status must be Present, Absent or Leave'
    );
  }

  const student =
    findStudentByEnrollment_(enrollment);

  if (!student) {
    return jsonError_('Student not found');
  }

  const oldStatus =
    getAttendanceStatus_(
      enrollment,
      day
    ) || '';

  setAttendanceStatus_(
    enrollment,
    day,
    newStatus
  );

  audit_(
    'ADMIN',
    'UPDATE_ATTENDANCE',
    enrollment,
    oldStatus,
    newStatus,
    reason || 'Admin attendance update'
  );

  return jsonResponse_({
    success: true,
    message: 'Attendance updated',
    data: {
      enrollmentNumber: enrollment,
      day: day,
      oldStatus: oldStatus,
      newStatus: newStatus
    }
  });

}


/* =====================================================
   UPDATE SETTINGS
   ===================================================== */

function handleUpdateSettings_(body) {

  const allowed = [
    'Orientation Year',
    'Current Day',
    'Attendance Status'
  ];

  const updates =
    body.settings || {};

  let statusChanged = false;
  let newStatus = '';

  Object.keys(updates).forEach(function(key) {

    if (!allowed.includes(key)) {
      return;
    }

    let value =
      String(updates[key] || '').trim();

    if (key === 'Current Day') {

      value =
        normalizeDay_(value);

      if (!value) {
        throw new Error(
          'Invalid current day'
        );
      }

      // New day invalidates old attendance PIN.
      setSetting_(
        'Current Attendance PIN',
        ''
      );

      setSetting_(
        'PIN Day',
        ''
      );
    }

    if (key === 'Attendance Status') {

      value =
        value.toUpperCase();

      if (!['OPEN', 'CLOSED'].includes(value)) {
        throw new Error(
          'Attendance status must be OPEN or CLOSED'
        );
      }

      statusChanged = true;
      newStatus = value;
    }

    setSetting_(key, value);

  });

  // Session-based attendance PIN rules:
  //  - Opening the portal (or moving to a new day while it is open) issues a
  //    FRESH PIN. That single PIN is shared with all students and is valid
  //    only for this one session/day.
  //  - Closing the portal immediately invalidates the current PIN, so an old
  //    PIN can never be used once the session is over.
  const currentDay =
    getSetting_('Current Day');

  const attendanceStatus =
    String(
      getSetting_('Attendance Status') || ''
    ).toUpperCase();

  let generatedPin = '';

  if (attendanceStatus === 'OPEN') {

    const storedPin =
      getSetting_('Current Attendance PIN');

    const pinDay =
      getSetting_('PIN Day');

    if (
      !storedPin ||
      pinDay !== currentDay
    ) {

      generatedPin =
        generateSecurePin_();

      setSetting_(
        'Current Attendance PIN',
        generatedPin
      );

      setSetting_(
        'PIN Day',
        currentDay
      );

      setSetting_(
        'Last PIN Generated At',
        new Date().toISOString()
      );

      audit_(
        'ADMIN',
        'GENERATE_ATTENDANCE_PIN',
        '',
        '',
        '',
        'Attendance PIN generated for ' + currentDay
      );

    }

  } else if (
    statusChanged &&
    newStatus === 'CLOSED'
  ) {

    // Only clear when the status is explicitly being closed (not on
    // unrelated setting updates), but clearing is harmless either way.
    setSetting_(
      'Current Attendance PIN',
      ''
    );

    setSetting_(
      'PIN Day',
      ''
    );

  }

  setSetting_(
    'Last Updated',
    new Date().toISOString()
  );

  audit_(
    'ADMIN',
    'UPDATE_SETTINGS',
    '',
    '',
    '',
    'Settings updated'
  );

  const data = {};

  // Return the active session PIN (admin-only endpoint) so the dashboard can
  // show it immediately — whether it was freshly generated just now or is
  // already active for the current day/session.
  if (attendanceStatus === 'OPEN') {
    const activePin =
      getSetting_('Current Attendance PIN');

    if (activePin) {
      data.pin = activePin;
    }
  }

  return jsonResponse_({
    success: true,
    message: 'Settings updated',
    data: data
  });

}


/* =====================================================
   COURSES
   ===================================================== */

function handleGetCourses_() {

  const sheet =
    getSpreadsheet_()
      .getSheetByName(SHEETS.COURSES);

  const values =
    sheet.getDataRange().getValues();

  const courses = [];

  for (let i = 1; i < values.length; i++) {

    if (!values[i][0]) {
      continue;
    }

    if (
      String(values[i][4])
        .toUpperCase() !== 'ACTIVE'
    ) {
      continue;
    }

    courses.push({
      course: String(values[i][0]),
      branch: String(values[i][1]),
      semester: String(values[i][2]),
      batch: String(values[i][3]),
      active: String(values[i][4])
    });

  }

  return jsonResponse_({
    success: true,
    message: 'Courses loaded',
    data: courses
  });

}


function handleCreateCourse_(body) {

  const course =
    cleanText_(body.course, 100);

  const branch =
    cleanText_(body.branch, 150);

  const semester =
    cleanText_(body.semester, 50);

  const batch =
    cleanText_(body.batch, 50);

  if (!course || !branch || !semester || !batch) {
    return jsonError_(
      'Course, branch, semester and batch are required'
    );
  }

  const sheet =
    getSpreadsheet_()
      .getSheetByName(SHEETS.COURSES);

  sheet.appendRow([
    course,
    branch,
    semester,
    batch,
    'ACTIVE'
  ]);

  audit_(
    'ADMIN',
    'CREATE_COURSE',
    '',
    '',
    '',
    course + ' / ' + branch
  );

  return jsonResponse_({
    success: true,
    message: 'Course created'
  });

}


function handleUpdateCourse_(body) {

  const row =
    Number(body.row);

  if (!row || row < 2) {
    return jsonError_('Invalid course row');
  }

  const sheet =
    getSpreadsheet_()
      .getSheetByName(SHEETS.COURSES);

  if (row > sheet.getLastRow()) {
    return jsonError_('Course row not found');
  }

  const course =
    cleanText_(body.course, 100);

  const branch =
    cleanText_(body.branch, 150);

  const semester =
    cleanText_(body.semester, 50);

  const batch =
    cleanText_(body.batch, 50);

  const active =
    String(body.active || 'ACTIVE')
      .toUpperCase() === 'ACTIVE'
      ? 'ACTIVE'
      : 'INACTIVE';

  sheet.getRange(row, 1, 1, 5)
    .setValues([[
      course,
      branch,
      semester,
      batch,
      active
    ]]);

  return jsonResponse_({
    success: true,
    message: 'Course updated'
  });

}


function handleDeleteCourse_(body) {

  const row =
    Number(body.row);

  if (!row || row < 2) {
    return jsonError_('Invalid course row');
  }

  const sheet =
    getSpreadsheet_()
      .getSheetByName(SHEETS.COURSES);

  if (row > sheet.getLastRow()) {
    return jsonError_('Course not found');
  }

  // Soft delete.
  sheet.getRange(row, 5)
    .setValue('INACTIVE');

  return jsonResponse_({
    success: true,
    message: 'Course deactivated'
  });

}


/* =====================================================
   ADMIN STUDENTS
   ===================================================== */

function handleGetStudents_(e) {

  const sheet =
    getSpreadsheet_()
      .getSheetByName(SHEETS.STUDENTS);

  const values =
    sheet.getDataRange().getValues();

  const students = [];

  for (let i = 1; i < values.length; i++) {

    if (!values[i][0]) {
      continue;
    }

    students.push({
      enrollmentNumber: normalizeEnrollment_(values[i][0]),
      studentName: String(values[i][1]),
      course: String(values[i][2]),
      branch: String(values[i][3]),
      semester: String(values[i][4]),
      batch: String(values[i][5]),
      mobile: String(values[i][6]),
      email: String(values[i][7]),
      registrationDate: String(values[i][8]),
      registrationTime: String(values[i][9]),
      status: String(values[i][10])
    });

  }

  return jsonResponse_({
    success: true,
    message: 'Students loaded',
    data: students
  });

}


/* =====================================================
   SUMMARY
   ===================================================== */

function handleGetSummary_(e) {

  syncAllStudentsToSummary_();

  const sheet =
    getSpreadsheet_()
      .getSheetByName(SHEETS.SUMMARY);

  const values =
    sheet.getDataRange().getValues();

  const summary = [];

  for (let i = 1; i < values.length; i++) {

    if (!values[i][0]) {
      continue;
    }

    const row = values[i];

    summary.push({
      enrollmentNumber: String(row[0]),
      studentName: String(row[1]),
      course: String(row[2]),
      branch: String(row[3]),
      semester: String(row[4]),
      batch: String(row[5]),
      days: row.slice(6, 27),
      totalPresent: Number(row[27]) || 0,
      totalAbsent: Number(row[28]) || 0,
      totalLeave: Number(row[29]) || 0,
      attendancePercentage: Number(row[30]) || 0
    });

  }

  return jsonResponse_({
    success: true,
    message: 'Summary loaded',
    data: summary
  });

}


/* =====================================================
   DASHBOARD STATS
   ===================================================== */

function handleGetStats_(e) {

  const students =
    getAllStudents_();

  const currentDay =
    getSetting_('Current Day');

  let present = 0;
  let absent = 0;
  let leave = 0;
  let notMarked = 0;

  students.forEach(function(student) {

    const status =
      getAttendanceStatus_(
        student.enrollmentNumber,
        currentDay
      );

    if (status === 'Present') {
      present++;
    } else if (status === 'Absent') {
      absent++;
    } else if (status === 'Leave') {
      leave++;
    } else {
      notMarked++;
    }

  });

  const total =
    students.length;

  const percentage =
    total > 0
      ? Math.round((present / total) * 10000) / 100
      : 0;

  return jsonResponse_({
    success: true,
    message: 'Stats loaded',
    data: {
      totalStudents: total,
      currentDay: currentDay,
      present: present,
      absent: absent,
      leave: leave,
      notMarked: notMarked,
      attendancePercentage: percentage
    }
  });

}


/* =====================================================
   SPREADSHEET INFO
   ===================================================== */

// Admin-only endpoint so the admin dashboard can link to the real backing
// spreadsheet instead of a generic placeholder URL.
function handleGetSpreadsheetInfo_() {

  const spreadsheetId = getSpreadsheetId_();

  if (!spreadsheetId) {
    return jsonError_(
      'Spreadsheet is not configured'
    );
  }

  return jsonResponse_({
    success: true,
    message: 'Spreadsheet info loaded',
    data: {
      spreadsheetId: spreadsheetId,
      url:
        'https://docs.google.com/spreadsheets/d/' +
        spreadsheetId +
        '/edit'
    }
  });

}


/* =====================================================
   RESET ATTENDANCE
   ===================================================== */

function handleResetAttendance_(body) {

  const rawDay =
    String(body.day || '').trim();

  const day =
    rawDay
      ? normalizeDay_(rawDay)
      : '';

  // A day that was supplied but failed to normalize must return an error.
  // Without this guard it would silently be treated as "reset everything",
  // which could wipe attendance for every student.
  if (rawDay && !day) {
    return jsonError_('Invalid attendance day');
  }

  const enrollment =
    body.enrollmentNumber
      ? normalizeEnrollment_(body.enrollmentNumber)
      : '';

  const sheet =
    getSpreadsheet_()
      .getSheetByName(SHEETS.SUMMARY);

  const lastRow =
    sheet.getLastRow();

  if (lastRow < 2) {
    return jsonError_('No summary data available');
  }

  const values =
    sheet.getDataRange().getValues();

  const dayStartColumn =
    7;

  const dayEndColumn =
    27;

  for (let i = 1; i < values.length; i++) {

    const rowEnrollment =
      String(values[i][0])
        .trim()
        .toUpperCase();

    if (
      enrollment &&
      rowEnrollment !== enrollment
    ) {
      continue;
    }

    if (day) {

      const dayNumber =
        parseInt(
          day.split('-')[1],
          10
        );

      const col =
        dayStartColumn + dayNumber - 1;

      sheet
        .getRange(i + 1, col)
        .clearContent();

    } else {

      sheet
        .getRange(
          i + 1,
          dayStartColumn,
          1,
          dayEndColumn - dayStartColumn + 1
        )
        .clearContent();

    }

    updateSummaryTotalsForRow_(
      sheet,
      i + 1
    );

  }

  audit_(
    'ADMIN',
    'RESET_ATTENDANCE',
    enrollment,
    '',
    '',
    day
      ? 'Reset ' + day
      : 'Reset attendance'
  );

  return jsonResponse_({
    success: true,
    message: 'Attendance reset'
  });

}


/* =====================================================
   AUTHENTICATION
   ===================================================== */

function requireAdmin_(request) {

  const token =
    String(
      request.token ||
      getParam_(request, 'token') ||
      ''
    ).trim();

  if (!token) {
    throw new Error('Unauthorized');
  }

  const session =
    getAdminSession_(token);

  if (!session) {
    throw new Error('Unauthorized');
  }

  if (
    Date.now() >
    Number(session.expiresAt)
  ) {

    deleteAdminSession_(token);

    throw new Error('Session expired');

  }

  return session;

}


function createAdminSession_() {

  const token =
    Utilities.getUuid() +
    '-' +
    Utilities.getUuid();

  const expiresAt =
    Date.now() +
    SESSION_DURATION_MS;

  const data = {
    createdAt: Date.now(),
    expiresAt: expiresAt
  };

  PropertiesService
    .getScriptProperties()
    .setProperty(
      'ADMIN_SESSION_' + token,
      JSON.stringify(data)
    );

  return token;

}


function getAdminSession_(token) {

  const raw =
    PropertiesService
      .getScriptProperties()
      .getProperty(
        'ADMIN_SESSION_' + token
      );

  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }

}


function deleteAdminSession_(token) {

  PropertiesService
    .getScriptProperties()
    .deleteProperty(
      'ADMIN_SESSION_' + token
    );

}


/* =====================================================
   SECURE ATTENDANCE PIN
   ===================================================== */

function generateSecurePin_() {

  // Keep this dependency-free for Google Apps Script Web App runtime.
  // Some deployments fail on Utilities.computeDigest string overloads, which
  // breaks PIN generation with a generic "Request failed" response.
  return String(
    Math.floor(
      Math.random() * Math.pow(10, PIN_LENGTH)
    )
  ).padStart(PIN_LENGTH, '0');

}


/* =====================================================
   PIN BRUTE FORCE PROTECTION
   ===================================================== */

function pinFailureKey_(enrollment) {
  return 'PIN_FAIL_' + enrollment;
}


function registerPinFailure_(enrollment) {

  const cache =
    CacheService.getScriptCache();

  const key =
    pinFailureKey_(enrollment);

  let count =
    Number(cache.get(key) || 0);

  count++;

  cache.put(
    key,
    String(count),
    Math.ceil(PIN_LOCK_MS / 1000)
  );

}


function isPinBlocked_(enrollment) {

  const cache =
    CacheService.getScriptCache();

  const key =
    pinFailureKey_(enrollment);

  const count =
    Number(cache.get(key) || 0);

  return count >= MAX_PIN_ATTEMPTS;

}


function clearPinFailures_(enrollment) {

  CacheService
    .getScriptCache()
    .remove(
      pinFailureKey_(enrollment)
    );

}


/* =====================================================
   ADMIN LOGIN BRUTE FORCE PROTECTION
   ===================================================== */

// The attendance PIN lockout is keyed per enrollment number; the admin login
// has no unique identifier for anonymous callers (Apps Script web apps do not
// expose the client IP), so failures are tracked with a single global counter.
// Trade-off: after MAX_PIN_ATTEMPTS wrong attempts from anyone, admin login is
// locked for everyone until the counter expires. This prevents password
// guessing while keeping the implementation simple.

function adminPinFailureKey_() {
  return 'ADMIN_PIN_FAIL';
}


function registerAdminPinFailure_() {

  const cache =
    CacheService.getScriptCache();

  const key =
    adminPinFailureKey_();

  let count =
    Number(cache.get(key) || 0);

  count++;

  cache.put(
    key,
    String(count),
    Math.ceil(PIN_LOCK_MS / 1000)
  );

}


function isAdminPinBlocked_() {

  const cache =
    CacheService.getScriptCache();

  const count =
    Number(cache.get(adminPinFailureKey_()) || 0);

  return count >= MAX_PIN_ATTEMPTS;

}


function clearAdminPinFailures_() {

  CacheService
    .getScriptCache()
    .remove(
      adminPinFailureKey_()
    );

}


/* =====================================================
   ATTENDANCE DATABASE
   ===================================================== */

function setAttendanceStatus_(
  enrollment,
  day,
  status
) {

  const sheet =
    getSpreadsheet_()
      .getSheetByName(SHEETS.SUMMARY);

  const row =
    findSummaryRow_(
      sheet,
      enrollment
    );

  if (!row) {

    syncStudentToSummary_(
      enrollment
    );

  }

  const finalRow =
    findSummaryRow_(
      sheet,
      enrollment
    );

  if (!finalRow) {
    throw new Error(
      'Student summary record not found'
    );
  }

  const dayNumber =
    parseInt(
      day.split('-')[1],
      10
    );

  if (
    dayNumber < 1 ||
    dayNumber > ORIENTATION_DAYS
  ) {
    throw new Error(
      'Invalid attendance day'
    );
  }

  const column =
    7 + dayNumber - 1;

  sheet
    .getRange(finalRow, column)
    .setValue(status);

  updateSummaryTotalsForRow_(
    sheet,
    finalRow
  );

}


function getAttendanceStatus_(
  enrollment,
  day
) {

  const sheet =
    getSpreadsheet_()
      .getSheetByName(SHEETS.SUMMARY);

  const row =
    findSummaryRow_(
      sheet,
      enrollment
    );

  if (!row) {
    return '';
  }

  const dayNumber =
    parseInt(
      day.split('-')[1],
      10
    );

  const column =
    7 + dayNumber - 1;

  return String(
    sheet
      .getRange(row, column)
      .getValue() || ''
  );

}


/* =====================================================
   SUMMARY HELPERS
   ===================================================== */

function syncStudentToSummary_(enrollment) {

  const student =
    findStudentByEnrollment_(enrollment);

  if (!student) {
    return;
  }

  const sheet =
    getSpreadsheet_()
      .getSheetByName(SHEETS.SUMMARY);

  const existingRow =
    findSummaryRow_(
      sheet,
      enrollment
    );

  if (existingRow) {
    return;
  }

  const row = [
    student.enrollmentNumber,
    student.studentName,
    student.course,
    student.branch,
    student.semester,
    student.batch
  ];

  for (let i = 0; i < ORIENTATION_DAYS; i++) {
    row.push('');
  }

  row.push(0);
  row.push(0);
  row.push(0);
  row.push(0);

  sheet.appendRow(row);

}


function syncAllStudentsToSummary_() {

  const students =
    getAllStudents_();

  students.forEach(function(student) {
    syncStudentToSummary_(
      student.enrollmentNumber
    );
  });

}


function updateSummaryTotalsForRow_(
  sheet,
  row
) {

  const dayValues =
    sheet
      .getRange(
        row,
        7,
        1,
        ORIENTATION_DAYS
      )
      .getValues()[0];

  let present = 0;
  let absent = 0;
  let leave = 0;

  dayValues.forEach(function(value) {

    const status =
      String(value || '');

    if (status === 'Present') {
      present++;
    }

    if (status === 'Absent') {
      absent++;
    }

    if (status === 'Leave') {
      leave++;
    }

  });

  const denominator =
    present + absent;

  const percentage =
    denominator > 0
      ? Math.round(
          (present / denominator) * 10000
        ) / 100
      : 0;

  sheet
    .getRange(row, 28, 1, 4)
    .setValues([[
      present,
      absent,
      leave,
      percentage
    ]]);

}


/* =====================================================
   STUDENT SEARCH
   ===================================================== */

function findStudentByEnrollment_(
  enrollment
) {

  const sheet =
    getSpreadsheet_()
      .getSheetByName(SHEETS.STUDENTS);

  const values =
    sheet.getDataRange().getValues();

  for (let i = 1; i < values.length; i++) {

    const current =
      normalizeEnrollment_(
        values[i][0]
      );

    if (current === enrollment) {

      return {
        row: i + 1,
        enrollmentNumber: current,
        studentName: String(values[i][1] || ''),
        course: String(values[i][2] || ''),
        branch: String(values[i][3] || ''),
        semester: String(values[i][4] || ''),
        batch: String(values[i][5] || ''),
        mobile: String(values[i][6] || ''),
        email: String(values[i][7] || ''),
        registrationDate: String(values[i][8] || ''),
        registrationTime: String(values[i][9] || ''),
        status: String(values[i][10] || '')
      };

    }

  }

  return null;

}


function findStudentByMobile_(mobile) {

  const students =
    getAllStudents_();

  const normalized =
    String(mobile || '').replace(/\D/g, '');

  return students.find(function(student) {

    return (
      String(student.mobile)
        .replace(/\D/g, '') === normalized
    );

  }) || null;

}


function findStudentByEmail_(email) {

  const students =
    getAllStudents_();

  const normalized =
    String(email || '')
      .trim()
      .toLowerCase();

  return students.find(function(student) {

    return (
      String(student.email)
        .trim()
        .toLowerCase() === normalized
    );

  }) || null;

}


function getAllStudents_() {

  const sheet =
    getSpreadsheet_()
      .getSheetByName(SHEETS.STUDENTS);

  const values =
    sheet.getDataRange().getValues();

  const students = [];

  for (let i = 1; i < values.length; i++) {

    if (!values[i][0]) {
      continue;
    }

    students.push({
      row: i + 1,
      enrollmentNumber:
        normalizeEnrollment_(values[i][0]),
      studentName: String(values[i][1] || ''),
      course: String(values[i][2] || ''),
      branch: String(values[i][3] || ''),
      semester: String(values[i][4] || ''),
      batch: String(values[i][5] || ''),
      mobile: String(values[i][6] || ''),
      email: String(values[i][7] || ''),
      status: String(values[i][10] || '')
    });

  }

  return students;

}


/* =====================================================
   SUMMARY SEARCH
   ===================================================== */

function findSummaryRow_(
  sheet,
  enrollment
) {

  const lastRow =
    sheet.getLastRow();

  if (lastRow < 2) {
    return null;
  }

  const values =
    sheet
      .getRange(
        2,
        1,
        lastRow - 1,
        1
      )
      .getValues();

  for (let i = 0; i < values.length; i++) {

    if (
      normalizeEnrollment_(values[i][0])
      === enrollment
    ) {
      return i + 2;
    }

  }

  return null;

}


/* =====================================================
   SETTINGS HELPERS
   ===================================================== */

function initializeSettings_() {

  const sheet =
    getSpreadsheet_()
      .getSheetByName(SHEETS.SETTINGS);

  // Check raw row EXISTENCE (not values): an existing but empty setting row
  // must not cause a duplicate row to be appended on the next setup run.
  const values =
    sheet.getDataRange().getValues();

  const existingKeys = {};

  for (let i = 1; i < values.length; i++) {

    const key =
      String(values[i][0] || '').trim();

    if (key) {
      if (key === 'Admin PIN') {
        if (values[i][1]) {
          sheet.getRange(i + 1, 2).clearContent();
        }
        continue;
      }

      existingKeys[key] = true;
    }

  }

  const defaults = {
    'Orientation Year': '2026',
    'Current Day': 'Day-01',
    'Attendance Status': 'CLOSED',
    'Current Attendance PIN': '',
    'Last PIN Generated At': '',
    'PIN Day': '',
    'Last Updated': ''
  };

  Object.keys(defaults).forEach(function(key) {

    if (
      !existingKeys[key]
    ) {

      sheet.appendRow([
        key,
        defaults[key]
      ]);

    }

  });

}


function getAllSettings_() {

  const sheet =
    getSpreadsheet_()
      .getSheetByName(SHEETS.SETTINGS);

  const values =
    sheet.getDataRange().getValues();

  const result = {};

  for (let i = 1; i < values.length; i++) {

    const key =
      String(values[i][0] || '').trim();

    if (!key) {
      continue;
    }

    // First NON-EMPTY value wins. If the Settings tab has duplicate rows
    // (e.g. a manually added row), reads stay deterministic AND an empty
    // first row can never shadow a filled later row — otherwise a generated
    // PIN stored in a duplicate row could read back as empty and every
    // student would get "Invalid attendance PIN".
    if (
      result[key] === undefined &&
      String(values[i][1] || '').trim() !== ''
    ) {
      result[key] =
        String(values[i][1] || '');
    }

  }

  return result;

}


function getSetting_(name) {

  const settings =
    getAllSettings_();

  return settings[name] || '';

}


function setSetting_(
  name,
  value
) {

  const sheet =
    getSpreadsheet_()
      .getSheetByName(SHEETS.SETTINGS);

  const values =
    sheet.getDataRange().getValues();

  let updated = false;

  for (let i = 1; i < values.length; i++) {

    if (
      String(values[i][0])
        .trim() === name
    ) {

      // Update EVERY matching row so duplicate rows can never hold stale
      // values that disagree with what the admin sees.
      sheet
        .getRange(i + 1, 2)
        .setValue(value);

      updated = true;

    }

  }

  if (!updated) {

    sheet.appendRow([
      name,
      value
    ]);

  }

}


/* =====================================================
   AUDIT LOG
   ===================================================== */

function audit_(
  admin,
  action,
  enrollment,
  oldStatus,
  newStatus,
  reason
) {

  try {

    let sheet =
      getSpreadsheet_()
        .getSheetByName(SHEETS.AUDIT);

    // Auto-create the AuditLog sheet when it is missing, so a missing tab
    // can never break an action (e.g. status updates or PIN generation)
    // with a "Request failed" error.
    if (!sheet) {

      sheet =
        getSpreadsheet_()
          .insertSheet(SHEETS.AUDIT);

      sheet
        .getRange(1, 1, 1, AUDIT_HEADERS.length)
        .setValues([AUDIT_HEADERS]);

      sheet.setFrozenRows(1);

      sheet
        .getRange(1, 1, 1, AUDIT_HEADERS.length)
        .setFontWeight('bold');

    }

    sheet.appendRow([
      new Date(),
      admin || 'ADMIN',
      action || '',
      enrollment || '',
      oldStatus || '',
      newStatus || '',
      reason || ''
    ]);

  } catch (err) {

    // Audit logging must never break the main request.
    console.error('audit_ failed:', err);

  }

}


/* =====================================================
   VALIDATION
   ===================================================== */

function isValidEnrollment_(
  enrollment
) {

  return /^[A-Z]{2}\d{10}$/.test(
    enrollment
  );

}


function normalizeEnrollment_(
  value
) {

  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');

}


function isValidMobile_(mobile) {

  return /^[6-9]\d{9}$/.test(
    String(mobile || '')
      .replace(/\D/g, '')
  );

}


function isValidEmail_(email) {

  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    .test(
      String(email || '').trim()
    );

}


function cleanText_(
  value,
  maxLength
) {

  let text =
    String(value || '')
      .trim()
      .replace(/[<>]/g, '');

  if (
    maxLength &&
    text.length > maxLength
  ) {
    text =
      text.substring(
        0,
        maxLength
      );
  }

  // Prevent Google Sheets formula injection.
  if (
    /^[=+\-@]/.test(text)
  ) {
    text = "'" + text;
  }

  return text;

}


function normalizeDay_(value) {

  const match =
    String(value || '')
      .trim()
      .match(/^Day[- ]?(\d{1,2})$/i);

  if (!match) {
    return '';
  }

  const number =
    Number(match[1]);

  if (
    number < 1 ||
    number > ORIENTATION_DAYS
  ) {
    return '';
  }

  return 'Day-' +
    String(number).padStart(2, '0');

}


function normalizeAttendanceStatus_(
  value
) {

  const status =
    String(value || '')
      .trim()
      .toLowerCase();

  if (status === 'present') {
    return 'Present';
  }

  if (status === 'absent') {
    return 'Absent';
  }

  if (status === 'leave') {
    return 'Leave';
  }

  return '';

}


/* =====================================================
   SHEET HELPERS
   ===================================================== */

function getSpreadsheet_() {

  const spreadsheetId = getSpreadsheetId_();

  if (!spreadsheetId) {

    throw new Error(
      'Configure SPREADSHEET_ID in Apps Script Script Properties first'
    );

  }

  return SpreadsheetApp
    .openById(spreadsheetId);

}

function getSpreadsheetId_() {
  return PropertiesService
    .getScriptProperties()
    .getProperty('SPREADSHEET_ID') || '';
}

function getAdminPin_() {
  const pin = PropertiesService
    .getScriptProperties()
    .getProperty('ADMIN_PIN') || '';

  if (!/^\d{8}$/.test(pin)) {
    throw new Error(
      'Configure an 8-digit ADMIN_PIN in Apps Script Script Properties'
    );
  }

  return pin;
}


function createSheetIfMissing_(
  ss,
  name,
  headers
) {

  let sheet =
    ss.getSheetByName(name);

  if (!sheet) {

    sheet =
      ss.insertSheet(name);

  }

  if (
    sheet.getLastRow() === 0
  ) {

    sheet
      .getRange(
        1,
        1,
        1,
        headers.length
      )
      .setValues([headers]);

  }

}


function formatSheet_(sheet) {

  if (!sheet) {
    return;
  }

  const lastColumn =
    sheet.getLastColumn();

  if (lastColumn < 1) {
    return;
  }

  sheet
    .getRange(
      1,
      1,
      1,
      lastColumn
    )
    .setFontWeight('bold');

  sheet.setFrozenRows(1);

}


/* =====================================================
   BODY / QUERY HELPERS
   ===================================================== */

function parseBody_(e) {

  if (
    !e ||
    !e.postData ||
    !e.postData.contents
  ) {
    return {};
  }

  try {

    return JSON.parse(
      e.postData.contents
    );

  } catch (err) {

    return {};

  }

}


function getParam_(
  e,
  name
) {

  if (
    !e ||
    !e.parameter
  ) {
    return '';
  }

  return e.parameter[name] || '';

}


/* =====================================================
   JSON RESPONSE
   ===================================================== */

function jsonResponse_(object) {

  return ContentService
    .createTextOutput(
      JSON.stringify(object)
    )
    .setMimeType(
      ContentService.MimeType.JSON
    );

}


function jsonError_(
  message
) {

  return jsonResponse_({
    success: false,
    message: message
  });

}
