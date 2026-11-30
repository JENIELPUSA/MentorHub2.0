import React, { useContext, useState, useMemo } from "react";
import {
  CheckCircle2, Paperclip, Loader2, RotateCcw, Check, X, MessageSquare,
  Download, Upload, ChevronDown, FileText, Trash2, Clock, Info,
} from "lucide-react";
import { AuthContext } from "../../../contexts/AuthContext";

const STATUS_FILTERS = ["all", "pending", "approved", "revision", "rejected"];
const MAX_SIZE = 50 * 1024 * 1024;

const EMPTY_REVISION = {
  open: false,
  titleId: null,
  titleName: "",
  description: "",
  file: null,
  remarks: "",
  chapterMilestoneId: "",
  subMilestoneId: "",
};

const STATUS_STYLE = {
  approved: "bg-emerald-50 text-emerald-800 border-emerald-200",
  rejected: "bg-rose-50 text-rose-800 border-rose-200",
  revision: "bg-amber-50 text-amber-800 border-amber-200",
  pending: "bg-slate-100 text-slate-700 border-slate-200",
};

const inputClass =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 " +
  "focus:border-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-700/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400";

const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-md bg-indigo-900 px-4 py-2.5 text-sm font-medium text-white " +
  "hover:bg-indigo-800 focus:outline-none focus:ring-2 focus:ring-indigo-700/40 disabled:cursor-not-allowed disabled:bg-slate-300";

const btnSecondary =
  "inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 " +
  "hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-700/30 disabled:opacity-50";

const idOf = (x) => String(x?._id || x?.id || "");

const isCompleted = (m) => (m?.status || "").toLowerCase() === "completed";

const getFileNameFromUrl = (url) => {
  if (!url) return "document.pdf";
  try {
    return url.split("/").pop().split("?")[0] || "document.pdf";
  } catch {
    return "document.pdf";
  }
};

const formatTrackingDate = (d) => {
  if (!d) return "N/A";
  try {
    return new Date(d).toLocaleDateString("en-US", {
      month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit",
    });
  } catch {
    return "Invalid date";
  }
};

// PDF-only + size check. Returns an error message or "".
const pdfError = (file) => {
  if (!file) return "";
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");
  if (!isPdf) return "Please upload a PDF file only.";
  if (file.size > MAX_SIZE) return "File is too large. Maximum size is 50MB.";
  return "";
};

// Returns the first milestone (by order) that is NOT completed.
// Sequential: only the current pending milestone is selectable/visible.
const getNextPendingMilestone = (chapter) => {
  const subs = [...(chapter?.milestones || [])].sort(
    (a, b) => (a?.order ?? 0) - (b?.order ?? 0)
  );
  return subs.find((s) => !isCompleted(s)) || null;
};

// Returns all pending (non-completed) milestones, sorted by order.
const getPendingMilestones = (chapter) =>
  [...(chapter?.milestones || [])]
    .sort((a, b) => (a?.order ?? 0) - (b?.order ?? 0))
    .filter((s) => !isCompleted(s));

function FileDrop({ file, onFile, onClear, placeholder, dragOver, setDragOver }) {
  return (
    <div>
      <label
        onDragOver={(e) => { e.preventDefault(); setDragOver?.(true); }}
        onDragLeave={() => setDragOver?.(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver?.(false);
          onFile(e.dataTransfer.files?.[0]);
        }}
        className={`flex cursor-pointer items-center gap-3 rounded-md border border-dashed px-4 py-4 transition ${
          dragOver ? "border-indigo-700 bg-indigo-50" : "border-slate-300 bg-slate-50 hover:border-indigo-600"
        }`}
      >
        <Paperclip className="h-4 w-4 shrink-0 text-indigo-800" />
        <span className="flex-1 truncate text-sm text-slate-600">
          {file ? file.name : placeholder}
        </span>
        <span className="shrink-0 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700">
          Browse
        </span>
        <input
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }}
        />
      </label>
      {file && (
        <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
          <span>{(file.size / 1024).toFixed(1)} KB</span>
          <button type="button" onClick={onClear} className="inline-flex items-center gap-1 text-rose-700 hover:underline">
            <Trash2 className="h-3 w-3" /> Remove
          </button>
        </div>
      )}
    </div>
  );
}

