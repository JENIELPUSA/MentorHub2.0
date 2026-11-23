import React, {
    useState,
    useMemo,
    useContext,
    useEffect,
    useCallback,
    useRef,
} from "react";
import {
    CheckCircle2,
    ChevronDown,
    ChevronRight,
    Plus,
    RotateCcw,
    FileText,
    AlertCircle,
    Trash2,
    Award,
    Layers,
    Calendar,
    Sparkles,
    UploadCloud,
    Loader2,
    ShieldAlert,
    X,
    Pencil,
    Save,
} from "lucide-react";

import { ChapterMilestoneContext } from "../../contexts/ChapterMilestoneContext/ChapterMilestoneContext";

// ============================================================
// ENUMS & CONSTANTS
// ============================================================
export const CHAPTERS = [
    "Chapter 1",
    "Chapter 2",
    "Chapter 3",
    "Chapter 4",
    "Chapter 5",
    "Full Manuscript",
];

// ============================================================
// HELPERS: ID NORMALIZATION
// ============================================================
const normalizeId = (value) => {
    if (value == null) return "";
    if (typeof value === "string") return value.trim();
    if (typeof value === "object") {
        if (
            typeof value.toString === "function" &&
            value.toString !== Object.prototype.toString
        ) {
            return value.toString().trim();
        }
        if (value._id != null) return normalizeId(value._id);
    }
    return String(value).trim();
};

// normalize Mongo Extended-JSON IDs to plain strings
const normalizeMongoId = (value) => {
    if (value == null) return "";
    if (typeof value === "string") return value.trim();
    if (typeof value === "object") {
        if (value.$oid) return String(value.$oid).trim();
        if (value._id != null) return normalizeMongoId(value._id);
        if (
            typeof value.toString === "function" &&
            value.toString !== Object.prototype.toString
        ) {
            return value.toString().trim();
        }
    }
    return String(value).trim();
};

// normalize Mongo Extended-JSON dates to ISO strings
const normalizeMongoDate = (value) => {
    if (value == null) return null;
    if (typeof value === "string") return value;
    if (typeof value === "object" && value.$date) return value.$date;
    if (value instanceof Date) return value.toISOString();
    return value;
};

const safeChapterName = (value) =>
    typeof value === "string" ? value.trim() : "";

// ============================================================
// HELPER: RECOMPUTE AGGREGATES
// ============================================================
export function computeChapterMetrics(chapterDoc) {
    if (!chapterDoc) {
        return {
            milestones: [],
            isAllRequiredCompleted: false,
            completedCount: 0,
            totalCount: 0,
            progressPercentage: 0,
        };
    }

    const processedMilestones = (chapterDoc.milestones || []).map((m) => {
        const cl = m.checklist || [];
        const checklistTotalCount = cl.length;
        const checklistCompletedCount = cl.filter(
            (c) => c.status === "Completed"
        ).length;

        const requiredCl = cl.filter((c) => c.isRequired);
        let updatedStatus = m.status;
        let updatedCompletedAt = m.completedAt;
        let updatedCompletedBy = m.completedBy;

        if (
            requiredCl.length > 0 &&
            requiredCl.every((c) => c.status === "Completed")
        ) {
            if (updatedStatus !== "Completed") {
                updatedStatus = "Completed";
                updatedCompletedAt =
                    updatedCompletedAt || new Date().toISOString();
                updatedCompletedBy = updatedCompletedBy || "System Auto-Complete";
            }
        }

        return {
            ...m,
            status: updatedStatus,
            completedAt: updatedCompletedAt,
            completedBy: updatedCompletedBy,
            checklistTotalCount,
            checklistCompletedCount,
        };
    });

    const required = processedMilestones.filter((m) => m.isRequired);
    const completed = processedMilestones.filter(
        (m) => m.status === "Completed"
    );
    const completedRequired = required.filter(
        (m) => m.status === "Completed"
    );

    const totalCount = processedMilestones.length;
    const completedCount = completed.length;
    const progressPercentage = totalCount
        ? Math.round((completedCount / totalCount) * 100)
        : 0;
    const isAllRequiredCompleted =
        required.length > 0 && completedRequired.length === required.length;

    return {
        ...chapterDoc,
        milestones: processedMilestones,
        totalCount,
        completedCount,
        progressPercentage,
        isAllRequiredCompleted,
    };
}

