// register.js

let courseDataMap = {}; // course -> array of branches
let coursesLoaded = false;

document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('registrationForm');
    if (!form) return;

    // When the register view is shown, populate it from stored student data.
    document.addEventListener('viewchange', async (e) => {
        if (e.detail.view !== 'register') return;

        const studentData = Storage.getStudentData();
        if (!studentData || !studentData.enrollment) {
            App.showView('home');
            return;
        }

        document.getElementById('regEnrollment').value = studentData.enrollment;
        UI.clearError('registrationError');

        if (!coursesLoaded) {
            coursesLoaded = true;
            await loadCourses();
        }
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        UI.clearError('registrationError');

        const studentData = Storage.getStudentData() || {};
        const enrollment = (document.getElementById('regEnrollment').value || studentData.enrollment || '').trim().toUpperCase();
        const payload = {
            enrollmentNumber: enrollment,
            studentName: document.getElementById('regName').value.trim(),
            course: document.getElementById('regCourse').value,
            branch: document.getElementById('regBranch').value || '',
            semester: document.getElementById('regSemester').value,
            batch: document.getElementById('regBatch').value,
            mobile: document.getElementById('regMobile').value.trim(),
            email: document.getElementById('regEmail').value.trim()
        };

        UI.showLoader('Registering...');

        const result = await API.registerStudent(payload);

        UI.hideLoader();

        if (result.success) {
            const d = result.data || {};
            // Update stored data with full details (keeps the `enrollment`/`name` keys
            // the rest of the flow relies on)
            Storage.setStudentData({
                enrollment: d.enrollmentNumber || enrollment,
                name: d.studentName || payload.studentName,
                course: d.course || payload.course,
                branch: d.branch || payload.branch,
                semester: d.semester || payload.semester,
                batch: d.batch || payload.batch
            });
            App.showView('attendance'); // Go to PIN verification
        } else {
            UI.showError('registrationError', result.message || 'Registration failed.');
        }
    });
});

// Merge server-provided courses with the default list so that courses/branches
// missing from the backend (or an incomplete mock) are never lost.
function mergeCourseLists(defaultList, serverList) {
    const map = new Map(); // course -> unique branches (ordered)
    const addCourse = (c) => {
        // Support both header-based (Course / Branch / Specialization) and
        // camelCase (course / branch) response shapes
        const cName = c && (c['Course'] || c.course);
        if (!cName) return;
        const bName = c['Branch / Specialization'] || c['Branch'] || c.branch || '';
        if (!map.has(cName)) map.set(cName, []);
        const branches = map.get(cName);
        if (bName && !branches.includes(bName)) branches.push(bName);
    };
    (defaultList || []).forEach(addCourse);
    (serverList || []).forEach(addCourse);
    const merged = [];
    map.forEach((branches, course) => {
        if (branches.length === 0) {
            // Keep courses even when the backend did not list any branch
            merged.push({ Course: course, 'Branch / Specialization': '' });
        } else {
            branches.forEach((b) => merged.push({ Course: course, 'Branch / Specialization': b }));
        }
    });
    return merged;
}

async function loadCourses() {
    // Default fallback structure if API is empty or fails
    const defaultStructure = [
        { Course: 'B.Tech', 'Branch / Specialization': 'Computer Science and Engineering' },
        { Course: 'B.Tech', 'Branch / Specialization': 'Artificial Intelligence' },
        { Course: 'B.Tech', 'Branch / Specialization': 'Electronics and Communication Engineering' },
        { Course: 'B.Tech', 'Branch / Specialization': 'Mechanical Engineering' },
        { Course: 'B.Tech', 'Branch / Specialization': 'Civil Engineering' },
        { Course: 'B.Tech', 'Branch / Specialization': 'Information Technology' },
        { Course: 'BCA', 'Branch / Specialization': 'BCA' },
        { Course: 'MCA', 'Branch / Specialization': 'MCA' },
        { Course: 'MBA', 'Branch / Specialization': 'Business Administration' },
        { Course: 'B.Sc', 'Branch / Specialization': 'General' },
        { Course: 'BA', 'Branch / Specialization': 'General' }
    ];

    let coursesList = defaultStructure;

    // Try fetching from server
    try {
        const res = await API.getCourses();
        if (res.success && res.data && res.data.length > 0) {
            // Merge instead of replace: keep everything from the server, but fill
            // in any courses/branches that the backend did not return.
            coursesList = mergeCourseLists(defaultStructure, res.data);
        }
    } catch (e) {
        console.log("Using default courses");
    }

    // Process list into map
    coursesList.forEach(c => {
        const cName = c['Course'];
        const bName = c['Branch / Specialization'] || c['Branch'] || '';

        if (!courseDataMap[cName]) {
            courseDataMap[cName] = [];
        }
        if (bName && !courseDataMap[cName].includes(bName)) {
            courseDataMap[cName].push(bName);
        }
    });

    // Populate course dropdown
    const courseSelect = document.getElementById('regCourse');
    Object.keys(courseDataMap).forEach(course => {
        const opt = document.createElement('option');
        opt.value = course;
        opt.textContent = course;
        courseSelect.appendChild(opt);
    });

    // Handle course change to populate branches
    courseSelect.addEventListener('change', () => {
        const selected = courseSelect.value;
        const branches = courseDataMap[selected] || [];
        const branchSelect = document.getElementById('regBranch');

        branchSelect.innerHTML = '<option value="" disabled selected>Select Branch</option>';

        branches.forEach(b => {
            const opt = document.createElement('option');
            opt.value = b;
            opt.textContent = b;
            branchSelect.appendChild(opt);
        });
        // Branch is required by the backend for all courses
        branchSelect.required = true;
    });
}
