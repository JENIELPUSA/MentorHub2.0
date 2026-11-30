import React, { useContext, useEffect, useState } from 'react';
import {
    Search,
    Plus,
    Trash2,
    MoreVertical,
    X,
    Check,
    BookOpen,
    Calendar,
    ChevronRight,
    Users,
    GraduationCap,
    Loader2,
    Edit2,
    AlertCircle,
    Sparkles,
    FileText,
    FolderOpen,
    FileCog,
    LayoutTemplate,
    AlignLeft,
    BookMarked,
    ScrollText,
    ExternalLink,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { SectionContext } from '../../contexts/SectionContext/SectionContext';
import { FormatContext } from '../../contexts/FormatContext/FormatContext';
import GroupDashboard from './GroupComponents';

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

// ==================== FORMAT TYPE ACCENTS ====================
const FORMAT_TYPE_ACCENTS = {
    Thesis:       { dot: 'bg-emerald-500', text: 'text-emerald-700', chip: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20' },
    Capstone:     { dot: 'bg-indigo-500',  text: 'text-indigo-700',  chip: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20' },
    Research:     { dot: 'bg-sky-500',     text: 'text-sky-700',     chip: 'bg-sky-50 text-sky-700 ring-sky-600/20' },
    Dissertation: { dot: 'bg-violet-500',  text: 'text-violet-700',  chip: 'bg-violet-50 text-violet-700 ring-violet-600/20' },
    default:      { dot: 'bg-slate-400',   text: 'text-slate-600',   chip: 'bg-slate-100 text-slate-600 ring-slate-500/20' },
};

const SubjectSections = ({
    sections = [],
    onAddSection,
    onDeleteSection,
    subjectId,
    onEditSection,
    onSectionCreated,
    onSectionUpdated,
    onSectionDeleted,
    onSectionClick,
    navigateToGroups,
    onViewModeChange,
    onGroupsViewChange,
}) => {
    const navigate = useNavigate();

    console.log("+++sections",sections)

    // ==================== STATES ====================
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [newSectionTitle, setNewSectionTitle] = useState('');
    const [searchTerm, setSearchTerm] = useState('');
    const [editingId, setEditingId] = useState(null);
    const [editTitle, setEditTitle] = useState('');
    const [error, setError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [dailyLoading, setDailyLoading] = useState(true);
    const [openMenuId, setOpenMenuId] = useState(null);

    const [viewMode, setViewMode] = useState('sections');
    const [selectedSectionForGroups, setSelectedSectionForGroups] = useState(null);
    const [isAssignFormatModalOpen, setIsAssignFormatModalOpen] = useState(false);
    const [assignFormatSection, setAssignFormatSection] = useState(null);
    const [assignSelectedFormatId, setAssignSelectedFormatId] = useState(null);
    const [assignFormatSearchTerm, setAssignFormatSearchTerm] = useState('');
    const [assignFormatTypeFilter, setAssignFormatTypeFilter] = useState('All');

    const {
        createSection,
        sectionsData,
        setSections,
        updateSection,
        deleteSection,
        fetchSections,
        loading
    } = useContext(SectionContext);

    const { formats } = useContext(FormatContext);

    // =================== HELPERS ====================
    const getFormatAccent = (type) => FORMAT_TYPE_ACCENTS[type] || FORMAT_TYPE_ACCENTS.default;

    const getFormatIcon = (type) => {
        const icons = {
            Thesis: GraduationCap,
            Capstone: LayoutTemplate,
            Research: AlignLeft,
            Dissertation: BookMarked,
        };
        return icons[type] || ScrollText;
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

    // ==================== NOTIFY PARENT ====================
    useEffect(() => {
        if (onViewModeChange) onViewModeChange(viewMode);
        if (onGroupsViewChange) onGroupsViewChange(viewMode === 'groups');
    }, [viewMode, onViewModeChange, onGroupsViewChange]);

    useEffect(() => {
        const handleClick = () => setOpenMenuId(null);
        if (openMenuId) {
            document.addEventListener('click', handleClick);
            return () => document.removeEventListener('click', handleClick);
        }
    }, [openMenuId]);

    useEffect(() => {
        if (!isAddModalOpen) return;
        const handleEscape = (e) => {
            if (e.key === 'Escape' && !isSubmitting) closeAddModal();
        };
        document.addEventListener('keydown', handleEscape);
        return () => document.removeEventListener('keydown', handleEscape);
    }, [isAddModalOpen, isSubmitting]);

    // ==================== VIEW GROUPS ====================
    const handleViewGroups = (section) => {
        if (editingId === section.id) return;
        setSelectedSectionForGroups(section);
        setViewMode('groups');
        if (onGroupsViewChange) onGroupsViewChange(true);
    };

    const handleBackToSections = () => {
        setViewMode('sections');
        setSelectedSectionForGroups(null);
        if (onGroupsViewChange) onGroupsViewChange(false);
    };

    const handleSectionClick = (section) => {
        if (editingId === section.id) return;
        if (onSectionClick) { onSectionClick(section); return; }
        if (navigateToGroups) {
            if (typeof navigateToGroups === 'string') {
                navigate(`${navigateToGroups}/${section.id || section._id}`);
            } else if (typeof navigateToGroups === 'function') {
                navigateToGroups(section);
            }
            return;
        }
        handleViewGroups(section);
    };

    // ==================== EFFECTS ====================
    useEffect(() => {
        setDailyLoading(true);
        const timer = setTimeout(() => setDailyLoading(false), 600);
        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        if (subjectId) fetchSections({ subjectId });
    }, [subjectId, fetchSections]);

    // ==================== MAP SECTIONS ====================
    const mapSectionsToDisplay = (data) => {
        if (!data || !Array.isArray(data)) return [];
        return data.map(section => {
            const formatRef = section.formatID;
            const formatId = typeof formatRef === 'string'
                ? formatRef
                : formatRef?._id || formatRef?.id || null;

            const formatDetails = (typeof formatRef === 'object' && formatRef?._id)
                ? formatRef
                : (formatId && formats ? formats.find(f => f._id === formatId) : null);

            const proposedTitles = Array.isArray(section.proposedTitles) ? section.proposedTitles : [];
            const proposedTitle = proposedTitles.length > 0 ? proposedTitles[0]?.title || null : null;

            return {
                id: section._id || section.id,
                title: section.name || section.title || 'Untitled Class',
                name: section.name || section.title,
                subjectId: section.subjectId?._id || section.subjectId || '',
                subjectName: section.subjectId?.title || section.subjectId?.name || '',
                formatRef,
                formatId,
                formatDetails,
                formatTitle: formatDetails?.titleFormat || 'No format assigned',
                formatType: formatDetails?.type || null,
                formatDescription: formatDetails?.description || '',
                formatFileUrl: formatDetails?.fileUrl || null,
                proposedTitles,
                proposedTitle,
                proposedTitleCount: proposedTitles.length,
                groupDetails: section.groupDetails || null,
                groupName: section.groupDetails?.name || null,
                createdAt: section.createdAt || new Date().toISOString(),
                updatedAt: section.updatedAt || new Date().toISOString(),
                rawData: section
            };
        });
    };

    let displaySections = [];
    if (sectionsData && Array.isArray(sectionsData) && sectionsData.length > 0) {
        displaySections = mapSectionsToDisplay(sectionsData);
    } else if (sections && sections.length > 0) {
        displaySections = sections;
    }

    const filteredSections = displaySections.filter(section => {
        if (!section) return false;
        const title = section.title || section.name || '';
        return typeof title === 'string' && title.toLowerCase().includes(searchTerm.toLowerCase());
    });

    // ==================== MODAL HANDLERS ====================
    const openAddModal = () => {
        if (!subjectId || isSubmitting) return;
        setIsAddModalOpen(true);
        setNewSectionTitle('');
        setError('');
    };

    const closeAddModal = () => {
        if (isSubmitting) return;
        setIsAddModalOpen(false);
        setNewSectionTitle('');
        setError('');
    };

    const openAssignFormatModal = (section, e) => {
        if (e) e.stopPropagation();
        setAssignFormatSection(section);
        setAssignSelectedFormatId(section.formatId || null);
        setAssignFormatSearchTerm('');
        setAssignFormatTypeFilter('All');
        setError('');
        setIsAssignFormatModalOpen(true);
        setOpenMenuId(null);
    };

    const closeAssignFormatModal = () => {
        if (isSubmitting) return;
        setIsAssignFormatModalOpen(false);
        setAssignFormatSection(null);
        setAssignSelectedFormatId(null);
        setAssignFormatSearchTerm('');
        setAssignFormatTypeFilter('All');
    };

    const handleAssignFormatSubmit = async (e) => {
        e.preventDefault();
        if (!assignSelectedFormatId) { setError('Please select a manuscript format.'); return; }
        if (!assignFormatSection?.id) { setError('Section not found.'); return; }

        setIsSubmitting(true);
        setError('');
        try {
            const result = await updateSection(assignFormatSection.id, {
                formatID: assignSelectedFormatId,
            });

            if (result.success) {
                const selectedFormatData = formats?.find(f => f._id === assignSelectedFormatId);
                if (setSections) {
                    setSections(prev => {
                        const existing = Array.isArray(prev) ? prev : [];
                        return existing.map(s => {
                            const sid = s._id || s.id;
                            if (sid === assignFormatSection.id) {
                                return { ...s, formatID: selectedFormatData || assignSelectedFormatId };
                            }
                            return s;
                        });
                    });
                }
                closeAssignFormatModal();
                await fetchSections({ subjectId });
                if (onSectionUpdated) onSectionUpdated(result.data);
            } else {
                setError(result.message || result.error || 'Failed to assign format');
            }
        } catch (err) {
            setError(err.message || 'An unexpected error occurred');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleAddSection = async (e) => {
        if (e) e.preventDefault();
        if (!newSectionTitle.trim()) { setError('Class name is required'); return; }
        if (!subjectId) { setError('Subject ID is required. Please select a subject first.'); return; }

        try {
            setIsSubmitting(true);
            setError('');
            const result = await createSection({ name: newSectionTitle.trim(), subjectId });

            if (result.success) {
                const newSection = result.data || result.section || result.newSection;
                if (newSection && setSections) {
                    const normalized = {
                        id: newSection._id || newSection.id,
                        title: newSection.name || newSection.title || 'Untitled Class',
                        name: newSection.name || newSection.title,
                        subjectId: newSection.subjectId?._id || newSection.subjectId || '',
                        subjectName: newSection.subjectId?.title || newSection.subjectId?.name || '',
                        createdAt: newSection.createdAt || new Date().toISOString(),
                        updatedAt: newSection.updatedAt || new Date().toISOString(),
                        rawData: newSection
                    };
                    setSections(prev => {
                        const existing = Array.isArray(prev) ? prev : [];
                        const alreadyExists = existing.some(s => (s._id || s.id) === normalized.id);
                        if (alreadyExists) return existing;
                        return [newSection, ...existing];
                    });
                } else {
                    await fetchSections({ subjectId });
                }
                setNewSectionTitle('');
                setIsAddModalOpen(false);
                setError('');
                if (onSectionCreated) onSectionCreated(newSection);
                if (onAddSection) onAddSection(newSection);
            } else {
                setError(result.message || result.error || 'Failed to create class');
            }
        } catch (err) {
            setError(err.message || 'An unexpected error occurred');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleEditClick = (section) => {
        setEditingId(section.id);
        setEditTitle(section.title || section.name || '');
        setError('');
        setOpenMenuId(null);
    };

    const handleEditSave = async (id) => {
        if (!editTitle.trim()) { setError('Class name is required'); return; }
        try {
            setIsSubmitting(true);
            setError('');
            const result = await updateSection(id, { name: editTitle.trim() });
            if (result.success) {
                if (setSections) {
                    setSections(prev => {
                        const existing = Array.isArray(prev) ? prev : [];
                        return existing.map(s => {
                            const sid = s._id || s.id;
                            if (sid === id) return { ...s, name: editTitle.trim(), title: editTitle.trim() };
                            return s;
                        });
                    });
                } else {
                    await fetchSections({ subjectId });
                }
                setEditingId(null);
                setEditTitle('');
                setError('');
                if (onSectionUpdated) onSectionUpdated(result.data);
                if (onEditSection) onEditSection(id, editTitle.trim());
            } else {
                setError(result.message || result.error || 'Failed to update class');
            }
        } catch (err) {
            setError(err.message || 'An unexpected error occurred');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleEditCancel = () => {
        setEditingId(null);
        setEditTitle('');
        setError('');
    };

    const handleDeleteSection = async (id) => {
        const sectionToDelete = displaySections.find(s => s.id === id);
        const sectionName = sectionToDelete?.title || sectionToDelete?.name || 'this class';
        if (!window.confirm(`Are you sure you want to delete "${sectionName}"?`)) return;

        try {
            setIsSubmitting(true);
            setError('');
            const result = await deleteSection(id);
            if (result.success) {
                if (setSections) {
                    setSections(prev => {
                        const existing = Array.isArray(prev) ? prev : [];
                        return existing.filter(s => (s._id || s.id) !== id);
                    });
                } else {
                    await fetchSections({ subjectId });
                }
                setError('');
                if (onSectionDeleted) onSectionDeleted(id);
                if (onDeleteSection) onDeleteSection(id);
            } else {
                setError(result.message || result.error || 'Failed to delete class');
            }
        } catch (err) {
            setError(err.message || 'An unexpected error occurred');
        } finally {
            setIsSubmitting(false);
            setOpenMenuId(null);
        }
    };

    // ==================== BUTTON HANDLERS ====================
    const handleEditButtonClick = (e, section) => { e.stopPropagation(); handleEditClick(section); };
    const handleDeleteButtonClick = (e, id) => { e.stopPropagation(); handleDeleteSection(id); };
    const handleViewGroupsButtonClick = (e, section) => { e.stopPropagation(); handleViewGroups(section); };
    const handleMenuToggle = (e, id) => { e.stopPropagation(); setOpenMenuId(openMenuId === id ? null : id); };
    const handleAssignFormatButtonClick = (e, section) => { e.stopPropagation(); openAssignFormatModal(section); };

    const handleEditKeyDown = (e, id) => {
        if (e.key === 'Enter') handleEditSave(id);
        if (e.key === 'Escape') handleEditCancel();
    };

    const getSubjectName = (section) => {
        if (section.subjectName) return section.subjectName;
        if (section.subjectId?.title) return section.subjectId.title;
        if (section.subjectId?.name) return section.subjectId.name;
        return '';
    };

    // ==================== VIEW GROUPS ====================
    if (viewMode === 'groups' && selectedSectionForGroups) {
        return (
            <div className="w-full">
                <GroupDashboard
                    isOpen={true}
                    section={selectedSectionForGroups}
                    onClose={handleBackToSections}
                    onSectionChange={() => {}}
                    isViewingGroups={true}
                    onBackToSections={handleBackToSections}
                    selectedSectionForGroups={selectedSectionForGroups}
                    groupsData={[]}
                    isLoadingGroupsData={false}
                />
            </div>
        );
    }

    // ==================== LOADING ====================
    if (dailyLoading || (loading && displaySections.length === 0)) {
        return (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
                <div className="relative">
                    <div className="w-11 h-11 rounded-full border-[3px] border-slate-200 border-t-amber-500 animate-spin" />
                </div>
                <p className="text-xs text-slate-500 font-medium tracking-wide uppercase">Loading classes</p>
            </div>
        );
    }

    // ==================== MAIN VIEW ====================
    return (
        <div className="w-full">
            {/* ==================== HEADER (File Explorer Toolbar) ==================== */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-200">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-amber-100 border border-amber-200 text-amber-700 rounded-lg">
                        <FolderOpen className="w-5 h-5" strokeWidth={2} />
                    </div>
                    <div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-medium">
                            <span>Subject</span>
                            <ChevronRight className="w-3 h-3" />
                            <span className="text-slate-700">Classes</span>
                        </div>
                        <h2 className="text-base font-semibold text-slate-900 tracking-tight mt-0.5">
                            Classes
                            <span className="ml-2 text-xs font-normal text-slate-400">
                                {displaySections.length} folder{displaySections.length !== 1 ? 's' : ''}
                            </span>
                        </h2>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <div className="relative">
                        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        <input
                            type="text"
                            placeholder="Search folders..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full sm:w-56 pl-9 pr-9 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-400 transition"
                        />
                        {searchTerm && (
                            <button
                                onClick={() => setSearchTerm('')}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 rounded transition"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    <button
                        onClick={openAddModal}
                        disabled={!subjectId || isSubmitting}
                        className={`flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-lg transition-all ${
                            !subjectId || isSubmitting
                                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                : 'bg-slate-900 hover:bg-slate-800 text-white shadow-sm active:scale-[0.98]'
                        }`}
                    >
                        <Plus className="w-4 h-4 stroke-[2.5]" />
                        Create Class
                    </button>
                </div>
            </div>

            {/* ==================== ERROR ==================== */}
            {error && !isAddModalOpen && !isAssignFormatModalOpen && (
                <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-sm flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                    <span className="flex-1">{error}</span>
                    <button onClick={() => setError('')} className="text-rose-500 hover:text-rose-700 transition">
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* ==================== EMPTY STATE ==================== */}
            {displaySections.length === 0 && !searchTerm && !loading && (
                <div className="text-center py-20 px-6 border border-dashed border-slate-300 rounded-xl bg-slate-50/50">
                    <div className="relative inline-block mb-4">
                        <div className="w-16 h-12 bg-amber-200 rounded-md" />
                        <div className="absolute -top-1.5 left-1 w-8 h-3 bg-amber-300 rounded-t-md" />
                        <FolderOpen className="w-6 h-6 text-amber-700 absolute bottom-3 left-1/2 -translate-x-1/2" />
                    </div>
                    <h3 className="text-base font-semibold text-slate-800">This folder is empty</h3>
                    <p className="text-sm text-slate-500 mt-1.5 max-w-md mx-auto leading-relaxed">
                        No classes yet. Folders organize your manuscript into structured parts
                        like Chapter 1, Methodology, and more.
                    </p>
                    <button
                        onClick={openAddModal}
                        disabled={!subjectId}
                        className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition disabled:opacity-50"
                    >
                        <Plus className="w-4 h-4" />
                        New Folder
                    </button>
                </div>
            )}

            {/* ==================== NO SEARCH RESULTS ==================== */}
            {displaySections.length > 0 && filteredSections.length === 0 && searchTerm && (
                <div className="text-center py-16 border border-dashed border-slate-200 rounded-xl">
                    <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-3">
                        <Search className="w-6 h-6 text-slate-400" />
                    </div>
                    <h4 className="text-sm font-semibold text-slate-700">No folders found</h4>
                    <p className="text-xs text-slate-500 mt-1">
                        No results for <span className="font-semibold text-slate-700">"{searchTerm}"</span>
                    </p>
                    <button
                        onClick={() => setSearchTerm('')}
                        className="mt-3 text-xs font-semibold text-slate-700 hover:text-slate-900 hover:underline"
                    >
                        Clear search
                    </button>
                </div>
            )}

            {/* ==================== FOLDER GRID ==================== */}
            {filteredSections.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                    {filteredSections.map((section, index) => {
                        const isEditing = editingId === section.id;
                        const folderColor = FOLDER_COLORS[index % FOLDER_COLORS.length];
                        const isMenuOpen = openMenuId === section.id;
        
                        return (
                            <div key={section.id || index} className="relative group">
                                {/* ===== FOLDER SHAPE ===== */}
                                <div
                                    onClick={() => handleSectionClick(section)}
                                    className={`relative cursor-pointer transition-all duration-200 ${
                                        !isEditing ? 'hover:-translate-y-1' : ''
                                    }`}
                                >
                                    {/* FOLDER TAB (top-left) */}
                                    <div className={`relative ml-3 w-24 h-2.5 ${folderColor.tab} rounded-t-md`} />

                                    {/* FOLDER BODY */}
                                    <div
                                        className={`relative ${folderColor.body} ${folderColor.border} border border-t-0 rounded-tr-lg rounded-b-lg shadow-sm group-hover:shadow-md transition-shadow overflow-visible ${
                                            isEditing ? 'ring-2 ring-slate-900/20' : ''
                                        }`}
                                    >
                                        {/* LABEL AREA (inside folder, upper) */}
                                        <div className="px-3.5 pt-3 pb-2">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0 flex-1">
                                                    {isEditing ? (
                                                        <input
                                                            type="text"
                                                            value={editTitle}
                                                            onChange={(e) => { setEditTitle(e.target.value); if (error) setError(''); }}
                                                            onKeyDown={(e) => handleEditKeyDown(e, section.id)}
                                                            onClick={(e) => e.stopPropagation()}
                                                            className="w-full px-2 py-1 bg-white text-slate-800 text-sm font-semibold rounded outline-none focus:ring-2 focus:ring-slate-900/20 border border-slate-300"
                                                            autoFocus
                                                            disabled={isSubmitting}
                                                        />
                                                    ) : (
                                                        <h3 className={`text-[13px] font-bold ${folderColor.text} leading-snug line-clamp-2`}>
                                                            {section.title || section.name || 'Untitled Class'}
                                                        </h3>
                                                    )}
                                                    {getSubjectName(section) && !isEditing && (
                                                        <p className="text-[10px] text-slate-500 mt-0.5 truncate font-medium">
                                                            {getSubjectName(section)}
                                                        </p>
                                                    )}
                                                </div>

                                                {!isEditing && (
                                                    <div className="relative shrink-0">
                                                        <button
                                                            onClick={(e) => handleMenuToggle(e, section.id)}
                                                            className="p-1 text-slate-500 hover:text-slate-800 hover:bg-white/60 rounded transition"
                                                            title="Menu"
                                                        >
                                                            <MoreVertical className="w-3.5 h-3.5" />
                                                        </button>

                                                        {isMenuOpen && (
                                                            <div
                                                                onClick={(e) => e.stopPropagation()}
                                                                className="absolute right-0 top-full mt-1 w-48 bg-white rounded-lg shadow-lg border border-slate-200 py-1 z-30"
                                                            >
                                                                <button
                                                                    onClick={(e) => handleAssignFormatButtonClick(e, section)}
                                                                    disabled={isSubmitting}
                                                                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
                                                                >
                                                                    <FileCog className="w-3.5 h-3.5 text-slate-500" />
                                                                    Assign format
                                                                </button>
                                                                <button
                                                                    onClick={(e) => handleEditButtonClick(e, section)}
                                                                    disabled={isSubmitting}
                                                                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
                                                                >
                                                                    <Edit2 className="w-3.5 h-3.5 text-slate-500" />
                                                                    Rename
                                                                </button>
                                                                <div className="h-px bg-slate-100 my-1" />
                                                                <button
                                                                    onClick={(e) => handleDeleteButtonClick(e, section.id)}
                                                                    disabled={isSubmitting}
                                                                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 transition disabled:opacity-50"
                                                                >
                                                                    <Trash2 className="w-3.5 h-3.5" />
                                                                    Delete folder
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {/* DIVIDER */}
                                        <div className="mx-3.5 border-t border-dashed border-slate-400/30" />

                                        {/* FILE INFO ROWS */}
                                        <div className="px-3.5 py-2.5 space-y-1.5">
                                            {isEditing ? (
                                                <div className="flex items-center gap-2 pt-1">
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); handleEditSave(section.id); }}
                                                        disabled={isSubmitting}
                                                        className="flex-1 px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold rounded transition flex items-center justify-center gap-1 disabled:opacity-50"
                                                    >
                                                        {isSubmitting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                                                        Save
                                                    </button>
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); handleEditCancel(); }}
                                                        disabled={isSubmitting}
                                                        className="flex-1 px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-600 text-[11px] font-medium rounded transition disabled:opacity-50"
                                                    >
                                                        Cancel
                                                    </button>
                                                </div>
                                            ) : (
                                                <>
                                                    {/* FORMAT ROW */}
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); openAssignFormatModal(section); }}
                                                        className="w-full flex items-center justify-between gap-2 text-[11px] hover:bg-white/50 rounded px-1 -mx-1 py-0.5 transition group/row"
                                                    >
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <FileCog className="w-3 h-3 text-slate-500 shrink-0" />
                                                            <span className="text-slate-500 shrink-0">Format:</span>
                                                            {section.formatDetails ? (
                                                                <span className="text-slate-800 font-medium truncate">
                                                                    {section.formatTitle}
                                                                </span>
                                                            ) : (
                                                                <span className="text-slate-400 italic truncate">Not assigned</span>
                                                            )}
                                                        </div>
                                                        <ChevronRight className="w-3 h-3 text-slate-400 group-hover/row:translate-x-0.5 transition-transform shrink-0" />
                                                    </button>

                                                    {/* DATE ROW */}
                                                    <div className="flex items-center gap-1.5 text-[11px] px-1 -mx-1">
                                                        <Calendar className="w-3 h-3 text-slate-500 shrink-0" />
                                                        <span className="text-slate-500">Created: </span>
                                                        <span className="text-slate-700 font-medium">
                                                            {section.createdAt ? new Date(section.createdAt).toLocaleDateString('en-US', {
                                                                month: 'short',
                                                                day: 'numeric',
                                                                year: 'numeric'
                                                            }) : 'N/A'}
                                                        </span>
                                                    </div>
                                                </>
                                            )}
                                        </div>

                                        {/* FOLDER BOTTOM BAR — Open action */}
                                        {!isEditing && (
                                            <div
                                                onClick={(e) => handleViewGroupsButtonClick(e, section)}
                                                className="flex items-center justify-between px-3.5 py-2 border-t border-slate-400/20 bg-white/40 rounded-b-lg text-[11px] font-semibold text-slate-700 hover:bg-white/70 transition cursor-pointer"
                                            >
                                                <div className="flex items-center gap-1.5">
                                                    <Users className="w-3 h-3" />
                                                    <span>View Groups</span>
                                                </div>
                                                <ChevronRight className="w-3 h-3" />
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* ==================== FOOTER STATS ==================== */}
            {displaySections.length > 0 && (
                <div className="mt-5 flex items-center justify-between text-xs text-slate-500 px-1">
                    <span>
                        Showing <strong className="text-slate-800 font-semibold">{filteredSections.length}</strong> of{' '}
                        <strong className="text-slate-800 font-semibold">{displaySections.length}</strong> folder{displaySections.length !== 1 ? 's' : ''}
                    </span>
                    {searchTerm && (
                        <button
                            onClick={() => setSearchTerm('')}
                            className="text-slate-700 hover:text-slate-900 font-semibold hover:underline"
                        >
                            Reset filter
                        </button>
                    )}
                </div>
            )}

            {/* ==================== CREATE FOLDER MODAL ==================== */}
            {isAddModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-[fadeIn_0.15s_ease-out]">
                    <div className="bg-white rounded-xl max-w-md w-full shadow-xl border border-slate-200 relative overflow-hidden animate-[slideUp_0.2s_ease-out]">
                        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="p-1.5 bg-amber-100 border border-amber-200 text-amber-700 rounded-md">
                                    <FolderOpen className="w-4 h-4" strokeWidth={2} />
                                </div>
                                <div>
                                    <h3 className="text-sm font-semibold text-slate-900"></h3>Create Class
                                    <p className="text-[11px] text-slate-500 mt-0.5">Create a class folder</p>
                                </div>
                            </div>
                            <button
                                onClick={closeAddModal}
                                disabled={isSubmitting}
                                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-md transition disabled:opacity-50"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleAddSection} className="p-5 space-y-4">
                            <div>
                                <label className="block font-semibold text-[11px] text-slate-600 mb-1.5 uppercase tracking-wider">
                                    Folder Name <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    placeholder="e.g. BSIT 3A - Web Development"
                                    value={newSectionTitle}
                                    onChange={(e) => { setNewSectionTitle(e.target.value); if (error) setError(''); }}
                                    className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-400 transition"
                                    autoFocus
                                    disabled={isSubmitting}
                                />
                                {!subjectId && (
                                    <p className="mt-2 text-xs text-amber-600 flex items-center gap-1.5">
                                        <AlertCircle className="w-3.5 h-3.5" />
                                        Please select a subject first
                                    </p>
                                )}
                            </div>

                            {error && (
                                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs flex items-start gap-2">
                                    <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                                    <span className="flex-1">{error}</span>
                                </div>
                            )}

                            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={closeAddModal}
                                    disabled={isSubmitting}
                                    className="px-3.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmitting || !subjectId || !newSectionTitle.trim()}
                                    className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {isSubmitting ? (
                                        <><Loader2 className="w-3.5 h-3.5 animate-spin" />Creating...</>
                                    ) : (
                                        <><Check className="w-3.5 h-3.5" />Create Folder</>
                                    )}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ==================== ASSIGN FORMAT MODAL ==================== */}
            {isAssignFormatModalOpen && assignFormatSection && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-[fadeIn_0.15s_ease-out]">
                    <div className="bg-white rounded-xl max-w-2xl w-full shadow-xl border border-slate-200 relative max-h-[90vh] overflow-y-auto animate-[slideUp_0.2s_ease-out]">
                        <div className="sticky top-0 bg-white z-10 px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="p-1.5 bg-slate-900 text-white rounded-md">
                                    <FileCog className="w-4 h-4" />
                                </div>
                                <div>
                                    <h3 className="text-sm font-semibold text-slate-900">Assign Manuscript Format</h3>
                                    <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-md">
                                        {assignFormatSection.title}
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={closeAssignFormatModal}
                                disabled={isSubmitting}
                                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-md transition disabled:opacity-50"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleAssignFormatSubmit} className="p-5 space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div className="relative">
                                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        placeholder="Search formats..."
                                        value={assignFormatSearchTerm}
                                        onChange={(e) => setAssignFormatSearchTerm(e.target.value)}
                                        className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                                    />
                                </div>
                                <select
                                    value={assignFormatTypeFilter}
                                    onChange={(e) => setAssignFormatTypeFilter(e.target.value)}
                                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                                >
                                    {formatTypes.map((type) => (
                                        <option key={type} value={type}>
                                            {type === 'All' ? 'All Types' : type}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <div className="flex items-center justify-between mb-2">
                                    <label className="font-semibold text-[11px] text-slate-600 uppercase tracking-wider">
                                        Select Format <span className="text-rose-500">*</span>
                                    </label>
                                    <span className="text-[11px] text-slate-400">
                                        {filteredAssignFormats.length} available
                                    </span>
                                </div>

                                {formats && formats.length > 0 ? (
                                    filteredAssignFormats.length > 0 ? (
                                        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                                            {filteredAssignFormats.map((format) => {
                                                const formatAccent = getFormatAccent(format.type);
                                                const FormatIcon = getFormatIcon(format.type);
                                                const isSelected = assignSelectedFormatId === format._id;

                                                return (
                                                    <label
                                                        key={format._id}
                                                        className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-all ${
                                                            isSelected
                                                                ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900/10'
                                                                : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                                                        }`}
                                                    >
                                                        <input
                                                            type="radio"
                                                            name="assignFormatID"
                                                            value={format._id}
                                                            checked={isSelected}
                                                            onChange={(e) => setAssignSelectedFormatId(e.target.value)}
                                                            className="mt-0.5 w-3.5 h-3.5 text-slate-900 focus:ring-slate-900/20"
                                                        />
                                                        <div className="flex-1 min-w-0">
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                <span className="font-semibold text-slate-900 text-xs">
                                                                    {format.titleFormat}
                                                                </span>
                                                                {format.type && (
                                                                    <span className={`text-[9px] font-semibold ${formatAccent.chip} px-1.5 py-0.5 rounded ring-1 ring-inset`}>
                                                                        {format.type}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {format.description && (
                                                                <p className="text-[11px] text-slate-500 mt-1 leading-tight line-clamp-2">
                                                                    {format.description}
                                                                </p>
                                                            )}
                                                            {format.fileUrl && (
                                                                <a
                                                                    href={format.fileUrl}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    onClick={(e) => e.stopPropagation()}
                                                                    className="inline-flex items-center gap-1 text-[10px] text-slate-600 hover:text-slate-900 mt-1.5 font-semibold"
                                                                >
                                                                    <ExternalLink className="w-2.5 h-2.5" />
                                                                    View file
                                                                </a>
                                                            )}
                                                        </div>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <div className="py-10 text-center bg-slate-50 rounded-lg border border-slate-200">
                                            <Search className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                                            <p className="text-xs text-slate-600">No formats match your search.</p>
                                        </div>
                                    )
                                ) : (
                                    <div className="py-10 text-center bg-slate-50 rounded-lg border border-slate-200">
                                        <FileCog className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                                        <p className="text-xs text-slate-600">No formats available. Upload a format first.</p>
                                    </div>
                                )}
                            </div>

                            {assignFormatSection.formatDetails && (
                                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                                    <p className="text-[11px] text-slate-600">
                                        <span className="font-semibold text-slate-800">Currently assigned:</span>{' '}
                                        {assignFormatSection.formatTitle}
                                        {assignFormatSection.formatType && (
                                            <span className="ml-1 text-slate-500">({assignFormatSection.formatType})</span>
                                        )}
                                    </p>
                                </div>
                            )}

                            {error && (
                                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs flex items-start gap-2">
                                    <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                                    <span className="flex-1">{error}</span>
                                </div>
                            )}

                            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={closeAssignFormatModal}
                                    disabled={isSubmitting}
                                    className="px-3.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmitting || !assignSelectedFormatId}
                                    className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {isSubmitting ? (
                                        <><Loader2 className="w-3.5 h-3.5 animate-spin" />Assigning...</>
                                    ) : (
                                        <><FileCog className="w-3.5 h-3.5" />Assign Format</>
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
};

export default SubjectSections;