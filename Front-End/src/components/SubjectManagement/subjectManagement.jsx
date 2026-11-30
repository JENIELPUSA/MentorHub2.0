import React, { useState, useContext, useEffect, useCallback, useRef } from 'react';
import {
    BookOpen,
    Search,
    Plus,
    Trash2,
    ChevronLeft,
    ChevronRight,
    X,
    CheckCircle2,
    Calendar,
    Edit,
    RefreshCw,
    User,
    Users,
    Loader2,
    FolderOpen,
    GraduationCap,
    FileText,
    ArrowLeft,
    FileCog,
    LayoutTemplate,
    AlignLeft,
    BookMarked,
    ScrollText,
    ExternalLink,
    ChevronDown
} from 'lucide-react';
import { AuthContext } from '../../contexts/AuthContext';
import { SubjectContext } from '../../contexts/SubjectContext/SubjectContext';
import SubjectSections from './subjectSection';
import { FormatContext } from '../../contexts/FormatContext/FormatContext';
import SuccessModal from '../ReusableFolder/SuccessAuthenticationModal';
import ConfirmationModal from '../ReusableFolder/ConfirmationModal';

// ==================== FORMAT TYPE COLORS ====================
const FORMAT_TYPE_COLORS = {
    Thesis: { bg: 'bg-green-100', text: 'text-green-700', border: 'border-green-200', icon: 'text-green-600', solid: 'bg-green-600' },
    Capstone: { bg: 'bg-indigo-100', text: 'text-indigo-700', border: 'border-indigo-200', icon: 'text-indigo-600', solid: 'bg-indigo-600' },
    Research: { bg: 'bg-blue-100', text: 'text-blue-700', border: 'border-blue-200', icon: 'text-blue-600', solid: 'bg-blue-600' },
    Dissertation: { bg: 'bg-purple-100', text: 'text-purple-700', border: 'border-purple-200', icon: 'text-purple-600', solid: 'bg-purple-600' },
    default: { bg: 'bg-blue-100', text: 'text-blue-700', border: 'border-blue-200', icon: 'text-blue-600', solid: 'bg-blue-900' },
};

// ==================== FOLDER ACCENT COLORS ====================
const FOLDER_COLORS = [
    { tab: 'bg-amber-400',    body: 'bg-amber-100',    border: 'border-amber-300',    text: 'text-amber-900',    icon: 'text-amber-600' },
    { tab: 'bg-sky-400',      body: 'bg-sky-100',      border: 'border-sky-300',      text: 'text-sky-900',      icon: 'text-sky-600' },
    { tab: 'bg-emerald-400',  body: 'bg-emerald-100',  border: 'border-emerald-300',  text: 'text-emerald-900',  icon: 'text-emerald-600' },
    { tab: 'bg-violet-400',   body: 'bg-violet-100',   border: 'border-violet-300',   text: 'text-violet-900',   icon: 'text-violet-600' },
    { tab: 'bg-rose-400',     body: 'bg-rose-100',     border: 'border-rose-300',     text: 'text-rose-900',     icon: 'text-rose-600' },
    { tab: 'bg-indigo-400',   body: 'bg-indigo-100',   border: 'border-indigo-300',   text: 'text-indigo-900',   icon: 'text-indigo-600' },
    { tab: 'bg-teal-400',     body: 'bg-teal-100',     border: 'border-teal-300',     text: 'text-teal-900',     icon: 'text-teal-600' },
    { tab: 'bg-orange-400',   body: 'bg-orange-100',   border: 'border-orange-300',   text: 'text-orange-900',   icon: 'text-orange-600' },
];

// ==================== SEMESTER OPTIONS ====================
const SEMESTER_OPTIONS = ['1st Semester', '2nd Semester'];

// ==================== YEAR OPTIONS ====================
const getYearOptions = (count = 15) => {
    const startYear = 2025;
    return Array.from({ length: count }, (_, i) => startYear + i);
};