const ProposedTitleSection = ({
  proposedTitles = [],
  totalProposedTitles,
  isLoading,
  approvedTitle,
  uploading,
  onCreateSubmit,
  onRevisionSubmit,
  updateTitleStatus,
  handleDelete,
  handleDownloadFile,
  getUserNameById,
  isGroupLoading,
  chapterMilestones = [],
}) => {
  const { role } = useContext(AuthContext);
  const isStudent = role?.toLowerCase() === "student";

  const [formState, setFormState] = useState({ title: "", description: "", remarks: "", file: null });
  const [revisionModal, setRevisionModal] = useState(EMPTY_REVISION);
  const [collapsedTracking, setCollapsedTracking] = useState({});
  const [statusFilter, setStatusFilter] = useState("all");
  const [dragOver, setDragOver] = useState(false);

  // ---------------- Chapters with pending milestones only ----------------
  // Chapters where ALL milestones are completed are hidden entirely.
  const availableChapters = useMemo(
    () => chapterMilestones.filter((cm) => getNextPendingMilestone(cm) !== null),
    [chapterMilestones]
  );

  // ---------------- Revision modal: chapter / part ----------------
  const modalChapter = useMemo(
    () => chapterMilestones.find((cm) => idOf(cm) === String(revisionModal.chapterMilestoneId)) || null,
    [chapterMilestones, revisionModal.chapterMilestoneId]
  );

  // Sequential: only the first pending milestone is selectable.
  const modalSubs = useMemo(() => {
    if (!modalChapter) return [];
    const next = getNextPendingMilestone(modalChapter);
    return next ? [next] : [];
  }, [modalChapter]);

  const modalSub = modalSubs.find((s) => idOf(s) === String(revisionModal.subMilestoneId)) || null;

  // ---------------- Checkers ----------------
  const canUploadRevision = (t) =>
    (t.adviser === true && t.coAdviser === true) || (t.status || "").toLowerCase() === "revision";

  const hasTrackingUrl = (t) => Array.isArray(t.titleUrlTracking) && t.titleUrlTracking.length > 0;
  const statusOf = (t) => (t.status || "pending").toLowerCase();

  const hasRevisionStatus = proposedTitles.some((t) => statusOf(t) === "revision");
  const isRevisionMode =
    proposedTitles.some((t) => hasTrackingUrl(t) && statusOf(t) === "approved") ||
    proposedTitles.some((t) => t.adviser === true && t.coAdviser === true) ||
    hasRevisionStatus;

  const hasAnyTitles = (totalProposedTitles || 0) > 0 || proposedTitles.length > 0;

  // ---------------- Create form ----------------
  const handleResetForm = () => setFormState({ title: "", description: "", remarks: "", file: null });

  const setCreateFile = (file) => {
    const err = pdfError(file);
    if (err) return alert(err);
    if (file) setFormState((s) => ({ ...s, file }));
  };

  const handleCreateFormSubmit = async (e) => {
    e.preventDefault();
    if (!formState.title.trim()) return alert("Please enter a project title.");
    if (!formState.file) return alert("Please select a PDF file.");
    const result = await onCreateSubmit({
      title: formState.title,
      description: formState.description,
      remarks: formState.remarks,
      file: formState.file,
      action: "create",
    });
    if (result?.success) handleResetForm();
  };

  // ---------------- Revision modal ----------------
  const handleOpenRevisionModal = (title) =>
    setRevisionModal({
      ...EMPTY_REVISION,
      open: true,
      titleId: title._id,
      titleName: title.title || "",
      description: title.description || "",
    });

  const handleCloseRevisionModal = () => setRevisionModal(EMPTY_REVISION);

  // Auto-select the next pending milestone when a chapter is chosen.
  const handleChapterChange = (chapterId) => {
    const chapter = chapterMilestones.find((cm) => idOf(cm) === chapterId) || null;
    const next = getNextPendingMilestone(chapter);
    setRevisionModal((p) => ({
      ...p,
      chapterMilestoneId: chapterId,
      subMilestoneId: next ? idOf(next) : "",
    }));
  };

  const setRevisionFile = (file) => {
    const err = pdfError(file);
    if (err) return alert(err);
    if (file) setRevisionModal((p) => ({ ...p, file }));
  };

  const handleRevisionFormSubmit = async (e) => {
    e.preventDefault();
    if (!revisionModal.chapterMilestoneId) return alert("Please select a chapter.");
    if (!revisionModal.subMilestoneId) return alert("Please select a part.");
    if (!revisionModal.file) return alert("Please select a revision file.");
    if (!revisionModal.titleId) return alert("Missing title ID.");

    const chapterName = modalChapter?.chapter || "";
    const milestoneLabel = modalSub?.label || "";

    const payload = {
      titleId: revisionModal.titleId,
      title: revisionModal.titleName,
      description: revisionModal.description,
      remarks: revisionModal.remarks,
      file: revisionModal.file,
      action: "revision",
      chapterMilestoneId: revisionModal.chapterMilestoneId,
      subMilestoneId: revisionModal.subMilestoneId,
      chapterName,
      milestoneLabel,
      // Alias: tumutugma sa binabasa ng file history (track.chapter)
      chapter: chapterName,
    };

    console.log("revision payload ->", { ...payload, file: payload.file?.name });

    const result = await onRevisionSubmit(payload);

    if (result?.success) {
      handleCloseRevisionModal();
    } else if (result?.success === false) {
      alert(result?.message || "Failed to upload revision.");
    }
  };

  // ---------------- Helpers ----------------
  const getLatestUrl = (t) => {
    if (!hasTrackingUrl(t)) return t.fileUrl || "";
    const sorted = [...t.titleUrlTracking].sort((a, b) => new Date(b.date) - new Date(a.date));
    return sorted[0]?.url || t.fileUrl || "";
  };

  const counts = useMemo(() => {
    const c = { all: proposedTitles.length, pending: 0, approved: 0, revision: 0, rejected: 0 };
    proposedTitles.forEach((t) => {
      const s = (t.status || "pending").toLowerCase();
      if (c[s] !== undefined) c[s]++;
    });
    return c;
  }, [proposedTitles]);

  const filteredTitles = useMemo(
    () =>
      statusFilter === "all"
        ? proposedTitles
        : proposedTitles.filter((t) => (t.status || "pending").toLowerCase() === statusFilter),
    [proposedTitles, statusFilter]
  );

  // ============================================================
  // RENDER
  // ============================================================
  return (
    <>
      <div id="proposed-title-section" className="space-y-6">
        {approvedTitle && (
          <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span className="shrink-0">Approved title:</span>
            <strong className="truncate font-semibold">{approvedTitle.title}</strong>
          </div>
        )}

        {/* ============ NEW SUBMISSION FORM ============ */}
        {!isRevisionMode ? (
          <form onSubmit={handleCreateFormSubmit} className="space-y-5">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="pt-title" className="text-sm font-medium text-slate-700">
                  Project title <span className="text-rose-600">*</span>
                </label>
                <span className={`text-xs ${formState.title.length > 120 ? "text-rose-600" : "text-slate-400"}`}>
                  {formState.title.length}/150
                </span>
              </div>
              <input
                id="pt-title"
                type="text"
                required
                maxLength={150}
                value={formState.title}
                onChange={(e) => setFormState({ ...formState, title: e.target.value })}
                placeholder="e.g. Student Referral and Performance Tracking System"
                className={inputClass}
              />
            </div>

            <div>
              <span className="mb-1.5 block text-sm font-medium text-slate-700">
                Document file <span className="text-rose-600">*</span>
              </span>
              <FileDrop
                file={formState.file}
                onFile={setCreateFile}
                onClear={() => setFormState((s) => ({ ...s, file: null }))}
                placeholder="Drop a PDF here or browse (max 50MB)"
                dragOver={dragOver}
                setDragOver={setDragOver}
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="pt-desc" className="text-sm font-medium text-slate-700">
                  Description / objectives <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <span className={`text-xs ${formState.description.length > 500 ? "text-rose-600" : "text-slate-400"}`}>
                  {formState.description.length}/600
                </span>
              </div>
              <textarea
                id="pt-desc"
                rows={5}
                maxLength={600}
                value={formState.description}
                onChange={(e) => setFormState({ ...formState, description: e.target.value })}
                placeholder="Briefly describe the background, target users, and main objectives of your project."
                className={`${inputClass} min-h-[110px] resize-y leading-relaxed`}
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
              <button type="button" onClick={handleResetForm} disabled={uploading} className={btnSecondary}>
                Reset
              </button>
              <button type="submit" disabled={uploading || isGroupLoading} className={btnPrimary}>
                {uploading ? (
                  <><Loader2 className="h-4 w-4 animate-spin" /> Uploading…</>
                ) : (
                  <><Upload className="h-4 w-4" /> Submit title</>
                )}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex gap-3 rounded-md border border-indigo-200 bg-indigo-50 px-4 py-3">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-800" />
            <div className="text-sm">
              <p className="font-medium text-indigo-950">
                {hasRevisionStatus ? "Revision requested" : "Title submission closed"}
              </p>
              <p className="mt-0.5 text-indigo-900/80">
                {hasRevisionStatus
                  ? "Your adviser returned your title for revision. Upload the updated PDF from the list below."
                  : "Your title is approved. Upload your revision from the list below."}
              </p>
            </div>
          </div>
        )}

        {/* ============ SUBMITTED TITLES ============ */}
        {hasAnyTitles && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-6">
              <h3 className="text-base font-semibold text-slate-900">
                Submitted titles <span className="font-normal text-slate-500">({filteredTitles.length})</span>
              </h3>
              <div role="tablist" className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
                {STATUS_FILTERS.map((f) => (
                  <button
                    key={f}
                    role="tab"
                    aria-selected={statusFilter === f}
                    onClick={() => setStatusFilter(f)}
                    className={`rounded px-2.5 py-1 text-xs font-medium capitalize ${
                      statusFilter === f ? "bg-indigo-900 text-white" : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {f} <span className="opacity-70">{counts[f]}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[640px] space-y-3 overflow-y-auto pr-1">
              {isLoading ? (
                <div className="flex items-center justify-center gap-2 p-8 text-slate-500">
                  <Loader2 className="h-5 w-5 animate-spin" /> Loading…
                </div>
              ) : filteredTitles.length === 0 ? (
                <p className="rounded-md border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                  No titles match this filter.
                </p>
              ) : (
                filteredTitles.map((t) => {
                  const status = statusOf(t);
                  const isApproved = status === "approved";
                  const isRejected = status === "rejected";
                  const isRevision = status === "revision";
                  const tracking = hasTrackingUrl(t)
                    ? [...t.titleUrlTracking].sort((a, b) => new Date(b.date) - new Date(a.date))
                    : [];
                  const isCollapsed = collapsedTracking[t._id] === true;
                  const latestUrl = getLatestUrl(t);
                  const revisionCount = Math.max(0, tracking.length - 1);

                  return (
                    <article
                      key={t._id}
                      className={`rounded-md border bg-white p-4 ${
                        isRejected ? "border-slate-200 opacity-75" : "border-slate-200"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <h4 className="break-words font-semibold leading-snug text-slate-900">{t.title}</h4>
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                            <span className={`rounded-full border px-2.5 py-0.5 font-medium capitalize ${STATUS_STYLE[status] || STATUS_STYLE.pending}`}>
                              {t.status || "Pending"}
                            </span>
                            <span className="text-slate-600">
                              Adviser:{" "}
                              <span className={t.adviser ? "font-medium text-emerald-700" : "text-slate-400"}>
                                {t.adviser ? "Approved" : "Pending"}
                              </span>
                            </span>
                            <span className="text-slate-600">
                              Co-adviser:{" "}
                              <span className={t.coAdviser ? "font-medium text-emerald-700" : "text-slate-400"}>
                                {t.coAdviser ? "Approved" : "Pending"}
                              </span>
                            </span>
                            {latestUrl && (
                              <button
                                type="button"
                                onClick={() => handleDownloadFile(latestUrl, t.fileName || getFileNameFromUrl(latestUrl))}
                                className="inline-flex items-center gap-1 font-medium text-indigo-800 hover:underline"
                              >
                                <Download className="h-3.5 w-3.5" /> Download latest
                              </button>
                            )}
                          </div>
                        </div>

                        {!isStudent && !isApproved && (
                          <div className="flex shrink-0 items-center gap-1">
                            <button onClick={() => updateTitleStatus(t._id, "Approved")} title="Approve" aria-label="Approve"
                              className="rounded-md border border-slate-300 p-1.5 text-emerald-700 hover:bg-emerald-50">
                              <Check className="h-4 w-4" />
                            </button>
                            <button onClick={() => updateTitleStatus(t._id, "Revision")} title="Request revision" aria-label="Request revision"
                              className="rounded-md border border-slate-300 p-1.5 text-amber-700 hover:bg-amber-50">
                              <RotateCcw className="h-4 w-4" />
                            </button>
                            {!isRejected && (
                              <button onClick={() => updateTitleStatus(t._id, "Rejected")} title="Reject" aria-label="Reject"
                                className="rounded-md border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100">
                                <X className="h-4 w-4" />
                              </button>
                            )}
                            <button onClick={() => handleDelete(t._id)} title="Delete" aria-label="Delete"
                              className="rounded-md border border-slate-300 p-1.5 text-rose-700 hover:bg-rose-50">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </div>

                      {t.description && (
                        <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600">{t.description}</p>
                      )}

                      {t.remarks && (
                        <div className="mt-3 flex gap-2 rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-700">
                          <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                          <span className="whitespace-pre-line"><strong className="font-medium">Remarks:</strong> {t.remarks}</span>
                        </div>
                      )}

                      {/* FILE HISTORY */}
                      {tracking.length > 0 && (
                        <div className="mt-3 overflow-hidden rounded-md border border-slate-200">
                          <button
                            type="button"
                            onClick={() => setCollapsedTracking((p) => ({ ...p, [t._id]: !p[t._id] }))}
                            aria-expanded={!isCollapsed}
                            className="flex w-full items-center justify-between bg-slate-50 px-3 py-2 text-left hover:bg-slate-100"
                          >
                            <span className="text-sm font-medium text-slate-800">
                              File history{" "}
                              <span className="font-normal text-slate-500">
                                · {tracking.length} file{tracking.length > 1 ? "s" : ""}
                                {revisionCount > 0 && `, ${revisionCount} revision${revisionCount > 1 ? "s" : ""}`}
                              </span>
                            </span>
                            <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${isCollapsed ? "" : "rotate-180"}`} />
                          </button>

                          {!isCollapsed && (
                            <ol className="relative space-y-4 px-4 py-4">
                              <span className="absolute bottom-6 left-[22px] top-6 w-px bg-slate-200" />
                              {tracking.map((track, idx) => {
                                const isLatest = idx === 0;
                                const isFirstEver = idx === tracking.length - 1;
                                const trackChapter = track.chapter || track.chapterName;
                                return (
                                  <li key={track._id || idx} className="relative flex gap-3">
                                    <span className={`relative z-10 mt-1.5 h-3 w-3 shrink-0 rounded-full ring-4 ring-white ${isLatest ? "bg-indigo-800" : "bg-slate-400"}`} />
                                    <div className="min-w-0 flex-1 text-sm">
                                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                        <span className="font-medium text-slate-900">
                                          {isFirstEver ? "Initial upload" : "Revision"}
                                        </span>
                                        {isLatest && (
                                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-900">Latest</span>
                                        )}
                                        {trackChapter && (
                                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                                            {trackChapter}{track.milestoneLabel ? ` · ${track.milestoneLabel}` : ""}
                                          </span>
                                        )}
                                        <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                                          <Clock className="h-3 w-3" /> {formatTrackingDate(track.date)}
                                        </span>
                                      </div>
                                      {track.remarks && (
                                        <p className="mt-1 whitespace-pre-line break-words text-slate-600">{track.remarks}</p>
                                      )}
                                      {track.url && (
                                        <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
                                          <FileText className="h-3.5 w-3.5 shrink-0" />
                                          <span className="flex-1 truncate" title={track.url}>
                                            {track.fileName || getFileNameFromUrl(track.url)}
                                          </span>
                                          <button
                                            type="button"
                                            aria-label="Download this version"
                                            onClick={() => handleDownloadFile(track.url, track.fileName || getFileNameFromUrl(track.url))}
                                            className="rounded p-1 text-indigo-800 hover:bg-indigo-50"
                                          >
                                            <Download className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </li>
                                );
                              })}
                            </ol>
                          )}
                        </div>
                      )}

                      {/* REVISION ACTION */}
                      {canUploadRevision(t) && (
                        <div className="mt-3 flex flex-col gap-3 rounded-md border border-indigo-200 bg-indigo-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="text-sm">
                            <p className="font-medium text-indigo-950">
                              {isRevision ? "Revision requested" : "Approved by adviser and co-adviser"}
                            </p>
                            <p className="text-indigo-900/80">
                              {isRevision
                                ? "Your adviser returned this title. Upload the updated PDF."
                                : "You can now upload your revised capstone."}
                            </p>
                          </div>
                          <button type="button" onClick={() => handleOpenRevisionModal(t)} className={`${btnPrimary} shrink-0`}>
                            <Upload className="h-4 w-4" /> Upload revision
                          </button>
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 pt-2 text-xs text-slate-500">
                        <span>
                          Uploaded by{" "}
                          <strong className="font-medium text-slate-700">
                            {t.uploaderName || getUserNameById(t.uploadedBy)}
                          </strong>
                        </span>
                        <span className="font-mono">ID {t._id.substring(0, 12)}…</span>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        )}
      </div>

      {/* ============ REVISION MODAL ============ */}
      {revisionModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={(e) => { if (e.target === e.currentTarget) handleCloseRevisionModal(); }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="rev-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 id="rev-title" className="text-lg font-semibold text-slate-900">Upload revision</h3>
                <p className="mt-0.5 line-clamp-2 text-sm text-slate-500">{revisionModal.titleName || "Untitled"}</p>
              </div>
              <button onClick={handleCloseRevisionModal} aria-label="Close"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRevisionFormSubmit} className="space-y-5 px-6 py-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="rev-chapter" className="mb-1.5 block text-sm font-medium text-slate-700">
                    Chapter <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="rev-chapter"
                    value={revisionModal.chapterMilestoneId}
                    disabled={uploading || availableChapters.length === 0}
                    onChange={(e) => handleChapterChange(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">
                      {availableChapters.length === 0
                        ? "All chapters completed"
                        : "Choose a chapter"}
                    </option>
                    {availableChapters.map((cm, i) => {
                      const next = getNextPendingMilestone(cm);
                      return (
                        <option key={idOf(cm) || i} value={idOf(cm)}>
                          {cm?.chapter || "Untitled chapter"} — Next: {next?.label || "N/A"}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label htmlFor="rev-part" className="mb-1.5 block text-sm font-medium text-slate-700">
                    Part <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="rev-part"
                    value={revisionModal.subMilestoneId}
                    disabled={uploading || !modalChapter || modalSubs.length === 0}
                    onChange={(e) =>
                      setRevisionModal((p) => ({ ...p, subMilestoneId: e.target.value }))
                    }
                    className={inputClass}
                  >
                    <option value="">
                      {!modalChapter
                        ? "Select a chapter first"
                        : modalSubs.length === 0
                        ? "No pending parts"
                        : "Select part"}
                    </option>
                    {modalSubs.map((s, i) => (
                      <option key={idOf(s) || i} value={idOf(s)}>
                        {s?.label || `Part ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-sm font-medium text-slate-700">
                  Revision file <span className="text-rose-600">*</span>
                </span>
                <FileDrop
                  file={revisionModal.file}
                  onFile={setRevisionFile}
                  onClear={() => setRevisionModal((p) => ({ ...p, file: null }))}
                  placeholder="Choose a PDF (max 50MB)"
                />
              </div>

              <div>
                <label htmlFor="rev-remarks" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Remarks <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <textarea
                  id="rev-remarks"
                  rows={3}
                  value={revisionModal.remarks}
                  onChange={(e) => setRevisionModal((p) => ({ ...p, remarks: e.target.value }))}
                  placeholder="Add a note for your adviser about what changed."
                  className={`${inputClass} resize-y leading-relaxed`}
                />
              </div>

              {modalChapter && (
                <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">
                  Submitting to <strong className="font-medium text-slate-900">{modalChapter.chapter}</strong>
                  {modalSub ? <> · {modalSub.label}</> : null}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
                <button type="button" onClick={handleCloseRevisionModal} disabled={uploading} className={btnSecondary}>
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    uploading ||
                    !revisionModal.file ||
                    !revisionModal.chapterMilestoneId ||
                    !revisionModal.subMilestoneId
                  }
                  className={btnPrimary}
                >
                  {uploading ? (
                    <><Loader2 className="h-4 w-4 animate-spin" /> Uploading…</>
                  ) : (
                    <><Upload className="h-4 w-4" /> Upload revision</>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

export default ProposedTitleSection;