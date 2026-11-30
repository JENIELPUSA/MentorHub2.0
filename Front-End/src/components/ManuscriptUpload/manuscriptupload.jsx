import { useMemo, useState, useContext, useEffect, useRef } from "react";
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileText,
  RotateCcw,
  MessageSquare,
  Clock,
} from "lucide-react";

import { ProposedTitleContext } from "../../contexts/ProposedTitleContext/ProposedTitleContext";
import { GroupContext } from "../../contexts/GroupNameContext/GroupNameContext";
import { AuthContext } from "../../contexts/AuthContext";
import ProposedTitleSection from "../UserDashboard/components/ProposedTitleSection";
import { ChapterMilestoneContext } from "../../contexts/ChapterMilestoneContext/ChapterMilestoneContext";

// ------------------------------------------------------------------
// HELPERS
// ------------------------------------------------------------------
const formatDate = (iso) => {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

const initials = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

// ------------------------------------------------------------------
// PDF VALIDATION HELPERS
// ------------------------------------------------------------------
const MAX_PDF_SIZE = 50 * 1024 * 1024; // 50MB

const isPdfByExtension = (fileName = "") =>
  "." + (fileName.split(".").pop() || "").toLowerCase() === ".pdf";

const isPdfByMimeType = (mimeType = "") =>
  mimeType === "application/pdf" || mimeType === "";

const isPdfByMagicNumber = (file) =>
  new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          const a = new Uint8Array(evt.target.result);
          resolve(a[0] === 0x25 && a[1] === 0x50 && a[2] === 0x44 && a[3] === 0x46);
        } catch {
          resolve(false);
        }
      };
      reader.onerror = () => resolve(false);
      reader.readAsArrayBuffer(file.slice(0, 4));
    } catch {
      resolve(false);
    }
  });

// ------------------------------------------------------------------
// SMALL UI PIECES
// ------------------------------------------------------------------
const selectClass =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 " +
  "focus:border-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-700/20 " +
  "disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400";

function StepHeader({ number, title, hint, aside }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-900 text-xs font-semibold text-white">
          {number}
        </span>
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {hint && <p className="mt-0.5 text-sm text-slate-500">{hint}</p>}
        </div>
      </div>
      {aside}
    </div>
  );
}