// ============================================================
// 1. CHAPTER SIDEBAR COMPONENT
// ============================================================
export function ChapterSidebar({
    chapters = CHAPTERS,
    chaptersData,
    selectedChapter,
    onSelectChapter,
    hideInfoCard = false, // NEW: itago ang Auto-Complete card kapag published na
}) {
    return (
        <aside className="lg:col-span-4 xl:col-span-3 space-y-3">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 shadow-sm">
                <div className="px-2.5 py-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
                    <span>Manuscript Chapters</span>
                    <span>Progress</span>
                </div>

                <nav className="space-y-1 mt-1">
                    {chapters.map((chapterName) => {
                        const metrics = computeChapterMetrics(
                            chaptersData[chapterName]
                        );
                        const isSelected = selectedChapter === chapterName;

                        return (
                            <button
                                key={chapterName}
                                type="button"
                                onClick={() => onSelectChapter(chapterName)}
                                className={`w-full text-left px-3 py-2.5 rounded-xl transition-all flex items-center justify-between gap-2 ${isSelected
                                        ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
                                        : "hover:bg-slate-100 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300"
                                    }`}
                            >
                                <div className="flex items-center gap-2.5 min-w-0">
                                    {metrics.isAllRequiredCompleted ? (
                                        <CheckCircle2
                                            className={`w-4 h-4 shrink-0 ${isSelected ? "text-emerald-300" : "text-emerald-500"
                                                }`}
                                        />
                                    ) : (
                                        <FileText
                                            className={`w-4 h-4 shrink-0 ${isSelected ? "text-indigo-200" : "text-slate-400"
                                                }`}
                                        />
                                    )}
                                    <span className="font-medium text-sm truncate">
                                        {chapterName}
                                    </span>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                    {metrics.totalCount > 0 ? (
                                        <span
                                            className={`text-xs font-semibold px-2 py-0.5 rounded-full ${isSelected
                                                    ? "bg-indigo-500 text-white"
                                                    : metrics.progressPercentage === 100
                                                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                                                        : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                                                }`}
                                        >
                                            {metrics.progressPercentage}%
                                        </span>
                                    ) : (
                                        <span
                                            className={`text-[11px] ${isSelected ? "text-indigo-200" : "text-slate-400"
                                                }`}
                                        >
                                            Empty
                                        </span>
                                    )}
                                </div>
                            </button>
                        );
                    })}
                </nav>
            </div>

            {!hideInfoCard && (
                <div className="bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 rounded-2xl p-4 text-xs text-indigo-900 dark:text-indigo-200 space-y-1.5">
                    <div className="font-semibold flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        <span>Checklist Auto-Complete</span>
                    </div>
                    <p className="leading-relaxed text-indigo-800/80 dark:text-indigo-300/80">
                        When all <strong>Required</strong> checklist items in a milestone
                        are completed, the parent milestone is automatically marked as{" "}
                        <strong>Completed</strong>.
                    </p>
                </div>
            )}
        </aside>
    );
}

