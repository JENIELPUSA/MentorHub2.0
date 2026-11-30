import React, {
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import {
    Search,
    Plus,
    Pencil,
    Eye,
    X,
    ChevronLeft,
    ChevronRight,
    Users,
    GraduationCap,
    Filter,
    RefreshCw,
    Upload,
    Download,
} from "lucide-react";
import * as XLSX from "xlsx";

import { UserDisplayContext } from "../../contexts/UserManagementContext/UserManagementContext";
import { DepartmentContext } from "../../contexts/DepartmentContext/DepartmentContext";

// Eksaktong fields: Code, Name, Sex, Course, Year, CP Nos, Email
const INITIAL_FORM = {
    code: "",
    name: "",
    sex: "",
    course: "",
    year: "",
    cpNos: "",
    email: "",
};

// Dapat ≤ MAX_ROWS_PER_REQUEST sa backend
const BULK_CHUNK_SIZE = 500;

// Headers ng Excel form (No ay auto-generate)
const TEMPLATE_HEADERS = ["No", "Code", "Name", "Sex", "Course", "Year", "CP Nos", "Email"];

// ---------------------------------------------------------
// FILE PARSING
// ---------------------------------------------------------
const FIELD_ALIASES = {
    no: ["no", "number", "num"],
    code: ["code", "studentcode", "studentid", "idno"],
    name: ["name", "fullname", "studentname"],
    sex: ["sex", "gender"],
    course: ["course", "program"],
    year: ["year", "yearlevel"],
    cpNos: ["cpnos", "cpno", "cpnosand", "cpnosandemail", "cpnoandemail", "contact", "contactnumber"],
    email: ["email", "emailaddress"],
};

const normalizeHeader = (header) =>
    String(header ?? "")
        .replace(/^\uFEFF/, "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");

const getField = (record, key) => {
    for (const alias of FIELD_ALIASES[key]) {
        const value = String(record[alias] ?? "").trim();
        if (value) return value;
    }
    return "";
};

const matrixToRecords = (matrix) => {
    let headerIndex = -1;

    for (let i = 0; i < Math.min(matrix.length, 15); i++) {
        const cells = (matrix[i] || []).map(normalizeHeader);
        const hasCode = cells.some((c) => FIELD_ALIASES.code.includes(c));
        const hasName = cells.some((c) => FIELD_ALIASES.name.includes(c));
        if (hasCode && hasName) {
            headerIndex = i;
            break;
        }
    }

    if (headerIndex === -1) return { found: false, headers: [], records: [] };

    const headers = matrix[headerIndex].map(normalizeHeader);
    const records = [];

    for (let i = headerIndex + 1; i < matrix.length; i++) {
        const cells = matrix[i] || [];
        const record = { _row: i + 1 };

        headers.forEach((header, index) => {
            if (header) record[header] = cells[index] ?? "";
        });

        if (!getField(record, "code") && !getField(record, "name")) continue;

        records.push(record);
    }

    return { found: true, headers, records };
};

const EMAIL_REGEX = /[^\s,;/]+@[^\s,;/]+\.[^\s,;/]+/;

// ---------------------------------------------------------
// HELPERS
// ---------------------------------------------------------
const getDeptLabel = (d) => d?.departmentName || d?.name || d?.department || "";

const getDepartmentName = (student) => {
    const department =
        student?.department ||
        (typeof student?.departmentId === "object" ? student.departmentId : null);

    return getDeptLabel(department) || "—";
};

// =========================================================
// COMPONENT
// =========================================================
const StudentManagement = () => {
    const {
        students = [],
        studentsLoading: contextLoading,
        studentTotalCount = 0,
        studentTotalPages = 1,
        studentCurrentPage = 1,
        studentRowsPerPage = 10,
        studentFilters = {},
        studentStatistics = {},
        FetchStudents,
        createStudent,
        updateStudent,
        Uploadbulk,
        UpdateStudentFilters,
        ResetStudentFilters,
        handleStudentSearch,
        handleStudentPageChange,
        handleStudentRowsPerPage,
    } = useContext(UserDisplayContext);

    const { departments = [] } = useContext(DepartmentContext);

    const [showModal, setShowModal] = useState(false);
    const [showViewModal, setShowViewModal] = useState(false);
    const [showBulkModal, setShowBulkModal] = useState(false);
    const [editingStudent, setEditingStudent] = useState(null);
    const [viewingStudent, setViewingStudent] = useState(null);

    const [formData, setFormData] = useState(INITIAL_FORM);
    const [submitting, setSubmitting] = useState(false);
    const [bulkUploading, setBulkUploading] = useState(false);
    const [bulkResult, setBulkResult] = useState(null);
    const [bulkProgress, setBulkProgress] = useState(null);
    const [bulkDepartmentId, setBulkDepartmentId] = useState("");
    const [errorMessage, setErrorMessage] = useState("");

    const bulkFileRef = useRef(null);

    const [searchInput, setSearchInput] = useState("");

    // Debounce → context
    useEffect(() => {
        const timer = setTimeout(() => handleStudentSearch?.(searchInput), 400);
        return () => clearTimeout(timer);
    }, [searchInput, handleStudentSearch]);

    const totalCount = studentTotalCount ?? students.length;
    const totalPages = Math.max(studentTotalPages ?? 1, 1);
    const displayedStudents = useMemo(
        () => (Array.isArray(students) ? students : []),
        [students]
    );

    const yearOptions = useMemo(() => {
        const fromStats = Object.keys(studentStatistics?.yearDistribution || {});
        const fromRows = displayedStudents.map((s) => s.year).filter(Boolean);
        return [...new Set([...fromStats, ...fromRows])].sort();
    }, [studentStatistics, displayedStudents]);

    // =========================================================
    // MODALS
    // =========================================================
    const openAddModal = () => {
        setEditingStudent(null);
        setFormData(INITIAL_FORM);
        setErrorMessage("");
        setShowModal(true);
    };

    const openEditModal = (student) => {
        setEditingStudent(student);
        setFormData({
            code: student.code || "",
            name: student.name || "",
            sex: student.sex || "",
            course: student.course || "",
            year: student.year || "",
            cpNos: student.cpNos || "",
            email: student.email || "",
        });
        setErrorMessage("");
        setShowModal(true);
    };

    const closeModal = () => {
        if (submitting) return;
        setShowModal(false);
        setEditingStudent(null);
        setFormData(INITIAL_FORM);
        setErrorMessage("");
    };

    const closeBulkModal = () => {
        if (bulkUploading) return;
        setShowBulkModal(false);
        setBulkResult(null);
    };

    const handleInputChange = (event) => {
        const { name, value } = event.target;
        setFormData((previous) => ({ ...previous, [name]: value }));
    };

    // =========================================================
    // SUBMIT (CREATE / UPDATE)
    // =========================================================
    const handleSubmit = async (event) => {
        event.preventDefault();
        setErrorMessage("");

        if (!formData.code.trim() || !formData.name.trim()) {
            setErrorMessage("Please complete the required fields: Code and Name.");
            return;
        }

        const payload = {
            code: formData.code.trim().toUpperCase(),
            name: formData.name.trim(),
            sex: formData.sex.trim(),
            course: formData.course.trim(),
            year: formData.year.trim(),
            cpNos: formData.cpNos.trim(),
            email: formData.email.trim(),
        };

        try {
            setSubmitting(true);

            const result = editingStudent
                ? await updateStudent?.(editingStudent._id, payload)
                : await createStudent?.(payload);

            if (!result || result.success === false) {
                throw new Error(result?.message || result?.error || "Unable to save student.");
            }

            closeModal();
            await FetchStudents?.();
        } catch (error) {
            console.error("Student save error:", error);
            setErrorMessage(
                error.response?.data?.message ||
                    error.message ||
                    "Something went wrong while saving the student."
            );
        } finally {
            setSubmitting(false);
        }
    };

    // =========================================================
    // VIEW
    // =========================================================
    const handleView = (student) => {
        setViewingStudent(student);
        setShowViewModal(true);
    };

    // =========================================================
    // FILTERS
    // =========================================================
    const handleYearChange = (e) => UpdateStudentFilters?.({ year: e.target.value });
    const handleSexChange = (e) => UpdateStudentFilters?.({ sex: e.target.value });

    const clearFilters = () => {
        setSearchInput("");
        ResetStudentFilters?.();
    };

    const refreshStudents = useCallback(() => {
        FetchStudents?.();
    }, [FetchStudents]);

    // =========================================================
    // BULK UPLOAD
    // =========================================================
    const handleBulkFileChange = async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;

        setBulkResult(null);

        try {
            const isCsv = /\.csv$/i.test(file.name);

            const workbook = isCsv
                ? XLSX.read(await file.text(), { type: "string" })
                : XLSX.read(await file.arrayBuffer(), { type: "array" });

            const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
            if (!firstSheet) throw new Error("The file has no sheets.");

            const matrix = XLSX.utils.sheet_to_json(firstSheet, {
                header: 1,
                raw: false,
                defval: "",
                blankrows: true,
            });

            const { found, headers, records } = matrixToRecords(matrix);

            if (!found) {
                throw new Error(
                    `Could not find the header row. Expected columns: ${TEMPLATE_HEADERS.join(
                        ", "
                    )}. (Required: Code and Name.)`
                );
            }

            if (!records.length) {
                throw new Error(
                    `The file has no data rows. Found headers: [${headers
                        .filter(Boolean)
                        .join(", ")}].`
                );
            }

            const payloads = [];
            const invalidRecords = [];
            const seenCodes = new Set();

            records.forEach((record) => {
                const row = record._row;
                const code = getField(record, "code").toUpperCase();
                const name = getField(record, "name");

                const missing = [];
                if (!code) missing.push("Code");
                if (!name) missing.push("Name");

                if (missing.length) {
                    invalidRecords.push({ row, code: code || "(no code)", missing });
                    return;
                }

                if (seenCodes.has(code)) {
                    invalidRecords.push({
                        row,
                        code,
                        error: "Duplicate Code in the uploaded file.",
                    });
                    return;
                }
                seenCodes.add(code);

                let cpNos = getField(record, "cpNos");
                let email = getField(record, "email");

                if (!email) {
                    const found = cpNos.match(EMAIL_REGEX);
                    if (found) {
                        email = found[0];
                        cpNos = cpNos.replace(found[0], "").replace(/[\s,;/]+$/g, "").trim();
                    }
                }

                payloads.push({
                    code,
                    name,
                    sex: getField(record, "sex"),
                    course: getField(record, "course"),
                    year: getField(record, "year"),
                    cpNos,
                    email,
                    _row: row,
                });
            });

            if (!payloads.length) {
                setBulkResult({
                    success: false,
                    message: `No valid records to upload. ${invalidRecords.length} row(s) failed validation.`,
                    data: { failed: invalidRecords },
                });
                return;
            }

            if (typeof Uploadbulk !== "function") {
                throw new Error("Uploadbulk is not available in UserDisplayContext.");
            }

            const chunks = [];
            for (let i = 0; i < payloads.length; i += BULK_CHUNK_SIZE) {
                chunks.push(payloads.slice(i, i + BULK_CHUNK_SIZE));
            }

            setBulkUploading(true);
            setBulkProgress({ current: 0, total: payloads.length });

            let successCount = 0;
            const failed = [...invalidRecords];
            let processed = 0;

            for (const chunk of chunks) {
                try {
                    let result = await Uploadbulk(chunk);

                    if (result?.data?.status && result?.data?.data) {
                        result = result.data;
                    }

                    if (!result || (result.success === false && !result.data)) {
                        throw new Error(result?.message || result?.error || "Batch upload failed.");
                    }

                    const responseData = result.data || {};

                    const serverFailed = (
                        Array.isArray(responseData.failed) ? responseData.failed : []
                    ).map((f) => ({
                        row: f.row ?? "?",
                        code: f.code || "(no code)",
                        error: Array.isArray(f.missing)
                            ? `Missing: ${f.missing.join(", ")}`
                            : f.error || f.message || "Failed",
                    }));

                    failed.push(...serverFailed);

                    successCount +=
                        typeof responseData.insertedCount === "number"
                            ? responseData.insertedCount
                            : chunk.length - serverFailed.length;
                } catch (err) {
                    const message =
                        err.response?.data?.message || err.message || "Batch request failed.";

                    chunk.forEach((p) =>
                        failed.push({ row: p._row, code: p.code, error: message })
                    );
                } finally {
                    processed += chunk.length;
                    setBulkProgress({ current: processed, total: payloads.length });
                }
            }

            failed.sort((a, b) => (Number(a.row) || 0) - (Number(b.row) || 0));

            const failedCount = failed.length;
            const isFullSuccess = failedCount === 0 && successCount > 0;

            setBulkResult({
                success: isFullSuccess,
                partial: !isFullSuccess && successCount > 0,
                message:
                    `Uploaded ${successCount} of ${records.length} students.` +
                    (failedCount ? ` ${failedCount} failed.` : ""),
                data: { failed },
            });

            if (successCount) await FetchStudents?.({ page: 1 });
            if (isFullSuccess) setShowBulkModal(false);
        } catch (error) {
            console.error("Bulk upload error:", error);
            setBulkResult({
                success: false,
                message: error.message || "Bulk upload failed.",
            });
        } finally {
            setBulkUploading(false);
            setBulkProgress(null);
            if (bulkFileRef.current) bulkFileRef.current.value = "";
        }
    };

    // =========================================================
    // GENERATE BLANK EXCEL FORM
    // =========================================================
    const handleGenerateForm = useCallback(() => {
        try {
            const worksheet = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS]);

            worksheet["!cols"] = TEMPLATE_HEADERS.map((h) => ({
                wch: Math.max(h.length + 4, 14),
            }));

            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, worksheet, "Students");

            XLSX.writeFile(workbook, "student_upload_form.xlsx");
        } catch (error) {
            console.error("Generate form error:", error);
            window.alert("Failed to generate the Excel form.");
        }
    }, []);

    // =========================================================
    // RENDER
    // =========================================================
    return (
        <div className="min-h-screen bg-gray-50 p-4 sm:p-6">
            {/* HEADER */}
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <div className="flex items-center gap-2">
                        <GraduationCap className="h-7 w-7 text-blue-700" />
                        <h1 className="text-2xl font-bold text-gray-800">Student Management</h1>
                    </div>
                    <p className="mt-1 text-sm text-gray-500">
                        Manage student information and academic records.
                    </p>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                        type="button"
                        onClick={handleGenerateForm}
                        className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 shadow-sm transition hover:bg-gray-50"
                    >
                        <Download size={18} />
                        Generate Form
                    </button>

                    <button
                        type="button"
                        onClick={() => setShowBulkModal(true)}
                        className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 shadow-sm transition hover:bg-gray-50"
                    >
                        <Upload size={18} />
                        Bulk Upload
                    </button>

                    <button
                        type="button"
                        onClick={openAddModal}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800"
                    >
                        <Plus size={18} />
                        Add Student
                    </button>
                </div>
            </div>

            {/* STATISTICS - Hindi na kailangan ang Department Count */}
            <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                    label="Total Students"
                    value={totalCount}
                    icon={<Users size={24} />}
                    tone="blue"
                />
                <StatCard
                    label="Displayed Students"
                    value={displayedStudents.length}
                    icon={<GraduationCap size={24} />}
                    tone="green"
                />
                <StatCard
                    label="Male"
                    value={studentStatistics.maleCount ?? 0}
                    icon={<Users size={24} />}
                    tone="indigo"
                />
                <StatCard
                    label="Female"
                    value={studentStatistics.femaleCount ?? 0}
                    icon={<Users size={24} />}
                    tone="pink"
                />
            </div>

            {/* FILTERS - Hindi na kailangan ang Department filter */}
            <div className="mb-5 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <div className="mb-4 flex items-center justify-between">
                    <div className="flex items-center gap-2 font-semibold text-gray-700">
                        <Filter size={17} />
                        Filters
                    </div>

                    <button
                        type="button"
                        onClick={clearFilters}
                        className="text-sm font-medium text-blue-700 hover:text-blue-900"
                    >
                        Clear Filters
                    </button>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                    <div className="relative">
                        <Search
                            size={18}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                        />
                        <input
                            type="text"
                            value={searchInput}
                            onChange={(event) => setSearchInput(event.target.value)}
                            placeholder="Search code, name, course, email..."
                            className="w-full rounded-lg border border-gray-300 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                        />
                    </div>

                    <select
                        value={studentFilters?.year || ""}
                        onChange={handleYearChange}
                        className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-600"
                    >
                        <option value="">All Years</option>
                        {yearOptions.map((year) => (
                            <option key={year} value={year}>
                                {year}
                            </option>
                        ))}
                    </select>

                    <select
                        value={studentFilters?.sex || ""}
                        onChange={handleSexChange}
                        className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-600"
                    >
                        <option value="">All Sex</option>
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="M">M</option>
                        <option value="F">F</option>
                    </select>
                </div>
            </div>

            {/* TABLE - Hindi na kailangan ang Department column */}
            <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
                <div className="flex flex-col gap-3 border-b border-gray-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="font-semibold text-gray-800">Student Directory</h2>
                        <p className="mt-1 text-xs text-gray-500">
                            Showing {displayedStudents.length} of {totalCount} students
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={refreshStudents}
                        disabled={contextLoading}
                        className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                    >
                        <RefreshCw size={15} className={contextLoading ? "animate-spin" : ""} />
                        Refresh
                    </button>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] text-left text-sm">
                        <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                            <tr>
                                <th className="px-5 py-4 font-semibold">No</th>
                                <th className="px-5 py-4 font-semibold">Code</th>
                                <th className="px-5 py-4 font-semibold">Name</th>
                                <th className="px-5 py-4 font-semibold">Sex</th>
                                <th className="px-5 py-4 font-semibold">Course</th>
                                <th className="px-5 py-4 font-semibold">Year</th>
                                <th className="px-5 py-4 font-semibold">CP Nos</th>
                                <th className="px-5 py-4 font-semibold">Email</th>
                                <th className="px-5 py-4 text-center font-semibold">Actions</th>
                            </tr>
                        </thead>

                        <tbody className="divide-y divide-gray-100">
                            {contextLoading && displayedStudents.length === 0 ? (
                                <tr>
                                    <td colSpan="9" className="px-5 py-12 text-center text-gray-500">
                                        Loading students...
                                    </td>
                                </tr>
                            ) : displayedStudents.length === 0 ? (
                                <tr>
                                    <td colSpan="9" className="px-5 py-12 text-center text-gray-500">
                                        <GraduationCap
                                            size={35}
                                            className="mx-auto mb-2 text-gray-300"
                                        />
                                        <p className="font-medium">No students found.</p>
                                        <p className="mt-1 text-xs">
                                            Try changing your search or filters.
                                        </p>
                                    </td>
                                </tr>
                            ) : (
                                displayedStudents.map((student) => (
                                    <tr
                                        key={student._id}
                                        className={`transition hover:bg-gray-50 ${
                                            contextLoading ? "opacity-60" : ""
                                        }`}
                                    >
                                        <td className="px-5 py-4 text-gray-500">
                                            {student.no || "—"}
                                        </td>
                                        <td className="whitespace-nowrap px-5 py-4 font-semibold text-blue-700">
                                            {student.code || "—"}
                                        </td>
                                        <td className="px-5 py-4 font-medium text-gray-800">
                                            {student.name || "Unnamed Student"}
                                        </td>
                                        <td className="px-5 py-4 text-gray-600">
                                            {student.sex || "—"}
                                        </td>
                                        <td className="px-5 py-4 text-gray-700">
                                            {student.course || "—"}
                                        </td>
                                        <td className="px-5 py-4">
                                            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                                                {student.year || "—"}
                                            </span>
                                        </td>
                                        <td className="px-5 py-4 text-gray-600">
                                            {student.cpNos || "—"}
                                        </td>
                                        <td className="px-5 py-4 text-gray-600">
                                            {student.email || "—"}
                                        </td>

                                        <td className="px-5 py-4">
                                            <div className="flex items-center justify-center gap-2">
                                                <button
                                                    type="button"
                                                    title="View Student"
                                                    onClick={() => handleView(student)}
                                                    className="rounded-lg p-2 text-gray-500 hover:bg-blue-50 hover:text-blue-700"
                                                >
                                                    <Eye size={17} />
                                                </button>

                                                <button
                                                    type="button"
                                                    title="Edit Student"
                                                    onClick={() => openEditModal(student)}
                                                    className="rounded-lg p-2 text-gray-500 hover:bg-amber-50 hover:text-amber-700"
                                                >
                                                    <Pencil size={17} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {/* PAGINATION */}
                <div className="flex flex-col gap-3 border-t border-gray-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-sm text-gray-500">
                        Page {studentCurrentPage} of {totalPages}
                    </div>

                    <div className="flex items-center gap-2">
                        <select
                            value={studentRowsPerPage}
                            onChange={(event) =>
                                handleStudentRowsPerPage?.(Number(event.target.value))
                            }
                            className="rounded-lg border border-gray-300 px-2 py-2 text-sm outline-none"
                        >
                            <option value={10}>10 rows</option>
                            <option value={25}>25 rows</option>
                            <option value={50}>50 rows</option>
                            <option value={100}>100 rows</option>
                        </select>

                        <button
                            type="button"
                            disabled={studentCurrentPage <= 1 || contextLoading}
                            onClick={() => handleStudentPageChange?.(studentCurrentPage - 1)}
                            className="rounded-lg border border-gray-300 p-2 text-gray-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <ChevronLeft size={18} />
                        </button>

                        <button
                            type="button"
                            disabled={studentCurrentPage >= totalPages || contextLoading}
                            onClick={() => handleStudentPageChange?.(studentCurrentPage + 1)}
                            className="rounded-lg border border-gray-300 p-2 text-gray-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <ChevronRight size={18} />
                        </button>
                    </div>
                </div>
            </div>

            {/* ADD / EDIT MODAL - Hindi na kailangan ang Department field */}
            {showModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
                    <div className="my-auto w-full max-w-3xl rounded-xl bg-white shadow-xl">
                        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
                            <div>
                                <h2 className="text-lg font-bold text-gray-800">
                                    {editingStudent ? "Edit Student" : "Add New Student"}
                                </h2>
                                <p className="mt-1 text-xs text-gray-500">
                                    No (auto-generated), Code, Name, Sex, Course, Year, CP Nos, Email.
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={closeModal}
                                className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit}>
                            <div className="max-h-[70vh] overflow-y-auto p-6">
                                {errorMessage && (
                                    <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                                        {errorMessage}
                                    </div>
                                )}

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    {/* No field - DISPLAY ONLY (auto-generated) */}
                                    <div>
                                        <label className="mb-1.5 block text-sm font-medium text-gray-700">
                                            No
                                        </label>
                                        <div className="rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 text-sm text-gray-500">
                                            {editingStudent?.no
                                                ? editingStudent.no
                                                : "Auto-generated"}
                                        </div>
                                    </div>

                                    <FormField label="Code *">
                                        <input
                                            name="code"
                                            value={formData.code}
                                            onChange={handleInputChange}
                                            required
                                            disabled={!!editingStudent}
                                            placeholder="Student Code"
                                            className="form-input"
                                        />
                                    </FormField>

                                    <div className="sm:col-span-2">
                                        <FormField label="Name *">
                                            <input
                                                name="name"
                                                value={formData.name}
                                                onChange={handleInputChange}
                                                required
                                                placeholder="Full Name"
                                                className="form-input"
                                            />
                                        </FormField>
                                    </div>

                                    <FormField label="Sex">
                                        <select
                                            name="sex"
                                            value={formData.sex}
                                            onChange={handleInputChange}
                                            className="form-input"
                                        >
                                            <option value="">Select Sex</option>
                                            <option value="Male">Male</option>
                                            <option value="Female">Female</option>
                                            {formData.sex &&
                                                !["Male", "Female"].includes(formData.sex) && (
                                                    <option value={formData.sex}>
                                                        {formData.sex}
                                                    </option>
                                                )}
                                        </select>
                                    </FormField>

                                    <FormField label="Year">
                                        <input
                                            name="year"
                                            value={formData.year}
                                            onChange={handleInputChange}
                                            placeholder="e.g. 1"
                                            className="form-input"
                                        />
                                    </FormField>

                                    <FormField label="Course">
                                        <input
                                            name="course"
                                            value={formData.course}
                                            onChange={handleInputChange}
                                            placeholder="e.g. BSIT"
                                            className="form-input"
                                        />
                                    </FormField>

                                    <FormField label="CP Nos">
                                        <input
                                            name="cpNos"
                                            value={formData.cpNos}
                                            onChange={handleInputChange}
                                            placeholder="CP Nos"
                                            className="form-input"
                                        />
                                    </FormField>

                                    <FormField label="Email">
                                        <input
                                            type="email"
                                            name="email"
                                            value={formData.email}
                                            onChange={handleInputChange}
                                            placeholder="name@example.com"
                                            className="form-input"
                                        />
                                    </FormField>
                                </div>
                            </div>

                            <div className="flex flex-col-reverse gap-2 border-t border-gray-200 px-6 py-4 sm:flex-row sm:justify-end">
                                <button
                                    type="button"
                                    onClick={closeModal}
                                    disabled={submitting}
                                    className="rounded-lg border border-gray-300 px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                    {submitting
                                        ? "Saving..."
                                        : editingStudent
                                        ? "Update Student"
                                        : "Save Student"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* VIEW MODAL */}
            {showViewModal && viewingStudent && (
                <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
                    <div className="my-auto w-full max-w-xl rounded-xl bg-white shadow-xl">
                        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
                            <div>
                                <h2 className="text-lg font-bold text-gray-800">
                                    Student Information
                                </h2>
                                <p className="mt-1 text-xs text-gray-500">Complete student details</p>
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowViewModal(false)}
                                className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2">
                            <DetailField label="No" value={viewingStudent.no} />
                            <DetailField label="Code" value={viewingStudent.code} />
                            <div className="sm:col-span-2">
                                <DetailField label="Name" value={viewingStudent.name} />
                            </div>
                            <DetailField label="Sex" value={viewingStudent.sex} />
                            <DetailField label="Year" value={viewingStudent.year} />
                            <DetailField label="Course" value={viewingStudent.course} />
                            <DetailField label="CP Nos" value={viewingStudent.cpNos} />
                            <DetailField label="Email" value={viewingStudent.email} />
                        </div>

                        <div className="flex justify-end border-t border-gray-200 px-6 py-4">
                            <button
                                type="button"
                                onClick={() => setShowViewModal(false)}
                                className="rounded-lg bg-gray-100 px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-200"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* BULK UPLOAD MODAL - Simplified (no department selection) */}
            {showBulkModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
                    <div className="my-auto w-full max-w-lg rounded-xl bg-white shadow-xl">
                        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
                            <div>
                                <h2 className="text-lg font-bold text-gray-800">
                                    Bulk Upload Students
                                </h2>
                                <p className="mt-1 text-xs text-gray-500">
                                    Upload a CSV or Excel (.xlsx) file with student records.
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={closeBulkModal}
                                className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="space-y-4 p-6">
                            {bulkResult && (
                                <div
                                    className={`rounded-lg border px-4 py-3 text-sm ${
                                        bulkResult.success
                                            ? "border-green-200 bg-green-50 text-green-700"
                                            : bulkResult.partial
                                            ? "border-amber-200 bg-amber-50 text-amber-700"
                                            : "border-red-200 bg-red-50 text-red-700"
                                    }`}
                                >
                                    <p className="font-medium">{bulkResult.message}</p>

                                    {bulkResult.data?.failed?.length > 0 && (
                                        <details className="mt-2">
                                            <summary className="cursor-pointer text-xs font-semibold">
                                                View {bulkResult.data.failed.length} failed row(s)
                                            </summary>

                                            <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs">
                                                {bulkResult.data.failed.map((f, i) => (
                                                    <li key={i} className="rounded bg-white/50 px-2 py-1">
                                                        Row {f.row}
                                                        {f.code ? ` (${f.code})` : ""}:{" "}
                                                        {Array.isArray(f.missing)
                                                            ? `Missing: ${f.missing.join(", ")}`
                                                            : f.error}
                                                    </li>
                                                ))}
                                            </ul>
                                        </details>
                                    )}
                                </div>
                            )}

                            <p className="text-sm text-gray-600">
                                Columns:{" "}
                                <code className="rounded bg-gray-100 px-1 py-0.5 text-xs">
                                    No, Code, Name, Sex, Course, Year, CP Nos, Email
                                </code>
                                <br />
                                <span className="text-xs text-gray-500">No ay auto-generate (pangako na walang duplicate)</span>
                            </p>

                            <p className="text-xs text-gray-500">
                                💡 Ang header row ay awtomatikong hinahanap, at ang mga column ay
                                kinukuha ayon sa pangalan (kahit ano ang pagkakasunod-sunod). Ang{" "}
                                <code>CP Nos and Email</code> na pinagsama sa iisang column ay
                                hinahati rin.
                            </p>

                            <p className="text-xs text-gray-500">
                                ⚠️ Required columns: <code>Code</code> at <code>Name</code>.
                            </p>

                            <input
                                ref={bulkFileRef}
                                type="file"
                                accept=".csv,text/csv,.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                                onChange={handleBulkFileChange}
                                disabled={bulkUploading}
                                className="block w-full text-sm text-gray-700 file:mr-4 file:rounded-lg file:border-0 file:bg-blue-700 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-blue-800 disabled:opacity-50"
                            />

                            {bulkUploading && bulkProgress && (
                                <div className="space-y-2">
                                    <p className="text-sm text-blue-700">
                                        Uploading {bulkProgress.current} of {bulkProgress.total}...
                                    </p>

                                    <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200">
                                        <div
                                            className="h-full bg-blue-700 transition-all"
                                            style={{
                                                width: `${
                                                    (bulkProgress.current / bulkProgress.total) * 100
                                                }%`,
                                            }}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="flex justify-end border-t border-gray-200 px-6 py-4">
                            <button
                                type="button"
                                disabled={bulkUploading}
                                onClick={closeBulkModal}
                                className="rounded-lg bg-gray-100 px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-200 disabled:opacity-50"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <style>{`
        .form-input {
          width: 100%;
          border: 1px solid #d1d5db;
          border-radius: 8px;
          padding: 10px 12px;
          font-size: 14px;
          outline: none;
          background: white;
          color: #374151;
        }
        .form-input:focus {
          border-color: #2563eb;
          box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.12);
        }
        .form-input:disabled {
          background: #f3f4f6;
          cursor: not-allowed;
        }
      `}</style>
        </div>
    );
};

// =========================================================
// SMALL COMPONENTS
// =========================================================
const TONES = {
    blue: "bg-blue-100 text-blue-700",
    green: "bg-green-100 text-green-700",
    indigo: "bg-indigo-100 text-indigo-700",
    pink: "bg-pink-100 text-pink-700",
};

const StatCard = ({ label, value, icon, tone = "blue" }) => (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between">
            <div>
                <p className="text-sm text-gray-500">{label}</p>
                <h2 className="mt-2 text-2xl font-bold text-gray-800">{value}</h2>
            </div>
            <div className={`rounded-lg p-3 ${TONES[tone]}`}>{icon}</div>
        </div>
    </div>
);

const FormField = ({ label, children }) => (
    <div>
        <label className="mb-1.5 block text-sm font-medium text-gray-700">{label}</label>
        {children}
    </div>
);

const DetailField = ({ label, value }) => (
    <div>
        <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-400">{label}</p>
        <p className="break-words text-sm font-medium text-gray-800">{value || "—"}</p>
    </div>
);

export default StudentManagement;