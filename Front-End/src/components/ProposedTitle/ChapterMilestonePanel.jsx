import React, {
  useContext,
  useEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
} from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

import {
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  Circle,
  Loader2,
  ListChecks,
  AlertCircle,
  Lock,
  FileText,
  ExternalLink,
  Paperclip,
  MessageSquare,
} from "lucide-react";

import { AuthContext } from "../../contexts/AuthContext";
import { CommentContext } from "../../contexts/CommentContext/CommentContext";
import { ProposedTitleContext } from "../../contexts/ProposedTitleContext/ProposedTitleContext";

import PdfViewer from "../ReusablePDFviewer/PDFViewer";

const CHAPTERS = [
  "Chapter 1",
  "Chapter 2",
  "Chapter 3",
  "Chapter 4",
  "Chapter 5",
  "Full Manuscript",
];

// ============================================================
// ✅ SANITIZE HELPER
// ============================================================
const sanitizeMilestones = (milestones = []) => {
  return (milestones || []).map((m) => {
    const itemId = String(m._id);
    const cleanUrls = (m.urls || []).filter(
      (u) => u && u.milestoneId && String(u.milestoneId) === itemId
    );

    // i-sort by uploadedAt desc
    cleanUrls.sort(
      (a, b) => new Date(b.uploadedAt || 0) - new Date(a.uploadedAt || 0)
    );

    return {
      ...m,
      urls: cleanUrls,
      latestUrl: cleanUrls[0] || null,
      fileCount: cleanUrls.length,
      latestMilestoneId: cleanUrls[0]?.milestoneId || null,
      latestRemarks: cleanUrls[0]?.remarks || "",
    };
  });
};

const sanitizeDoc = (doc) => {
  if (!doc) return doc;
  return {
    ...doc,
    milestones: sanitizeMilestones(doc.milestones || []),
  };
};

const STATUS_STYLES = {
  Completed: {
    pill: "bg-emerald-100 text-emerald-800 border-emerald-300",
    icon: CheckCircle2,
  },
  "In Progress": {
    pill: "bg-yellow-100 text-yellow-900 border-yellow-300",
    icon: Loader2,
  },
  Pending: {
    pill: "bg-slate-100 text-slate-700 border-slate-300",
    icon: Circle,
  },
  Skipped: {
    pill: "bg-blue-50 text-blue-700 border-blue-200",
    icon: AlertCircle,
  },
};