// ============================================================
// 2. CHAPTER OVERVIEW CARD COMPONENT
// ============================================================
export function ChapterOverviewCard({
    chapterDoc,
    onOpenAddMilestone,
    onRequestReset,
    onRequestPublish,
    isPublishing = false,
    hasPublished = false, // NEW: itago ang Add, Publish, Reset kapag published na
    canPublish = true, // NEW: disabled ang Publish kapag may chapter na walang milestone
    missingChapters = [],
}) {
    return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-xl sm:text-2xl font-bold">
                            {chapterDoc.chapter}
                        </h2>

                        {chapterDoc.isAllRequiredCompleted ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                <Award className="w-3.5 h-3.5" />
                                All Required Milestones Completed
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                <AlertCircle className="w-3.5 h-3.5" />
                                Pending Required Deliverables
                            </span>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>
                            Completed:{" "}
                            <strong className="text-slate-700 dark:text-slate-200">
                                {chapterDoc.completedCount} / {chapterDoc.totalCount}
                            </strong>{" "}
                            milestones
                        </span>

                        {chapterDoc.chapterSubmittedAt ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                                <Calendar className="w-3.5 h-3.5" />
                                Submitted ({chapterDoc.chapterTrackingId || "Tracked"})
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1 text-slate-400">
                                <Calendar className="w-3.5 h-3.5" />
                                Not yet submitted
                            </span>
                        )}
                    </div>
                </div>

                {!hasPublished && (
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={onOpenAddMilestone}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-medium transition shadow-sm"
                        >
                            <Plus className="w-4 h-4" />
                            Add Milestone
                        </button>

                        <button
                            type="button"
                            onClick={onRequestPublish}
                            disabled={isPublishing || !canPublish}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-medium transition shadow-sm"
                            title={
                                canPublish
                                    ? "Publish milestone templates to all proposed titles"
                                    : `Add milestones to all chapters first. Missing: ${missingChapters.join(", ")}`
                            }
                        >
                            {isPublishing ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <UploadCloud className="w-4 h-4" />
                            )}
                            {isPublishing ? "Publishing..." : "Publish"}
                        </button>

                        {chapterDoc.totalCount > 0 && (
                            <button
                                type="button"
                                onClick={onRequestReset}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 dark:hover:bg-rose-950/40 transition"
                                title="Reset all milestones & checklists to Pending"
                            >
                                <RotateCcw className="w-4 h-4" />
                                Reset
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

// ============================================================
// 3. CHECKLIST ITEM ROW COMPONENT (no status)
// ============================================================
export function ChecklistItemRow({ item, onDelete }) {
    const isCompleted = item.status === "Completed";

    return (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70">
            <div className="flex items-start gap-2.5 min-w-0">
                <div className="mt-0.5 shrink-0">
                    {isCompleted ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                        <FileText className="w-4 h-4 text-slate-400" />
                    )}
                </div>

                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <span
                            className={`text-sm font-medium ${isCompleted
                                    ? "line-through text-slate-400 dark:text-slate-500"
                                    : "text-slate-800 dark:text-slate-100"
                                }`}
                        >
                            {item.label}
                        </span>
                        {item.isRequired ? (
                            <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/70">
                                Required
                            </span>
                        ) : (
                            <span className="text-[10px] font-medium uppercase px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                                Optional
                            </span>
                        )}
                    </div>

                    {item.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {item.description}
                        </p>
                    )}

                    {(item.completedBy || item.completedAt) && (
                        <p className="text-[11px] text-slate-400 mt-1">
                            {item.completedBy ? `By ${item.completedBy}` : ""}{" "}
                            {item.completedAt
                                ? `• ${new Date(item.completedAt).toLocaleDateString()}`
                                : ""}
                        </p>
                    )}
                </div>
            </div>

            <div className="flex items-center justify-end gap-2 shrink-0 pl-6 sm:pl-0">
                <button
                    type="button"
                    onClick={() => onDelete(item._id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                    title="Delete checklist item"
                >
                    <Trash2 className="w-3.5 h-3.5" />
                </button>
            </div>
        </div>
    );
}

// ============================================================
// 4. MILESTONE CARD COMPONENT
// ============================================================
export function MilestoneCard({
    milestone,
    index,
    isExpanded,
    onToggleExpand,
    onDeleteMilestone,
    onEditMilestone,
}) {
    return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                    <button
                        type="button"
                        onClick={() => onToggleExpand(milestone._id)}
                        className="mt-1 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 shrink-0"
                        aria-label="Toggle details"
                    >
                        {isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                        ) : (
                            <ChevronRight className="w-4 h-4" />
                        )}
                    </button>

                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-mono font-semibold text-slate-400">
                                #{milestone.order || index + 1}
                            </span>
                            <h3 className="font-semibold text-base text-slate-900 dark:text-slate-100">
                                {milestone.label}
                            </h3>
                            {milestone.isRequired && (
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60">
                                    Required
                                </span>
                            )}
                        </div>

                        {milestone.description && (
                            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                                {milestone.description}
                            </p>
                        )}

                        <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-slate-500 dark:text-slate-400">
                            <span>
                                Checklist:{" "}
                                <strong className="text-slate-700 dark:text-slate-200">
                                    {milestone.checklistCompletedCount ?? 0} /{" "}
                                    {milestone.checklistTotalCount ??
                                        (milestone.checklist || []).length}
                                </strong>
                            </span>
                            {milestone.completedBy && (
                                <span>• Completed by {milestone.completedBy}</span>
                            )}
                        </div>
                    </div>
                </div>

                <div className="flex items-center justify-end gap-2 shrink-0 pl-8 sm:pl-0">
                    {/* Pareho ng delete: milestone._id lang ang ipinapasa */}
                    <button
                        type="button"
                        onClick={() => onEditMilestone?.(milestone._id)}
                        className="p-2 rounded-xl text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition"
                        title="Edit milestone"
                    >
                        <Pencil className="w-4 h-4" />
                    </button>

                    <button
                        type="button"
                        onClick={() => onDeleteMilestone(milestone._id)}
                        className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                        title="Delete milestone"
                    >
                        <Trash2 className="w-4 h-4" />
                    </button>
                </div>
            </div>

            {isExpanded && (
                <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    No additional details.
                </div>
            )}
        </div>
    );
}

// ============================================================
// 4b. EDIT MILESTONE MODAL
// ============================================================
export function EditMilestoneModal({
    isOpen,
    milestone,
    isSaving = false,
    onClose,
    onConfirm,
}) {
    const [form, setForm] = useState({
        label: "",
        description: "",
        isRequired: true,
    });

    useEffect(() => {
        if (isOpen && milestone) {
            setForm({
                label: milestone.label || "",
                description: milestone.description || "",
                isRequired: milestone.isRequired ?? true,
            });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, milestone?._id]);

    if (!isOpen || !milestone) return null;

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!form.label.trim() || isSaving) return;
        onConfirm({
            label: form.label.trim(),
            description: form.description.trim(),
            isRequired: !!form.isRequired,
        });
    };

    return (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <form
                onSubmit={handleSubmit}
                className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4"
            >
                <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-full bg-indigo-100 dark:bg-indigo-950/60 flex items-center justify-center shrink-0">
                            <Pencil className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                        </div>
                        <div>
                            <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">
                                Edit Milestone
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                Update the milestone title, description, or
                                requirement.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isSaving}
                        className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                        aria-label="Close"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <div className="space-y-3">
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Milestone Title <span className="text-rose-600">*</span>
                        </label>
                        <input
                            type="text"
                            required
                            value={form.label}
                            onChange={(e) =>
                                setForm((p) => ({ ...p, label: e.target.value }))
                            }
                            className="w-full text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2"
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Description
                        </label>
                        <textarea
                            rows={3}
                            value={form.description}
                            onChange={(e) =>
                                setForm((p) => ({
                                    ...p,
                                    description: e.target.value,
                                }))
                            }
                            className="w-full text-xs sm:text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 resize-none"
                            placeholder="Short description or deliverable criteria..."
                        />
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs sm:text-sm cursor-pointer">
                        <input
                            type="checkbox"
                            checked={form.isRequired}
                            onChange={(e) =>
                                setForm((p) => ({
                                    ...p,
                                    isRequired: e.target.checked,
                                }))
                            }
                            className="rounded border-slate-300 text-indigo-600"
                        />
                        Required milestone
                    </label>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isSaving}
                        className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50"
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        disabled={isSaving || !form.label.trim()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                        {isSaving ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            <Save className="w-4 h-4" />
                        )}
                        {isSaving ? "Saving..." : "Save Changes"}
                    </button>
                </div>
            </form>
        </div>
    );
}

