
import React, {
  useContext,
  useEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
} from "react";

import {
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  Circle,
  Loader2,
  ListChecks,
  AlertCircle,
} from "lucide-react";

import {
  ChapterMilestoneContext,
} from "../../contexts/ChapterMilestoneContext/ChapterMilestoneContext";

import { AuthContext } from "../../contexts/AuthContext";

const CHAPTERS = [
  "Chapter 1",
  "Chapter 2",
  "Chapter 3",
  "Chapter 4",
  "Chapter 5",
  "Full Manuscript",
];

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
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${s.pill}`}
    >
      <Icon className="w-3 h-3" />
      {status}
    </span>
  );
};

// ============================================================
// CHAPTER BLOCK
// ============================================================

const ChapterBlock = React.memo(({
  chapter,
  proposedTitleId,
  onUpdated,
  hideCompletionButtons,
}) => {
  const {
    getByTitleAndChapter,
    completeMilestoneItem,
    uncompleteMilestoneItem,
    completeChecklistItem,
    uncompleteChecklistItem,
  } = useContext(ChapterMilestoneContext);

  const [doc, setDoc] = useState(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [expandedItems, setExpandedItems] = useState({});

  const mountedRef = useRef(false);
  const requestRef = useRef(0);
  const loadedRef = useRef(false);
  const callbackRef = useRef(onUpdated);

  // Keep latest callback without changing fetch dependencies.
  useEffect(() => {
    callbackRef.current = onUpdated;
  }, [onUpdated]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      requestRef.current += 1;
    };
  }, []);

  // Reset cache when proposed title changes.
  useEffect(() => {
    loadedRef.current = false;
    requestRef.current += 1;
    setDoc(null);
    setOpen(false);
    setExpandedItems({});
  }, [proposedTitleId, chapter]);

  // ==========================================================
  // FETCH CHAPTER
  // ==========================================================

  const loadChapter = useCallback(async (force = false) => {
    if (!proposedTitleId || !chapter) return;

    if (loadedRef.current && !force) return;

    const requestId = ++requestRef.current;

    setLoading(true);

    try {
      const res = await getByTitleAndChapter(
        proposedTitleId,
        chapter
      );

      if (
        !mountedRef.current ||
        requestId !== requestRef.current
      ) {
        return;
      }

      if (res?.success) {
        setDoc(res.data);
        loadedRef.current = true;
      }
    } catch (error) {
      console.error("Load Chapter Error:", error);
    } finally {
      if (
        mountedRef.current &&
        requestId === requestRef.current
      ) {
        setLoading(false);
      }
    }
  }, [
    proposedTitleId,
    chapter,
    getByTitleAndChapter,
  ]);

  // ==========================================================
  // TOGGLE CHAPTER
  // ==========================================================

  const handleOpen = useCallback(() => {
    const nextOpen = !open;

    setOpen(nextOpen);

    if (nextOpen && !loadedRef.current) {
      loadChapter();
    }
  }, [open, loadChapter]);

  // ==========================================================
  // STATS
  // ==========================================================

  const stats = useMemo(() => {
    const milestones = doc?.milestones || [];

    const total = milestones.length;

    const completed = milestones.filter(
      (m) => m.status === "Completed"
    ).length;

    return {
      total,
      completed,
      pct: total
        ? Math.round((completed / total) * 100)
        : 0,
    };
  }, [doc]);

  // ==========================================================
  // UPDATE LOCAL DOCUMENT
  // ==========================================================

  const updateDocument = useCallback((data) => {
    if (!data) return;

    setDoc(data);
    loadedRef.current = true;

    callbackRef.current?.();
  }, []);

  // ==========================================================
  // TOGGLE MILESTONE
  // ==========================================================

  const handleToggleMilestone = useCallback(
    async (itemId, currentStatus) => {
      if (!doc?._id || busyId) return;

      setBusyId(itemId);

      try {
        const fn =
          currentStatus === "Completed"
            ? uncompleteMilestoneItem
            : completeMilestoneItem;

        const res = await fn(doc._id, itemId);

        if (res?.success && mountedRef.current) {
          updateDocument(res.data);
        }
      } catch (error) {
        console.error("Toggle Milestone Error:", error);
      } finally {
        if (mountedRef.current) {
          setBusyId(null);
        }
      }
    },
    [
      doc,
      busyId,
      completeMilestoneItem,
      uncompleteMilestoneItem,
      updateDocument,
    ]
  );

  // ==========================================================
  // TOGGLE CHECKLIST
  // ==========================================================

  const handleToggleChecklist = useCallback(
    async (itemId, checklistId, currentStatus) => {
      if (!doc?._id || busyId) return;

      setBusyId(checklistId);

      try {
        const fn =
          currentStatus === "Completed"
            ? uncompleteChecklistItem
            : completeChecklistItem;

        const res = await fn(
          doc._id,
          itemId,
          checklistId
        );

        if (res?.success && mountedRef.current) {
          updateDocument(res.data);
        }
      } catch (error) {
        console.error("Toggle Checklist Error:", error);
      } finally {
        if (mountedRef.current) {
          setBusyId(null);
        }
      }
    },
    [
      doc,
      busyId,
      completeChecklistItem,
      uncompleteChecklistItem,
      updateDocument,
    ]
  );

  // ==========================================================
  // EXPAND CHECKLIST
  // ==========================================================

  const toggleExpand = useCallback((itemId) => {
    setExpandedItems((prev) => ({
      ...prev,
      [itemId]: !prev[itemId],
    }));
  }, []);

  // ==========================================================
  // PROGRESS COLOR
  // ==========================================================

  const pctColor =
    stats.pct === 100
      ? "bg-emerald-500"
      : stats.pct > 0
        ? "bg-yellow-400"
        : "bg-blue-300";

  // ==========================================================
  // RENDER
  // ==========================================================

  return (
    <div className="border border-blue-200 rounded-lg bg-white overflow-hidden">

      <button
        type="button"
        onClick={handleOpen}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-blue-50 hover:bg-yellow-50 transition text-left"
      >
        <div className="flex items-center gap-2 min-w-0">

          {open
            ? <ChevronDown className="w-3.5 h-3.5 text-blue-700" />
            : <ChevronRight className="w-3.5 h-3.5 text-blue-700" />}

          <span className="text-xs font-bold text-blue-950 truncate">
            {chapter}
          </span>

          {loading && (
            <Loader2 className="w-3 h-3 animate-spin text-blue-500" />
          )}

        </div>

        <div className="flex items-center gap-2 shrink-0">

          <span className="text-[10px] font-medium text-blue-700">
            {stats.completed}/{stats.total}
          </span>

          <div className="w-16 h-1.5 bg-blue-200 rounded-full overflow-hidden">
            <div
              className={`h-full ${pctColor} transition-all`}
              style={{ width: `${stats.pct}%` }}
            />
          </div>

          <span className="text-[10px] font-bold text-blue-900 w-8 text-right">
            {stats.pct}%
          </span>

        </div>
      </button>

      {open && (
        <div className="p-2 space-y-1.5 border-t border-blue-100">

          {loading && !doc ? (
            <div className="flex items-center justify-center gap-2 py-4 text-blue-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="text-xs">
                Loading chapter milestones...
              </span>
            </div>
          ) : doc?.milestones?.length > 0 ? (

            doc.milestones
              .slice()
              .sort(
                (a, b) =>
                  (a.order ?? 0) - (b.order ?? 0)
              )
              .map((m) => {

                const isOpen = !!expandedItems[m._id];

                const checklist = m.checklist || [];

                const hasChecklist = checklist.length > 0;

                const isBusy = busyId === m._id;

                return (
                  <div
                    key={m._id}
                    className="bg-blue-50/50 rounded-lg border border-blue-100"
                  >

                    <div className="flex items-start gap-2 px-2 py-1.5">

                      {/* MILESTONE COMPLETION BUTTON */}
                      {!hideCompletionButtons && (
                        <button
                          type="button"
                          disabled={!!busyId}
                          onClick={() =>
                            handleToggleMilestone(
                              m._id,
                              m.status
                            )
                          }
                          className={`mt-0.5 p-0.5 rounded transition disabled:opacity-50 ${
                            m.status === "Completed"
                              ? "text-emerald-600 hover:text-emerald-800"
                              : "text-blue-400 hover:text-blue-700"
                          }`}
                        >

                          {isBusy
                            ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            : m.status === "Completed"
                              ? <CheckCircle2 className="w-3.5 h-3.5" />
                              : <Circle className="w-3.5 h-3.5" />}

                        </button>
                      )}

                      <div className="flex-1 min-w-0">

                        <div
                          className={`text-[11px] font-medium ${
                            m.status === "Completed"
                              ? "text-emerald-800 line-through"
                              : "text-blue-950"
                          }`}
                        >
                          {m.label}

                          {m.isRequired && (
                            <span className="text-rose-500 ml-0.5">
                              *
                            </span>
                          )}
                        </div>

                        {m.description && (
                          <div className="text-[10px] text-slate-500 line-clamp-1">
                            {m.description}
                          </div>
                        )}

                      </div>

                      {hasChecklist && (
                        <button
                          type="button"
                          onClick={() => toggleExpand(m._id)}
                          className="text-[10px] font-medium text-blue-700 hover:text-blue-900 flex items-center gap-0.5"
                        >
                          <ListChecks className="w-3 h-3" />

                          {checklist.filter(
                            (c) => c.status === "Completed"
                          ).length}/{checklist.length}

                          {isOpen
                            ? <ChevronDown className="w-3 h-3" />
                            : <ChevronRight className="w-3 h-3" />}

                        </button>
                      )}

                    </div>

                    {isOpen && hasChecklist && (
                      <div className="border-t border-blue-100 px-2 py-1.5 space-y-1 bg-white/60">

                        {checklist
                          .slice()
                          .sort(
                            (a, b) =>
                              (a.order ?? 0) - (b.order ?? 0)
                          )
                          .map((c) => {

                            const cBusy = busyId === c._id;

                            return (
                              <div
                                key={c._id}
                                className="flex items-start gap-1.5 pl-5"
                              >

                                {/* CHECKLIST COMPLETION BUTTON */}
                                {!hideCompletionButtons && (
                                  <button
                                    type="button"
                                    disabled={!!busyId}
                                    onClick={() =>
                                      handleToggleChecklist(
                                        m._id,
                                        c._id,
                                        c.status
                                      )
                                    }
                                    className={`mt-0.5 disabled:opacity-50 ${
                                      c.status === "Completed"
                                        ? "text-emerald-600 hover:text-emerald-800"
                                        : "text-blue-400 hover:text-blue-700"
                                    }`}
                                  >

                                    {cBusy
                                      ? <Loader2 className="w-3 h-3 animate-spin" />
                                      : c.status === "Completed"
                                        ? <CheckCircle2 className="w-3 h-3" />
                                        : <Circle className="w-3 h-3" />}

                                  </button>
                                )}

                                <div className="flex-1 min-w-0">

                                  <div
                                    className={`text-[10px] ${
                                      c.status === "Completed"
                                        ? "text-emerald-700 line-through"
                                        : "text-slate-700"
                                    }`}
                                  >
                                    {c.label}
                                  </div>

                                  {c.description && (
                                    <div className="text-[9px] text-slate-400 line-clamp-1">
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
            <p className="text-[10px] text-slate-500 text-center py-2">
              No milestones for this chapter.
            </p>
          )}

        </div>
      )}

    </div>
  );
});

// ============================================================
// MAIN PANEL
// ============================================================

export default function ChapterMilestonePanel({
  proposedTitle,
  onProgressChange,
}) {
  const proposedTitleId = proposedTitle?._id;
  const { role } = useContext(AuthContext);

  // Normalize role to avoid capitalization or whitespace issues.
  const normalizedRole = String(role || "")
    .trim()
    .toLowerCase();

  // Hide completion buttons for Subject Instructor.
  const hideCompletionButtons =
    normalizedRole === "subject_instructor";

  const chapters = useMemo(
    () => CHAPTERS,
    []
  );

  if (!proposedTitleId) {
    return (
      <p className="text-xs text-rose-600">
        Missing proposedTitleId.
      </p>
    );
  }

  return (
    <div className="space-y-1.5">

      <div className="flex items-center justify-between mb-1">

        <div className="flex items-center gap-2">
          <ListChecks className="w-3.5 h-3.5 text-blue-700" />

          <span className="text-[11px] font-bold text-blue-950 uppercase tracking-wide">
            Chapter Milestone Checklist
          </span>
        </div>

        <span className="text-[10px] text-blue-500 font-mono">
          Title ID: {proposedTitleId.slice(-6)}
        </span>

      </div>

      {chapters.map((ch) => (
        <ChapterBlock
          key={`${proposedTitleId}-${ch}`}
          chapter={ch}
          proposedTitleId={proposedTitleId}
          onUpdated={onProgressChange}
          hideCompletionButtons={hideCompletionButtons}
        />
      ))}

    </div>
  );
}
