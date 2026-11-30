import React, {
    createContext,
    useState,
    useContext,
    useEffect,
    useCallback,
} from "react";
import { AuthContext } from "../AuthContext";
import axiosInstance from "../../components/ReusableFolder/axiosInstance";

export const UserDisplayContext = createContext();

const BASE_URL = import.meta.env.VITE_REACT_APP_BACKEND_BASEURL;

// Roles that support switching
const SWITCHABLE_ROLES = ["panelist", "adviser"];

// Eksaktong fields: No, Code, Name, Sex, Course, Year, CP Nos, Email
const DEFAULT_STUDENT_FILTERS = {
    code: "",
    departmentId: "",
    year: "",
    sex: "",
    course: "",
};

export const UserDisplayProvider = ({ children }) => {
    const { authToken } = useContext(AuthContext);

    const [customError, setCustomError] = useState("");
    const [loading, setLoading] = useState(true);

    // =========================================================
    // USER STATES
    // =========================================================
    const [userdata, setUsers] = useState([]);
    const [totalUserCount, setTotalUserCount] = useState(0);
    const [searchQuery, setSearchQuery] = useState("");
    const [totalPages, setTotalPages] = useState(0);
    const [currentPage, setCurrentPage] = useState(1);
    const [rowsPerPage, setRowsPerPage] = useState(10);

    // =========================================================
    // STUDENT STATES
    // =========================================================
    const [students, setStudents] = useState([]);
    const [studentsLoading, setStudentsLoading] = useState(false);
    const [studentTotalCount, setStudentTotalCount] = useState(0);
    const [studentTotalPages, setStudentTotalPages] = useState(0);
    const [studentCurrentPage, setStudentCurrentPage] = useState(1);
    const [studentRowsPerPage, setStudentRowsPerPage] = useState(10);
    const [studentSearchQuery, setStudentSearchQuery] = useState("");
    const [studentError, setStudentError] = useState("");
    const [studentStatistics, setStudentStatistics] = useState({});
    const [studentFilters, setStudentFilters] = useState(DEFAULT_STUDENT_FILTERS);

    // =========================================================
    // ADVISER STATES
    // =========================================================
    const [advisers, setAdvisers] = useState([]);
    const [advisersLoading, setAdvisersLoading] = useState(false);
    const [advisersError, setAdvisersError] = useState("");

    // =========================================================
    // USER FILTER STATES
    // =========================================================
    const [roleFilter, setRoleFilter] = useState("");
    const [departmentFilter, setDepartmentFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");

    // =========================================================
    // HELPER — NORMALIZE SELECTED ROLES
    // =========================================================
    const normalizeSelectedRoles = (rawSelected, currentRole) => {
        const arr = Array.isArray(rawSelected)
            ? rawSelected
            : rawSelected
            ? [rawSelected]
            : [];

        const clean = [
            ...new Set(
                arr
                    .map((r) => String(r).trim().toLowerCase())
                    .filter((r) => SWITCHABLE_ROLES.includes(r))
            ),
        ];

        const role = String(currentRole || "").toLowerCase();

        if (SWITCHABLE_ROLES.includes(role) && !clean.includes(role)) {
            clean.push(role);
        }

        return clean;
    };

    const isOk = (data) => data?.success === true || data?.status === "success";

    // =========================================================
    // CREATE — ADD USER
    // =========================================================
    const AddUser = useCallback(
        async (values) => {
            try {
                const roleValue = String(values.role || "student").trim().toLowerCase();

                const studentIDValue = String(values.studentID || values.studentId || "")
                    .trim()
                    .toUpperCase();

                if (roleValue === "student" && !studentIDValue) {
                    const message = "Student ID is required for student registration.";
                    setCustomError(message);
                    return { success: false, error: message };
                }

                const formData = new FormData();

                formData.append("first_name", values.first_name || "");
                formData.append("last_name", values.last_name || "");
                formData.append("middle_name", values.middle_name || "");
                formData.append("suffix", values.suffix || "");
                formData.append("username", values.username || values.email || "");
                formData.append("email", values.email || "");
                formData.append("role", roleValue);
                formData.append("password", values.password || "");
                formData.append("confirmPassword", values.confirmPassword || "");
                formData.append("departmentId", values.departmentId || values.department || "");

                if (roleValue === "student") {
                    formData.append("studentID", studentIDValue);
                }
                if (values.referralCode) formData.append("referralCode", values.referralCode);
                if (values.address) formData.append("address", values.address);
                if (values.contactNumber) formData.append("contactNumber", values.contactNumber);
                if (values.avatar) formData.append("avatar", values.avatar);
                if (values.statusAccount) formData.append("statusAccount", values.statusAccount);
                if (values.status) formData.append("status", values.status);

                normalizeSelectedRoles(values.selectedrole, roleValue).forEach((r) => {
                    formData.append("selectedrole", r);
                });

                const response = await axiosInstance.post(
                    `${BASE_URL}/api/v1/authentication/signup`,
                    formData,
                    {
                        withCredentials: true,
                        headers: {
                            Authorization: `Bearer ${authToken}`,
                            "Content-Type": "multipart/form-data",
                        },
                    }
                );

                if (response.data?.success === true) {
                    return { success: true, data: response.data.data };
                }

                const message = response.data?.message || "Failed to add user.";
                setCustomError(message);
                return { success: false, error: message };
            } catch (error) {
                const message =
                    error.response?.data?.message ||
                    error.response?.data?.error ||
                    error.message ||
                    "Something went wrong.";

                console.error("Error adding user:", error);
                setCustomError(message);
                return { success: false, error: message };
            }
        },
        [authToken]
    );

    // =========================================================
    // READ — FETCH USERS DATA
    // =========================================================
    const FetchUsersData = useCallback(
        async (filters = {}) => {
            if (!authToken) return;

            try {
                const params = {
                    page: filters.page || currentPage,
                    limit: filters.limit || rowsPerPage,
                };

                if (filters.search || searchQuery) params.search = filters.search || searchQuery;
                if (filters.role || roleFilter) params.role = filters.role || roleFilter;
                if (filters.departmentId || departmentFilter) {
                    params.departmentId = filters.departmentId || departmentFilter;
                }
                if (filters.statusAccount || statusFilter) {
                    params.statusAccount = filters.statusAccount || statusFilter;
                }

                const response = await axiosInstance.get(`${BASE_URL}/api/v1/userStudent`, {
                    params,
                    withCredentials: true,
                    headers: {
                        Authorization: `Bearer ${authToken}`,
                        "Cache-Control": "no-cache",
                    },
                });

                const userData = response.data.data;
                const pagination = response.data.pagination || {};

                setUsers(userData || []);
                // totalCount ang ibinabalik ng backend (hindi totalUser)
                setTotalUserCount(pagination.totalCount ?? pagination.totalUser ?? 0);
                setTotalPages(pagination.totalPages || 0);
                setCurrentPage(pagination.currentPage || 1);
                setRowsPerPage(pagination.limit || rowsPerPage);

                return { success: true, data: userData };
            } catch (error) {
                console.error("Error fetching users:", error);
                return { success: false, error: error.message };
            } finally {
                setLoading(false);
            }
        },
        [authToken, currentPage, rowsPerPage, searchQuery, roleFilter, departmentFilter, statusFilter]
    );

    // =========================================================
    // STUDENT — FETCH
    // =========================================================
    const FetchStudents = useCallback(
        async (filters = {}) => {
            if (!authToken) return;

            setStudentsLoading(true);
            setStudentError("");

            try {
                const params = {
                    page: filters.page || studentCurrentPage,
                    limit: filters.limit || studentRowsPerPage,
                };

                const search =
                    filters.search !== undefined ? filters.search : studentSearchQuery;

                if (search) params.search = search;

                const activeFilters = { ...studentFilters, ...filters };

                if (activeFilters.code) params.code = activeFilters.code;
                if (activeFilters.departmentId) params.departmentId = activeFilters.departmentId;
                if (activeFilters.year) params.year = activeFilters.year;
                if (activeFilters.sex) params.sex = activeFilters.sex;
                if (activeFilters.course) params.course = activeFilters.course;

                const response = await axiosInstance.get(
                    `${BASE_URL}/api/v1/userStudent/students`,
                    {
                        params,
                        withCredentials: true,
                        headers: {
                            Authorization: `Bearer ${authToken}`,
                            "Cache-Control": "no-cache",
                        },
                    }
                );

                const studentData = response.data?.data || [];
                const pagination = response.data?.pagination || {};

                setStudents(studentData);

                // totalCount ang ibinabalik ng controller
                setStudentTotalCount(
                    pagination.totalCount ?? pagination.totalStudents ?? pagination.total ?? 0
                );
                setStudentTotalPages(pagination.totalPages || 0);
                setStudentCurrentPage(pagination.currentPage || pagination.page || 1);
                setStudentRowsPerPage(pagination.limit || studentRowsPerPage);
                setStudentStatistics(response.data?.statistics || {});

                return {
                    success: true,
                    data: studentData,
                    pagination,
                    statistics: response.data?.statistics || {},
                };
            } catch (error) {
                const message =
                    error.response?.data?.message ||
                    error.response?.data?.error ||
                    error.message ||
                    "Failed to fetch students.";

                console.error("Error fetching students:", error);
                setStudentError(message);
                return { success: false, error: message };
            } finally {
                setStudentsLoading(false);
            }
        },
        [authToken, studentCurrentPage, studentRowsPerPage, studentSearchQuery, studentFilters]
    );

    // =========================================================
    // STUDENT — BULK UPLOAD
    // =========================================================
    // Hindi nagre-refresh dito; ang component ang nagfe-fetch pagkatapos
    // ng lahat ng batches (para hindi mag-refetch kada chunk).
    const Uploadbulk = useCallback(
        async (studentRecords) => {
            if (!authToken) {
                return { success: false, error: "Authentication token is missing." };
            }

            if (!Array.isArray(studentRecords) || studentRecords.length === 0) {
                return { success: false, error: "Please provide student records." };
            }

            try {
                const response = await axiosInstance.post(
                    `${BASE_URL}/api/v1/userStudent/students/bulk-upload`,
                    { students: studentRecords },
                    {
                        withCredentials: true,
                        headers: { Authorization: `Bearer ${authToken}` },
                    }
                );

                if (isOk(response.data)) {
                    return {
                        success: true,
                        data: response.data?.data,
                        message: response.data?.message || "Bulk student upload completed.",
                    };
                }

                const message = response.data?.message || "Bulk student upload failed.";
                setStudentError(message);
                return { success: false, error: message, data: response.data?.data };
            } catch (error) {
                const message =
                    error.response?.data?.message ||
                    error.response?.data?.error ||
                    error.message ||
                    "Bulk student upload failed.";

                console.error("Error uploading students:", error);
                setStudentError(message);
                return { success: false, error: message, data: error.response?.data?.data };
            }
        },
        [authToken]
    );

    // =========================================================
    // STUDENT — CREATE / UPDATE / DELETE
    // =========================================================
    // Routes (i-adjust kung iba ang sa'yo):
    //   POST   /api/v1/userStudent/students
    //   PATCH  /api/v1/userStudent/students/:id
    //   DELETE /api/v1/userStudent/students/:id
    const studentRequest = useCallback(
        async (method, path, body, fallback) => {
            try {
                const response = await axiosInstance({
                    method,
                    url: `${BASE_URL}/api/v1/userStudent/students${path}`,
                    data: body,
                    withCredentials: true,
                    headers: { Authorization: `Bearer ${authToken}` },
                });

                if (isOk(response.data)) {
                    return { success: true, data: response.data?.data };
                }

                return { success: false, message: response.data?.message || fallback };
            } catch (error) {
                return {
                    success: false,
                    message: error.response?.data?.message || error.message || fallback,
                };
            }
        },
        [authToken]
    );

    const createStudent = useCallback(
        (payload) => studentRequest("post", "", payload, "Failed to create student."),
        [studentRequest]
    );

    const updateStudent = useCallback(
        (id, payload) => studentRequest("patch", `/${id}`, payload, "Failed to update student."),
        [studentRequest]
    );

    const deleteStudent = useCallback(
        (id) => studentRequest("delete", `/${id}`, undefined, "Failed to delete student."),
        [studentRequest]
    );

    // =========================================================
    // STUDENT — SEARCH / PAGINATION / FILTERS
    // =========================================================
    const handleStudentSearch = useCallback((query) => {
        setStudentSearchQuery(query);
        setStudentCurrentPage(1);
    }, []);

    const handleStudentPageChange = useCallback((page) => {
        setStudentCurrentPage(page);
    }, []);

    const handleStudentRowsPerPage = useCallback((limit) => {
        setStudentRowsPerPage(Number(limit));
        setStudentCurrentPage(1);
    }, []);

    const UpdateStudentFilters = useCallback((filters = {}) => {
        setStudentFilters((prev) => ({ ...prev, ...filters }));
        setStudentCurrentPage(1);
    }, []);

    const ResetStudentFilters = useCallback(() => {
        setStudentFilters(DEFAULT_STUDENT_FILTERS);
        setStudentSearchQuery("");
        setStudentCurrentPage(1);
    }, []);

    // =========================================================
    // FETCH ADVISERS
    // =========================================================
    const FetchAdvisers = useCallback(
        async (groupId = null) => {
            if (!authToken) return;

            setAdvisersLoading(true);
            setAdvisersError("");

            try {
                const params = {};
                if (groupId) params.groupId = groupId;

                const response = await axiosInstance.get(
                    `${BASE_URL}/api/v1/userStudent/userdropdown`,
                    {
                        params,
                        withCredentials: true,
                        headers: { Authorization: `Bearer ${authToken}` },
                    }
                );

                if (isOk(response.data)) {
                    setAdvisers(response.data.data || []);
                    return { success: true, data: response.data.data };
                }

                const message = response.data?.message || "Failed to fetch advisers.";
                setAdvisersError(message);
                return { success: false, error: message };
            } catch (error) {
                const message =
                    error.response?.data?.message ||
                    error.response?.data?.error ||
                    error.message ||
                    "Failed to fetch advisers.";

                console.error("Error fetching advisers:", error);
                setAdvisersError(message);
                return { success: false, error: message };
            } finally {
                setAdvisersLoading(false);
            }
        },
        [authToken]
    );

    // =========================================================
    // UPDATE USER
    // =========================================================
    const UpdateUser = useCallback(
        async (dataID, values) => {
            try {
                const formData = new FormData();

                formData.append("first_name", values.first_name || "");
                formData.append("last_name", values.last_name || "");
                formData.append("middle_name", values.middle_name || "");
                formData.append("suffix", values.suffix || "");
                formData.append("email", values.email || "");
                formData.append("role", values.role || "");
                formData.append("laboratoryId", values.laboratoryId || "");

                const deptId = values.departmentId || values.department || "";
                if (deptId) formData.append("departmentId", deptId);

                if (values.statusAccount) formData.append("statusAccount", values.statusAccount);
                if (values.status) formData.append("status", values.status);

                if (values.avatar && typeof values.avatar !== "string") {
                    formData.append("avatar", values.avatar);
                }

                normalizeSelectedRoles(values.selectedrole, values.role).forEach((r) => {
                    formData.append("selectedrole", r);
                });

                if (values.password) {
                    formData.append("password", values.password);
                    formData.append("confirmPassword", values.confirmPassword || "");
                }

                const response = await axiosInstance.patch(
                    `${BASE_URL}/api/v1/authentication/User/${dataID}`,
                    formData,
                    {
                        withCredentials: true,
                        headers: {
                            Authorization: `Bearer ${authToken}`,
                            "Content-Type": "multipart/form-data",
                        },
                    }
                );

                if (isOk(response.data)) {
                    await FetchUsersData();
                    return { success: true, data: response.data.data };
                }

                const message = response.data?.message || "Failed to update user.";
                setCustomError(message);
                return { success: false, error: message };
            } catch (error) {
                const message =
                    error.response?.data?.message ||
                    error.response?.data?.error ||
                    error.message ||
                    "Something went wrong.";

                console.error("Error updating user:", error);
                setCustomError(message);
                return { success: false, error: message };
            }
        },
        [authToken, FetchUsersData]
    );

    // =========================================================
    // DELETE USER
    // =========================================================
    const DeleteUser = useCallback(
        async (userId) => {
            try {
                const response = await axiosInstance.delete(`${BASE_URL}/api/v1/User/${userId}`, {
                    withCredentials: true,
                    headers: { Authorization: `Bearer ${authToken}` },
                });

                if (isOk(response.data)) {
                    setUsers((prev) => prev.filter((user) => user._id !== userId));
                    await FetchUsersData();
                    return { success: true };
                }

                const message = response.data?.message || "Failed to delete user.";
                setCustomError(message);
                return { success: false, error: message };
            } catch (error) {
                const message =
                    error.response?.data?.message ||
                    error.response?.data?.error ||
                    error.message ||
                    "Failed to delete user.";

                console.error("Error deleting user:", error);
                setCustomError(message);
                return { success: false, error: message };
            }
        },
        [authToken, FetchUsersData]
    );

    // =========================================================
    // USER SEARCH / PAGINATION
    // =========================================================
    const handleSearch = useCallback((query) => {
        setSearchQuery(query);
        setCurrentPage(1);
    }, []);

    const handlePageChange = useCallback((page) => {
        setCurrentPage(page);
    }, []);

    // =========================================================
    // INITIAL FETCH
    // =========================================================
    useEffect(() => {
        if (!authToken) {
            setLoading(false);
            return;
        }

        const fetchAllData = async () => {
            setLoading(true);

            try {
                await Promise.all([FetchUsersData(), FetchStudents(), FetchAdvisers()]);
            } catch (error) {
                console.error("Error fetching initial data:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchAllData();

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [authToken]);

    // =========================================================
    // REFRESH USERS
    // =========================================================
    useEffect(() => {
        if (authToken) FetchUsersData();

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentPage, searchQuery, authToken]);

    // =========================================================
    // REFRESH STUDENTS
    // =========================================================
    useEffect(() => {
        if (authToken) FetchStudents();

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [studentCurrentPage, studentSearchQuery, studentRowsPerPage, studentFilters, authToken]);

    // =========================================================
    // CONTEXT PROVIDER
    // =========================================================
    return (
        <UserDisplayContext.Provider
            value={{
                // USER DATA
                userdata,
                DeleteUser,
                UpdateUser,
                totalUserCount,
                FetchUsersData,
                AddUser,
                loading,
                searchQuery,
                setSearchQuery: handleSearch,
                currentPage,
                totalPages,
                setCurrentPage: handlePageChange,
                rowsPerPage,
                setRowsPerPage,
                handleSearch,
                handlePageChange,
                customError,

                // USER FILTERS
                roleFilter,
                setRoleFilter,
                departmentFilter,
                setDepartmentFilter,
                statusFilter,
                setStatusFilter,

                // ADVISERS
                advisers,
                advisersLoading,
                advisersError,
                FetchAdvisers,

                // STUDENT DATA
                students,
                studentsLoading,
                studentTotalCount,
                studentTotalPages,
                studentCurrentPage,
                studentRowsPerPage,
                studentSearchQuery,
                studentError,
                studentStatistics,

                // STUDENT CONTROLLERS
                FetchStudents,
                Uploadbulk,
                createStudent,
                updateStudent,
                deleteStudent,

                // STUDENT SEARCH / PAGINATION
                setStudentSearchQuery: handleStudentSearch,
                handleStudentSearch,
                setStudentCurrentPage: handleStudentPageChange,
                handleStudentPageChange,
                setStudentRowsPerPage: handleStudentRowsPerPage,
                handleStudentRowsPerPage,

                // STUDENT FILTERS
                studentFilters,
                UpdateStudentFilters,
                ResetStudentFilters,
                setStudentFilters,
            }}
        >
            {children}
        </UserDisplayContext.Provider>
    );
};