// ============================================================
// 5. PUBLISH CONFIRM MODAL
// ============================================================
export function PublishConfirmModal({
    isOpen,
    onClose,
    onConfirm,
    isPublishing = false,
}) {
    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-950/60 flex items-center justify-center shrink-0">
                            <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                        </div>
                        <div>
                            <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">
                                Publish Chapter Milestones?
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                This action is permanent and cannot be undone.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isPublishing}
                        className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                        aria-label="Close"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-3.5 space-y-2">
                    <p className="text-xs sm:text-sm font-semibold text-amber-900 dark:text-amber-200">
                        ⚠️ Important Reminder
                    </p>
                    <p className="text-xs text-amber-800/90 dark:text-amber-300/90 leading-relaxed">
                        <strong>
                            Once you publish, the content in each chapter can no
                            longer be edited.
                        </strong>{" "}
                        Please make sure that everything you placed in every
                        chapter is correct and final before proceeding.
                    </p>
                    <ul className="text-xs text-amber-800/90 dark:text-amber-300/90 list-disc list-inside space-y-0.5 pt-1">
                        <li>Review all milestones and checklist items per chapter.</li>
                        <li>Double-check labels, descriptions, and requirements.</li>
                        <li>Confirm that nothing is missing or misspelled.</li>
                    </ul>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isPublishing}
                        className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={isPublishing}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                        {isPublishing ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            <UploadCloud className="w-4 h-4" />
                        )}
                        {isPublishing ? "Publishing..." : "Yes, Publish Now"}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ============================================================