function SideCard({ title, count, children }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {count !== undefined && (
          <span className="text-xs text-slate-500">{count}</span>
        )}
      </header>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

// ------------------------------------------------------------------
// COMPONENT
// ------------------------------------------------------------------
export default function ManuscriptUpload() {
  const {
    proposedTitles = [],
    totalProposedTitles,
    isLoading,
    CreateProposedTitle,
    UpdateProposedTitle,
    DeleteProposedTitle,
    FetchProposedTitles,
    GetFileFromCloudinary,
  } = useContext(ProposedTitleContext);

  const { chapterMilestones } = useContext(ChapterMilestoneContext);
  const { getGroupDetails, groupDetails } = useContext(GroupContext);
  const { referredBy } = useContext(AuthContext);

  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState(null);
  const [selectedMilestoneId, setSelectedMilestoneId] = useState("");
  const [selectedSubMilestoneId, setSelectedSubMilestoneId] = useState("");
  const [isRevisionMode, setIsRevisionMode] = useState(false);
  const uploadRef = useRef(null);
  const detectedRevisionRef = useRef(false);

  const groupId =
    groupDetails?.group?._id || groupDetails?.groupId || groupDetails?._id || "";
  const isGroupLoading = !groupId;

  // ---------------- CHAPTERS & SUB-MILESTONES ----------------
  const availableMilestones = useMemo(() => {
    const rawList = Array.isArray(chapterMilestones)
      ? chapterMilestones
      : Array.isArray(chapterMilestones?.data)
        ? chapterMilestones.data
        : Array.isArray(chapterMilestones?.chapterMilestones)
          ? chapterMilestones.chapterMilestones
          : [];

    const matched = groupId
      ? rawList.filter((cm) => {
          const cmGroupId =
            typeof cm?.groupId === "object" ? cm?.groupId?._id : cm?.groupId;
          return String(cmGroupId || "") === String(groupId);
        })
      : rawList;

    return [...(matched.length > 0 ? matched : rawList)].sort((a, b) =>
      (a.chapter || "").localeCompare(b.chapter || "", undefined, {
        numeric: true,
        sensitivity: "base",
      })
    );
  }, [chapterMilestones, groupId]);

  const selectedChapterMilestone = useMemo(
    () =>
      availableMilestones.find(
        (cm) => String(cm?._id || cm?.id || "") === String(selectedMilestoneId)
      ) || null,
    [availableMilestones, selectedMilestoneId]
  );

  const chapterSubMilestones = useMemo(() => {
    if (!selectedChapterMilestone || !Array.isArray(selectedChapterMilestone.milestones)) {
      return [];
    }
    return [...selectedChapterMilestone.milestones].sort(
      (a, b) => (a?.order ?? 0) - (b?.order ?? 0)
    );
  }, [selectedChapterMilestone]);

  const selectedSubMilestone = useMemo(
    () =>
      chapterSubMilestones.find(
        (m) => String(m?._id || m?.id || "") === String(selectedSubMilestoneId)
      ) || null,
    [chapterSubMilestones, selectedSubMilestoneId]
  );

  const selectedMilestoneIds = useMemo(
    () => chapterSubMilestones.map((m) => m?._id || m?.id).filter(Boolean),
    [chapterSubMilestones]
  );

  // ---------------- APPROVED TITLE ----------------
  const approvedTitle = useMemo(
    () =>
      proposedTitles.find(
        (t) =>
          (t.status || "").toLowerCase() === "approved" &&
          t.adviser === true &&
          t.coAdviser === true
      ) || null,
    [proposedTitles]
  );
  const isFullyApproved = Boolean(approvedTitle);

  const hasTracking = useMemo(() => {
    if (isLoading) return null;
    return proposedTitles.some(
      (t) => Array.isArray(t.titleUrlTracking) && t.titleUrlTracking.length > 0
    );
  }, [proposedTitles, isLoading]);

  // Revision flow na kapag may "Upload revision" button na sa listahan
  // (revision requested, o approved ng adviser at co-adviser).
  const isTitleRevisionMode = useMemo(() => {
    const statusOf = (t) => (t.status || "pending").toLowerCase();
    return (
      proposedTitles.some(
        (t) =>
          Array.isArray(t.titleUrlTracking) &&
          t.titleUrlTracking.length > 0 &&
          statusOf(t) === "approved"
      ) ||
      proposedTitles.some((t) => t.adviser === true && t.coAdviser === true) ||
      proposedTitles.some((t) => statusOf(t) === "revision")
    );
  }, [proposedTitles]);

  const showRevisionUI = isRevisionMode || isTitleRevisionMode;

  // Kapag naka-disabled ang Chapter select (walang available na chapters),
  // i-disable din ang Submit button. Hindi ito apektado sa revision mode
  // kasi nakatago ang milestone select doon.
  //
  // Kung gusto mong REQUIRED din ang pagpili ng chapter bago mag-submit,
  // palitan ng:
  //   !showRevisionUI && (availableMilestones.length === 0 || !selectedMilestoneId)
  const isMilestoneDisabled =
    !showRevisionUI &&
    (availableMilestones.length === 0 ||
      !selectedMilestoneId ||
      (chapterSubMilestones.length > 0 && !selectedSubMilestoneId));

  // ---------------- EFFECTS ----------------
  useEffect(() => {
    FetchProposedTitles?.(1, 10);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (referredBy) getGroupDetails?.(referredBy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [referredBy]);

  useEffect(() => {
    if (
      selectedMilestoneId &&
      !availableMilestones.some(
        (cm) => String(cm?._id || cm?.id || "") === String(selectedMilestoneId)
      )
    ) {
      setSelectedMilestoneId("");
      setSelectedSubMilestoneId("");
    }
  }, [availableMilestones, selectedMilestoneId]);

  useEffect(() => {
    if (showRevisionUI) {
      setSelectedMilestoneId("");
      setSelectedSubMilestoneId("");
    }
  }, [showRevisionUI]);

  // Auto-detect: kapag nagpakita ang "Upload Revision" form/heading/tab sa loob
  // ng upload section (kahit hindi galing sa click), i-hide ang milestone.
  useEffect(() => {
    const el = uploadRef.current;
    if (!el) return undefined;
    const check = () => {
      const found = [
        ...el.querySelectorAll(
          'h1,h2,h3,h4,h5,h6,legend,button,[role="tab"][aria-selected="true"],[aria-current="true"],[data-state="active"]'
        ),
      ].some((n) => /upload\s+revision/i.test(n.textContent || ""));
      if (found) {
        detectedRevisionRef.current = true;
        setIsRevisionMode(true);
      } else if (detectedRevisionRef.current) {
        detectedRevisionRef.current = false;
        setIsRevisionMode(false);
      }
    };
    check();
    const mo = new MutationObserver(check);
    mo.observe(el, { childList: true, subtree: true, characterData: true, attributes: true });
    return () => mo.disconnect();
  }, []);

  // Fallback: i-disable ang "Submit Title" button kahit hindi pa nababasa ng
  // ProposedTitleSection ang `isMilestoneDisabled` prop. Sinasaklaw nito pati
  // ang button na nasa modal/portal (labas ng uploadRef) at type="button".
  // Kapag na-update na ang child component, pwede nang tanggalin ito.
  useEffect(() => {
    const apply = () => {
      document.querySelectorAll("button").forEach((btn) => {
        if (!/submit\s+title/i.test(btn.textContent || "")) return;
        if (isMilestoneDisabled) {
          if (!btn.disabled) btn.disabled = true;
          btn.dataset.milestoneLocked = "1";
          btn.style.opacity = "0.5";
          btn.style.cursor = "not-allowed";
        } else if (btn.dataset.milestoneLocked) {
          btn.disabled = false;
          delete btn.dataset.milestoneLocked;
          btn.style.opacity = "";
          btn.style.cursor = "";
        }
      });
    };
    apply();
    const mo = new MutationObserver(apply);
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["disabled"],
    });
    return () => mo.disconnect();
  }, [isMilestoneDisabled]);

  // ---------------- STATS ----------------
  const stats = useMemo(() => {
    const count = (s) =>
      proposedTitles.filter((p) => p.status?.toLowerCase() === s).length;
    return {
      total: proposedTitles.length,
      pending: count("pending"),
      approved: count("approved"),
      comments: proposedTitles.reduce((sum, p) => sum + (p.commentCount || 0), 0),
    };
  }, [proposedTitles]);

  const recentComments = useMemo(
    () =>
      proposedTitles
        .flatMap((p) =>
          (p.comments || []).map((c) => ({ ...c, titleRef: p.title, proposalId: p._id }))
        )
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 5),
    [proposedTitles]
  );

  const recentAudit = useMemo(
    () =>
      proposedTitles
        .flatMap((p) => (p.titleUrlTracking || []).map((t) => ({ ...t, titleRef: p.title })))
        .sort((a, b) => new Date(b.date) - new Date(a.date))
        .slice(0, 5),
    [proposedTitles]
  );

  // ---------------- TOAST ----------------
  const triggerToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2800);
  };

  // ---------------- FILE HELPERS ----------------
  const getFileNameFromUrl = (url) => {
    if (!url) return "document.pdf";
    try {
      const parts = url.split("/");
      return parts[parts.length - 1].split("?")[0] || "document.pdf";
    } catch {
      return "document.pdf";
    }
  };

  const handleStartRevision = () => setIsRevisionMode(true);
  const handleCancelRevision = () => setIsRevisionMode(false);

  // ---------------- CREATE / REVISION ----------------
  const handleCreateProposedTitle = async (payload = {}) => {
    if (!groupId) {
      triggerToast("Group not loaded yet. Please wait.", "error");
      return { success: false, error: "No groupId" };
    }

    // Guard: hindi makakalusot kahit ma-bypass ang disabled button sa UI.
    if (isMilestoneDisabled) {
      triggerToast("No chapters available to submit to.", "error");
      return { success: false, error: "Milestone disabled" };
    }

    const isRevision =
      showRevisionUI ||
      payload.action === "revision" ||
      payload.action === "capstone-revision";

    // FIX: gamitin ang chapter/part na galing sa payload (revision modal).
    // Fallback lang sa page selection kapag hindi revision.
    const resolvedChapterMilestoneId =
      payload.chapterMilestoneId || (!isRevision ? selectedMilestoneId : "") || "";

    const resolvedSubMilestoneId =
      payload.subMilestoneId || (!isRevision ? selectedSubMilestoneId : "") || "";

    const resolvedMilestoneId =
      payload.milestoneId || resolvedSubMilestoneId || resolvedChapterMilestoneId || "";

    const resolvedMilestoneIds =
      Array.isArray(payload.milestoneIds) && payload.milestoneIds.length > 0
        ? payload.milestoneIds
        : resolvedSubMilestoneId
          ? [resolvedSubMilestoneId]
          : isRevision
            ? []
            : selectedMilestoneIds;

    const resolvedChapterName =
      payload.chapter ||
      payload.chapterName ||
      (!isRevision ? selectedChapterMilestone?.chapter : "") ||
      "";

    const resolvedMilestoneLabel =
      payload.milestoneLabel ||
      (!isRevision ? selectedSubMilestone?.label : "") ||
      "";

    const file = payload.file;
    if (!file) {
      triggerToast("Please select a PDF file.", "error");
      return { success: false, error: "No file" };
    }
    if (!isPdfByExtension(file.name)) {
      triggerToast("PDF files only. Please select a .pdf file.", "error");
      return { success: false, error: "Not a PDF" };
    }
    if (!isPdfByMimeType(file.type)) {
      triggerToast("Invalid file type. PDF only.", "error");
      return { success: false, error: "Invalid MIME" };
    }
    if (!(await isPdfByMagicNumber(file))) {
      triggerToast("This file is not a valid PDF.", "error");
      return { success: false, error: "Invalid PDF magic" };
    }
    if (file.size > MAX_PDF_SIZE) {
      triggerToast("File too large. Maximum is 50MB.", "error");
      return { success: false, error: "File too large" };
    }

    try {
      setUploading(true);

      const formData = new FormData();
      formData.append("title", payload.title?.trim() || "");
      formData.append("description", payload.description?.trim() || "");
      formData.append("remarks", payload.remarks?.trim() || "");
      formData.append("groupId", groupId);
      formData.append("file", file);
      formData.append("action", isRevision ? "revision" : payload.action || "create");

      if (resolvedChapterMilestoneId)
        formData.append("chapterMilestoneId", resolvedChapterMilestoneId);
      if (resolvedSubMilestoneId)
        formData.append("subMilestoneId", resolvedSubMilestoneId);
      if (resolvedMilestoneId) formData.append("milestoneId", resolvedMilestoneId);
      if (resolvedMilestoneIds.length > 0)
        formData.append("milestoneIds", JSON.stringify(resolvedMilestoneIds));

      if (resolvedChapterName) {
        formData.append("chapter", resolvedChapterName); // tumutugma sa track.chapter
        formData.append("chapterName", resolvedChapterName); // kung ito ang binabasa ng backend
      }
      if (resolvedMilestoneLabel)
        formData.append("milestoneLabel", resolvedMilestoneLabel);

      if (payload.titleId) formData.append("titleId", payload.titleId);
      if (payload.track) formData.append("track", payload.track);
      if (payload.scopeStatus) formData.append("scopeStatus", payload.scopeStatus);
      if (payload.reviewDeadline) formData.append("reviewDeadline", payload.reviewDeadline);

      if (Array.isArray(payload.objectives) && payload.objectives.length > 0)
        formData.append("objectives", JSON.stringify(payload.objectives));
      if (Array.isArray(payload.sdgGoals) && payload.sdgGoals.length > 0)
        formData.append("sdgGoals", JSON.stringify(payload.sdgGoals));
      if (Array.isArray(payload.assignedReviewers) && payload.assignedReviewers.length > 0)
        formData.append("assignedReviewers", JSON.stringify(payload.assignedReviewers));
      if (payload.rubric && typeof payload.rubric === "object")
        formData.append("rubric", JSON.stringify(payload.rubric));

      const result = await CreateProposedTitle(formData);

      if (result?.success) {
        triggerToast(
          isRevision ? "Revision uploaded successfully." : "Document uploaded successfully."
        );
        await FetchProposedTitles(1, 10);
        if (isRevision) setIsRevisionMode(false);
        return { success: true };
      }

      triggerToast(result?.error || "Upload failed. Please try again.", "error");
      return { success: false, error: result?.error, message: result?.error };
    } catch (err) {
      console.error("Upload error:", err);
      triggerToast("Something went wrong during upload.", "error");
      return { success: false, error: err.message, message: err.message };
    } finally {
      setUploading(false);
    }
  };

  const updateTitleStatus = async (titleId, newStatus) => {
    try {
      const result = await UpdateProposedTitle(titleId, { status: newStatus });
      if (result?.success) {
        triggerToast(`Status updated to ${newStatus}.`);
        await FetchProposedTitles(1, 10);
        return { success: true };
      }
      triggerToast(result?.error || "Failed to update status.", "error");
      return { success: false };
    } catch (err) {
      console.error("Status error:", err);
      triggerToast("Something went wrong.", "error");
      return { success: false };
    }
  };

  const handleDelete = async (titleId) => {
    if (!window.confirm("Delete this proposed title?")) return;
    try {
      const result = await DeleteProposedTitle(titleId);
      if (result?.success) {
        triggerToast("Title deleted.");
        await FetchProposedTitles(1, 10);
      } else {
        triggerToast(result?.error || "Failed to delete.", "error");
      }
    } catch (err) {
      console.error("Delete error:", err);
      triggerToast("Something went wrong.", "error");
    }
  };

  const handleViewFile = (titleId) => {
    const title = proposedTitles.find((t) => t._id === titleId);
    if (!title?.fileUrl) {
      triggerToast("File not found.", "error");
      return;
    }
    window.open(title.fileUrl, "_blank");
  };

  const toDownloadUrl = (url) => {
    let u = url;
    if (u.includes("/image/upload/")) u = u.replace("/image/upload/", "/raw/upload/");
    if (u.includes("/upload/")) u = u.replace("/upload/", "/upload/fl_attachment/");
    return u;
  };

  const triggerDownload = (url, filename) => {
    const link = document.createElement("a");
    link.href = toDownloadUrl(url);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerToast(`Downloading ${filename}`);
  };

  const handleDownloadFile = async (idOrUrl, fileNameOverride) => {
    try {
      if (typeof idOrUrl === "string" && idOrUrl.startsWith("http")) {
        triggerDownload(idOrUrl, fileNameOverride || getFileNameFromUrl(idOrUrl));
        return;
      }
      const title = proposedTitles.find((t) => t._id === idOrUrl);
      if (!title) {
        triggerToast("Title not found.", "error");
        return;
      }
      if (title.fileUrl) {
        triggerDownload(title.fileUrl, fileNameOverride || getFileNameFromUrl(title.fileUrl));
        return;
      }
      const result = await GetFileFromCloudinary(idOrUrl);
      if (!result.success) triggerToast(result.error || "Failed to download.", "error");
      else triggerToast("File downloaded.");
    } catch (err) {
      console.error("Download error:", err);
      triggerToast("Failed to download file.", "error");
    }
  };

  const getUserNameById = (userId) => {
    if (!userId) return "Unknown";
    const user = groupDetails?.referredUsers?.find(
      (u) => u.id === userId || u._id === userId
    );
    if (user) return `${user.first_name || ""} ${user.last_name || ""}`.trim();
    return `User (${userId.substring(0, 8)})`;
  };

  const onSelectChapter = (id) => {
    setSelectedMilestoneId(id);
    setSelectedSubMilestoneId("");
  };

  // ============================================================
  // RENDER
  // ============================================================
  return (
    <div className="min-h-screen bg-slate-100 text-sm text-slate-800 antialiased">
      {/* TOAST */}
      {toast && (
        <div
          role="status"
          className={`fixed right-5 top-5 z-50 flex items-center gap-2 rounded-md px-4 py-3 text-sm font-medium text-white shadow-lg ${
            toast.type === "error" ? "bg-rose-700" : "bg-slate-900"
          }`}
        >
          {toast.type === "error" ? (
            <AlertCircle className="h-4 w-4" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* PAGE HEADER */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              {showRevisionUI ? "Upload a revision" : "Upload a document"}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {showRevisionUI
                ? "Attach your revised PDF. Your adviser will be notified for review."
                : "Choose the chapter you are submitting, then attach your PDF for adviser review."}
            </p>
          </div>
          <span
            className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
              showRevisionUI
                ? "border-amber-300 bg-amber-50 text-amber-800"
                : "border-slate-300 bg-slate-50 text-slate-700"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                showRevisionUI ? "bg-amber-500" : "bg-indigo-700"
              }`}
            />
            {showRevisionUI ? "Revision mode" : "New submission"}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 pb-16 pt-6">
        {isGroupLoading && (
          <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
            <span>Loading your group details. You can upload once this finishes.</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* ============ MAIN PANEL ============ */}
          <div className="lg:col-span-8">
            <section className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {/* STEP 1 — CHAPTER (hidden in revision; revision modal has its own chapter select) */}
              {!showRevisionUI ? (
                <div className="space-y-5 p-6">
                  <StepHeader
                    number="1"
                    title="Select chapter and part"
                    hint="This tells your adviser which part of the manuscript you are submitting."
                    aside={
                      selectedChapterMilestone && (
                        <span className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-900">
                          {selectedChapterMilestone.chapter}
                        </span>
                      )
                    }
                  />

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="chapter-milestone-select"
                        className="mb-1.5 block text-sm font-medium text-slate-700"
                      >
                        Chapter
                      </label>
                      <select
                        id="chapter-milestone-select"
                        value={selectedMilestoneId}
                        onChange={(e) => onSelectChapter(e.target.value)}
                        disabled={availableMilestones.length === 0}
                        className={selectClass}
                      >
                        <option value="">
                          {availableMilestones.length === 0
                            ? "No chapters available"
                            : "Choose a chapter"}
                        </option>
                        {availableMilestones.map((item, idx) => {
                          const itemId = item?._id || item?.id || "";
                          const subCount = Array.isArray(item?.milestones)
                            ? item.milestones.length
                            : 0;
                          return (
                            <option key={itemId || idx} value={itemId}>
                              {item?.chapter || "Untitled chapter"} ({subCount} parts)
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="sub-milestone-select"
                        className="mb-1.5 block text-sm font-medium text-slate-700"
                      >
                        Part
                      </label>
                      <select
                        id="sub-milestone-select"
                        value={selectedSubMilestoneId}
                        onChange={(e) => setSelectedSubMilestoneId(e.target.value)}
                        disabled={!selectedChapterMilestone || chapterSubMilestones.length === 0}
                        className={selectClass}
                      >
                        <option value="" disabled>
                          {!selectedChapterMilestone
                            ? "Select a chapter first"
                            : chapterSubMilestones.length === 0
                              ? "No parts in this chapter"
                              : "Choose a part"}
                        </option>
                        {chapterSubMilestones.map((sub, idx) => {
                          const subId = sub?._id || sub?.id || "";
                          return (
                            <option key={subId || idx} value={subId}>
                              {sub?.label || `Part ${idx + 1}`}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>

                  {selectedSubMilestone && (
                    <div className="flex gap-3 rounded-md border border-slate-200 bg-slate-50 p-4">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-indigo-800" />
                      <div className="min-w-0 space-y-1">
                        <p className="font-medium text-slate-900">
                          {selectedSubMilestone.label}
                        </p>
                        {selectedSubMilestone.description && (
                          <p className="text-slate-600">{selectedSubMilestone.description}</p>
                        )}
                        {selectedSubMilestone.notes && (
                          <p className="text-slate-500">
                            <span className="font-medium text-slate-700">Notes: </span>
                            {selectedSubMilestone.notes}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : null}

              {/* STEP 2 — UPLOAD */}
              <div
                ref={uploadRef}
                className="space-y-5 p-6"
                onClickCapture={(e) => {
                  const btn = e.target.closest?.(
                    'button,[role="button"],[role="tab"],a,label,li'
                  );
                  if (
                    btn &&
                    !isRevisionMode &&
                    /upload\s+revision/i.test(btn.textContent || "")
                  ) {
                    setIsRevisionMode(true);
                  }
                }}
              >
                <StepHeader
                  number={showRevisionUI ? "1" : "2"}
                  title={showRevisionUI ? "Attach revised PDF" : "Attach your PDF"}
                  hint={
                    showRevisionUI
                      ? "PDF only, up to 50MB. Choose the chapter you are revising in the upload form."
                      : "PDF only, up to 50MB."
                  }
                  aside={
                    isRevisionMode && (
                      <button
                        type="button"
                        onClick={handleCancelRevision}
                        className="shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-700/30"
                      >
                        Cancel revision
                      </button>
                    )
                  }
                />

                <ProposedTitleSection
                  proposedTitles={proposedTitles}
                  totalProposedTitles={totalProposedTitles}
                  isLoading={isLoading}
                  approvedTitle={approvedTitle}
                  isFullyApproved={isFullyApproved}
                  uploading={uploading}
                  hasTracking={hasTracking}
                  onCreateSubmit={handleCreateProposedTitle}
                  onRevisionSubmit={handleCreateProposedTitle}
                  updateTitleStatus={updateTitleStatus}
                  handleDelete={handleDelete}
                  handleViewFile={handleViewFile}
                  handleDownloadFile={handleDownloadFile}
                  getUserNameById={getUserNameById}
                  formatDate={formatDate}
                  isGroupLoading={isGroupLoading}
                  isMilestoneDisabled={isMilestoneDisabled}
                  chapterMilestones={availableMilestones}
                  selectedMilestoneId={selectedMilestoneId}
                  onSelectMilestone={onSelectChapter}
                  selectedSubMilestoneId={selectedSubMilestoneId}
                  onSelectSubMilestone={setSelectedSubMilestoneId}
                  selectedChapterMilestone={selectedChapterMilestone}
                  selectedSubMilestone={selectedSubMilestone}
                  selectedMilestoneIds={selectedMilestoneIds}
                  isRevisionMode={showRevisionUI}
                  onStartRevision={handleStartRevision}
                  onCancelRevision={handleCancelRevision}
                />
              </div>
            </section>
          </div>

          {/* ============ SIDEBAR ============ */}
          <aside className="space-y-6 lg:col-span-4">
            <SideCard title="Submission summary">
              <dl className="divide-y divide-slate-100">
                {[
                  ["Total submissions", stats.total],
                  ["Pending review", stats.pending],
                  ["Approved", stats.approved],
                  ["Comments", stats.comments],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between py-2 first:pt-0 last:pb-0">
                    <dt className="text-slate-600">{label}</dt>
                    <dd className="font-semibold tabular-nums text-slate-900">{value}</dd>
                  </div>
                ))}
              </dl>
            </SideCard>

            <SideCard title="Adviser feedback" count={recentComments.length}>
              {recentComments.length === 0 ? (
                <div className="flex items-start gap-2 text-slate-500">
                  <MessageSquare className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>No feedback yet. Comments from your adviser will appear here.</p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {recentComments.map((c) => (
                    <li key={c._id} className="flex gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-900">
                        {initials(c.userName)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-900">{c.userName}</p>
                        <p className="mt-0.5 text-slate-600">{c.message}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </SideCard>

            <SideCard title="Activity">
              {recentAudit.length === 0 ? (
                <div className="flex items-start gap-2 text-slate-500">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>No activity yet.</p>
                </div>
              ) : (
                <ol className="relative space-y-4 border-l border-slate-200 pl-5">
                  {recentAudit.map((t) => (
                    <li key={t._id} className="relative">
                      <span
                        className={`absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-white ${
                          t.action === "approve" ? "bg-emerald-600" : "bg-indigo-700"
                        }`}
                      />
                      <p className="font-medium capitalize text-slate-900">{t.action}</p>
                      <p className="text-xs text-slate-500">{formatDate(t.date)}</p>
                    </li>
                  ))}
                </ol>
              )}
            </SideCard>
          </aside>
        </div>
      </main>
    </div>
  );
}