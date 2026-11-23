
import React, { useState, useEffect } from 'react';
import {
    X,
    UserPlus,
    Pencil,
    Loader2,
    Eye,
    EyeOff,
} from 'lucide-react';

// ============================================================
// ROLE MAPPING
// DISPLAY ROLE -> BACKEND ROLE
// ============================================================

const roleMapToBackend = {
    Student: 'student',
    'Subject Instructor': 'subject_instructor',
    Secretariat: 'panelist',
    Adviser: 'adviser',
    Admin: 'admin',
};

// ============================================================
// BACKEND ROLE -> DISPLAY ROLE
// ============================================================

const roleMapToDisplay = {
    student: 'Student',
    subject_instructor: 'Subject Instructor',
    panelist: 'Secretariat',
    adviser: 'Adviser',
    admin: 'Admin',
};

// ============================================================
// EMPTY FORM
// ============================================================

const EMPTY_FORM = {
    firstName: '',
    middleName: '',
    lastName: '',
    suffix: '',
    email: '',
    role: 'Student',
    department: '',
    status: 'Active',
    password: '',
    confirmPassword: '',
};

export default function AddUserModal({
    isOpen,
    onClose,
    departments,
    onSubmit,
    isSaving,
    isEditMode = false,
    initialData = null,
}) {
    const [formData, setFormData] = useState(EMPTY_FORM);

    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    // ============================================================
    // PREFILL FORM WHEN EDITING
    // ============================================================

    useEffect(() => {
        if (isOpen && isEditMode && initialData) {
            const backendRole = (
                initialData.roleBackend ||
                initialData.rawData?.role ||
                'student'
            ).toLowerCase().trim();

            const displayRole =
                roleMapToDisplay[backendRole] ||
                initialData.role ||
                'Student';

            setFormData({
                firstName: initialData.firstName || '',
                middleName: initialData.middleName || '',
                lastName: initialData.lastName || '',
                suffix: initialData.suffix || '',
                email: initialData.email || '',
                role: displayRole,
                department: initialData.departmentId || '',
                status: initialData.status || 'Active',
                password: '',
                confirmPassword: '',
            });
        } else if (isOpen && !isEditMode) {
            setFormData(EMPTY_FORM);
        }

        setShowPassword(false);
        setShowConfirmPassword(false);

    }, [isOpen, isEditMode, initialData]);

    if (!isOpen) return null;

    // ============================================================
    // RESET FORM
    // ============================================================

    const resetForm = () => {
        setFormData(EMPTY_FORM);
        setShowPassword(false);
        setShowConfirmPassword(false);
    };

    const handleClose = () => {
        if (isSaving) return;

        resetForm();
        onClose();
    };

    // ============================================================
    // NAME INPUT VALIDATION
    // LETTERS, SPACES, HYPHEN AND APOSTROPHE ONLY
    // ============================================================

    const handleNameChange = (field, value) => {
        const filteredValue = value.replace(
            /[^a-zA-ZÀ-ÿ\s'-]/g,
            ''
        );

        setFormData((prev) => ({
            ...prev,
            [field]: filteredValue,
        }));
    };

    // ============================================================
    // HANDLE ROLE CHANGE
    // ============================================================

    const handleRoleChange = (displayRole) => {
        setFormData((prev) => ({
            ...prev,
            role: displayRole,
        }));
    };

    // ============================================================
    // HANDLE SUBMIT
    // ============================================================

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (isSaving) return;

        // Required field validation
        if (
            !formData.firstName.trim() ||
            !formData.lastName.trim() ||
            !formData.department ||
            (!isEditMode && !formData.email)
        ) {
            onSubmit(
                {
                    success: false,
                    error: 'Please fill in all required fields.',
                },
                formData
            );

            return;
        }

        // Password validation - Add mode
        if (!isEditMode) {
            if (
                !formData.password ||
                formData.password.length < 8
            ) {
                onSubmit(
                    {
                        success: false,
                        error: 'Password must be at least 8 characters long.',
                    },
                    formData
                );

                return;
            }

            if (formData.password !== formData.confirmPassword) {
                onSubmit(
                    {
                        success: false,
                        error: 'Passwords do not match.',
                    },
                    formData
                );

                return;
            }
        }

        // Password validation - Edit mode
        else if (
            formData.password ||
            formData.confirmPassword
        ) {
            if (formData.password.length < 8) {
                onSubmit(
                    {
                        success: false,
                        error: 'Password must be at least 8 characters long.',
                    },
                    formData
                );

                return;
            }

            if (formData.password !== formData.confirmPassword) {
                onSubmit(
                    {
                        success: false,
                        error: 'Passwords do not match.',
                    },
                    formData
                );

                return;
            }
        }

        // ========================================================
        // BACKEND ROLE
        // ========================================================

        const username = formData.email
            ? formData.email.split('@')[0]
            : initialData?.username || '';

        const backendRole =
            roleMapToBackend[formData.role] || 'student';

        // ========================================================
        // PAYLOAD
        // ========================================================

        const payload = {
            username,

            first_name: formData.firstName.trim(),
            middle_name: formData.middleName.trim(),
            last_name: formData.lastName.trim(),
            suffix: formData.suffix || '',

            email: formData.email,

            // Secretariat is stored as panelist
            role: backendRole,

            // Role switching removed
            selectedrole: [],

            statusAccount:
                formData.status === 'Active'
                    ? 'approved'
                    : 'pending',

            isVerified: false,

            isActive: formData.status === 'Active',

            gender: '',
            laboratoryId: '',

            department: formData.department,

            status: formData.status,
        };

        // Password handling
        if (!isEditMode) {
            payload.password = formData.password;
            payload.confirmPassword = formData.confirmPassword;
        } else if (formData.password) {
            payload.password = formData.password;
            payload.confirmPassword = formData.confirmPassword;
        }

        // ========================================================
        // SUBMIT
        // ========================================================

        const result = await onSubmit(payload, formData);

        if (result?.success) {
            resetForm();
        }
    };

    // ============================================================
    // RENDER
    // ============================================================

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-blue-950/60 backdrop-blur-sm animate-fadeIn">

            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-blue-200 relative max-h-[90vh] overflow-y-auto">

                {/* CLOSE BUTTON */}
                <button
                    onClick={handleClose}
                    disabled={isSaving}
                    className="absolute top-4 right-4 p-2 text-blue-400 hover:text-blue-700 hover:bg-blue-50 rounded-xl transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    <X className="w-5 h-5" />
                </button>

                {/* HEADER */}
                <div className="flex items-center gap-3 border-b-2 border-yellow-400 pb-3 mb-4">

                    <span className="p-2 bg-blue-900 text-yellow-300 rounded-xl shadow-sm">
                        {isEditMode ? (
                            <Pencil className="w-5 h-5" />
                        ) : (
                            <UserPlus className="w-5 h-5" />
                        )}
                    </span>

                    <div>
                        <h3 className="text-lg font-bold text-blue-950">
                            {isEditMode ? 'Update User' : 'Add New User'}
                        </h3>

                        <p className="text-xs text-blue-600">
                            {isEditMode
                                ? 'Update the details for this account.'
                                : 'Fill in details to add a new account.'}
                        </p>
                    </div>

                </div>

                <form
                    onSubmit={handleSubmit}
                    className="space-y-4 text-xs"
                >

                    {/* FIRST NAME AND MIDDLE NAME */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                        {/* FIRST NAME */}
                        <div>
                            <label className="block font-semibold text-blue-800 mb-1">
                                First Name <span className="text-red-500">*</span>
                            </label>

                            <input
                                type="text"
                                required
                                disabled={isSaving}
                                placeholder="e.g. Juan"
                                value={formData.firstName}
                                onChange={(e) =>
                                    handleNameChange(
                                        'firstName',
                                        e.target.value
                                    )
                                }
                                className="w-full px-3 py-2 bg-blue-50 border border-blue-200 rounded-xl text-blue-900 placeholder:text-blue-400 outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 focus:bg-white disabled:opacity-60 disabled:cursor-not-allowed"
                            />
                        </div>

                        {/* MIDDLE NAME */}
                        <div>
                            <label className="block font-semibold text-blue-800 mb-1">
                                Middle Name
                            </label>

                            <input
                                type="text"
                                disabled={isSaving}
                                placeholder="e.g. Santos"
                                value={formData.middleName}
                                onChange={(e) =>
                                    handleNameChange(
                                        'middleName',
                                        e.target.value
                                    )
                                }
                                className="w-full px-3 py-2 bg-blue-50 border border-blue-200 rounded-xl text-blue-900 placeholder:text-blue-400 outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 focus:bg-white disabled:opacity-60 disabled:cursor-not-allowed"
                            />
                        </div>

                    </div>

                    {/* LAST NAME AND SUFFIX */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">

                        {/* LAST NAME */}
                        <div className="sm:col-span-2">
                            <label className="block font-semibold text-blue-800 mb-1">
                                Last Name <span className="text-red-500">*</span>
                            </label>

                            <input
                                type="text"
                                required
                                disabled={isSaving}
                                placeholder="e.g. dela Cruz"
                                value={formData.lastName}
                                onChange={(e) =>
                                    handleNameChange(
                                        'lastName',
                                        e.target.value
                                    )
                                }
                                className="w-full px-3 py-2 bg-blue-50 border border-blue-200 rounded-xl text-blue-900 placeholder:text-blue-400 outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 focus:bg-white disabled:opacity-60 disabled:cursor-not-allowed"
                            />
                        </div>

                        {/* SUFFIX */}
                        <div>
                            <label className="block font-semibold text-blue-800 mb-1">
                                Suffix
                            </label>

                            <select
                                disabled={isSaving}
                                value={formData.suffix}
                                onChange={(e) =>
                                    setFormData({
                                        ...formData,
                                        suffix: e.target.value,
                                    })
                                }
                                className="w-full px-3 py-2 bg-blue-50 border border-blue-200 rounded-xl text-blue-900 outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                <option value="">None</option>
                                <option value="Jr.">Jr.</option>
                                <option value="Sr.">Sr.</option>
                                <option value="III">III</option>
                                <option value="IV">IV</option>
                                <option value="V">V</option>
                            </select>
                        </div>

                    </div>

                    {/* EMAIL */}
                    <div>
                        <label className="block font-semibold text-blue-800 mb-1">
                            Email Address

                            {!isEditMode && (
                                <span className="text-red-500"> *</span>
                            )}

                            {isEditMode && (
                                <span className="ml-2 text-[10px] font-normal italic text-blue-500">
                                    (cannot be changed)
                                </span>
                            )}
                        </label>

                        <input
                            type="email"
                            required={!isEditMode}
                            readOnly={isEditMode}
                            disabled={isSaving}
                            placeholder="juan@example.com"
                            value={formData.email}
                            onChange={(e) =>
                                setFormData({
                                    ...formData,
                                    email: e.target.value,
                                })
                            }
                            className={`w-full px-3 py-2 border rounded-xl text-blue-900 placeholder:text-blue-400 outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition ${
                                isEditMode
                                    ? 'bg-blue-100 border-blue-200 cursor-not-allowed opacity-70'
                                    : 'bg-blue-50 border-blue-200 focus:bg-white disabled:opacity-60 disabled:cursor-not-allowed'
                            }`}
                        />
                    </div>

                    {/* PASSWORD FIELDS */}
                    {!isEditMode && (
                        <>

                            {/* PASSWORD */}
                            <div>
                                <label className="block font-semibold text-blue-800 mb-1">
                                    Password <span className="text-red-500">*</span>
                                </label>

                                <div className="relative">
                                    <input
                                        type={showPassword ? 'text' : 'password'}
                                        required
                                        disabled={isSaving}
                                        placeholder="Minimum 8 characters"
                                        value={formData.password}
                                        onChange={(e) =>
                                            setFormData({
                                                ...formData,
                                                password: e.target.value,
                                            })
                                        }
                                        className="w-full px-3 py-2 pr-10 bg-blue-50 border border-blue-200 rounded-xl text-blue-900 placeholder:text-blue-400 outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 focus:bg-white disabled:opacity-60 disabled:cursor-not-allowed"
                                    />

                                    <button
                                        type="button"
                                        tabIndex={-1}
                                        onClick={() =>
                                            setShowPassword((v) => !v)
                                        }
                                        disabled={isSaving}
                                        aria-label={
                                            showPassword
                                                ? 'Hide password'
                                                : 'Show password'
                                        }
                                        className="absolute inset-y-0 right-0 flex items-center px-3 text-blue-500 hover:text-blue-800 transition disabled:opacity-50"
                                    >
                                        {showPassword ? (
                                            <Eye className="w-4 h-4" />
                                        ) : (
                                            <EyeOff className="w-4 h-4" />
                                        )}
                                    </button>
                                </div>
                            </div>

                            {/* CONFIRM PASSWORD */}
                            <div>
                                <label className="block font-semibold text-blue-800 mb-1">
                                    Confirm Password <span className="text-red-500">*</span>
                                </label>

                                <div className="relative">
                                    <input
                                        type={showConfirmPassword ? 'text' : 'password'}
                                        required
                                        disabled={isSaving}
                                        placeholder="Re-enter password"
                                        value={formData.confirmPassword}
                                        onChange={(e) =>
                                            setFormData({
                                                ...formData,
                                                confirmPassword: e.target.value,
                                            })
                                        }
                                        className="w-full px-3 py-2 pr-10 bg-blue-50 border border-blue-200 rounded-xl text-blue-900 placeholder:text-blue-400 outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 focus:bg-white disabled:opacity-60 disabled:cursor-not-allowed"
                                    />

                                    <button
                                        type="button"
                                        tabIndex={-1}
                                        onClick={() =>
                                            setShowConfirmPassword((v) => !v)
                                        }
                                        disabled={isSaving}
                                        aria-label={
                                            showConfirmPassword
                                                ? 'Hide password'
                                                : 'Show password'
                                        }
                                        className="absolute inset-y-0 right-0 flex items-center px-3 text-blue-500 hover:text-blue-800 transition disabled:opacity-50"
                                    >
                                        {showConfirmPassword ? (
                                            <Eye className="w-4 h-4" />
                                        ) : (
                                            <EyeOff className="w-4 h-4" />
                                        )}
                                    </button>
                                </div>
                            </div>

                        </>
                    )}

                    {/* ROLE AND DEPARTMENT */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                        {/* ROLE */}
                        <div>
                            <label className="block font-semibold text-blue-800 mb-1">
                                Role <span className="text-red-500">*</span>
                            </label>

                            <select
                                disabled={isSaving}
                                value={formData.role}
                                onChange={(e) =>
                                    handleRoleChange(e.target.value)
                                }
                                className="w-full px-3 py-2 bg-blue-50 border border-blue-200 rounded-xl outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 font-medium text-blue-900 disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                <option value="Student">Student</option>
                                <option value="Subject Instructor">
                                    Subject Instructor
                                </option>
                                <option value="Secretariat">
                                    Secretariat
                                </option>
                                <option value="Adviser">Adviser</option>
                                <option value="Admin">Admin</option>
                            </select>
                        </div>

                        {/* DEPARTMENT */}
                        <div>
                            <label className="block font-semibold text-blue-800 mb-1">
                                Department <span className="text-red-500">*</span>
                            </label>

                            <select
                                required
                                disabled={isSaving}
                                value={formData.department}
                                onChange={(e) =>
                                    setFormData({
                                        ...formData,
                                        department: e.target.value,
                                    })
                                }
                                className="w-full px-3 py-2 bg-blue-50 border border-blue-200 rounded-xl text-blue-900 outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                <option value="">Select Department</option>

                                {departments.map((dept) => (
                                    <option
                                        key={dept._id}
                                        value={dept._id}
                                    >
                                        {dept.departmentName}{' '}
                                        {dept.departmentCode &&
                                            `(${dept.departmentCode})`}
                                    </option>
                                ))}
                            </select>
                        </div>

                    </div>

                    {/* ACTION BUTTONS */}
                    <div className="flex justify-end gap-2 pt-3 border-t border-blue-100">

                        <button
                            type="button"
                            disabled={isSaving}
                            onClick={handleClose}
                            className="px-4 py-2 font-medium text-blue-800 hover:bg-blue-100 rounded-xl transition disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            Cancel
                        </button>

                        <button
                            type="submit"
                            disabled={isSaving}
                            className="flex items-center gap-2 px-5 py-2 font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-xl shadow-md transition disabled:opacity-60 disabled:cursor-wait"
                        >
                            {isSaving ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    {isEditMode ? 'Updating...' : 'Saving...'}
                                </>
                            ) : (
                                isEditMode ? 'Update User' : 'Save User'
                            )}
                        </button>

                    </div>

                </form>

            </div>
        </div>
    );
}