// 6. MAIN TRACKER CONTAINER
// ============================================================
export function ChapterMilestoneTracker({
    proposedTitleId = "title_001",
    groupId = "group_alpha",
}) {
    // ---- CONTEXT ----
    const {
        chapterMilestones,
        isLoading,
        customError,
        fetchChapterMilestones,
        createChapterMilestone,
        resetMilestones,
        addMilestoneItem,
        deleteMilestoneItem,
        updateChapterMilestone,
        updateMilestone,
        publishMilestone,
        isPublishing,
        publishResult,
        clearPublishResult,
    } = useContext(ChapterMilestoneContext);

    // Prefer `updateMilestone`; fall back to `updateChapterMilestone`
    const editMilestoneFn = updateMilestone || updateChapterMilestone;

    // ---- UI STATE ----
    const [selectedChapter, setSelectedChapter] = useState("Chapter 1");
    const [expandedMilestones, setExpandedMilestones] = useState({});
    const [showAddMilestone, setShowAddMilestone] = useState(false);
    const [newMilestone, setNewMilestone] = useState({
        label: "",
        description: "",
        isRequired: true,
    });
    const [showResetConfirm, setShowResetConfirm] = useState(false);
    const [showPublishConfirm, setShowPublishConfirm] = useState(false);

    // Edit modal state (id na lang ang tinatago, parang delete)
    const [editingMilestoneId, setEditingMilestoneId] = useState(null);
    const [isSavingMilestone, setIsSavingMilestone] = useState(false);

    const [toast, setToast] = useState(null);

    // guard so the mount fetch only fires ONCE per (title, group)
    const mountFetchedRef = useRef("");

    const notify = useCallback((msg) => {
        setToast(msg);
        setTimeout(() => setToast(null), 3000);
    }, []);

    // ---- HYDRATE FROM CONTEXT (normalized IDs + dates) ----
    const chaptersData = useMemo(() => {
        const targetTitle = normalizeId(proposedTitleId);
        const map = {};

        const byChapter = new Map();
        (chapterMilestones || []).forEach((doc) => {
            const ch = safeChapterName(doc?.chapter);
            if (!ch) return;

            // Normalize every Mongo Extended-JSON value to plain JS
            const normalizedDoc = {
                ...doc,
                _id: normalizeMongoId(doc?._id),
                proposedTitleId: normalizeMongoId(doc?.proposedTitleId),
                groupId: normalizeMongoId(doc?.groupId),
                createdBy: normalizeMongoId(doc?.createdBy),
                createdAt: normalizeMongoDate(doc?.createdAt),
                chapterSubmittedAt: normalizeMongoDate(doc?.chapterSubmittedAt),
                milestones: (doc?.milestones || []).map((m) => ({
                    ...m,
                    _id: normalizeMongoId(m?._id),
                    completedAt: normalizeMongoDate(m?.completedAt),
                })),
            };

            if (!byChapter.has(ch)) byChapter.set(ch, []);
            byChapter.get(ch).push(normalizedDoc);
        });

        CHAPTERS.forEach((ch) => {
            const candidates = byChapter.get(ch) || [];

            let found = candidates.find(
                (c) => normalizeId(c?.proposedTitleId) === targetTitle
            );

            if (!found && groupId) {
                const targetGroup = normalizeId(groupId);
                found = candidates.find(
                    (c) => normalizeId(c?.groupId) === targetGroup
                );
            }

            if (!found && candidates.length > 0) found = candidates[0];

            map[ch] = found
                ? { ...found, chapter: ch }
                : {
                    _id: null,
                    proposedTitleId,
                    groupId,
                    chapter: ch,
                    milestones: [],
                    chapterSubmittedAt: null,
                    chapterTrackingId: null,
                };
        });

        return map;
    }, [chapterMilestones, proposedTitleId, groupId]);

    // ---- SINGLE INITIAL FETCH ----
    useEffect(() => {
        const key = `${normalizeId(proposedTitleId)}::${normalizeId(groupId)}`;
        if (mountFetchedRef.current === key) return;
        mountFetchedRef.current = key;

        fetchChapterMilestones({ proposedTitleId, groupId });
    }, [fetchChapterMilestones, proposedTitleId, groupId]);

    // ---- DERIVED ----
    const currentChapterDoc = useMemo(
        () => computeChapterMetrics(chaptersData[selectedChapter]),
        [chaptersData, selectedChapter]
    );

    // Milestone para sa modal (prefill lang) — hinahanap gamit ang id
    const editingMilestone = useMemo(() => {
        const msId = normalizeMongoId(editingMilestoneId);
        if (!msId) return null;
        return (
            currentChapterDoc.milestones.find(
                (m) => normalizeMongoId(m._id) === msId
            ) || null
        );
    }, [editingMilestoneId, currentChapterDoc]);

    const overallStats = useMemo(() => {
        let totalMilestones = 0;
        let completedMilestones = 0;
        let readyChapters = 0;

        CHAPTERS.forEach((ch) => {
            const m = computeChapterMetrics(chaptersData[ch]);
            totalMilestones += m.totalCount;
            completedMilestones += m.completedCount;
            if (m.isAllRequiredCompleted) readyChapters += 1;
        });

        return {
            totalMilestones,
            completedMilestones,
            overallPercentage: totalMilestones
                ? Math.round((completedMilestones / totalMilestones) * 100)
                : 0,
            readyChapters,
        };
    }, [chaptersData]);

    // True kapag kahit isang milestone (sa kahit anong chapter) ay published na
    const hasPublished = useMemo(
        () =>
            CHAPTERS.some((ch) =>
                (chaptersData[ch]?.milestones || []).some(
                    (m) => m?.isPublished === true
                )
            ),
        [chaptersData]
    );

    // Mga chapter na wala pang milestone — kailangang malagyan lahat bago mag-publish
    const missingChapters = useMemo(
        () =>
            CHAPTERS.filter(
                (ch) => (chaptersData[ch]?.milestones || []).length === 0
            ),
        [chaptersData]
    );
    const canPublish = missingChapters.length === 0;

    // ---- HELPERS ----
    const resolveChapterId = useCallback(async () => {
        const existing = chaptersData[selectedChapter];
        const existingId = normalizeMongoId(existing?._id);
        if (existingId) return existingId;

        const res = await createChapterMilestone({
            proposedTitleId,
            groupId,
            chapter: selectedChapter,
            milestones: [],
        });

        if (!res?.success) {
            notify(res?.error || "Failed to initialize chapter");
            return null;
        }

        const newId = normalizeMongoId(res?.data?._id);
        if (newId) return newId;

        const listRes = await fetchChapterMilestones({
            proposedTitleId,
            groupId,
        });
        const targetTitle = normalizeId(proposedTitleId);
        const match = (listRes?.data || []).find(
            (c) =>
                safeChapterName(c?.chapter) === selectedChapter &&
                normalizeMongoId(c?.proposedTitleId) === targetTitle
        );
        return normalizeMongoId(match?._id) || null;
    }, [
        chaptersData,
        selectedChapter,
        proposedTitleId,
        groupId,
        createChapterMilestone,
        fetchChapterMilestones,
        notify,
    ]);

    // ---- HANDLERS ----
    const handleAddMilestone = async (e) => {
        e.preventDefault();
        if (!newMilestone.label.trim()) return;

        const chapterId = await resolveChapterId();
        if (!chapterId) return;

        const res = await addMilestoneItem(chapterId, {
            label: newMilestone.label.trim(),
            description: newMilestone.description.trim(),
            isRequired: newMilestone.isRequired,
            order: currentChapterDoc.milestones.length + 1,
        });

        if (!res?.success) {
            notify(res?.error || "Failed to add milestone");
            return;
        }

        setNewMilestone({ label: "", description: "", isRequired: true });
        setShowAddMilestone(false);
        notify(`Added milestone to ${selectedChapter}`);
    };

    const handleDeleteMilestone = async (milestoneId) => {
        const chapterId = normalizeMongoId(chaptersData[selectedChapter]?._id);
        const msId = normalizeMongoId(milestoneId);
        if (!chapterId || !msId) {
            notify("Missing chapter or milestone ID");
            return;
        }

        const res = await deleteMilestoneItem(chapterId, msId);
        if (!res?.success) return notify(res?.error || "Delete failed");
        notify("Milestone deleted");
    };

    const handleOpenEditMilestone = (milestoneId) => {
        const msId = normalizeMongoId(milestoneId);
        if (!msId) {
            notify("Missing milestone ID");
            return;
        }
        setEditingMilestoneId(msId);
    };

    const handleUpdateMilestone = async (payload) => {
        // Kinukuha ang IDs sa parehong paraan ng delete
        const chapterId = normalizeMongoId(chaptersData[selectedChapter]?._id);
        const msId = normalizeMongoId(editingMilestoneId);

        if (!chapterId || !msId) {
            notify("Missing chapter or milestone ID");
            return;
        }
        if (!editMilestoneFn) {
            notify("Update milestone action is not available");
            return;
        }

        setIsSavingMilestone(true);
        try {
            const res = await editMilestoneFn(chapterId, msId, payload);
            if (!res?.success) {
                notify(res?.error || "Failed to update milestone");
                return;
            }
            notify("Milestone updated");
            setEditingMilestoneId(null);
        } catch (err) {
            notify(err?.message || "Failed to update milestone");
        } finally {
            setIsSavingMilestone(false);
        }
    };

    const handleResetChapter = async () => {
        const chapterId = normalizeMongoId(chaptersData[selectedChapter]?._id);
        if (!chapterId) {
            setShowResetConfirm(false);
            return;
        }

        const res = await resetMilestones(chapterId);
        if (!res?.success) {
            notify(res?.error || "Reset failed");
            setShowResetConfirm(false);
            return;
        }

        notify(`Reset ${selectedChapter} milestones to Pending`);
        setShowResetConfirm(false);
    };

    // ---- PUBLISH ----
    const handleConfirmPublish = async () => {
        if (!canPublish) {
            notify(`Add milestones first: ${missingChapters.join(", ")}`);
            setShowPublishConfirm(false);
            return;
        }

        const res = await publishMilestone();

        if (!res?.success) {
            notify(res?.error || "Publish failed");
            setShowPublishConfirm(false);
            return;
        }

        const summary = res?.data || {};

        if (!summary.createdCount && !summary.addedCount) {
            notify("Nothing to publish — templates are already in sync.");
            clearPublishResult();
            setShowPublishConfirm(false);
            return;
        }

        notify(
            `Published! Created: ${summary.createdCount ?? 0}, ` +
            `Added milestones: ${summary.addedCount ?? 0}`
        );

        setShowPublishConfirm(false);
        setTimeout(() => clearPublishResult(), 6000);
    };

    // ---- RENDER ----
    return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-16">
            {toast && (
                <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl border border-slate-700 text-sm">
                    <Sparkles className="w-4 h-4 text-indigo-400" />
                    <span>{toast}</span>
                </div>
            )}

            {(isLoading || customError) && (
                <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 space-y-2">
                    {isLoading && (
                        <div className="px-3 py-1.5 rounded-full bg-indigo-600 text-white text-xs font-medium shadow-lg">
                            Syncing…
                        </div>
                    )}
                    {customError && (
                        <div className="px-3 py-1.5 rounded-full bg-rose-600 text-white text-xs font-medium shadow-lg">
                            {customError}
                        </div>
                    )}
                </div>
            )}

            {publishResult && (
                <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,520px)]">
                    <div className="bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-4 shadow-lg">
                        <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-2">
                                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                <div>
                                    <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">
                                        Publish completed
                                    </p>
                                    <p className="text-xs text-emerald-800/80 dark:text-emerald-200/80 mt-0.5">
                                        Created: {publishResult.createdCount ?? 0} • Added
                                        milestones: {publishResult.addedCount ?? 0} • Updated
                                        docs: {publishResult.updatedDocuments ?? 0} •
                                        Unchanged: {publishResult.unchangedCount ?? 0}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={clearPublishResult}
                                className="text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:underline"
                            >
                                Dismiss
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {!hasPublished && (
                <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30">
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                        <div>
                            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                                <Layers className="w-4 h-4" />
                                <span>Chapter Milestone & Checklist Tracker</span>
                            </div>
                            <h1 className="text-xl sm:text-2xl font-bold tracking-tight mt-0.5">
                                Title:{" "}
                                <span className="font-mono text-base sm:text-lg">
                                    {proposedTitleId}
                                </span>
                            </h1>
                        </div>

                        <div className="flex items-center gap-3">
                            <div className="bg-slate-100 dark:bg-slate-800 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700">
                                <div className="text-[11px] uppercase font-semibold text-slate-500">
                                    Overall Progress
                                </div>
                                <div className="flex items-baseline gap-2">
                                    <span className="text-lg font-bold text-indigo-600 dark:text-indigo-400">
                                        {overallStats.overallPercentage}%
                                    </span>
                                    <span className="text-xs text-slate-500">
                                        ({overallStats.completedMilestones}/
                                        {overallStats.totalMilestones})
                                    </span>
                                </div>
                            </div>

                            <div className="bg-slate-100 dark:bg-slate-800 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700">
                                <div className="text-[11px] uppercase font-semibold text-slate-500">
                                    Chapters Ready
                                </div>
                                <div className="flex items-baseline gap-1">
                                    <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                                        {overallStats.readyChapters}
                                    </span>
                                    <span className="text-xs text-slate-500">
                                        / {CHAPTERS.length}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                </header>
            )}

            <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <ChapterSidebar
                        chaptersData={chaptersData}
                        selectedChapter={selectedChapter}
                        hideInfoCard={hasPublished}
                        onSelectChapter={(ch) => {
                            setSelectedChapter(ch);
                            setShowAddMilestone(false);
                        }}
                    />

                    <section className="lg:col-span-8 xl:col-span-9 space-y-5">
                        <ChapterOverviewCard
                            chapterDoc={currentChapterDoc}
                            hasPublished={hasPublished}
                            onOpenAddMilestone={() =>
                                setShowAddMilestone((prev) => !prev)
                            }
                            onRequestReset={() => setShowResetConfirm(true)}
                            onRequestPublish={() => setShowPublishConfirm(true)}
                            isPublishing={isPublishing}
                            canPublish={canPublish}
                            missingChapters={missingChapters}
                        />

                        {showAddMilestone && !hasPublished && (
                            <form
                                onSubmit={handleAddMilestone}
                                className="bg-white dark:bg-slate-900 rounded-2xl border border-indigo-200 dark:border-indigo-900 p-5 shadow-sm space-y-3"
                            >
                                <h3 className="font-semibold text-sm">
                                    New Milestone for {selectedChapter}
                                </h3>
                                <input
                                    type="text"
                                    required
                                    value={newMilestone.label}
                                    onChange={(e) =>
                                        setNewMilestone((prev) => ({
                                            ...prev,
                                            label: e.target.value,
                                        }))
                                    }
                                    placeholder="Milestone title (e.g., Conceptual Framework)"
                                    className="w-full text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2"
                                />
                                <input
                                    type="text"
                                    value={newMilestone.description}
                                    onChange={(e) =>
                                        setNewMilestone((prev) => ({
                                            ...prev,
                                            description: e.target.value,
                                        }))
                                    }
                                    placeholder="Short description or deliverable criteria..."
                                    className="w-full text-xs sm:text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2"
                                />
                                <div className="flex items-center justify-between pt-1">
                                    <label className="inline-flex items-center gap-2 text-xs sm:text-sm cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={newMilestone.isRequired}
                                            onChange={(e) =>
                                                setNewMilestone((prev) => ({
                                                    ...prev,
                                                    isRequired: e.target.checked,
                                                }))
                                            }
                                            className="rounded border-slate-300 text-indigo-600"
                                        />
                                        Required milestone
                                    </label>

                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setShowAddMilestone(false)}
                                            className="px-3 py-1.5 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            type="submit"
                                            className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-medium"
                                        >
                                            Save Milestone
                                        </button>
                                    </div>
                                </div>
                            </form>
                        )}

                        {currentChapterDoc.milestones.length > 0 ? (
                            <div className="space-y-4">
                                {currentChapterDoc.milestones.map((m, idx) => (
                                    <MilestoneCard
                                        key={m._id}
                                        milestone={m}
                                        index={idx}
                                        isExpanded={Boolean(expandedMilestones[m._id])}
                                        onToggleExpand={(id) =>
                                            setExpandedMilestones((prev) => ({
                                                ...prev,
                                                [id]: !prev[id],
                                            }))
                                        }
                                        onDeleteMilestone={handleDeleteMilestone}
                                        onEditMilestone={handleOpenEditMilestone}
                                    />
                                ))}
                            </div>
                        ) : (
                            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-2">
                                <p className="font-medium text-slate-700 dark:text-slate-300">
                                    No milestones configured for {selectedChapter} yet.
                                </p>
                                {!hasPublished && (
                                    <p className="text-xs text-slate-500">
                                        Click &ldquo;Add Milestone&rdquo; above to create
                                        deliverables.
                                    </p>
                                )}
                            </div>
                        )}
                    </section>
                </div>
            </main>

            {showResetConfirm && !hasPublished && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-sm w-full p-6 border border-slate-200 dark:border-slate-800 shadow-xl space-y-4">
                        <h3 className="font-bold text-base">
                            Reset {selectedChapter}?
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                            All milestones and checklist items in{" "}
                            <strong>{selectedChapter}</strong> will be reset to{" "}
                            <strong>Pending</strong>.
                        </p>
                        <div className="flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setShowResetConfirm(false)}
                                className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-slate-100 dark:bg-slate-800"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleResetChapter}
                                className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-rose-600 hover:bg-rose-700 text-white"
                            >
                                Confirm Reset
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <PublishConfirmModal
                isOpen={showPublishConfirm && !hasPublished && canPublish}
                onClose={() => {
                    if (!isPublishing) setShowPublishConfirm(false);
                }}
                onConfirm={handleConfirmPublish}
                isPublishing={isPublishing}
            />

            <EditMilestoneModal
                isOpen={!!editingMilestone}
                milestone={editingMilestone}
                isSaving={isSavingMilestone}
                onClose={() => {
                    if (!isSavingMilestone) setEditingMilestoneId(null);
                }}
                onConfirm={handleUpdateMilestone}
            />
        </div>
    );
}

export default ChapterMilestoneTracker;