// ==================== EDIT SUBJECT MODAL (SEMESTER FORM STYLE) ====================
const EditSubjectModal = ({
    isOpen,
    onClose,
    subject,
    onSubmit,
    isLoading,
}) => {
    const parseTitle = (title) => {
        if (!title) return { semester: '', yearFrom: '', yearTo: '' };
        const match = title.match(/^SY-(\d{4})-(\d{4})\s*\((.+)\)$/);
        if (match) {
            return {
                semester: match[3] || '',
                yearFrom: match[1] || '',
                yearTo: match[2] || '',
            };
        }
        return { semester: title, yearFrom: '', yearTo: '' };
    };

    const initial = parseTitle(subject?.title);
    const [semester, setSemester] = useState(initial.semester);
    const [yearFrom, setYearFrom] = useState(initial.yearFrom);
    const [yearTo, setYearTo] = useState(initial.yearTo);
    const [error, setError] = useState('');

    useEffect(() => {
        if (isOpen && subject) {
            const parsed = parseTitle(subject.title);
            setSemester(parsed.semester);
            setYearFrom(parsed.yearFrom);
            setYearTo(parsed.yearTo);
            setError('');
        }
    }, [isOpen, subject]);

    if (!isOpen) return null;

    const handleYearFromChange = (value) => {
        setYearFrom(value);
        if (value && !yearTo) setYearTo(String(parseInt(value) + 1));
        if (value && yearTo && parseInt(yearTo) <= parseInt(value)) {
            setYearTo(String(parseInt(value) + 1));
        }
    };

    const buildTitle = () => {
        if (semester && yearFrom && yearTo) {
            return `SY-${yearFrom}-${yearTo} (${semester})`;
        }
        return semester;
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        setError('');

        if (yearFrom || yearTo) {
            if (!semester) { setError('Please select a semester.'); return; }
            if (!yearFrom) { setError('Please select Year From.'); return; }
            if (!yearTo) { setError('Please select Year To.'); return; }
            if (parseInt(yearTo) <= parseInt(yearFrom)) {
                setError('Year To must be greater than Year From.');
                return;
            }
        }

        const title = buildTitle();
        if (!title.trim()) {
            setError('Please enter or select a title.');
            return;
        }

        onSubmit(title.trim());
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-[fadeIn_0.15s_ease-out]">
            <div className="bg-white rounded-xl max-w-md w-full shadow-xl border border-slate-200 relative max-h-[90vh] overflow-y-auto animate-[slideUp_0.2s_ease-out]">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                        <div className="p-1.5 bg-slate-900 text-white rounded-md">
                            <GraduationCap className="w-4 h-4" />
                        </div>
                        <div>
                            <h3 className="text-sm font-semibold text-slate-900">Edit Semester</h3>
                            <p className="text-[11px] text-slate-500 mt-0.5">Pumili ng semester at school year</p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-md transition"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="p-5 space-y-3">
                    <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Semester</label>
                        <select
                            value={semester}
                            onChange={(e) => setSemester(e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                        >
                            <option value="">Select Semester</option>
                            {SEMESTER_OPTIONS.map((sem) => (
                                <option key={sem} value={sem}>{sem}</option>
                            ))}
                        </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                        <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Year From</label>
                            <select
                                value={yearFrom}
                                onChange={(e) => handleYearFromChange(e.target.value)}
                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                            >
                                <option value="">From</option>
                                {getYearOptions(15).map((year) => (
                                    <option key={year} value={year}>{year}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Year To</label>
                            <select
                                value={yearTo}
                                onChange={(e) => setYearTo(e.target.value)}
                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                            >
                                <option value="">To</option>
                                {getYearOptions(15).map((year) => (
                                    <option key={year} value={year}>{year}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {yearFrom && yearTo && parseInt(yearTo) <= parseInt(yearFrom) && (
                        <p className="text-[10px] text-rose-600 font-medium">⚠️ Year To must be greater than Year From.</p>
                    )}

                    {error && (
                        <p className="text-[10px] text-rose-600 font-medium">⚠️ {error}</p>
                    )}

                    {semester && yearFrom && yearTo && parseInt(yearTo) > parseInt(yearFrom) && (
                        <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                            <p className="text-[10px] text-slate-500 font-medium uppercase tracking-wider">Preview</p>
                            <p className="text-xs font-bold text-slate-900 break-all mt-0.5">{buildTitle()}</p>
                        </div>
                    )}

                    <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-3.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={isLoading}
                            className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isLoading ? (
                                <><Loader2 className="w-3.5 h-3.5 animate-spin" />Saving...</>
                            ) : (
                                <><CheckCircle2 className="w-3.5 h-3.5" />Save Changes</>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default function SubjectManagement() {
    const { userId } = useContext(AuthContext);

    const {
        subjectsData,
        isLoading: contextLoading,
        fetchSubjects,
        createSubject,
        updateSubject,
        deleteSubject,
        totalCount,
        totalPages,
        currentPage,
        rowsPerPage,
    } = useContext(SubjectContext);

    const { formats } = useContext(FormatContext);

    // ==================== LOCAL STATE ====================
    const [searchTerm, setSearchTerm] = useState('');
    const [dateFilter, setDateFilter] = useState('All');
    const [itemsPerPage, setItemsPerPage] = useState(6);
    const [isLocalLoading, setIsLocalLoading] = useState(false);

    const [selectedSubject, setSelectedSubject] = useState(null);
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [editingSubject, setEditingSubject] = useState(null);
    const [toastMessage, setToastMessage] = useState(null);

    const [successModal, setSuccessModal] = useState({
        isOpen: false,
        title: '',
        message: '',
        onClose: null,
    });

    const [confirmModal, setConfirmModal] = useState({
        isOpen: false,
        title: '',
        message: '',
        confirmText: 'Delete',
        variant: 'danger',
        onConfirm: null,
    });
    const [isConfirmLoading, setIsConfirmLoading] = useState(false);

    const [formData, setFormData] = useState({ title: '' });

    const [isSemesterDropdownOpen, setIsSemesterDropdownOpen] = useState(false);
    const [selectedSemester, setSelectedSemester] = useState('');
    const [yearFrom, setYearFrom] = useState('');
    const [yearTo, setYearTo] = useState('');
    const semesterDropdownRef = useRef(null);

    const [isAssignFormatModalOpen, setIsAssignFormatModalOpen] = useState(false);
    const [assignFormatSubject, setAssignFormatSubject] = useState(null);
    const [assignSelectedFormatId, setAssignSelectedFormatId] = useState(null);
    const [assignFormatSearchTerm, setAssignFormatSearchTerm] = useState('');
    const [assignFormatTypeFilter, setAssignFormatTypeFilter] = useState('All');

    const [sections, setSections] = useState([]);

    const [viewMode, setViewMode] = useState('sections');
    const [isInGroupsView, setIsInGroupsView] = useState(false);

    // ==================== HELPERS ====================
    const getFullName = (user) => {
        if (!user) return 'Unknown User';
        if (typeof user === 'string') return 'Unknown User';
        return `${user.first_name || user.firstName || ''} ${user.last_name || user.lastName || ''}`.trim() || user.username || 'Unknown User';
    };

    const showErrorToast = (msg) => {
        setToastMessage({ msg, isError: true });
        setTimeout(() => setToastMessage(null), 3000);
    };

    const showSuccessModal = (message, title = 'Success!', onClose = null) => {
        setSuccessModal({ isOpen: true, title, message, onClose });
    };

    const closeSuccessModal = () => {
        const cb = successModal.onClose;
        setSuccessModal({ isOpen: false, title: '', message: '', onClose: null });
        if (typeof cb === 'function') cb();
    };

    const showNotification = (msg, isError = false) => {
        if (isError) showErrorToast(msg);
        else showSuccessModal(msg);
    };

    const openConfirmModal = ({
        title = 'Are you sure?',
        message = 'This action cannot be undone.',
        confirmText = 'Delete',
        variant = 'danger',
        onConfirm,
    }) => {
        setConfirmModal({ isOpen: true, title, message, confirmText, variant, onConfirm });
    };

    const closeConfirmModal = () => {
        if (isConfirmLoading) return;
        setConfirmModal({
            isOpen: false,
            title: '',
            message: '',
            confirmText: 'Delete',
            variant: 'danger',
            onConfirm: null,
        });
    };

    const handleConfirmAction = async () => {
        if (!confirmModal.onConfirm) return;
        setIsConfirmLoading(true);
        try {
            await confirmModal.onConfirm();
            closeConfirmModal();
        } catch (err) {
            console.error('Confirm action error:', err);
        } finally {
            setIsConfirmLoading(false);
        }
    };

    const getFormatTypeColor = (type) => FORMAT_TYPE_COLORS[type] || FORMAT_TYPE_COLORS.default;

    const getFormatIcon = (type) => {
        const icons = {
            Thesis: GraduationCap,
            Capstone: LayoutTemplate,
            Research: AlignLeft,
            Dissertation: BookMarked,
        };
        return icons[type] || ScrollText;
    };

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (
                isSemesterDropdownOpen &&
                semesterDropdownRef.current &&
                !semesterDropdownRef.current.contains(e.target)
            ) {
                setIsSemesterDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isSemesterDropdownOpen]);

    const buildFetchParams = useCallback((overrides = {}) => {
        const params = {
            page: overrides.page ?? currentPage,
            limit: overrides.limit ?? itemsPerPage,
        };
        if (searchTerm) params.search = searchTerm;
        if (dateFilter !== 'All') params.dateRange = dateFilter;
        return { ...params, ...overrides };
    }, [currentPage, itemsPerPage, searchTerm, dateFilter]);

    const fetchFilteredSubjects = useCallback(async () => {
        setIsLocalLoading(true);
        try {
            const params = buildFetchParams();
            await fetchSubjects(params);
        } catch (error) {
            console.error('❌ [FETCH] Error:', error);
            showErrorToast(`Failed to load subjects: ${error.message}`);
        } finally {
            setIsLocalLoading(false);
        }
    }, [buildFetchParams, fetchSubjects]);

    useEffect(() => {
        fetchFilteredSubjects();
    }, [fetchFilteredSubjects]);

    // ==================== DATA MAPPING (with proposed titles) ====================
    const mapSubjectToDisplay = (subject) => {
        if (!subject) return null;
        const creator = subject.createdBy || null;
        const formatRef = subject.formatID || null;
        const formatId = typeof formatRef === 'string'
            ? formatRef
            : formatRef?._id || formatRef?.id || null;

        const formatDetails = (typeof formatRef === 'object' && formatRef?._id)
            ? formatRef
            : (formatId && formats
                ? formats.find(f => f._id === formatId)
                : null);

        // ⭐ AGGREGATE PROPOSED TITLES FROM ALL SECTIONS
        const subjectSections = subject.sections || [];
        const allProposedTitles = subjectSections.flatMap(section =>
            Array.isArray(section?.proposedTitles)
                ? section.proposedTitles.map(pt => pt?.title).filter(Boolean)
                : []
        );
        // ⭐ Unique titles
        const uniqueProposedTitles = [...new Set(allProposedTitles)];
        const proposedTitle = uniqueProposedTitles[0] || null;
        const proposedTitleCount = uniqueProposedTitles.length;

        return {
            id: subject._id,
            title: subject.title,
            createdBy: creator?._id || subject.createdBy,
            createdByName: creator ? getFullName(creator) : 'Unknown User',
            createdByUsername: creator?.username || 'N/A',
            formatRef: formatRef,
            formatId: formatId,
            formatDetails: formatDetails,
            formatTitle: formatDetails?.titleFormat || 'No format assigned',
            formatType: formatDetails?.type || null,
            formatDescription: formatDetails?.description || '',
            formatFileUrl: formatDetails?.fileUrl || null,
            // ⭐ Proposed titles
            proposedTitles: uniqueProposedTitles,
            proposedTitle: proposedTitle,
            proposedTitleCount: proposedTitleCount,
            createdAt: subject.createdAt ? new Date(subject.createdAt) : null,
            updatedAt: subject.updatedAt ? new Date(subject.updatedAt) : null,
            formattedCreatedAt: subject.createdAt ? new Date(subject.createdAt).toLocaleDateString('en-US', {
                month: 'short', day: 'numeric', year: 'numeric'
            }) : 'N/A',
            formattedUpdatedAt: subject.updatedAt ? new Date(subject.updatedAt).toLocaleDateString('en-US', {
                month: 'short', day: 'numeric', year: 'numeric'
            }) : 'N/A',
            sections: subjectSections,
            sectionCount: subjectSections.length,
            rawData: subject
        };
    };

    // ==================== CRUD OPERATIONS ====================
    const handleAddSubject = async (title) => {
        setIsLocalLoading(true);
        try {
            const result = await createSubject({ title });
            if (result.success === true) {
                setIsAddModalOpen(false);
                resetForm();
                resetSemesterForm();
                await fetchFilteredSubjects();
                showSuccessModal(
                    `Successfully added subject "${title}"!`,
                    'Subject Created!'
                );
            } else {
                throw new Error(result?.message || 'Failed to create subject.');
            }
        } catch (error) {
            showErrorToast(`Failed to add subject: ${error.message}`);
        } finally {
            setIsLocalLoading(false);
        }
    };

    const handleUpdateSubject = async (id, title) => {
        setIsLocalLoading(true);
        try {
            const result = await updateSubject(id, { title });
            setIsEditModalOpen(false);
            setEditingSubject(null);
            resetForm();
            await fetchFilteredSubjects();
            if (selectedSubject && selectedSubject.id === id) {
                const updated = subjectsData?.find(s => s._id === id);
                if (updated) setSelectedSubject(mapSubjectToDisplay(updated));
            }
            showSuccessModal(
                `Successfully updated subject "${title}"!`,
                'Subject Updated!'
            );
        } catch (error) {
            showErrorToast(`Failed to update subject: ${error.message}`);
        } finally {
            setIsLocalLoading(false);
        }
    };

    const handleDeleteSubject = (id) => {
        const subjectToDelete = subjectsData?.find(s => s._id === id);
        if (!subjectToDelete) return;

        openConfirmModal({
            title: 'Delete Subject?',
            message: (
                <>
                    Are you sure you want to delete{' '}
                    <span className="font-semibold text-slate-900">"{subjectToDelete.title}"</span>?
                    <br />
                    <span className="text-xs text-rose-600 font-medium">
                        This action cannot be undone.
                    </span>
                </>
            ),
            confirmText: 'Delete Subject',
            variant: 'danger',
            onConfirm: async () => {
                setIsLocalLoading(true);
                try {
                    const result = await deleteSubject(id);
                    if (result.success === true) {
                        if (selectedSubject && selectedSubject.id === id) setSelectedSubject(null);
                        await fetchFilteredSubjects();
                        showSuccessModal(
                            `Removed "${subjectToDelete.title}" successfully.`,
                            'Subject Deleted!'
                        );
                    } else {
                        throw new Error(result?.message || 'Failed to delete subject.');
                    }
                } catch (error) {
                    showErrorToast(`Failed to delete subject: ${error.message}`);
                    throw error;
                } finally {
                    setIsLocalLoading(false);
                }
            },
        });
    };

    // ==================== SEMESTER CREATE HANDLERS ====================
    const buildSemesterTitle = (semester, from, to) => {
        if (!semester || !from || !to) return '';
        return `SY-${from}-${to} (${semester})`;
    };

    const resetSemesterForm = () => {
        setSelectedSemester('');
        setYearFrom('');
        setYearTo('');
        setIsSemesterDropdownOpen(false);
    };

    const handleYearFromChange = (value) => {
        setYearFrom(value);
        if (value && !yearTo) setYearTo(String(parseInt(value) + 1));
        if (value && yearTo && parseInt(yearTo) <= parseInt(value)) {
            setYearTo(String(parseInt(value) + 1));
        }
    };

    const handleOpenCreateSemesterModal = () => {
        if (!selectedSemester) { showErrorToast('Please select a semester.'); return; }
        if (!yearFrom) { showErrorToast('Please select Year From.'); return; }
        if (!yearTo) { showErrorToast('Please select Year To.'); return; }
        if (parseInt(yearTo) <= parseInt(yearFrom)) {
            showErrorToast('Year To must be greater than Year From.');
            return;
        }

        const title = buildSemesterTitle(selectedSemester, yearFrom, yearTo);
        setFormData({ title });
        setIsSemesterDropdownOpen(false);
        setTimeout(() => {
            setIsAddModalOpen(true);
        }, 0);
    };


    const closeAssignFormatModal = () => {
        setIsAssignFormatModalOpen(false);
        setAssignFormatSubject(null);
        setAssignSelectedFormatId(null);
        setAssignFormatSearchTerm('');
        setAssignFormatTypeFilter('All');
    };


    // ==================== SECTION OPERATIONS ====================
    const handleAddSection = (title) => {
        const newSection = {
            id: `section-${Date.now()}`,
            title: title,
            createdAt: new Date().toISOString()
        };
        setSections([...sections, newSection]);
        showSuccessModal(`Section "${title}" added!`, 'Section Created!');
    };

    const handleDeleteSection = (sectionId) => {
        const section = sections.find(s => s.id === sectionId);
        if (!section) return;

        openConfirmModal({
            title: 'Delete Section?',
            message: (
                <>
                    Are you sure you want to delete{' '}
                    <span className="font-semibold text-slate-900">"{section.title}"</span>?
                    <br />
                    <span className="text-xs text-rose-600 font-medium">
                        All items inside this section will also be removed.
                    </span>
                </>
            ),
            confirmText: 'Delete Section',
            variant: 'danger',
            onConfirm: async () => {
                setSections(prev => prev.filter(s => s.id !== sectionId));
                showSuccessModal(`Section "${section.title}" removed.`, 'Section Deleted!');
            },
        });
    };

    // ==================== FORM HANDLERS ====================
    const resetForm = () => {
        setFormData({ title: '' });
    };

    const handleAddSubmit = (e) => {
        e.preventDefault();
        if (!formData.title.trim()) {
            showErrorToast('Please enter a subject title.');
            return;
        }
        handleAddSubject(formData.title.trim());
    };

    // ==================== EDIT MODAL ====================
    const openEditModal = (subject, e) => {
        if (e) {
            e.stopPropagation();
            e.preventDefault();
        }
        let subjectToEdit = subject;
        if (!subject?.id && subject?._id) {
            subjectToEdit = mapSubjectToDisplay(subject);
        }
        if (!subjectToEdit) return;

        setEditingSubject(subjectToEdit);
        setIsEditModalOpen(true);
    };

    const closeEditModal = () => {
        setIsEditModalOpen(false);
        setEditingSubject(null);
    };

    const handleEditSubmit = (newTitle) => {
        if (editingSubject) {
            handleUpdateSubject(editingSubject.id, newTitle);
        }
    };

    const openViewPage = (subject) => {
        setSelectedSubject(subject);
        setSections(subject.sections || []);
        setViewMode('sections');
        setIsInGroupsView(false);
    };

    const goBackToList = () => {
        setSelectedSubject(null);
        setSections([]);
        setViewMode('sections');
        setIsInGroupsView(false);
    };

    const handleViewModeChange = (mode) => {
        setViewMode(mode);
        setIsInGroupsView(mode === 'groups' || mode === 'classes');
    };

    const handleGroupsViewChange = (inGroups) => {
        setIsInGroupsView(inGroups);
    };

    // ==================== FILTER HANDLERS ====================
    const handleSearchChange = (e) => {
        const value = e.target.value;
        setSearchTerm(value);
        const params = buildFetchParams({ page: 1, search: value });
        if (!value) delete params.search;
        fetchSubjects(params);
    };

    const handleDateFilterChange = (e) => {
        const value = e.target.value;
        setDateFilter(value);
        const params = buildFetchParams({ page: 1 });
        if (value === 'All') delete params.dateRange;
        else params.dateRange = value;
        fetchSubjects(params);
    };

    const handleResetFilters = () => {
        setSearchTerm('');
        setDateFilter('All');
        fetchSubjects({ page: 1, limit: itemsPerPage });
    };

    // ==================== PAGINATION ====================
    const handlePageChange = (newPage) => {
        if (newPage >= 1 && newPage <= totalPages) {
            fetchSubjects(buildFetchParams({ page: newPage }));
        }
    };

    const handleItemsPerPageChange = (e) => {
        const newLimit = parseInt(e.target.value);
        setItemsPerPage(newLimit);
        fetchSubjects(buildFetchParams({ page: 1, limit: newLimit }));
    };

    // ==================== RENDER DATA ====================
    const subjectList = subjectsData?.map(mapSubjectToDisplay).filter(Boolean) || [];
    const isLoading = contextLoading || isLocalLoading;

    const startItem = totalCount === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1;
    const endItem = Math.min(currentPage * itemsPerPage, totalCount);

    const getInitials = (name) => {
        if (!name) return '?';
        return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
    };

    const formatTypes = formats
        ? ['All', ...new Set(formats.map(f => f.type).filter(Boolean))]
        : ['All'];

    const filteredAssignFormats = (formats || []).filter((format) => {
        const matchesSearch = assignFormatSearchTerm
            ? format.titleFormat?.toLowerCase().includes(assignFormatSearchTerm.toLowerCase()) ||
            format.description?.toLowerCase().includes(assignFormatSearchTerm.toLowerCase())
            : true;
        const matchesType = assignFormatTypeFilter === 'All' || format.type === assignFormatTypeFilter;
        return matchesSearch && matchesType;
    });

    // ================================================================
    // ==================== VIEW PAGE ====================
    // ================================================================
    if (selectedSubject) {
        return (
            <div className="min-h-screen bg-slate-50 text-slate-900 p-4 md:p-8 font-sans">
                <div className="max-w-7xl mx-auto space-y-6">
                    {toastMessage && toastMessage.isError && (
                        <div className="fixed top-5 right-5 z-50 flex items-center gap-3 px-4 py-3 text-white text-xs font-medium rounded-lg shadow-2xl animate-[fadeIn_0.15s_ease-out] bg-rose-600">
                            <CheckCircle2 className="w-4 h-4 text-rose-200" />
                            <span>{toastMessage.msg}</span>
                        </div>
                    )}

                    <SubjectSections
                        sections={sections}
                        subjectId={selectedSubject.id}
                        onAddSection={handleAddSection}
                        onDeleteSection={handleDeleteSection}
                        onSectionCreated={(newSection) => {
                            setSections(prev => [...prev, newSection]);
                            showSuccessModal(`Section "${newSection.title}" added!`, 'Section Created!');
                        }}
                        onViewModeChange={handleViewModeChange}
                        viewMode={viewMode}
                        onGroupsViewChange={handleGroupsViewChange}
                    />
                </div>

                <SuccessModal
                    isOpen={successModal.isOpen}
                    onClose={closeSuccessModal}
                    title={successModal.title}
                    message={successModal.message}
                />

                <ConfirmationModal
                    isOpen={confirmModal.isOpen}
                    onClose={closeConfirmModal}
                    onConfirm={handleConfirmAction}
                    title={confirmModal.title}
                    message={confirmModal.message}
                    confirmText={confirmModal.confirmText}
                    variant={confirmModal.variant}
                    isLoading={isConfirmLoading}
                />

                <EditSubjectModal
                    isOpen={isEditModalOpen}
                    onClose={closeEditModal}
                    subject={editingSubject}
                    onSubmit={handleEditSubmit}
                    isLoading={isLoading}
                />
            </div>
        );
    }

    // ================================================================
    // ==================== MAIN LIST VIEW (Folder Layout) ====================
    // ================================================================
    return (
        <div className="min-h-screen bg-slate-50 text-slate-900 p-4 md:p-8 font-sans">
            <div className="max-w-7xl mx-auto space-y-6">

                {toastMessage && toastMessage.isError && (
                    <div className="fixed top-5 right-5 z-50 flex items-center gap-3 px-4 py-3 text-white text-xs font-medium rounded-lg shadow-2xl animate-[fadeIn_0.15s_ease-out] bg-rose-600">
                        <CheckCircle2 className="w-4 h-4 text-rose-200" />
                        <span>{toastMessage.msg}</span>
                    </div>
                )}

                {/* Header */}
                <header className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-slate-900 text-white rounded-lg">
                                <FolderOpen className="w-5 h-5" />
                            </div>
                            <div>
                                <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-medium">
                                    <span>Dashboard</span>
                                    <ChevronRight className="w-3 h-3" />
                                    <span className="text-slate-700">My Course</span>
                                </div>
                                <h1 className="text-lg font-semibold text-slate-900 tracking-tight mt-0.5">
                                    My Course
                                    <span className="ml-2 text-xs font-normal text-slate-400">
                                        {totalCount} subject{totalCount !== 1 ? 's' : ''}
                                    </span>
                                </h1>
                            </div>
                        </div>

                        {/* Create Semester Dropdown */}
                        <div className="relative" ref={semesterDropdownRef}>
                            <button
                                onClick={() => setIsSemesterDropdownOpen(!isSemesterDropdownOpen)}
                                disabled={isLoading}
                                className="flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm rounded-lg shadow-sm transition disabled:opacity-50"
                            >
                                <Plus className="w-4 h-4 stroke-[2.5]" />
                                <span>New Semester</span>
                                <ChevronDown className={`w-4 h-4 transition-transform ${isSemesterDropdownOpen ? 'rotate-180' : ''}`} />
                            </button>

                            {isSemesterDropdownOpen && (
                                <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl border border-slate-200 shadow-xl z-40 p-4 space-y-3 animate-[fadeIn_0.15s_ease-out]">
                                    <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                                        <div className="p-1.5 bg-slate-900 text-white rounded-md">
                                            <FolderOpen className="w-4 h-4" />
                                        </div>
                                        <div>
                                            <p className="text-sm font-semibold text-slate-900">Create Semester</p>
                                            <p className="text-[10px] text-slate-500 mt-0.5">Select a semester and school year</p>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Semester</label>
                                        <select
                                            value={selectedSemester}
                                            onChange={(e) => setSelectedSemester(e.target.value)}
                                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                                        >
                                            <option value="">Select Semester</option>
                                            {SEMESTER_OPTIONS.map((sem) => (
                                                <option key={sem} value={sem}>{sem}</option>
                                            ))}
                                        </select>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2">
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Year From</label>
                                            <select
                                                value={yearFrom}
                                                onChange={(e) => handleYearFromChange(e.target.value)}
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                                            >
                                                <option value="">From</option>
                                                {getYearOptions(15).map((year) => (
                                                    <option key={year} value={year}>{year}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Year To</label>
                                            <select
                                                value={yearTo}
                                                onChange={(e) => setYearTo(e.target.value)}
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                                            >
                                                <option value="">To</option>
                                                {getYearOptions(15).map((year) => (
                                                    <option key={year} value={year}>{year}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>

                                    {yearFrom && yearTo && parseInt(yearTo) <= parseInt(yearFrom) && (
                                        <p className="text-[10px] text-rose-600 font-medium">⚠️ Year To must be greater than Year From.</p>
                                    )}

                                    {selectedSemester && yearFrom && yearTo && parseInt(yearTo) > parseInt(yearFrom) && (
                                        <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                                            <p className="text-[10px] text-slate-500 font-medium uppercase tracking-wider">Preview</p>
                                            <p className="text-xs font-bold text-slate-900 break-all mt-0.5">
                                                {buildSemesterTitle(selectedSemester, yearFrom, yearTo)}
                                            </p>
                                        </div>
                                    )}

                                    <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                                        <button
                                            type="button"
                                            onClick={resetSemesterForm}
                                            className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition"
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            type="button"
                                            disabled={
                                                !selectedSemester || !yearFrom || !yearTo ||
                                                parseInt(yearTo) <= parseInt(yearFrom) || isLoading
                                            }
                                            onClick={handleOpenCreateSemesterModal}
                                            className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            Create
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                {/* Filter Bar */}
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                        <div className="relative md:col-span-2">
                            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search subjects..."
                                value={searchTerm}
                                onChange={handleSearchChange}
                                className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition"
                            />
                        </div>
                        <div>
                            <select
                                value={dateFilter}
                                onChange={handleDateFilterChange}
                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition"
                            >
                                <option value="All">All Time</option>
                                <option value="Today">Today</option>
                                <option value="This Week">This Week</option>
                                <option value="This Month">This Month</option>
                                <option value="This Year">This Year</option>
                            </select>
                        </div>
                        <button
                            onClick={handleResetFilters}
                            className="flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm rounded-lg transition"
                        >
                            <RefreshCw className="w-4 h-4" />
                            Reset
                        </button>
                    </div>
                </div>

                {/* Subject Folder Grid */}
                {isLoading ? (
                    <div className="flex items-center justify-center py-20 bg-white rounded-xl border border-slate-200 shadow-sm">
                        <div className="flex flex-col items-center gap-3">
                            <Loader2 className="w-9 h-9 text-slate-700 animate-spin" />
                            <span className="text-xs text-slate-500 font-medium tracking-wide uppercase">Loading subjects</span>
                        </div>
                    </div>
                ) : (
                    <>
                        {subjectList.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                                {subjectList.map((subject, index) => {
                                    const folderColor = FOLDER_COLORS[index % FOLDER_COLORS.length];
                                    const formatAccent = getFormatTypeColor(subject.formatType);
                                    const FormatIcon = getFormatIcon(subject.formatType);

                                    return (
                                        <div key={subject.id} className="relative group">
                                            {/* ===== FOLDER SHAPE ===== */}
                                            <div
                                                onClick={() => openViewPage(subject)}
                                                className="relative cursor-pointer transition-all duration-200 hover:-translate-y-1"
                                            >
                                                {/* FOLDER TAB */}
                                                <div className={`relative ml-3 w-24 h-2.5 ${folderColor.tab} rounded-t-md`} />

                                                {/* FOLDER BODY */}
                                                <div className={`relative ${folderColor.body} ${folderColor.border} border border-t-0 rounded-tr-lg rounded-b-lg shadow-sm group-hover:shadow-md transition-shadow overflow-visible`}>
                                                    {/* LABEL AREA */}
                                                    <div className="px-3.5 pt-3 pb-2">
                                                        <div className="flex items-start justify-between gap-2">
                                                            <div className="min-w-0 flex-1">
                                                                <h3 className={`text-[13px] font-bold ${folderColor.text} leading-snug line-clamp-2`}>
                                                                    {subject.title}
                                                                </h3>
                                                                <p className="text-[10px] text-slate-500 mt-0.5 truncate font-medium">
                                                                    Created by {subject.createdByName}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {/* DIVIDER */}
                                                    <div className="mx-3.5 border-t border-dashed border-slate-400/30" />

                                                    {/* FILE INFO ROWS */}
                                                    <div className="px-3.5 py-2.5 space-y-1.5">
                                                        {/* SECTIONS COUNT */}
                                                        {subject.sectionCount > 0 && (
                                                            <div className="flex items-center gap-1.5 text-[11px] px-1 -mx-1">
                                                                <FileText className="w-3 h-3 text-slate-500 shrink-0" />
                                                                <span className="text-slate-500">Contains: </span>
                                                                <span className="text-slate-800 font-medium">
                                                                    {subject.sectionCount} section{subject.sectionCount !== 1 ? 's' : ''}
                                                                </span>
                                                            </div>
                                                        )}

                                                        {/* FORMAT ROW */}
                                                        <div className="flex items-center gap-1.5 text-[11px] px-1 -mx-1">
                                                            <FileCog className="w-3 h-3 text-slate-500 shrink-0" />
                                                            <span className="text-slate-500">Format: </span>
                                                            {subject.formatDetails ? (
                                                                <span className="text-slate-800 font-medium truncate">
                                                                    {subject.formatTitle}
                                                                </span>
                                                            ) : (
                                                                <span className="text-slate-400 italic truncate">Not assigned</span>
                                                            )}
                                                        </div>

                                                        {/* PROPOSED TITLE ROW */}
                                                        {subject.proposedTitle && (
                                                            <div className="flex items-start gap-1.5 text-[11px] px-1 -mx-1">
                                                                <ScrollText className="w-3 h-3 text-slate-500 shrink-0 mt-0.5" />
                                                                <div className="min-w-0 flex-1">
                                                                    <span className="text-slate-500">Title: </span>
                                                                    <span className="text-slate-800 font-medium leading-snug line-clamp-2">
                                                                        {subject.proposedTitle}
                                                                    </span>
                                                                    {subject.proposedTitleCount > 1 && (
                                                                        <span className="ml-1 text-[9px] font-semibold bg-slate-200 text-slate-700 px-1 rounded">
                                                                            +{subject.proposedTitleCount - 1}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        )}

                                                        {/* DATE ROW */}
                                                        <div className="flex items-center gap-1.5 text-[11px] px-1 -mx-1">
                                                            <Calendar className="w-3 h-3 text-slate-500 shrink-0" />
                                                            <span className="text-slate-500">Created: </span>
                                                            <span className="text-slate-700 font-medium">
                                                                {subject.formattedCreatedAt}
                                                            </span>
                                                        </div>
                                                    </div>

                                                    {/* FOLDER BOTTOM BAR */}
                                                    <div className="flex items-center justify-between px-3.5 py-2 border-t border-slate-400/20 bg-white/40 rounded-b-lg text-[11px] font-semibold text-slate-700">
                                                        <div className="flex items-center gap-1.5">
                                                            <FolderOpen className="w-3 h-3" />
                                                            <span>Open</span>
                                                        </div>
                                                        <div className="flex items-center gap-1">
                                                            <button
                                                                onClick={(e) => { e.stopPropagation(); openEditModal(subject, e); }}
                                                                className="p-1 hover:bg-white/60 rounded transition"
                                                                title="Edit"
                                                            >
                                                                <Edit className="w-3 h-3 text-slate-600" />
                                                            </button>
                                                            <ChevronRight className="w-3 h-3" />
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="bg-white rounded-xl border border-slate-200 shadow-sm py-16 text-center">
                                <div className="relative inline-block mb-4">
                                    <div className="w-16 h-12 bg-amber-200 rounded-md" />
                                    <div className="absolute -top-1.5 left-1 w-8 h-3 bg-amber-300 rounded-t-md" />
                                    <FolderOpen className="w-6 h-6 text-amber-700 absolute bottom-3 left-1/2 -translate-x-1/2" />
                                </div>
                                <h3 className="text-base font-semibold text-slate-800">No subjects found</h3>
                                <p className="text-sm text-slate-500 mt-1.5">
                                    {searchTerm || dateFilter !== 'All'
                                        ? 'Try adjusting your filters'
                                        : 'Click "New Subject" to get started'}
                                </p>
                            </div>
                        )}
                    </>
                )}

                {/* Pagination */}
                {totalCount > 0 && (
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
                        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-sm text-slate-600">
                            <div className="flex items-center gap-3">
                                <span>
                                    Showing <span className="font-semibold text-slate-900">{startItem}</span> to{' '}
                                    <span className="font-semibold text-slate-900">{endItem}</span> of{' '}
                                    <span className="font-semibold text-slate-900">{totalCount}</span>
                                </span>
                                <div className="flex items-center gap-2">
                                    <label className="text-slate-500">Show:</label>
                                    <select
                                        value={itemsPerPage}
                                        onChange={handleItemsPerPageChange}
                                        className="px-2 py-1 bg-white border border-slate-200 rounded-md text-sm font-medium text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10"
                                    >
                                        <option value={6}>6</option>
                                        <option value={12}>12</option>
                                        <option value={24}>24</option>
                                        <option value={48}>48</option>
                                    </select>
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    disabled={currentPage === 1 || isLoading}
                                    onClick={() => handlePageChange(currentPage - 1)}
                                    className="p-2 bg-white border border-slate-200 text-slate-700 rounded-md hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition"
                                >
                                    <ChevronLeft className="w-4 h-4" />
                                </button>
                                <span className="font-semibold text-slate-900 px-3">
                                    Page {currentPage} of {totalPages}
                                </span>
                                <button
                                    disabled={currentPage === totalPages || totalPages === 0 || isLoading}
                                    onClick={() => handlePageChange(currentPage + 1)}
                                    className="p-2 bg-white border border-slate-200 text-slate-700 rounded-md hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition"
                                >
                                    <ChevronRight className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <SuccessModal
                isOpen={successModal.isOpen}
                onClose={closeSuccessModal}
                title={successModal.title}
                message={successModal.message}
            />

            <ConfirmationModal
                isOpen={confirmModal.isOpen}
                onClose={closeConfirmModal}
                onConfirm={handleConfirmAction}
                title={confirmModal.title}
                message={confirmModal.message}
                confirmText={confirmModal.confirmText}
                variant={confirmModal.variant}
                isLoading={isConfirmLoading}
            />

            <EditSubjectModal
                isOpen={isEditModalOpen}
                onClose={closeEditModal}
                subject={editingSubject}
                onSubmit={handleEditSubmit}
                isLoading={isLoading}
            />

            {/* Add Modal — Confirmation Only */}
            {isAddModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-[fadeIn_0.15s_ease-out]">
                    <div className="bg-white rounded-xl max-w-lg w-full shadow-xl border border-slate-200 relative max-h-[90vh] overflow-y-auto animate-[slideUp_0.2s_ease-out]">
                        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="p-1.5 bg-slate-900 text-white rounded-md">
                                    <FolderOpen className="w-4 h-4" />
                                </div>
                                <div>
                                    <h3 className="text-sm font-semibold text-slate-900">Create New Subject</h3>
                                    <p className="text-[11px] text-slate-500 mt-0.5">Review and confirm the semester title.</p>
                                </div>
                            </div>
                            <button
                                onClick={() => { setIsAddModalOpen(false); resetForm(); resetSemesterForm(); }}
                                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-md transition"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <form onSubmit={handleAddSubmit} className="p-5 space-y-4 text-sm">
                            <div>
                                <label className="block font-semibold text-[11px] text-slate-600 mb-1.5 uppercase tracking-wider">
                                    Subject / Semester Title *
                                </label>
                                <div className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-lg">
                                    <p className="text-base font-bold text-slate-900 break-all">
                                        {formData.title}
                                    </p>
                                </div>
                                <p className="mt-1.5 text-[11px] text-slate-500 flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                    Auto-generated mula sa napiling semester at school year.
                                </p>
                            </div>
                            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => { setIsAddModalOpen(false); resetForm(); resetSemesterForm(); }}
                                    className="px-3.5 py-2 font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={isLoading}
                                    className="flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition disabled:opacity-50"
                                >
                                    {isLoading ? (
                                        <><Loader2 className="w-3.5 h-3.5 animate-spin" />Creating...</>
                                    ) : (
                                        <><CheckCircle2 className="w-3.5 h-3.5" />Confirm & Create</>
                                    )}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            <style jsx>{`
                @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
                @keyframes slideUp {
                    from { opacity: 0; transform: translateY(8px) scale(0.99); }
                    to { opacity: 1; transform: translateY(0) scale(1); }
                }
            `}</style>
        </div>
    );
}