const StatusPill = ({ status }) => {
  const s = STATUS_STYLES[status] || STATUS_STYLES.Pending;
  const Icon = s.icon;

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${s.pill}`}
    >
      <Icon className="w-3.5 h-3.5" />
      {status}
    </span>
  );
};

// ============================================================
// ⭐ ANNOTATION HELPERS
// ============================================================
const GLOBAL_KEY = "__global__";
const PROCEEDINGS_KEY = "__proceedings__";
const isProceedings = (a) =>
  a?.annotationType === "proceedings" || a?.type === "proceedings";

const backendCommentToAnnotation = (comment) => {
  const pos = comment.position || {};
  const x = pos.x ?? 0.1;
  const y = pos.y ?? 0.1;
  const w = pos.width ?? pos.w ?? 0.03;
  const h = pos.height ?? pos.h ?? 0.03;

  let localType = "comment";
  const backendType = comment.annotationType || "text";
  if (backendType === "highlight") localType = "highlight";
  else if (backendType === "margin") localType = "margin";
  else if (backendType === "page") localType = "page";
  else if (backendType === "region") localType = "region";
  else if (backendType === "global") localType = "global";
  else if (backendType === "proceedings") localType = "proceedings";

  const author = comment.userId
    ? `${comment.userId.first_name || ""} ${comment.userId.last_name || ""}`.trim() ||
      "Mentor"
    : "Mentor";

  return {
    id: comment._id,
    backendId: comment._id,
    type: localType,
    shape: comment.shape || pos.shape || "rectangle",
    x,
    y,
    w,
    h,
    text: comment.text || "",
    quoted: comment.selectedText || "",
    color: comment.color || "#fbbf24",
    author,
    pageNum: comment.pageNumber ?? null,
    createdAt: comment.createdAt || new Date().toISOString(),
    __fromBackend: true,
  };
};

const mergeBackendCommentsIntoAnnotations = (existing, backendComments) => {
  if (!Array.isArray(backendComments) || backendComments.length === 0)
    return existing;

  const next = { ...existing };
  const seenIds = new Set();

  Object.values(next).forEach((list) =>
    (list || []).forEach((a) => {
      if (a.id) seenIds.add(String(a.id));
      if (a.backendId) seenIds.add(String(a.backendId));
    })
  );

  backendComments.forEach((c) => {
    const cid = String(c._id);
    if (seenIds.has(cid)) return;

    const ann = backendCommentToAnnotation(c);
    seenIds.add(cid);

    let key;
    if (isProceedings(ann)) key = PROCEEDINGS_KEY;
    else if (ann.type === "global") key = GLOBAL_KEY;
    else key = `page_${ann.pageNum || 1}`;

    if (!next[key]) next[key] = [];
    next[key].push(ann);
  });

  return next;
};

// ============================================================
// ⭐ PDF EXPORT HELPERS
// ============================================================
const hexToRgb = (hex) => {
  const clean = (hex || "#fbbf24").replace("#", "");
  return {
    r: parseInt(clean.slice(0, 2), 16) / 255,
    g: parseInt(clean.slice(2, 4), 16) / 255,
    b: parseInt(clean.slice(4, 6), 16) / 255,
  };
};

const wrapTextForPdf = (text, font, fontSize, maxWidth) => {
  const words = String(text || "").split(/\s+/);
  const lines = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(test, fontSize) > maxWidth) {
      if (current) lines.push(current);
      current = word;
    } else current = test;
  }
  if (current) lines.push(current);
  return lines;
};

// ============================================================
// ⭐ PROMPT MODAL
// ============================================================
const PromptModal = ({
  isOpen,
  title,
  message,
  placeholder,
  defaultValue,
  requireDelete,
  onConfirm,
  onCancel,
}) => {
  const [value, setValue] = useState(defaultValue || "");
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setValue(defaultValue || "");
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen, defaultValue]);

  useEffect(() => {
    if (!isOpen) return;
    const handler = (e) => {
      if (e.key === "Escape") onCancel?.();
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        if (requireDelete) {
          if (value.trim().toUpperCase() === "DELETE") onConfirm?.(value);
        } else if (value.trim()) onConfirm?.(value);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isOpen, value, requireDelete, onConfirm, onCancel]);

  if (!isOpen) return null;

  const canSubmit = requireDelete
    ? value.trim().toUpperCase() === "DELETE"
    : value.trim().length > 0;

  return createPortal(
    <div className="fixed inset-0 z-[400] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-blue-950/60 backdrop-blur-sm"
        onClick={onCancel}
      />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md border border-blue-200 overflow-hidden">
        <div className="bg-blue-900 px-5 py-3 border-b-4 border-yellow-400">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <MessageSquare className="w-4.5 h-4.5 text-yellow-300" />
            {title || "Input"}
          </h3>
        </div>
        <div className="p-5 space-y-3">
          {message && (
            <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">
              {message}
            </p>
          )}
          <textarea
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={
              placeholder ||
              (requireDelete ? "Type DELETE to confirm" : "Type here...")
            }
            rows={requireDelete ? 1 : 3}
            className="w-full px-3 py-2 text-sm bg-blue-50 border border-blue-200 rounded-xl text-slate-800 placeholder:text-blue-400 outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 resize-none"
          />
          {requireDelete &&
            value.length > 0 &&
            value.trim().toUpperCase() !== "DELETE" && (
              <p className="text-xs text-rose-600 font-medium">
                Type DELETE exactly to confirm
              </p>
            )}
        </div>
        <div className="px-5 pb-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 text-sm font-medium text-blue-900 bg-blue-100 hover:bg-blue-200 rounded-lg transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm?.(value)}
            disabled={!canSubmit}
            className={`px-3 py-1.5 text-sm font-medium text-white rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed ${
              requireDelete
                ? "bg-rose-600 hover:bg-rose-700"
                : "bg-blue-900 hover:bg-blue-950"
            }`}
          >
            {requireDelete ? "Delete" : "Confirm"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

// ============================================================
// ⭐ URL LIST
// ============================================================
const MilestoneUrls = ({ urls = [], milestoneId, onOpenFile }) => {
  if (!urls || urls.length === 0) return null;

  const latestFile = urls.reduce((best, u) => {
    if (!best) return u;
    const ts = new Date(u?.uploadedAt || 0).getTime() || 0;
    const bestTs = new Date(best?.uploadedAt || 0).getTime() || 0;
    return ts > bestTs ? u : best;
  }, null);

  const handleFileClick = (e, u) => {
    e.preventDefault();
    onOpenFile?.(u);
  };

  return (
    <div className="mt-1 pl-1 space-y-1">
      <div className="flex items-center gap-1 text-[11px] text-slate-500">
        <Paperclip className="w-3 h-3" />
        <span>
          {urls.length} file{urls.length > 1 ? "s" : ""}
        </span>
        {milestoneId && (
          <span className="text-slate-400 font-mono">
            · id: {String(milestoneId).slice(-6)}
          </span>
        )}
      </div>

      {urls.map((u) => {
        const hasRemarks = u.remarks && u.remarks.trim().length > 0;
        const fileMilestoneId = u.milestoneId || milestoneId;
        const isLatest = urls.length > 1 && u === latestFile;

        return (
          <div
            key={u._id || u.url}
            className={`rounded px-1.5 py-1 space-y-0.5 border ${
              isLatest
                ? "bg-yellow-50/70 border-yellow-300 ring-1 ring-yellow-200"
                : "bg-white border-blue-100"
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs">
              <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />

              <a
                href={u.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 truncate text-blue-700 hover:text-blue-900 hover:underline cursor-pointer"
                title={`View file (_id: ${u._id || "n/a"})`}
                onClick={(e) => handleFileClick(e, u)}
              >
                {u.fileName || u.url}
              </a>

              {isLatest && (
                <span
                  className="shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide bg-yellow-400 text-blue-950"
                  title="Pinaka-latest na upload"
                >
                  Latest
                </span>
              )}

              {u._id && (
                <span
                  className="text-[10px] font-mono text-purple-500 shrink-0"
                  title={`url _id: ${u._id}`}
                >
                  _id:{String(u._id).slice(-6)}
                </span>
              )}

              {fileMilestoneId && (
                <span
                  className="text-[10px] font-mono text-slate-400 shrink-0"
                  title={`milestoneId: ${fileMilestoneId}`}
                >
                  ·{String(fileMilestoneId).slice(-6)}
                </span>
              )}

              <a
                href={u.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-500 hover:text-blue-800 shrink-0 cursor-pointer"
                title="View file"
                onClick={(e) => handleFileClick(e, u)}
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {hasRemarks && (
              <div className="pl-4 flex items-start gap-1 text-[11px] text-slate-600 bg-yellow-50/60 border-l-2 border-yellow-300 rounded-sm px-1.5 py-0.5">
                <MessageSquare className="w-3 h-3 mt-0.5 text-yellow-700 shrink-0" />
                <span className="font-semibold text-yellow-700 shrink-0">
                  Remarks:
                </span>
                <span className="italic break-words">{u.remarks}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

// ============================================================
// ⭐ TOGGLE CONFIRM MODAL
// ============================================================
const ToggleConfirmModal = ({ pending, onConfirm, onCancel }) => {
  useEffect(() => {
    if (!pending) return;
    const handler = (e) => {
      if (e.key !== "Escape" && e.key !== "Enter") return;
      e.preventDefault();
      e.stopPropagation(); // ✅ hindi aabot sa parent popup
      if (e.key === "Escape") onCancel?.();
      else onConfirm?.();
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [pending, onConfirm, onCancel]);

  if (!pending) return null;

  const { isCheck, kind, label, chapter } = pending;
  const what = kind === "milestone" ? "milestone" : "checklist item";

  return createPortal(
    <div
      className="fixed inset-0 z-[450] flex items-center justify-center p-4"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div
        className="absolute inset-0 bg-blue-950/60 backdrop-blur-sm"
        onClick={onCancel}
      />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm border border-blue-200 overflow-hidden">
        <div
          className={`px-5 py-3 border-b-4 flex items-center gap-2 ${
            isCheck
              ? "bg-blue-900 border-yellow-400"
              : "bg-rose-600 border-rose-300"
          }`}
        >
          {isCheck ? (
            <CheckCircle2 className="w-4 h-4 text-yellow-300" />
          ) : (
            <Circle className="w-4 h-4 text-white" />
          )}
          <h3 className="text-base font-bold text-white">
            {isCheck ? `Mark ${what} as completed?` : `Uncheck ${what}?`}
          </h3>
        </div>

        <div className="p-5 space-y-3">
          <p className="text-sm text-slate-700 leading-relaxed">
            {isCheck ? "Mark this" : "Set this back to pending:"}{" "}
            <span className="font-semibold text-blue-950">"{label}"</span>
            <span className="text-slate-500"> ({chapter})</span>
          </p>
        </div>

        <div className="px-5 pb-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 text-sm font-medium text-blue-900 bg-blue-100 hover:bg-blue-200 rounded-lg transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-3 py-1.5 text-sm font-medium rounded-lg transition ${
              isCheck
                ? "bg-blue-900 hover:bg-blue-950 text-white"
                : "bg-rose-600 hover:bg-rose-700 text-white"
            }`}
          >
            {isCheck ? "Yes, mark completed" : "Yes, uncheck"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

// ============================================================
// CHAPTER BLOCK
// ============================================================
const ChapterBlock = React.memo(
  ({
    chapter,
    proposedTitleId,
    onUpdated,
    hideCompletionButtons,
    getByTitleAndChapter,
    completeMilestoneItem,
    uncompleteMilestoneItem,
    completeChecklistItem,
    uncompleteChecklistItem,
    initialDoc,
    parentLoading,
    onChapterDataChange,
    isActiveChapter,
    chapterState,
    onOpenFile,
    onHidePopup,
    onClosePopup,
  }) => {
    const [doc, setDoc] = useState(null);
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [busyId, setBusyId] = useState(null);
    const [expandedItems, setExpandedItems] = useState({});

    const mountedRef = useRef(false);
    const requestRef = useRef(0);
    const loadedRef = useRef(false);
    const callbackRef = useRef(onUpdated);
    const dataChangeRef = useRef(onChapterDataChange);

    useEffect(() => {
      callbackRef.current = onUpdated;
    }, [onUpdated]);

    useEffect(() => {
      dataChangeRef.current = onChapterDataChange;
    }, [onChapterDataChange]);

    useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
        requestRef.current += 1;
      };
    }, []);

    useEffect(() => {
      loadedRef.current = false;
      requestRef.current += 1;
      setDoc(null);
      setOpen(false);
      setExpandedItems({});
    }, [proposedTitleId, chapter]);

    useEffect(() => {
      if (initialDoc) {
        // ✅ sanitize bago i-set
        setDoc(sanitizeDoc(initialDoc));
        loadedRef.current = true;
      }
    }, [initialDoc]);

    // ==========================================================
    // FETCH CHAPTER — with sanitize
    // ==========================================================
    const loadChapter = useCallback(
      async (force = false) => {
        if (!proposedTitleId || !chapter) return;
        if (loadedRef.current && !force) return;

        const requestId = ++requestRef.current;
        setLoading(true);

        try {
          const res = await getByTitleAndChapter(proposedTitleId, chapter);
          if (!mountedRef.current || requestId !== requestRef.current) return;

          if (res?.success) {
            const sanitized = sanitizeDoc(res.data);
            setDoc(sanitized);
            loadedRef.current = true;
            dataChangeRef.current?.(chapter, sanitized);
          }
        } catch (error) {
          console.error("Load Chapter Error:", error);
        } finally {
          if (mountedRef.current && requestId === requestRef.current) {
            setLoading(false);
          }
        }
      },
      [proposedTitleId, chapter, getByTitleAndChapter]
    );

    const handleOpen = useCallback(() => {
      const nextOpen = !open;
      setOpen(nextOpen);
      if (nextOpen && !loadedRef.current) {
        loadChapter();
      }
    }, [open, loadChapter]);

    // ==========================================================
    // STATS — only milestones WITH files
    // ==========================================================
    const stats = useMemo(() => {
      const milestones = (doc?.milestones || []).filter(
        (m) => Array.isArray(m.urls) && m.urls.length > 0
      );

      const total = milestones.length;
      const completed = milestones.filter(
        (m) => m.status === "Completed"
      ).length;

      return {
        total,
        completed,
      };
    }, [doc]);

    const isInactiveChapter = !isActiveChapter;

    const updateDocument = useCallback(
      (data) => {
        if (!data) return;
        // ✅ sanitize bago i-set — hindi magdadagdag ng maling urls
        const sanitized = sanitizeDoc(data);
        setDoc(sanitized);
        loadedRef.current = true;
        dataChangeRef.current?.(chapter, sanitized);
        callbackRef.current?.();
      },
      [chapter]
    );

    // ==========================================================
    // ✅ AUTO-CLOSE PANEL AFTER SUCCESSFUL TOGGLE
    // ==========================================================
    const closeAfterToggle = useCallback(() => {
      // Isara ang buong chapter panel at i-collapse ang mga checklist items
      setOpen(false);
      setExpandedItems({});
    }, []);

    // ==========================================================
    // TOGGLE MILESTONE
    // ==========================================================
    const handleToggleMilestone = useCallback(
      async (itemId, currentStatus) => {
        if (!doc?._id || busyId) return false;

        if (isInactiveChapter) {
          console.warn(
            `[ChapterBlock] ${chapter} is not the current chapter — read-only.`
          );
          return false;
        }

        setBusyId(itemId);

        try {
          const fn =
            currentStatus === "Completed"
              ? uncompleteMilestoneItem
              : completeMilestoneItem;

          const res = await fn(doc._id, itemId);

          if (res?.success && mountedRef.current) {
            updateDocument(res.data);
            // ✅ Auto-close chapter panel pagkatapos ng successful toggle
            closeAfterToggle();
            return true;
          }
        } catch (error) {
          console.error("Toggle Milestone Error:", error);
        } finally {
          if (mountedRef.current) {
            setBusyId(null);
          }
        }
        return false;
      },
      [
        doc,
        busyId,
        isInactiveChapter,
        chapter,
        completeMilestoneItem,
        uncompleteMilestoneItem,
        updateDocument,
        closeAfterToggle,
      ]
    );

    // ==========================================================
    // TOGGLE CHECKLIST
    // ==========================================================
    const handleToggleChecklist = useCallback(
      async (itemId, checklistId, currentStatus) => {
        if (!doc?._id || busyId) return false;

        if (isInactiveChapter) {
          console.warn(
            `[ChapterBlock] ${chapter} is not the current chapter — read-only.`
          );
          return false;
        }

        setBusyId(checklistId);

        try {
          const fn =
            currentStatus === "Completed"
              ? uncompleteChecklistItem
              : completeChecklistItem;

          const res = await fn(doc._id, itemId, checklistId);

          if (res?.success && mountedRef.current) {
            updateDocument(res.data);
            // ✅ Auto-close chapter panel pagkatapos ng successful toggle
            closeAfterToggle();
            return true;
          }
        } catch (error) {
          console.error("Toggle Checklist Error:", error);
        } finally {
          if (mountedRef.current) {
            setBusyId(null);
          }
        }
        return false;
      },
      [
        doc,
        busyId,
        isInactiveChapter,
        chapter,
        completeChecklistItem,
        uncompleteChecklistItem,
        updateDocument,
        closeAfterToggle,
      ]
    );

    // ==========================================================
    // CONFIRMATION BEFORE TOGGLE
    // ==========================================================
    const [pendingToggle, setPendingToggle] = useState(null);

    const requestToggleMilestone = useCallback(
      (m) => {
        const isCheck = m.status !== "Completed";
        setPendingToggle({
          kind: "milestone",
          isCheck,
          label: m.label,
          chapter,
          itemId: m._id,
          currentStatus: m.status,
        });
        onHidePopup?.(true); // ✅ itago ang popup
      },
      [chapter, onHidePopup]
    );

    const requestToggleChecklist = useCallback(
      (m, c) => {
        setPendingToggle({
          kind: "checklist",
          isCheck: c.status !== "Completed",
          label: c.label,
          chapter,
          itemId: m._id,
          checklistId: c._id,
          currentStatus: c.status,
        });
        onHidePopup?.(true); // ✅ itago ang popup
      },
      [chapter, onHidePopup]
    );

    const cancelToggle = useCallback(() => {
      setPendingToggle(null);
      onHidePopup?.(false); // ✅ ibalik ang popup
    }, [onHidePopup]);

    const confirmToggle = useCallback(async () => {
      const p = pendingToggle;
      setPendingToggle(null);
      if (!p) return;

      const ok =
        p.kind === "milestone"
          ? await handleToggleMilestone(p.itemId, p.currentStatus)
          : await handleToggleChecklist(
              p.itemId,
              p.checklistId,
              p.currentStatus
            );

      if (ok) onClosePopup?.(); // ✅ isara pagkatapos mag-save
      onHidePopup?.(false); // i-reset ang hidden state
    }, [
      pendingToggle,
      handleToggleMilestone,
      handleToggleChecklist,
      onHidePopup,
      onClosePopup,
    ]);

    const toggleExpand = useCallback((itemId) => {
      setExpandedItems((prev) => ({
        ...prev,
        [itemId]: !prev[itemId],
      }));
    }, []);

    // ==========================================================
    // RENDER
    // ==========================================================
    return (
      <div className="border border-blue-200 rounded-lg bg-white overflow-hidden">
        <ToggleConfirmModal
          pending={pendingToggle}
          onConfirm={confirmToggle}
          onCancel={cancelToggle}
        />

        <button
          type="button"
          onClick={handleOpen}
          className="w-full flex items-center justify-between gap-2 px-3 py-2.5 bg-blue-50 hover:bg-yellow-50 transition text-left"
        >
          <div className="flex items-center gap-2 min-w-0">
            {open ? (
              <ChevronDown className="w-4 h-4 text-blue-700" />
            ) : (
              <ChevronRight className="w-4 h-4 text-blue-700" />
            )}

            <span className="text-sm font-bold text-blue-950 truncate">
              {chapter}
            </span>

            {(loading || (parentLoading && !doc)) && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
            )}

            {chapterState === "active" && (
              <span
                className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-yellow-100 text-yellow-900 border border-yellow-300"
                title="Current chapter — milestones can be checked here"
              >
                Current
              </span>
            )}

            {chapterState === "upcoming" && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500 border border-slate-300"
                title="This chapter has not been proceeded yet"
              >
                <Lock className="w-3 h-3" /> Not yet open
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-medium text-blue-700">
              {stats.completed}/{stats.total}
            </span>
          </div>
        </button>

        {open && (
          <div className="p-2.5 space-y-2 border-t border-blue-100">
            {loading && !doc ? (
              <div className="flex items-center justify-center gap-2 py-4 text-blue-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">Loading chapter milestones...</span>
              </div>
            ) : (doc?.milestones || []).filter(
                (m) => Array.isArray(m.urls) && m.urls.length > 0
              ).length > 0 ? (
              doc.milestones
                .slice()
                .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
                // ✅ TANGGALIN ANG MGA MILESTONE NA WALANG URLS
                .filter((m) => Array.isArray(m.urls) && m.urls.length > 0)
                .map((m) => {
                  const isOpen = !!expandedItems[m._id];
                  const checklist = m.checklist || [];
                  const hasChecklist = checklist.length > 0;
                  const isBusy = busyId === m._id;

                  const milestoneLocked = isInactiveChapter;

                  const urls = m.urls || [];

                  return (
                    <div
                      key={m._id}
                      className="bg-blue-50/50 rounded-lg border border-blue-100"
                    >
                      <div className="flex items-start gap-2 px-2.5 py-2">
                        {!hideCompletionButtons && (
                          <button
                            type="button"
                            disabled={!!busyId || milestoneLocked}
                            title={
                              milestoneLocked
                                ? "Not the current chapter — read-only"
                                : undefined
                            }
                            onClick={() => requestToggleMilestone(m)}
                            className={`mt-0.5 p-0.5 rounded transition ${
                              milestoneLocked
                                ? "cursor-not-allowed opacity-40"
                                : "disabled:opacity-50"
                            } ${
                              m.status === "Completed"
                                ? "text-emerald-600 hover:text-emerald-800"
                                : "text-blue-400 hover:text-blue-700"
                            }`}
                          >
                            {isBusy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : m.status === "Completed" ? (
                              <CheckCircle2 className="w-4 h-4" />
                            ) : (
                              <Circle className="w-4 h-4" />
                            )}
                          </button>
                        )}

                        <div className="flex-1 min-w-0">
                          <div
                            className={`text-sm font-medium ${
                              m.status === "Completed"
                                ? "text-emerald-800 line-through"
                                : "text-blue-950"
                            }`}
                          >
                            {m.label}

                            {m.isRequired && (
                              <span className="text-rose-500 ml-0.5">*</span>
                            )}
                          </div>

                          {m.description && (
                            <div className="text-xs text-slate-500 line-clamp-1">
                              {m.description}
                            </div>
                          )}

                          <MilestoneUrls
                            urls={urls}
                            milestoneId={m._id}
                            onOpenFile={(u) =>
                              onOpenFile?.({
                                ...u,
                                chapter,
                                milestoneId: u.milestoneId || m._id,
                                milestoneLabel: m.label,
                              })
                            }
                          />
                        </div>

                        {hasChecklist && (
                          <button
                            type="button"
                            onClick={() => toggleExpand(m._id)}
                            className="text-xs font-medium text-blue-700 hover:text-blue-900 flex items-center gap-1"
                          >
                            <ListChecks className="w-3.5 h-3.5" />

                            {
                              checklist.filter((c) => c.status === "Completed")
                                .length
                            }
                            /{checklist.length}

                            {isOpen ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>

                      {isOpen && hasChecklist && (
                        <div className="border-t border-blue-100 px-2.5 py-2 space-y-1.5 bg-white/60">
                          {checklist
                            .slice()
                            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
                            .map((c) => {
                              const cBusy = busyId === c._id;

                              const checklistLocked = isInactiveChapter;

                              return (
                                <div
                                  key={c._id}
                                  className="flex items-start gap-2 pl-6"
                                >
                                  {!hideCompletionButtons && (
                                    <button
                                      type="button"
                                      disabled={!!busyId || checklistLocked}
                                      title={
                                        checklistLocked
                                          ? "Not the current chapter — read-only"
                                          : undefined
                                      }
                                      onClick={() =>
                                        requestToggleChecklist(m, c)
                                      }
                                      className={`mt-0.5 ${
                                        checklistLocked
                                          ? "cursor-not-allowed opacity-40"
                                          : "disabled:opacity-50"
                                      } ${
                                        c.status === "Completed"
                                          ? "text-emerald-600 hover:text-emerald-800"
                                          : "text-blue-400 hover:text-blue-700"
                                      }`}
                                    >
                                      {cBusy ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : c.status === "Completed" ? (
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                      ) : (
                                        <Circle className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  )}

                                  <div className="flex-1 min-w-0">
                                    <div
                                      className={`text-xs ${
                                        c.status === "Completed"
                                          ? "text-emerald-700 line-through"
                                          : "text-slate-700"
                                      }`}
                                    >
                                      {c.label}
                                    </div>

                                    {c.description && (
                                      <div className="text-[11px] text-slate-400 line-clamp-1">
                                        {c.description}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      )}
                    </div>
                  );
                })
            ) : (
              <p className="text-xs text-slate-500 text-center py-2">
                No milestones with uploaded files yet.
              </p>
            )}
          </div>
        )}
      </div>
    );
  }
);

ChapterBlock.displayName = "ChapterBlock";

// ============================================================
// MAIN PANEL
// ============================================================
export default function ChapterMilestonePanel({
  proposedTitle,
  onProgressChange,
  chapterMilestone,
  chapterDocs = {},
  chapterDocsLoading = false,
  onChapterDataChange,
  activeChapter = null,
  getFileBlobUrl,
  sidebarSelector = "[data-app-sidebar], aside",
  onHidePopup, // ✅ (true = itago, false = ibalik) ang parent popup
  onClosePopup, // ✅ isara ang parent popup
}) {
  const proposedTitleId = proposedTitle?._id;
  const { role } = useContext(AuthContext);

  const normalizedRole = String(role || "").trim().toLowerCase();
  const canAnnotate = [
    "adviser",
    "coadviser",
    "co-adviser",
    "subject_instructor",
    "admin",
    "organizer",
    "panelist",
  ].includes(normalizedRole);
  const effectiveReadOnly = normalizedRole === "student";

  const {
    comments,
    FetchCommentsByProposedTitle,
    ResetComments,
    CreateComment,
    DeleteComment,
    ClearPageAnnotations,
  } = useContext(CommentContext);

  const { GetByTrackingID, GetPdfBlobUrl } = useContext(ProposedTitleContext);

  const blobFetcherRef = useRef(null);
  blobFetcherRef.current = getFileBlobUrl || GetPdfBlobUrl;

  const {
    getByTitleAndChapter,
    completeMilestoneItem,
    uncompleteMilestoneItem,
    completeChecklistItem,
    uncompleteChecklistItem,
  } = chapterMilestone || {};

  // ============================================================
  // ⭐ PDF VIEWER STATE
  // ============================================================
  const [viewFile, setViewFile] = useState(null);
  const [viewSubmission, setViewSubmission] = useState(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [pdfBlobUrl, setPdfBlobUrl] = useState(null);
  const [pdfBlobLoading, setPdfBlobLoading] = useState(false);
  const [pdfBlobError, setPdfBlobError] = useState(null);

  const [pdfAnnotations, setPdfAnnotations] = useState({});
  const [annotationTool, setAnnotationTool] = useState("cursor");
  const [annotationColor, setAnnotationColor] = useState("#fbbf24");
  const [annotationPageNum, setAnnotationPageNum] = useState(1);
  const [pdfNumPages, setPdfNumPages] = useState(0);
  const [pdfScale, setPdfScale] = useState(1.2);
  const [pdfPageSize, setPdfPageSize] = useState({ width: 0, height: 0 });
  const [textMenu, setTextMenu] = useState(null);
  const [externalComment, setExternalComment] = useState(null);
  const [hoveredAnnotationId, setHoveredAnnotationId] = useState(null);

  const splitContainerRef = useRef(null);
  const anchorRefs = useRef({});
  const cardRefs = useRef({});
  const pdfBlobUrlRef = useRef(null);

  const [isSavingPdf, setIsSavingPdf] = useState(false);
  const [isClearing, setIsClearing] = useState(false);

  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const showNotification = useCallback((msg, isError = false) => {
    setToast({ msg, isError });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3000);
  }, []);
  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    },
    []
  );

  const EMPTY_PROMPT = {
    isOpen: false,
    title: "",
    message: "",
    placeholder: "",
    defaultValue: "",
    requireDelete: false,
    onConfirm: null,
    onCancel: null,
  };
  const [promptModal, setPromptModal] = useState(EMPTY_PROMPT);
  const openPrompt = useCallback((config) => {
    setPromptModal({
      isOpen: true,
      title: config.title || "Input",
      message: config.message || "",
      placeholder: config.placeholder || "",
      defaultValue: config.defaultValue || "",
      requireDelete: config.requireDelete || false,
      onConfirm: config.onConfirm || null,
      onCancel: config.onCancel || null,
    });
  }, []);
  const closePrompt = useCallback(() => {
    const cb = promptModal.onCancel;
    setPromptModal(EMPTY_PROMPT);
    cb?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promptModal]);
  const confirmPrompt = useCallback(
    (value) => {
      const cb = promptModal.onConfirm;
      setPromptModal(EMPTY_PROMPT);
      cb?.(value);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [promptModal]
  );

  const fileId = viewFile?._id || null;

  useEffect(() => {
    pdfBlobUrlRef.current = pdfBlobUrl;
  }, [pdfBlobUrl]);

  const resetViewerState = useCallback(() => {
    setPdfAnnotations({});
    setAnnotationTool("cursor");
    setAnnotationColor("#fbbf24");
    setAnnotationPageNum(1);
    setPdfNumPages(0);
    setPdfPageSize({ width: 0, height: 0 });
    setTextMenu(null);
    setExternalComment(null);
    setHoveredAnnotationId(null);
    anchorRefs.current = {};
    cardRefs.current = {};
  }, []);

  const handleOpenFile = useCallback(
    async (file) => {
      const trackingId = file?._id;
      if (!trackingId) {
        console.warn("[ChapterMilestonePanel] File has no _id:", file);
        return;
      }

      const fallback = {
        _id: trackingId,
        title: file.fileName || `${file.chapter || "Milestone"} file`,
      };

      try {
        ResetComments?.();
      } catch (e) {
        console.warn(e);
      }
      resetViewerState();
      setRetryKey(0);

      try {
        setTrackingLoading(true);
        const result = await GetByTrackingID?.(trackingId);
        setViewSubmission(result?.data || fallback);
        setViewFile(file);
        try {
          await FetchCommentsByProposedTitle?.(trackingId, 1, 100);
        } catch (e) {
          console.warn(e);
        }
      } catch (error) {
        console.error("Error fetching tracking data:", error);
        setViewSubmission(fallback);
        setViewFile(file);
      } finally {
        setTrackingLoading(false);
      }
    },
    [
      ResetComments,
      resetViewerState,
      GetByTrackingID,
      FetchCommentsByProposedTitle,
    ]
  );

  const handleCloseViewer = useCallback(() => {
    setViewFile(null);
    setViewSubmission(null);
    setPdfBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    try {
      ResetComments?.();
    } catch (e) {
      console.warn(e);
    }
  }, [ResetComments]);

  useEffect(() => {
    let cancelled = false;
    const fetchBlob = blobFetcherRef.current;

    if (!fileId || !fetchBlob) {
      setPdfBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setPdfBlobError(
        fileId && !fetchBlob
          ? "GetPdfBlobUrl is not available in context."
          : null
      );
      return;
    }

    (async () => {
      setPdfBlobLoading(true);
      setPdfBlobError(null);
      try {
        const url = await fetchBlob(fileId);
        if (cancelled) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (url) {
          setPdfBlobUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return url;
          });
        } else {
          setPdfBlobError(
            "Failed to load PDF. Backend returned no document."
          );
        }
      } catch (err) {
        if (!cancelled) setPdfBlobError(err?.message || "Failed to load PDF");
      } finally {
        if (!cancelled) setPdfBlobLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [fileId, retryKey]);

  useEffect(
    () => () => {
      if (pdfBlobUrlRef.current) URL.revokeObjectURL(pdfBlobUrlRef.current);
    },
    []
  );

  useEffect(() => {
    if (!viewFile || !comments || comments.length === 0) return;
    setPdfAnnotations((prev) =>
      mergeBackendCommentsIntoAnnotations(prev, comments)
    );
  }, [comments, viewFile]);

  const refreshComments = useCallback(async () => {
    if (!fileId) return;
    try {
      await FetchCommentsByProposedTitle?.(fileId, 1, 100);
    } catch (e) {
      console.warn(e);
    }
  }, [fileId, FetchCommentsByProposedTitle]);

  const handleRetryFetch = useCallback(() => setRetryKey((k) => k + 1), []);

  useEffect(() => {
    if (!viewFile) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [viewFile]);

  const [sidebarOffset, setSidebarOffset] = useState(0);
  useEffect(() => {
    if (!viewFile && !trackingLoading) return;
    const measure = () => {
      const candidates = document.querySelectorAll(sidebarSelector);
      let right = 0;
      candidates.forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.left <= 1) {
          right = Math.max(right, r.right);
        }
      });
      setSidebarOffset(Math.round(right));
    };
    measure();
    window.addEventListener("resize", measure);
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro)
      document.querySelectorAll(sidebarSelector).forEach((el) => ro.observe(el));
    return () => {
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, [viewFile, trackingLoading, sidebarSelector]);

  useEffect(() => {
    if (!viewFile) return;
    const handler = (e) => {
      if (e.key === "Escape" && !promptModal.isOpen) handleCloseViewer();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [viewFile, handleCloseViewer, promptModal.isOpen]);

  const totalAnnotationCount = useMemo(
    () =>
      (pdfAnnotations[GLOBAL_KEY] || []).filter((a) => !isProceedings(a))
        .length +
      Object.entries(pdfAnnotations)
        .filter(([k]) => k !== GLOBAL_KEY && k !== PROCEEDINGS_KEY)
        .reduce(
          (s, [, l]) => s + (l || []).filter((a) => !isProceedings(a)).length,
          0
        ),
    [pdfAnnotations]
  );

  const handleContextAction = (action) => {
    if (!textMenu) return;
    if (action === "copy") {
      navigator.clipboard.writeText(textMenu.selectedText);
      setTextMenu(null);
      return;
    }
    if (!canAnnotate) {
      showNotification("⚠️ View-only — you cannot add annotations.", true);
      setTextMenu(null);
      return;
    }
    const sel = textMenu.selectionRect;
    if (action === "highlight") {
      setExternalComment(
        sel
          ? {
              type: "highlight",
              x: sel.x,
              y: sel.y,
              w: sel.w,
              h: sel.h,
              selectedText: textMenu.selectedText || "",
            }
          : {
              type: "highlight",
              x: textMenu.nx,
              y: textMenu.ny,
              w: 0.15,
              h: 0.03,
              selectedText: textMenu.selectedText || "",
            }
      );
      window.getSelection()?.removeAllRanges();
      setTextMenu(null);
      return;
    }
    if (action === "comment") {
      setExternalComment({
        type: "comment",
        x: sel ? sel.x : textMenu.nx,
        y: sel ? sel.y : textMenu.ny,
        selectedText: textMenu.selectedText || "",
      });
      window.getSelection()?.removeAllRanges();
      setTextMenu(null);
      return;
    }
    if (action === "margin") {
      setExternalComment({
        type: "margin",
        x: 0.85,
        y: sel ? sel.y : textMenu.ny,
        selectedText: textMenu.selectedText || "",
      });
      window.getSelection()?.removeAllRanges();
      setTextMenu(null);
    }
  };

  const handleClearPageViaContext = async () => {
    if (!canAnnotate) {
      showNotification("⚠️ View-only — you cannot clear annotations.", true);
      return;
    }
    const annotations = pdfAnnotations[`page_${annotationPageNum}`] || [];
    if (annotations.length === 0) {
      showNotification("⚠️ No annotations on this page", true);
      return;
    }
    openPrompt({
      title: "Clear Page Annotations",
      message: `Delete all ${annotations.length} annotation(s) on page ${annotationPageNum}? This cannot be undone.\n\nType DELETE to confirm.`,
      placeholder: "Type DELETE to confirm",
      requireDelete: true,
      onConfirm: async (typed) => {
        if (typed.trim().toUpperCase() !== "DELETE") {
          showNotification("❌ Type DELETE exactly to confirm", true);
          return;
        }
        try {
          setIsClearing(true);
          const res = await ClearPageAnnotations(fileId, annotationPageNum);
          if (!res?.success) {
            showNotification(
              `❌ Clear failed: ${res?.error || "Unknown"}`,
              true
            );
            return;
          }
          setPdfAnnotations((prev) => ({
            ...prev,
            [`page_${annotationPageNum}`]: [],
          }));
          await refreshComments();
          showNotification(
            ` Cleared ${res.deletedCount || annotations.length} annotation(s)`
          );
        } catch (err) {
          showNotification(`❌ Failed: ${err.message}`, true);
        } finally {
          setIsClearing(false);
        }
      },
    });
  };

  const handleAddPageComment = async (pageNum) => {
    if (!canAnnotate) {
      showNotification("⚠️ View-only — you cannot add feedback.", true);
      return;
    }
    if (!fileId) {
      showNotification("❌ Missing file id", true);
      return;
    }
    openPrompt({
      title: `Page ${pageNum} Feedback`,
      message: 'Describe the issue (e.g., "Wrong font", "Formatting issue").',
      placeholder: "Type your page feedback...",
      onConfirm: async (value) => {
        if (!value?.trim()) return;
        try {
          const res = await CreateComment(fileId, {
            text: value.trim(),
            pageNumber: pageNum,
            position: null,
            selectedText: null,
            color: annotationColor,
            annotationType: "page",
            annotationLabel: "Page Feedback",
            shape: "pin",
          });
          if (res?.success) await refreshComments();
          else if (res?.error) showNotification(`❌ ${res.error}`, true);
        } catch (err) {
          showNotification(`❌ Failed: ${err.message}`, true);
        }
      },
    });
  };

  const handleAddGlobalComment = async () => {
    if (!canAnnotate) {
      showNotification("⚠️ View-only — you cannot add feedback.", true);
      return;
    }
    if (!fileId) {
      showNotification("❌ Missing file id", true);
      return;
    }
    openPrompt({
      title: "🌐 All Pages Feedback",
      message:
        'Applies to ALL pages — Describe the issue (e.g., "Wrong font used throughout").',
      placeholder: "Type your all-pages feedback...",
      onConfirm: async (value) => {
        if (!value?.trim()) return;
        try {
          const res = await CreateComment(fileId, {
            text: value.trim(),
            pageNumber: null,
            position: null,
            selectedText: null,
            color: "#f87171",
            annotationType: "global",
            annotationLabel: "All Pages Feedback",
            shape: "pin",
          });
          if (res?.success) await refreshComments();
          else if (res?.error) showNotification(`❌ ${res.error}`, true);
        } catch (err) {
          showNotification(`❌ Failed: ${err.message}`, true);
        }
      },
    });
  };

  const handleClearGlobalAnnotations = async () => {
    if (!canAnnotate) {
      showNotification("⚠️ View-only — you cannot clear annotations.", true);
      return;
    }
    const globals = pdfAnnotations[GLOBAL_KEY] || [];
    if (globals.length === 0) return;
    openPrompt({
      title: "Clear All-Pages Feedback",
      message: `Delete all ${globals.length} "All Pages" feedback? This cannot be undone.\n\nType DELETE to confirm.`,
      placeholder: "Type DELETE to confirm",
      requireDelete: true,
      onConfirm: async (typed) => {
        if (typed.trim().toUpperCase() !== "DELETE") {
          showNotification("❌ Type DELETE exactly to confirm", true);
          return;
        }
        try {
          setIsClearing(true);
          for (const g of globals) {
            const backendId = g.backendId || (g.__fromBackend ? g.id : null);
            if (backendId && DeleteComment) {
              try {
                await DeleteComment(backendId);
              } catch (err) {
                console.warn(err);
              }
            }
          }
          setPdfAnnotations((prev) => {
            const next = { ...prev };
            delete next[GLOBAL_KEY];
            return next;
          });
          await refreshComments();
          showNotification(" All global feedback removed");
        } catch (err) {
          showNotification(`❌ Failed: ${err.message}`, true);
        } finally {
          setIsClearing(false);
        }
      },
    });
  };

  const handleEraseFromSidebar = async (target) => {
    if (!canAnnotate || !target) return;
    const isBackend = target.__fromBackend === true || !!target.backendId;
    const backendId =
      target.backendId || (target.__fromBackend ? target.id : null);
    openPrompt({
      title: "Delete Feedback",
      message:
        "Are you sure you want to delete this feedback? This cannot be undone.\n\nType DELETE to confirm.",
      placeholder: "Type DELETE to confirm",
      requireDelete: true,
      onConfirm: async (typed) => {
        if (typed.trim().toUpperCase() !== "DELETE") {
          showNotification("❌ Type DELETE exactly to confirm", true);
          return;
        }
        try {
          if (isBackend && backendId && DeleteComment) {
            const res = await DeleteComment(backendId);
            if (!res?.success) {
              showNotification(
                `❌ Delete failed: ${res?.error || "Unknown error"}`,
                true
              );
              return;
            }
          }
          const pageKey =
            target.type === "global"
              ? "global"
              : target.pageNum || annotationPageNum;
          setPdfAnnotations((prev) => {
            const key = pageKey === "global" ? GLOBAL_KEY : `page_${pageKey}`;
            return {
              ...prev,
              [key]: (prev[key] || []).filter((a) => a.id !== target.id),
            };
          });
          await refreshComments();
          showNotification(" Feedback deleted");
        } catch (err) {
          showNotification(`❌ Failed: ${err.message}`, true);
        }
      },
    });
  };

  const handleSaveAnnotatedPdf = async () => {
    if (!pdfBlobUrl || !fileId) {
      showNotification("❌ No PDF to generate", true);
      return;
    }
    const globals = (pdfAnnotations[GLOBAL_KEY] || [])
      .filter((a) => !isProceedings(a))
      .map((a) => ({ ...a, isGlobal: true }));
    const pageSpecific = Object.entries(pdfAnnotations)
      .filter(([key]) => key !== GLOBAL_KEY && key !== PROCEEDINGS_KEY)
      .flatMap(([key, list]) => {
        const pageNum = parseInt(key.replace("page_", ""), 10);
        return (list || [])
          .filter((a) => !isProceedings(a))
          .map((a) => ({ ...a, pageNum }));
      });

    if (globals.length === 0 && pageSpecific.length === 0) {
      showNotification("⚠️ No annotations to generate", true);
      return;
    }

    setIsSavingPdf(true);
    try {
      const arrayBuffer = await fetch(pdfBlobUrl).then((r) => r.arrayBuffer());
      const pdfDoc = await PDFDocument.load(arrayBuffer);
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const pages = pdfDoc.getPages();
      const totalAnn = [...globals, ...pageSpecific];
      const nums = {};
      totalAnn
        .slice()
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
        .forEach((a, i) => {
          nums[a.id] = i + 1;
        });

      const drawNumberBadge = (page, cx, cy, num, colorRgb, size = 14) => {
        page.drawCircle({
          x: cx,
          y: cy,
          size: size / 2,
          color: colorRgb,
          borderColor: rgb(1, 1, 1),
          borderWidth: 1.5,
        });
        const numStr = String(num);
        const textWidth = fontBold.widthOfTextAtSize(numStr, size * 0.55);
        page.drawText(numStr, {
          x: cx - textWidth / 2,
          y: cy - size * 0.2,
          size: size * 0.55,
          font: fontBold,
          color: rgb(1, 1, 1),
        });
      };

      const drawRectangleOnPage = (page, a, pw, ph, colorRgb) => {
        const x = a.x * pw;
        const w = a.w * pw;
        const h = a.h * ph;
        const y = ph - a.y * ph - h;
        page.drawRectangle({
          x,
          y,
          width: w,
          height: h,
          color: colorRgb,
          opacity: 0.25,
          borderColor: colorRgb,
          borderWidth: 1.5,
        });
      };

      for (const g of globals) {
        const { r, g: gCol, b } = hexToRgb(g.color);
        for (let i = 0; i < pages.length; i++) {
          const page = pages[i];
          const { width: pw, height: ph } = page.getSize();
          page.drawRectangle({
            x: 0,
            y: 0,
            width: pw,
            height: ph,
            color: rgb(r, gCol, b),
            opacity: 0.06,
            borderColor: rgb(r, gCol, b),
            borderWidth: 1.5,
            borderDashArray: [6, 4],
          });
          drawNumberBadge(
            page,
            pw - 20,
            ph - 20,
            nums[g.id],
            rgb(r, gCol, b),
            16
          );
          page.drawText("ALL PAGES", {
            x: pw - 74,
            y: ph - 38,
            size: 6.5,
            font: fontBold,
            color: rgb(r, gCol, b),
          });
        }
      }

      const sideByPage = {};
      for (const a of pageSpecific) {
        if ((a.type === "highlight" || a.type === "comment") && a.text) {
          if (!sideByPage[a.pageNum]) sideByPage[a.pageNum] = [];
          sideByPage[a.pageNum].push(a);
        }
      }
      Object.values(sideByPage).forEach((list) =>
        list.sort((x, y) => x.y - y.y)
      );

      for (const a of pageSpecific) {
        const page = pages[a.pageNum - 1];
        if (!page) continue;
        const { width: pw, height: ph } = page.getSize();
        const { r, g, b } = hexToRgb(a.color);

        if (a.type === "highlight") {
          drawRectangleOnPage(page, a, pw, ph, rgb(r, g, b));
          const x = a.x * pw;
          const h = a.h * ph;
          const y = ph - a.y * ph - h;
          drawNumberBadge(page, x - 6, y + h + 6, nums[a.id], rgb(r, g, b));
        }

        if (a.type === "region") {
          drawRectangleOnPage(page, a, pw, ph, rgb(r, g, b));
          const x = a.x * pw;
          const h = a.h * ph;
          const y = ph - a.y * ph - h;
          drawNumberBadge(page, x - 6, y + h + 6, nums[a.id], rgb(r, g, b));
          if (a.text) {
            const fontSize = 8;
            const pad = 4;
            const maxW = Math.min(a.w * pw, 240);
            const lines = wrapTextForPdf(
              a.text,
              font,
              fontSize,
              maxW - pad * 2
            );
            const lineH = 10;
            const boxH = pad * 2 + lines.length * lineH;
            const bx = x;
            let by = y + h + 4;
            if (by + boxH > ph - 6) by = y - boxH - 4;
            page.drawRectangle({
              x: bx,
              y: by,
              width: maxW,
              height: boxH,
              color: rgb(1, 1, 1),
              borderColor: rgb(r, g, b),
              borderWidth: 0.8,
            });
            let cy = by + boxH - pad - fontSize;
            for (const line of lines) {
              page.drawText(line, {
                x: bx + pad,
                y: cy,
                size: fontSize,
                font,
                color: rgb(0.15, 0.15, 0.2),
              });
              cy -= lineH;
            }
          }
        }

        if (a.type === "page") {
          const bannerH = Math.min(
            120,
            40 + (a.text || "").split("\n").length * 12
          );
          const bannerY = ph - bannerH - 8;
          page.drawRectangle({
            x: 8,
            y: bannerY,
            width: pw - 16,
            height: bannerH,
            color: rgb(1, 1, 1),
            borderColor: rgb(r, g, b),
            borderWidth: 1.5,
          });
          page.drawRectangle({
            x: 8,
            y: bannerY,
            width: 5,
            height: bannerH,
            color: rgb(r, g, b),
          });
          drawNumberBadge(
            page,
            pw - 20,
            bannerY + bannerH - 14,
            nums[a.id],
            rgb(r, g, b)
          );
          page.drawText(`Page ${a.pageNum} - Mentor Feedback`, {
            x: 20,
            y: bannerY + bannerH - 16,
            size: 10,
            font: fontBold,
            color: rgb(r, g, b),
          });
          const bodyLines = wrapTextForPdf(a.text || "", font, 9, pw - 40);
          let cy = bannerY + bannerH - 32;
          for (const line of bodyLines.slice(0, 6)) {
            page.drawText(line, {
              x: 20,
              y: cy,
              size: 9,
              font,
              color: rgb(0.15, 0.15, 0.2),
            });
            cy -= 11;
          }
        }

        if (a.type === "margin") {
          const boxW = 160;
          const pad = 6;
          const fontSize = 8;
          const lineH = 10;
          const lines = wrapTextForPdf(
            a.text || "",
            font,
            fontSize,
            boxW - pad * 2
          );
          const boxH = pad * 2 + 14 + lines.length * lineH;
          const bx = pw - boxW - 6;
          let by = ph - a.y * ph - boxH / 2;
          by = Math.max(6, Math.min(ph - boxH - 6, by));
          page.drawRectangle({
            x: bx,
            y: by,
            width: boxW,
            height: boxH,
            color: rgb(1, 1, 1),
            borderColor: rgb(r, g, b),
            borderWidth: 0.9,
          });
          page.drawRectangle({
            x: bx,
            y: by + boxH - 14,
            width: boxW,
            height: 14,
            color: rgb(r, g, b),
          });
          drawNumberBadge(
            page,
            bx + 10,
            by + boxH - 7,
            nums[a.id],
            rgb(1, 1, 1),
            12
          );
          page.drawText("MARGIN NOTE", {
            x: bx + pad + 14,
            y: by + boxH - 11,
            size: 7.5,
            font: fontBold,
            color: rgb(1, 1, 1),
          });
          let cy = by + boxH - 14 - pad - fontSize;
          for (const line of lines) {
            page.drawText(line, {
              x: bx + pad,
              y: cy,
              size: fontSize,
              font,
              color: rgb(0.15, 0.15, 0.2),
            });
            cy -= lineH;
          }
        }

        if (a.type === "comment") {
          const pinSize = 14;
          const x = a.x * pw;
          const y = ph - a.y * ph - pinSize / 2;
          page.drawCircle({
            x,
            y,
            size: pinSize / 2,
            color: rgb(r, g, b),
            borderColor: rgb(1, 1, 1),
            borderWidth: 1,
          });
          page.drawText("i", {
            x: x - 2,
            y: y - 3,
            size: 9,
            font: fontBold,
            color: rgb(1, 1, 1),
          });
          drawNumberBadge(
            page,
            x + pinSize,
            y + pinSize / 2,
            nums[a.id],
            rgb(r, g, b),
            12
          );
        }
      }

      for (const [pageNumStr, list] of Object.entries(sideByPage)) {
        const pageNum = parseInt(pageNumStr, 10);
        const page = pages[pageNum - 1];
        if (!page) continue;
        const { width: pw, height: ph } = page.getSize();
        const boxW = Math.min(200, pw * 0.28);
        const pad = 6;
        const fontSize = 8;
        const lineH = 10;
        const rightMargin = 6;
        const boxX = pw - boxW - rightMargin;
        let lastBoxBottom = ph + 20;

        for (const a of list) {
          const { r, g, b } = hexToRgb(a.color);
          const lines = wrapTextForPdf(
            a.text || "",
            font,
            fontSize,
            boxW - pad * 2 - 6
          );
          const boxH = pad * 2 + 14 + lines.length * lineH;
          const anchorX =
            a.type === "highlight" ? (a.x + a.w) * pw : a.x * pw;
          const anchorY =
            a.type === "highlight"
              ? ph - (a.y + a.h / 2) * ph
              : ph - a.y * ph;
          let boxTop = anchorY + boxH / 2;
          if (boxTop > lastBoxBottom - 6) boxTop = lastBoxBottom - 6;
          if (boxTop - boxH < 10) boxTop = boxH + 10;
          const boxY = boxTop - boxH;

          page.drawRectangle({
            x: boxX,
            y: boxY,
            width: boxW,
            height: boxH,
            color: rgb(1, 1, 1),
            opacity: 0.55,
            borderColor: rgb(r, g, b),
            borderWidth: 0.8,
          });
          page.drawRectangle({
            x: boxX,
            y: boxY,
            width: 3,
            height: boxH,
            color: rgb(r, g, b),
          });
          drawNumberBadge(
            page,
            boxX + 8,
            boxY + boxH - 8,
            nums[a.id],
            rgb(r, g, b),
            11
          );
          page.drawText(a.type === "highlight" ? "HIGHLIGHT" : "COMMENT", {
            x: boxX + 16,
            y: boxY + boxH - 10,
            size: 6.5,
            font: fontBold,
            color: rgb(r, g, b),
          });
          let cy = boxY + boxH - 14 - pad;
          for (const line of lines) {
            page.drawText(line, {
              x: boxX + pad,
              y: cy,
              size: fontSize,
              font,
              color: rgb(0.1, 0.1, 0.15),
            });
            cy -= lineH;
          }
          page.drawLine({
            start: { x: anchorX, y: anchorY },
            end: { x: boxX, y: boxY + boxH / 2 },
            color: rgb(r, g, b),
            thickness: 0.7,
            opacity: 0.6,
            dashArray: [3, 2],
          });
          lastBoxBottom = boxY;
        }
      }

      const newPdfBytes = await pdfDoc.save();
      const newBlob = new Blob([newPdfBytes], { type: "application/pdf" });
      const downloadUrl = URL.createObjectURL(newBlob);
      const downloadLink = document.createElement("a");
      const safeTitle = (
        viewSubmission?.title ||
        viewFile?.fileName ||
        "milestone"
      )
        .replace(/[^a-z0-9]/gi, "_")
        .slice(0, 60);
      downloadLink.href = downloadUrl;
      downloadLink.download = `${safeTitle}_annotated_${fileId}.pdf`;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 1500);

      if (canAnnotate) {
        const formData = new FormData();
        formData.append(
          "annotatedPdf",
          newBlob,
          `milestone-annotated-${fileId}.pdf`
        );
        formData.append("trackingId", fileId);
        formData.append(
          "annotations",
          JSON.stringify([...globals, ...pageSpecific])
        );
        const API_BASE =
          process.env.REACT_APP_API_URL ||
          process.env.REACT_APP_BACKEND_URL ||
          "";
        try {
          const res = await axios.post(
            `${API_BASE}/proposed-titles/${fileId}/save-annotated-pdf`,
            formData,
            { headers: { "Content-Type": "multipart/form-data" } }
          );
          if (res.data?.success && blobFetcherRef.current) {
            const freshUrl = await blobFetcherRef.current(fileId);
            if (freshUrl) {
              setPdfBlobUrl((prev) => {
                if (prev) URL.revokeObjectURL(prev);
                return freshUrl;
              });
            }
          }
        } catch (uploadErr) {
          console.warn(
            "⚠️ Server upload failed (download still succeeded):",
            uploadErr
          );
        }
      }

      showNotification(
        canAnnotate
          ? " PDF generated with all annotations & downloaded!"
          : " Annotated feedback PDF downloaded!"
      );
    } catch (err) {
      console.error("❌ Generate annotated PDF error:", err);
      showNotification(`❌ Generate failed: ${err.message}`, true);
    } finally {
      setIsSavingPdf(false);
    }
  };

  const hideCompletionButtons = normalizedRole === "subject_instructor";
  const chapters = useMemo(() => CHAPTERS, []);

  if (!proposedTitleId) {
    return <p className="text-sm text-rose-600">Missing proposedTitleId.</p>;
  }

  if (!chapterMilestone) {
    return (
      <p className="text-sm text-rose-600">Missing chapterMilestone prop.</p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-2">
          <ListChecks className="w-4 h-4 text-blue-700" />
          <span className="text-sm font-bold text-blue-950 uppercase tracking-wide">
            Chapter Milestone Checklist
          </span>
        </div>

        <span className="text-xs text-blue-500 font-mono">
          Title ID: {proposedTitleId.slice(-6)}
        </span>
      </div>

      {!activeChapter && (
        <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2">
          No chapter has been proceeded yet — checklists are read-only.
        </p>
      )}

      {chapters.map((ch, idx) => {
        const activeIdx = chapters.indexOf(activeChapter);
        const chapterState =
          ch === activeChapter
            ? "active"
            : activeIdx > -1 && idx < activeIdx
              ? "done"
              : "upcoming";
        return (
          <ChapterBlock
            key={`${proposedTitleId}-${ch}`}
            chapter={ch}
            proposedTitleId={proposedTitleId}
            onUpdated={onProgressChange}
            hideCompletionButtons={hideCompletionButtons}
            getByTitleAndChapter={getByTitleAndChapter}
            completeMilestoneItem={completeMilestoneItem}
            uncompleteMilestoneItem={uncompleteMilestoneItem}
            completeChecklistItem={completeChecklistItem}
            uncompleteChecklistItem={uncompleteChecklistItem}
            initialDoc={chapterDocs[ch]}
            parentLoading={chapterDocsLoading}
            onChapterDataChange={onChapterDataChange}
            isActiveChapter={ch === activeChapter}
            chapterState={chapterState}
            onOpenFile={handleOpenFile}
            onHidePopup={onHidePopup}
            onClosePopup={onClosePopup}
          />
        );
      })}

      {trackingLoading &&
        createPortal(
          <div
            className="fixed top-0 right-0 bottom-0 z-[310] flex items-center justify-center bg-blue-950/50 backdrop-blur-sm"
            style={{ left: sidebarOffset }}
          >
            <div className="flex items-center gap-2 px-4 py-3 bg-white rounded-xl shadow-xl border border-blue-200 text-sm text-blue-900">
              <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
              Loading document...
            </div>
          </div>,
          document.body
        )}

      {viewFile &&
        createPortal(
          <div
            className="fixed top-0 right-0 bottom-0 z-[300] bg-white overflow-auto"
            style={{ left: sidebarOffset }}
          >
            <PdfViewer
              viewSubmission={
                viewSubmission || {
                  _id: fileId,
                  title:
                    viewFile.fileName ||
                    `${viewFile.chapter || "Milestone"} file`,
                }
              }
              activeTrackingId={fileId}
              proposedTitleId={fileId}
              pdfBlobUrl={pdfBlobUrl}
              pdfBlobLoading={pdfBlobLoading}
              pdfBlobError={pdfBlobError}
              pdfAnnotations={pdfAnnotations}
              setPdfAnnotations={setPdfAnnotations}
              annotationTool={annotationTool}
              setAnnotationTool={setAnnotationTool}
              annotationColor={annotationColor}
              setAnnotationColor={setAnnotationColor}
              annotationPageNum={annotationPageNum}
              setAnnotationPageNum={setAnnotationPageNum}
              pdfNumPages={pdfNumPages}
              setPdfNumPages={setPdfNumPages}
              pdfScale={pdfScale}
              setPdfScale={setPdfScale}
              pdfPageSize={pdfPageSize}
              setPdfPageSize={setPdfPageSize}
              textMenu={textMenu}
              setTextMenu={setTextMenu}
              externalComment={externalComment}
              setExternalComment={setExternalComment}
              hoveredAnnotationId={hoveredAnnotationId}
              setHoveredAnnotationId={setHoveredAnnotationId}
              canAnnotate={canAnnotate}
              effectiveReadOnly={effectiveReadOnly}
              splitContainerRef={splitContainerRef}
              anchorRefs={anchorRefs}
              cardRefs={cardRefs}
              isSavingPdf={isSavingPdf}
              totalAnnotationCount={totalAnnotationCount}
              onBack={handleCloseViewer}
              onSavePdf={handleSaveAnnotatedPdf}
              onRetryFetch={handleRetryFetch}
              onAddPageComment={handleAddPageComment}
              onAddGlobalComment={handleAddGlobalComment}
              onClearPage={handleClearPageViaContext}
              onClearGlobalAnnotations={handleClearGlobalAnnotations}
              onEraseFromSidebar={handleEraseFromSidebar}
              onContextAction={handleContextAction}
              refreshComments={refreshComments}
              showNotification={showNotification}
            />
          </div>,
          document.body
        )}

      <PromptModal
        isOpen={promptModal.isOpen}
        title={promptModal.title}
        message={promptModal.message}
        placeholder={promptModal.placeholder}
        defaultValue={promptModal.defaultValue}
        requireDelete={promptModal.requireDelete}
        onConfirm={confirmPrompt}
        onCancel={closePrompt}
      />

      {toast &&
        createPortal(
          <div
            className={`fixed top-5 right-5 z-[500] flex items-center gap-2 px-4 py-3 text-white text-sm font-medium rounded-xl shadow-2xl ${
              toast.isError ? "bg-red-600" : "bg-blue-900"
            }`}
          >
            {toast.isError ? (
              <AlertCircle className="w-4 h-4 text-red-200" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-yellow-300" />
            )}
            <span>{toast.msg}</span>
          </div>,
          document.body
        )}
    </div>
  );
}