import React, { useState, useMemo, useContext, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import { ProposedTitleContext } from '../../contexts/ProposedTitleContext/ProposedTitleContext';
import { GroupContext } from '../../contexts/GroupNameContext/GroupNameContext';
import { UserDisplayContext } from '../../contexts/UserManagementContext/UserManagementContext';
import { StatisticalContext } from '../../contexts/StatisticalContext/StatisticalContext';
import { CommentContext } from '../../contexts/CommentContext/CommentContext';
import { AuthContext } from '../../contexts/AuthContext';

import PdfViewer from '../ReusablePDFviewer/PDFViewer';

const GLOBAL_KEY = '__global__';
const PROCEEDINGS_KEY = '__proceedings__';
const API_BASE = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '');

const SEQUENTIAL_CHAPTERS = [
  'Chapter 1',
  'Chapter 2',
  'Chapter 3',
  'Chapter 4',
  'Chapter 5',
  'Full Manuscript',
];

const getApprovalVal = (approvals, chapter) => {
  if (!approvals) return false;
  if (approvals instanceof Map) return approvals.get(chapter) === true;
  if (typeof approvals === 'object') return approvals[chapter] === true;
  return false;
};

const isFullyProceeded = (item) => {
  if (!item) return false;
  const approvals = item.chapterProgressionApprovals || {};
  return SEQUENTIAL_CHAPTERS.every((ch) => getApprovalVal(approvals, ch));
};

const getRemainingChaptersForDefense = (item) => {
  if (!item) return SEQUENTIAL_CHAPTERS.length;
  const approvals = item.chapterProgressionApprovals || {};
  return SEQUENTIAL_CHAPTERS.filter((ch) => !getApprovalVal(approvals, ch)).length;
};

const getNextSequentialChapter = (item) => {
  if (!item) return null;
  const approvals = item.chapterProgressionApprovals || {};
  for (const ch of SEQUENTIAL_CHAPTERS) {
    if (!getApprovalVal(approvals, ch)) return ch;
  }
  return null;
};

const getChapterStatus = (chapter, item) => {
  const tracking = (item?.titleUrlTracking || []).filter((t) => t.chapter === chapter);
  const completedChapters = item?.completedChapters || [];
  const approvals = item?.chapterProgressionApprovals || {};
  const progressionApprovedAt = item?.chapterProgressionApprovedAt || {};

  const isCompleted =
    completedChapters.includes(chapter) || tracking.some((t) => t.isCompleted === true);
  const isProceeded = getApprovalVal(approvals, chapter);
  const hasSubmissions = tracking.length > 0;

  const idx = SEQUENTIAL_CHAPTERS.indexOf(chapter);
  const isUnlocked = (() => {
    if (idx === 0) return true;
    const prevChapter = SEQUENTIAL_CHAPTERS[idx - 1];
    return getApprovalVal(approvals, prevChapter);
  })();

  let status = 'locked';
  if (isProceeded) status = 'proceeded';
  else if (isCompleted) status = 'completed';
  else if (hasSubmissions) status = 'submitted';
  else if (isUnlocked) status = 'unlocked';

  const latestEntry =
    tracking.length > 0
      ? [...tracking].sort(
          (a, b) => new Date(b.date || b.createdAt || 0) - new Date(a.date || a.createdAt || 0)
        )[0]
      : null;

  return {
    chapter,
    status,
    isCompleted,
    isProceeded,
    isUnlocked,
    hasSubmissions,
    latestEntry,
    submissions: tracking.length,
    approvals,
    progressionApprovedAt,
  };
};

const resolveUserFromGroup = (groupIdOrObj, list = []) => {
  if (!groupIdOrObj) return null;
  const id = groupIdOrObj._id || groupIdOrObj;
  const found = list.find((u) => u._id === id);
  if (found) return found;
  if (groupIdOrObj._id && (groupIdOrObj.first_name || groupIdOrObj.last_name)) {
    return groupIdOrObj;
  }
  return null;
};

const buildFullName = (u) => {
  if (!u) return 'Unassigned';
  if (u.fullName) return u.fullName;
  const name = `${u.first_name || ''} ${u.last_name || ''}`.trim();
  return name || 'Unassigned';
};

const buildCompleteName = (u) => {
  if (!u) return 'Unknown Contributor';
  const parts = [
    u.first_name,
    u.middle_name ? `${u.middle_name}.` : '',
    u.last_name,
    u.suffix,
  ].filter(Boolean);
  const full = parts.join(' ').replace(/\s+/g, ' ').trim();
  return full || u.username || u.email || 'Unknown Contributor';
};

const getInitialsFromUser = (u) => {
  if (!u) return '?';
  const f = (u.first_name || '').trim();
  const l = (u.last_name || '').trim();
  if (f || l) return `${f.charAt(0)}${l.charAt(0)}`.toUpperCase() || '?';
  const fallback = (u.username || u.email || '?').trim();
  return fallback.charAt(0).toUpperCase();
};

const getAvatarUrl = (avatar) => {
  if (!avatar?.url) return null;
  if (/^https?:\/\//i.test(avatar.url)) return avatar.url;
  return `${API_BASE}${avatar.url}`;
};

const formatMilestoneDate = (d) => {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
};

// ⭐ MILESTONE (PARTS) HELPERS
const isMilestoneCompleted = (m) =>
  (m?.status || '').toLowerCase().trim() === 'completed';

// Kunin ang milestones galing sa group.milestoneUploads, naka-group by chapter
const buildMilestonesByChapter = (milestoneUploads) => {
  const map = {};
  if (!Array.isArray(milestoneUploads)) return map;

  milestoneUploads.forEach((upload) => {
    const cm = upload?.chapterMilestone;
    const chapter = cm?.chapter || upload?.chapter;
    const list = cm?.milestones;
    if (!chapter || !Array.isArray(list)) return;
    if (map[chapter]) return; // isang beses lang per chapter (iwas duplicate uploads)

    const seen = new Set();
    map[chapter] = list
      .filter((m) => {
        if (!m || m.isPublished === false) return false;
        const key = (m.label || '').trim().toLowerCase();
        if (seen.has(key)) return false; // iwas duplicate label
        seen.add(key);
        return true;
      })
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  });

  return map;
};

// ⭐ Pinaka-last na upload sa milestoneUploads (may url)
const getLatestMilestoneUpload = (milestoneUploads) => {
  if (!Array.isArray(milestoneUploads)) return null;
  const withUrl = milestoneUploads
    .map((u, idx) => ({ u, idx }))
    .filter(({ u }) => u && (u.url || u.urls?.[0]?.url));
  if (withUrl.length === 0) return null;

  const getTs = (u) => new Date(u.createdAt || u.updatedAt || 0).getTime() || 0;
  const allHaveDates = withUrl.every(({ u }) => getTs(u) > 0);

  // Kung kumpleto ang petsa, sort by date; kung hindi, ang huli sa array
  const sorted = [...withUrl].sort((a, b) =>
    allHaveDates && getTs(b.u) !== getTs(a.u) ? getTs(b.u) - getTs(a.u) : b.idx - a.idx
  );

  const latest = sorted[0].u;
  return { ...latest, url: latest.url || latest.urls?.[0]?.url || null };
};

// ⭐ Bawat milestone (part) ay may sariling file(s) sa upload.urls[] (urls[].milestoneId === milestone._id).
// LAHAT ng files per milestone ang kinukuha (hindi lang ang latest), naka-sort newest → oldest.
// Ang urls[]._id ang ipapasa sa PDF viewer.
const buildUrlsByMilestone = (milestoneUploads) => {
  const map = {};
  if (!Array.isArray(milestoneUploads)) return map;
  const seen = new Set();

  milestoneUploads.forEach((upload, uploadIdx) => {
    const urls = Array.isArray(upload?.urls) ? upload.urls : [];
    urls.forEach((entry, entryIdx) => {
      if (!entry?.milestoneId || !entry?.url) return;

      // iwas duplicate (parehong urls entry na lumalabas sa ibang upload)
      const dedupeKey = entry._id ? String(entry._id) : `${entry.milestoneId}|${entry.url}`;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);

      const key = String(entry.milestoneId);
      const ts = new Date(entry.uploadedAt || upload.updatedAt || upload.createdAt || 0).getTime() || 0;
      const order = uploadIdx * 1000 + entryIdx; // tie-breaker: mas huli = mas bago
      if (!map[key]) map[key] = [];
      map[key].push({ upload, entry, ts, order });
    });
  });

  Object.keys(map).forEach((k) => {
    map[k].sort((a, b) => (b.ts !== a.ts ? b.ts - a.ts : b.order - a.order));
  });

  return map;
};

const getFileNameFromEntry = (entry) => {
  if (entry?.fileName) return entry.fileName;
  try {
    const last = decodeURIComponent((entry?.url || '').split('/').pop() || '');
    return last.replace(/^mentorhub_\d+_/, '') || 'Untitled file';
  } catch {
    return 'Untitled file';
  }
};

const formatUploadDateTime = (d) => {
  if (!d) return '';
  try {
    return new Date(d).toLocaleString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
      hour: 'numeric', minute: '2-digit',
    });
  } catch {
    return '';
  }
};

const backendCommentToAnnotation = (comment) => {
  const pos = comment.position || {};
  const x = pos.x ?? 0.1;
  const y = pos.y ?? 0.1;
  const w = pos.width ?? pos.w ?? 0.03;
  const h = pos.height ?? pos.h ?? 0.03;

  const backendType = comment.annotationType || 'text';

  let localType = 'comment';
  if (backendType === 'highlight') localType = 'highlight';
  else if (backendType === 'margin') localType = 'margin';
  else if (backendType === 'page') localType = 'page';
  else if (backendType === 'region') localType = 'region';
  else if (backendType === 'global') localType = 'global';
  else if (backendType === 'proceedings') localType = 'proceedings';

  const author = comment.userId
    ? `${comment.userId.first_name || ''} ${comment.userId.last_name || ''}`.trim() || 'Mentor'
    : 'Mentor';

  return {
    id: comment._id,
    backendId: comment._id,
    type: localType,
    annotationType: backendType,
    shape: comment.shape || pos.shape || 'rectangle',
    x, y, w, h,
    text: comment.text || '',
    quoted: comment.selectedText || '',
    color: comment.color || '#fbbf24',
    author,
    pageNum: comment.pageNumber ?? null,
    createdAt: comment.createdAt || new Date().toISOString(),
    __fromBackend: true,
  };
};

const mergeBackendCommentsIntoAnnotations = (existing, backendComments) => {
  if (!Array.isArray(backendComments) || backendComments.length === 0) return existing;
  const next = { ...existing };
  const seenIds = new Set();
  Object.values(next).forEach(list => (list || []).forEach(a => {
    if (a.id) seenIds.add(String(a.id));
    if (a.backendId) seenIds.add(String(a.backendId));
  }));
  backendComments.forEach((c) => {
    const cid = String(c._id);
    if (seenIds.has(cid)) return;
    const ann = backendCommentToAnnotation(c);
    seenIds.add(cid);

    const key = ann.annotationType === 'proceedings'
      ? PROCEEDINGS_KEY
      : (ann.type === 'global' ? GLOBAL_KEY : `page_${ann.pageNum || 1}`);

    if (!next[key]) next[key] = [];
    next[key].push(ann);
  });
  return next;
};

const getStatusTone = (status) => {
  const s = (status || '').toLowerCase().trim();
  if (['approved', 'done', 'ready for defense', 'confirmed', 'mentors confirmed'].includes(s)) {
    return {
      chip: 'bg-yellow-100 text-yellow-900 border-yellow-300',
      dot: 'bg-yellow-500',
      pill: 'bg-yellow-500 text-white',
    };
  }
  if (['for_schedule', 'scheduling', 'for defense scheduling'].includes(s)) {
    return {
      chip: 'bg-blue-100 text-blue-900 border-blue-300',
      dot: 'bg-blue-600',
      pill: 'bg-blue-600 text-white',
    };
  }
  if (['rejected'].includes(s)) {
    return {
      chip: 'bg-rose-100 text-rose-800 border-rose-200',
      dot: 'bg-rose-500',
      pill: 'bg-rose-600 text-white',
    };
  }
  if (['revision'].includes(s)) {
    return {
      chip: 'bg-purple-100 text-purple-800 border-purple-200',
      dot: 'bg-purple-500',
      pill: 'bg-purple-600 text-white',
    };
  }
  return {
    chip: 'bg-blue-50 text-blue-800 border-blue-200',
    dot: 'bg-blue-500',
    pill: 'bg-blue-600 text-white',
  };
};

export default function App() {
  const { proposedTitles, statisticsMentorship, GetPdfBlobUrl } = useContext(ProposedTitleContext);
  const { groupDetails, getGroupDetails } = useContext(GroupContext);
  const { advisers } = useContext(UserDisplayContext);
  useContext(StatisticalContext);
  const { comments, FetchCommentsByProposedTitle, ResetComments } = useContext(CommentContext);
  const { role } = useContext(AuthContext);

  const normalizedRole = (role || '').toLowerCase().trim();
  const isStudentViewOnly = normalizedRole === 'student';
  const canAnnotate = useMemo(() => {
    const r = (role || '').toLowerCase().trim();
    return r !== 'student' && [
      'adviser', 'coadviser', 'co-adviser', 'subject_instructor',
      'admin', 'organizer', 'panelist',
    ].includes(r);
  }, [role]);
  const effectiveReadOnly = isStudentViewOnly;

  const [viewMode, setViewMode] = useState('full');

  const [isViewMode, setIsViewMode] = useState(false);
  const [activeTrackingId, setActiveTrackingId] = useState(null);
  const [viewSubmission, setViewSubmission] = useState(null);
  const [pdfBlobUrl, setPdfBlobUrl] = useState(null);
  const [pdfBlobLoading, setPdfBlobLoading] = useState(false);
  const [pdfBlobError, setPdfBlobError] = useState(null);
  const [pdfAnnotations, setPdfAnnotations] = useState({});
  const [annotationTool, setAnnotationTool] = useState('cursor');
  const [annotationColor, setAnnotationColor] = useState('#fbbf24');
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

  const [isSavingPdf, setIsSavingPdf] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);
  const [selectedContributor, setSelectedContributor] = useState(null);
  const [directPdfUrl, setDirectPdfUrl] = useState(null); // url galing sa milestone upload
  const [pdfReloadKey, setPdfReloadKey] = useState(0);

  // 🔥 FETCH GROUP DETAILS
  const lastGroupKeyRef = useRef(null);

  useEffect(() => {
    if (typeof getGroupDetails !== 'function') return;

    const referenceKey =
      statisticsMentorship?.referralCode ||
      statisticsMentorship?.groupId ||
      statisticsMentorship?.groupName ||
      groupDetails?.group?.referralCode ||
      groupDetails?.group?._id ||
      null;

    if (!referenceKey) return;
    if (lastGroupKeyRef.current === referenceKey) return;

    lastGroupKeyRef.current = referenceKey;
    try {
      const result = getGroupDetails(referenceKey);
      if (result && typeof result.then === 'function') {
        result.catch(() => { lastGroupKeyRef.current = null; });
      }
    } catch {
      lastGroupKeyRef.current = null;
    }
  }, [
    getGroupDetails,
    statisticsMentorship?.referralCode,
    statisticsMentorship?.groupId,
    statisticsMentorship?.groupName,
    groupDetails?.group?.referralCode,
    groupDetails?.group?._id,
  ]);

  const currentTitle = useMemo(() => {
    if (!Array.isArray(proposedTitles) || proposedTitles.length === 0) return null;
    const approved = proposedTitles.find(
      (t) => (t.status || '').toLowerCase() === 'approved'
    );
    return approved || proposedTitles[0];
  }, [proposedTitles]);

  const proposedTitleId = useMemo(() => {
    if (!viewSubmission) return activeTrackingId || null;
    // ⭐ Milestone upload: ang resolved ID mismo ang gamit sa comments
    if (directPdfUrl && activeTrackingId) return activeTrackingId;
    const tracking = viewSubmission?.titleUrlTracking;
    if (Array.isArray(tracking) && tracking.length > 0) {
      const latest = [...tracking].sort((a, b) =>
        new Date(b.date || b.createdAt || 0) - new Date(a.date || a.createdAt || 0)
      )[0];
      if (latest?._id) return latest._id;
    }
    return activeTrackingId || viewSubmission?._id || null;
  }, [viewSubmission, activeTrackingId, directPdfUrl]);

  useEffect(() => {
    if (!comments || comments.length === 0) return;
    setPdfAnnotations(prev => mergeBackendCommentsIntoAnnotations(prev, comments));
  }, [comments]);

  const showNotification = (msg, isError = false) => {
    setToastMessage({ msg, isError });
    setTimeout(() => setToastMessage(null), 3000);
  };

  const resetAnnotationsForNewSubmission = useCallback(() => {
    setPdfAnnotations({});
    setAnnotationTool('cursor');
    setAnnotationColor('#fbbf24');
    setAnnotationPageNum(1);
    setPdfNumPages(0);
    setPdfPageSize({ width: 0, height: 0 });
    setTextMenu(null);
    setExternalComment(null);
    setHoveredAnnotationId(null);
    anchorRefs.current = {};
    cardRefs.current = {};
  }, []);

  useEffect(() => {
    let cancelled = false;
    const fetchPdf = async () => {
      // ⭐ Milestone upload: direct url ang gamit (hindi GetPdfBlobUrl)
      if (isViewMode && directPdfUrl) {
        setPdfBlobLoading(true);
        setPdfBlobError(null);
        try {
          let finalUrl = directPdfUrl;
          try {
            const res = await fetch(directPdfUrl);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const blob = await res.blob();
            finalUrl = URL.createObjectURL(blob);
          } catch (e) {
            console.warn('⚠️ Blob fetch failed, using direct url:', e);
          }
          if (cancelled) { if (finalUrl !== directPdfUrl) URL.revokeObjectURL(finalUrl); return; }
          setPdfBlobUrl(prev => { if (prev) URL.revokeObjectURL(prev); return finalUrl; });
        } finally {
          if (!cancelled) setPdfBlobLoading(false);
        }
        return;
      }

      if (!isViewMode || !activeTrackingId || !GetPdfBlobUrl) {
        setPdfBlobUrl(prev => { if (prev) URL.revokeObjectURL(prev); return null; });
        setPdfBlobError(null);
        return;
      }
      setPdfBlobLoading(true);
      setPdfBlobError(null);
      try {
        const url = await GetPdfBlobUrl(activeTrackingId);
        if (cancelled) { if (url) URL.revokeObjectURL(url); return; }
        if (url) setPdfBlobUrl(prev => { if (prev) URL.revokeObjectURL(prev); return url; });
        else setPdfBlobError('Failed to load thesis PDF. Backend returned no document.');
      } catch (err) {
        if (!cancelled) setPdfBlobError(err.message || 'Failed to load thesis PDF');
      } finally {
        if (!cancelled) setPdfBlobLoading(false);
      }
    };
    fetchPdf();
    return () => { cancelled = true; };
  }, [isViewMode, activeTrackingId, GetPdfBlobUrl, directPdfUrl, pdfReloadKey]);

  useEffect(() => () => { if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl); }, []);

  // ⭐ MILESTONES (chapters)
  const milestones = useMemo(() => {
    return SEQUENTIAL_CHAPTERS.map((chapter, idx) => {
      const ch = getChapterStatus(chapter, currentTitle);

      let status = 'pending';
      if (ch.status === 'proceeded') status = 'done';
      else if (ch.status === 'completed' || ch.status === 'submitted' || ch.status === 'unlocked') status = 'active';
      else status = 'pending';

      const desc =
        ch.status === 'proceeded'
          ? 'Approved by Subject Instructor — chapter cleared.'
          : ch.status === 'completed'
          ? 'Marked complete by adviser. Awaiting Subject Instructor approval.'
          : ch.status === 'submitted'
          ? `${ch.submissions} submission${ch.submissions > 1 ? 's' : ''} awaiting review.`
          : ch.status === 'unlocked'
          ? 'Unlocked — student can upload this chapter.'
          : 'Locked — previous chapter must be proceeded first.';

      const approvedDate = ch.progressionApprovedAt?.[chapter];
      const latestDate =
        approvedDate ||
        ch.latestEntry?.completedAt ||
        ch.latestEntry?.date ||
        ch.latestEntry?.createdAt ||
        null;

      return {
        id: `seq_${idx}`,
        chapter,
        status,
        title: chapter,
        desc,
        date: status === 'done'
          ? formatMilestoneDate(approvedDate || latestDate)
          : status === 'active'
          ? 'ACTIVE'
          : 'Pending',
        meta:
          ch.status === 'proceeded' ? 'Proceeded'
          : ch.status === 'completed' ? 'Ready to Proceed'
          : ch.status === 'submitted' ? 'Pending Review'
          : ch.status === 'unlocked' ? 'Unlocked'
          : 'Locked',
        url: ch.latestEntry?.url || null,
        submissions: ch.submissions,
        isProceeded: ch.isProceeded,
        isUnlocked: ch.isUnlocked,
        rawStatus: ch.status,
      };
    });
  }, [currentTitle]);

  // 🔥 GROUP INFO
  const group = groupDetails?.group || {};
  const groupSection = group.section || {};
  const groupSubject = groupSection.subject || {};

  // ⭐ MILESTONES (parts) per chapter — galing sa group.milestoneUploads
  const milestonesByChapter = useMemo(
    () =>
      buildMilestonesByChapter(
        groupDetails?.group?.milestoneUploads || groupDetails?.milestoneUploads
      ),
    [groupDetails]
  );

  // ⭐ Pinaka-last na upload sa milestone
  const latestMilestoneUpload = useMemo(
    () =>
      getLatestMilestoneUpload(
        groupDetails?.group?.milestoneUploads || groupDetails?.milestoneUploads
      ),
    [groupDetails]
  );

  // ⭐ LAHAT ng urls entries PER milestone (bawat file may sariling View button)
  const urlsByMilestone = useMemo(
    () =>
      buildUrlsByMilestone(
        groupDetails?.group?.milestoneUploads || groupDetails?.milestoneUploads
      ),
    [groupDetails]
  );

  const groupName =
    group.name ||
    group.groupName ||
    statisticsMentorship?.groupName ||
    'Unassigned';

  const referralCode =
    group.referralCode ||
    statisticsMentorship?.referralCode ||
    'N/A';

  const sectionName =
    groupSection.name ||
    statisticsMentorship?.sectionName ||
    'N/A';

  const subjectTitle =
    groupSubject.title ||
    statisticsMentorship?.subjectTitle ||
    'N/A';

  const academicPeriod = group.createdAt
    ? `A.Y. ${new Date(group.createdAt).getFullYear()}–${new Date(group.createdAt).getFullYear() + 1}`
    : 'A.Y. N/A';

  // ── Contributors
  const referredUsers = useMemo(() => {
    const raw = groupDetails?.referredUsers;
    if (!Array.isArray(raw)) return [];
    return raw.filter(u => u && (u._id || u.id));
  }, [groupDetails]);

  // ── Adviser / Co-Adviser
  const adviserName = useMemo(() => {
    if (currentTitle?.adviserInfo) {
      const n = buildFullName(currentTitle.adviserInfo);
      if (n !== 'Unassigned') return n;
    }
    if (statisticsMentorship?.adviser) {
      const n = buildFullName(statisticsMentorship.adviser);
      if (n !== 'Unassigned') return n;
    }
    const fromGroup = resolveUserFromGroup(group.adviserId, advisers);
    return buildFullName(fromGroup);
  }, [currentTitle?.adviserInfo, statisticsMentorship, group.adviserId, advisers]);

  const coAdviserName = useMemo(() => {
    if (currentTitle?.coAdviserInfo) {
      const n = buildFullName(currentTitle.coAdviserInfo);
      if (n !== 'Unassigned') return n;
    }
    if (statisticsMentorship?.coAdviser) {
      const n = buildFullName(statisticsMentorship.coAdviser);
      if (n !== 'Unassigned') return n;
    }
    const fromGroup = resolveUserFromGroup(group.coadviserId, advisers);
    return buildFullName(fromGroup);
  }, [currentTitle?.coAdviserInfo, statisticsMentorship, group.coadviserId, advisers]);

  // ⭐ Adviser/Co-Adviser Avatar — mula sa currentTitle.proposedTitles
  const adviserAvatarUrl = useMemo(() => {
    return (
      getAvatarUrl(currentTitle?.adviserInfo?.avatar) ||
      getAvatarUrl(statisticsMentorship?.adviser?.avatar) ||
      null
    );
  }, [currentTitle?.adviserInfo, statisticsMentorship?.adviser]);

  const coAdviserAvatarUrl = useMemo(() => {
    return (
      getAvatarUrl(currentTitle?.coAdviserInfo?.avatar) ||
      getAvatarUrl(statisticsMentorship?.coAdviser?.avatar) ||
      null
    );
  }, [currentTitle?.coAdviserInfo, statisticsMentorship?.coAdviser]);

  const getInitials = (name) => {
    if (!name || name === 'Unassigned') return '?';
    return name.split(' ').map((n) => n[0]).slice(0, 2).join('').toUpperCase();
  };

  const visibleMilestones = viewMode === 'pending'
    ? milestones.filter((m) => m.status !== 'done')
    : milestones;

  const totalChapters = SEQUENTIAL_CHAPTERS.length;
  const doneChapters = milestones.filter((m) => m.status === 'done').length;
  const progressPct = totalChapters > 0 ? Math.round((doneChapters / totalChapters) * 100) : 0;
  const fullyProceeded = isFullyProceeded(currentTitle);
  const remainingChapters = getRemainingChaptersForDefense(currentTitle);
  const nextSeqChapter = getNextSequentialChapter(currentTitle);

  const displayTitle = statisticsMentorship?.title || currentTitle?.title || 'Untitled Capstone Project';
  const displayStatus = statisticsMentorship?.status || currentTitle?.status || 'Draft';
  const displayDescription = statisticsMentorship?.description || currentTitle?.description || 'No abstract available yet for this capstone.';
  const displayCode = currentTitle?._id
    ? `CSE-${String(currentTitle._id).slice(-6).toUpperCase()}`
    : referralCode;

  const stepperNodes = milestones.slice(0, 8);
  const statusTone = getStatusTone(displayStatus);

  // ⭐ LATEST TRACKING
  const latestPreview =
    currentTitle?.latestTracking?.preview ||
    group?.latestTracking?.preview ||
    null;

  const latestChapter =
    latestMilestoneUpload?.chapter ||
    currentTitle?.latestTracking?.chapter ||
    group?.latestTracking?.chapter ||
    null;

  const latestUrl =
    latestMilestoneUpload?.url ||
    currentTitle?.latestTracking?.url ||
    group?.latestTracking?.url ||
    null;

  // 🔥 HANDLERS
  // ⭐ View button ng bawat FILE sa milestone — ang urls[]._id ang ipinapasa sa PDF viewer
  const handleOpenMilestoneFile = async (hit) => {
    if (!hit?.entry?.url) {
      showNotification('⚠️ No upload found for this milestone.', true);
      return;
    }
    const { upload, entry } = hit;

    resetAnnotationsForNewSubmission();
    try { if (ResetComments) ResetComments(); } catch (e) { console.warn(e); }

    setViewSubmission({
      ...(currentTitle || {}),
      title: upload.title || currentTitle?.title,
    });
    setDirectPdfUrl(entry.url);
    setActiveTrackingId(entry._id); // ⭐ urls._id
    setIsViewMode(true);

    if (FetchCommentsByProposedTitle && entry._id) {
      try {
        await FetchCommentsByProposedTitle(entry._id, 1, 100);
      } catch (err) {
        console.warn('⚠️ FetchComments error:', err);
      }
    }
  };

  const handleBackFromViewer = () => {
    setIsViewMode(false);
    setViewSubmission(null);
    setActiveTrackingId(null);
    setDirectPdfUrl(null);
    setPdfBlobUrl(prev => { if (prev) URL.revokeObjectURL(prev); return null; });
    try { if (ResetComments) ResetComments(); } catch (e) { console.warn(e); }
  };

  const handleRetryPdf = () => {
    if (directPdfUrl) {
      setPdfReloadKey((k) => k + 1);
      return;
    }
    if (!activeTrackingId || !GetPdfBlobUrl) return;
    setPdfBlobError(null);
    setPdfBlobLoading(true);
    GetPdfBlobUrl(activeTrackingId).then(url => {
      if (url) setPdfBlobUrl(url);
      else setPdfBlobError('Failed to load PDF');
      setPdfBlobLoading(false);
    }).catch(err => {
      setPdfBlobError(err.message || 'Failed to load PDF');
      setPdfBlobLoading(false);
    });
  };

  const handleSaveAnnotatedPdf = async () => {
    if (!pdfBlobUrl || !activeTrackingId) {
      showNotification('❌ No PDF to generate', true);
      return;
    }
    const total =
      (pdfAnnotations[GLOBAL_KEY] || []).length +
      Object.entries(pdfAnnotations)
        .filter(([k]) => k !== GLOBAL_KEY && k !== PROCEEDINGS_KEY)
        .reduce((s, [, l]) => s + (l?.length || 0), 0);

    if (total === 0) {
      showNotification('⚠️ No annotations to generate', true);
      return;
    }

    setIsSavingPdf(true);
    try {
      const { PDFDocument, rgb, StandardFonts } = await import('pdf-lib');
      const hexToRgb = (hex) => {
        const c = (hex || '#fbbf24').replace('#', '');
        return {
          r: parseInt(c.slice(0, 2), 16) / 255,
          g: parseInt(c.slice(2, 4), 16) / 255,
          b: parseInt(c.slice(4, 6), 16) / 255,
        };
      };

      const globals = (pdfAnnotations[GLOBAL_KEY] || []).map(a => ({ ...a, isGlobal: true }));
      const pageSpecific = Object.entries(pdfAnnotations)
        .filter(([k]) => k !== GLOBAL_KEY && k !== PROCEEDINGS_KEY)
        .flatMap(([key, list]) => {
          const pageNum = parseInt(key.replace('page_', ''), 10);
          return (list || []).map(a => ({ ...a, pageNum }));
        });

      const arrayBuffer = await fetch(pdfBlobUrl).then(r => r.arrayBuffer());
      const pdfDoc = await PDFDocument.load(arrayBuffer);
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const pages = pdfDoc.getPages();

      for (const g of globals) {
        const { r, g: gCol, b } = hexToRgb(g.color);
        for (const page of pages) {
          const { width: pw, height: ph } = page.getSize();
          page.drawRectangle({
            x: 0, y: 0, width: pw, height: ph,
            color: rgb(r, gCol, b), opacity: 0.06,
            borderColor: rgb(r, gCol, b), borderWidth: 1.5,
            borderDashArray: [6, 4],
          });
        }
      }

      for (const a of pageSpecific) {
        const page = pages[a.pageNum - 1];
        if (!page) continue;
        const { width: pw, height: ph } = page.getSize();
        const { r, g, b } = hexToRgb(a.color);

        if ((a.type === 'highlight' || a.type === 'region') && a.w && a.h) {
          const x = a.x * pw;
          const w = a.w * pw;
          const h = a.h * ph;
          const y = ph - (a.y * ph) - h;
          page.drawRectangle({
            x, y, width: w, height: h,
            color: rgb(r, g, b), opacity: 0.25,
            borderColor: rgb(r, g, b), borderWidth: 1.5,
          });
        }
      }

      const bytes = await pdfDoc.save();
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeTitle = (viewSubmission?.title || 'thesis').replace(/[^a-z0-9]/gi, '_').slice(0, 60);
      link.href = url;
      link.download = `${safeTitle}_annotated_${activeTrackingId}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);

      showNotification('✅ Annotated feedback PDF downloaded!');
    } catch (err) {
      console.error('❌ Generate failed:', err);
      showNotification(`❌ Generate failed: ${err.message}`, true);
    } finally {
      setIsSavingPdf(false);
    }
  };

  const handleAddPageComment = () => {
    showNotification('⚠️ View-only — you cannot add feedback.', true);
  };
  const handleAddGlobalComment = () => {
    showNotification('⚠️ View-only — you cannot add feedback.', true);
  };
  const handleClearPageViaContext = () => {
    showNotification('⚠️ View-only — you cannot clear annotations.', true);
  };
  const handleClearGlobalAnnotations = () => {
    showNotification('⚠️ View-only — you cannot clear annotations.', true);
  };
  const handleEraseFromSidebar = () => {
    showNotification('⚠️ View-only — you cannot delete feedback.', true);
  };
  const handleContextAction = (action) => {
    if (!textMenu) return;
    if (action === 'copy') {
      navigator.clipboard.writeText(textMenu.selectedText);
      setTextMenu(null);
      return;
    }
    showNotification('⚠️ View-only — you cannot add annotations.', true);
    setTextMenu(null);
  };

  // ⭐ refreshComments
  const refreshComments = useCallback(async () => {
    if (!proposedTitleId) return;

    try {
      if (FetchCommentsByProposedTitle) {
        await FetchCommentsByProposedTitle(proposedTitleId, 1, 100);
      }

      let procRes = { data: [] };
      try {
        const r = await fetch(
          `${API_BASE}/api/comments/${proposedTitleId}/proceedings`,
          { credentials: 'include' }
        );
        if (r.ok) procRes = await r.json();
      } catch (e) {
        console.warn('⚠️ Proceedings fetch failed:', e);
      }

      if ((procRes?.data || []).length > 0) {
        setPdfAnnotations(prev => {
          const next = { ...prev };
          const seen = new Set();
          Object.values(next).forEach(list => (list || []).forEach(a => {
            if (a.id) seen.add(String(a.id));
            if (a.backendId) seen.add(String(a.backendId));
          }));

          const procAnnots = [];
          procRes.data.forEach(c => {
            const cid = String(c._id);
            if (seen.has(cid)) return;
            seen.add(cid);

            procAnnots.push({
              id: c._id,
              backendId: c._id,
              type: 'proceedings',
              annotationType: 'proceedings',
              shape: 'rectangle',
              x: 0, y: 0, w: 0, h: 0,
              text: c.text || '',
              quoted: null,
              color: c.color || '#fbbf24',
              author: c.userId
                ? `${c.userId.first_name || ''} ${c.userId.last_name || ''}`.trim() || 'Mentor'
                : 'Mentor',
              pageNum: null,
              createdAt: c.createdAt || new Date().toISOString(),
              __fromBackend: true,
            });
          });

          if (procAnnots.length > 0) {
            next[PROCEEDINGS_KEY] = [
              ...(next[PROCEEDINGS_KEY] || []),
              ...procAnnots,
            ];
          }

          return next;
        });
      }
    } catch (err) {
      console.warn('❌ refreshComments error:', err);
    }
  }, [FetchCommentsByProposedTitle, proposedTitleId]);

  useEffect(() => {
    if (isViewMode && activeTrackingId) {
      refreshComments();
    }
  }, [isViewMode, activeTrackingId, refreshComments]);

  // 🔥 PDF VIEWER MODE
  if (isViewMode && viewSubmission) {
    const totalAnnotationCount =
      (pdfAnnotations[GLOBAL_KEY] || []).length +
      Object.entries(pdfAnnotations)
        .filter(([k]) => k !== GLOBAL_KEY && k !== PROCEEDINGS_KEY)
        .reduce((s, [, l]) => s + (l?.length || 0), 0);

    return (
      <PdfViewer
        viewSubmission={viewSubmission}
        activeTrackingId={activeTrackingId}
        proposedTitleId={proposedTitleId}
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
        onBack={handleBackFromViewer}
        onSavePdf={handleSaveAnnotatedPdf}
        onRetryFetch={handleRetryPdf}
        onAddPageComment={handleAddPageComment}
        onAddGlobalComment={handleAddGlobalComment}
        onClearPage={handleClearPageViaContext}
        onClearGlobalAnnotations={handleClearGlobalAnnotations}
        onEraseFromSidebar={handleEraseFromSidebar}
        onContextAction={handleContextAction}
        refreshComments={refreshComments}
        showNotification={showNotification}
      />
    );
  }

  // 🔥 DASHBOARD
  return (
    <div className="bg-slate-50 text-slate-800 text-sm antialiased min-h-screen">
      {toastMessage && (
        <div className={`fixed top-5 right-5 z-[100] flex items-center gap-3 px-4 py-3 text-white text-xs font-medium rounded-xl shadow-2xl ${toastMessage.isError ? 'bg-red-600' : 'bg-slate-900'}`}>
          <span>{toastMessage.msg}</span>
        </div>
      )}

      {/* CONTRIBUTOR MODAL */}
      {selectedContributor && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4"
          onClick={() => setSelectedContributor(null)}
        >
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" />
          <div
            className="relative bg-white rounded-2xl shadow-2xl max-w-sm w-full overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-br from-blue-600 via-blue-700 to-yellow-400 px-6 pt-8 pb-6 flex flex-col items-center text-white relative">
              <button
                onClick={() => setSelectedContributor(null)}
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center transition"
                title="Close"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>

              {getAvatarUrl(selectedContributor.avatar) ? (
                <img
                  src={getAvatarUrl(selectedContributor.avatar)}
                  alt={buildCompleteName(selectedContributor)}
                  className="w-20 h-20 rounded-full object-cover shadow-lg mb-3 border-4 border-yellow-300 bg-white"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    e.currentTarget.nextSibling.style.display = 'flex';
                  }}
                />
              ) : null}
              <div
                className="w-20 h-20 rounded-full bg-white text-blue-900 flex items-center justify-center text-2xl font-extrabold shadow-lg mb-3 border-4 border-yellow-300"
                style={{ display: getAvatarUrl(selectedContributor.avatar) ? 'none' : 'flex' }}
              >
                {getInitialsFromUser(selectedContributor)}
              </div>

              <p className="text-[11px] uppercase tracking-wider text-yellow-100 font-semibold">Contributor</p>
              <h3 className="text-lg font-bold text-center mt-0.5">
                {buildCompleteName(selectedContributor)}
              </h3>
            </div>

            <div className="px-5 py-4 space-y-2.5">
              {selectedContributor.email && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="material-symbols-outlined text-[18px] text-blue-600">mail</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] uppercase font-semibold text-slate-400">Email</p>
                    <p className="text-slate-900 font-medium truncate">{selectedContributor.email}</p>
                  </div>
                </div>
              )}
              {selectedContributor.role && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="material-symbols-outlined text-[18px] text-blue-600">school</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] uppercase font-semibold text-slate-400">Role</p>
                    <p className="text-slate-900 font-medium capitalize">{selectedContributor.role}</p>
                  </div>
                </div>
              )}
              {selectedContributor.status && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="material-symbols-outlined text-[18px] text-blue-600">verified_user</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] uppercase font-semibold text-slate-400">Status</p>
                    <p className="text-slate-900 font-medium">{selectedContributor.status}</p>
                  </div>
                </div>
              )}
              {selectedContributor.referredBy && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="material-symbols-outlined text-[18px] text-blue-600">link</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] uppercase font-semibold text-slate-400">Referred By</p>
                    <p className="text-slate-900 font-mono font-semibold">{selectedContributor.referredBy}</p>
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 pb-5 pt-1">
              <button
                onClick={() => setSelectedContributor(null)}
                className="w-full px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="w-full min-h-screen bg-slate-50 px-6">
        <div className="max-w-7xl mx-auto flex flex-col w-full pb-8 pt-4">
          {/* Breadcrumb */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              <span className="text-blue-600 font-bold">Research Record</span>
              <span>/</span>
              <span>{displayCode}</span>
              <span>/</span>
              <span className="text-slate-900 font-semibold">{displayStatus}</span>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1 text-xs font-mono bg-yellow-100 text-yellow-900 border border-yellow-300 px-2 py-1 rounded-full">
                <span className="material-symbols-outlined text-[15px] text-yellow-700">update</span>
                <span>
                  Last synced: Today,{' '}
                  {new Date().toLocaleTimeString('en-US', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            </div>
          </div>

          {/* Hero */}
          <div className="relative overflow-hidden bg-white rounded-xl p-6 shadow-sm mt-1 border-l-4 border-blue-600">
            <div className="absolute -right-12 -bottom-16 w-80 h-80 opacity-5 pointer-events-none select-none text-blue-900">
              <svg fill="currentColor" viewBox="0 0 200 200">
                <path d="M100 0 L195 50 L195 150 L100 200 L5 150 L5 50 Z"></path>
              </svg>
            </div>
            <div className="relative flex flex-col lg:flex-row lg:items-start justify-between gap-6">
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1 mb-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-900 text-yellow-200 text-[11px] font-semibold tracking-wide uppercase">
                    <span className="w-1.5 h-1.5 rounded-full bg-yellow-300"></span>
                    Capstone Project IV (Senior Thesis)
                  </span>
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold tracking-wide uppercase ${statusTone.chip}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${statusTone.dot} animate-pulse`}></span>
                    {displayStatus}
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-yellow-100 text-yellow-900 border border-yellow-300 text-[11px] uppercase font-semibold">
                    <span className="material-symbols-outlined text-[13px]">hub</span>
                    {sectionName}
                  </span>
                </div>
                <h1 className="text-2xl text-blue-900 tracking-tight max-w-4xl font-bold">
                  {displayTitle}
                </h1>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4 pt-2">
                  <div>
                    <span className="block text-[11px] text-slate-500 uppercase font-semibold">Research Cohort</span>
                    <span className="text-[13px] text-slate-900 font-semibold truncate block">{groupName}</span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500 uppercase font-semibold">Subject</span>
                    <span className="text-[13px] text-slate-900 font-semibold truncate block">{subjectTitle}</span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500 uppercase font-semibold">Academic Period</span>
                    <span className="text-[13px] text-slate-900 font-semibold truncate block">{academicPeriod}</span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500 uppercase font-semibold">Referral Code</span>
                    <span className="text-[13px] text-yellow-700 font-bold truncate block">{referralCode}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Progress */}
            <div className={`mt-6 pt-4 rounded-lg p-4 border transition-colors ${
              fullyProceeded
                ? 'bg-gradient-to-r from-yellow-50 via-slate-50 to-yellow-100 border-yellow-300'
                : 'bg-gradient-to-r from-blue-50 via-slate-50 to-yellow-50 border-blue-100'
            }`}>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-bold text-blue-900">Overall Chapter Progression</span>
                  <span className={`text-xs font-mono px-2 py-0.5 rounded-full font-bold ${
                    fullyProceeded ? 'bg-yellow-500 text-white' : statusTone.pill
                  }`}>
                    {progressPct}% Complete
                  </span>
                </div>
                <div className="flex items-center gap-1 text-slate-900">
                  <span className="material-symbols-outlined text-blue-600 text-[20px]">menu_book</span>
                  <span className="text-[13px] font-semibold">
                    {doneChapters} / {totalChapters} Chapters Proceeded
                  </span>
                </div>
              </div>

              <div className="w-full h-3 rounded-full overflow-hidden relative bg-blue-900/20 border border-blue-300/40 shadow-inner">
                <div
                  className={`h-full rounded-full transition-all duration-700 ease-out ${
                    fullyProceeded
                      ? 'bg-gradient-to-r from-yellow-300 via-yellow-400 to-yellow-500 shadow-[0_0_12px_rgba(250,204,21,0.9)]'
                      : 'bg-gradient-to-r from-blue-500 via-blue-500 to-yellow-400 shadow-[0_0_10px_rgba(250,204,21,0.6)]'
                  }`}
                  style={{ width: `${progressPct}%` }}
                ></div>
              </div>

              <div className="flex justify-between items-center text-slate-500 text-xs font-mono mt-2 gap-2 flex-wrap">
                <span className="text-blue-800 font-semibold">
                  {doneChapters} Chapter{doneChapters !== 1 ? 's' : ''} Proceeded
                </span>
                <span className={`font-semibold ${fullyProceeded ? 'text-yellow-700' : 'text-blue-700'}`}>
                  {fullyProceeded
                    ? '🎓 All Chapters Proceeded — Defense Unlocked'
                    : `Next: ${nextSeqChapter || '—'}`}
                </span>
                <span className="text-slate-600">
                  {remainingChapters === 0
                    ? 'All Complete'
                    : `${remainingChapters} Remaining`}
                </span>
              </div>
            </div>
          </div>

          {/* Abstract + Right column */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mt-4">
            {/* Abstract + Contributors */}
            <div className="lg:col-span-7 bg-white rounded-xl p-6 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1">
                    <span className="material-symbols-outlined text-blue-600 text-[22px]">subject</span>
                    <h2 className="text-base text-blue-900 font-bold">Abstract & Problem Definition</h2>
                  </div>
                  <span className={`text-[11px] uppercase px-2 py-1 rounded font-semibold border ${statusTone.chip}`}>
                    {displayStatus}
                  </span>
                </div>
                <p className="text-sm text-slate-900 leading-relaxed text-justify">
                  {displayDescription}
                </p>
              </div>

              {/* Contributors — AVATAR */}
              <div className="mt-6 pt-4 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1">
                    <span className="material-symbols-outlined text-blue-600 text-[18px]">groups</span>
                    <h3 className="text-[13px] text-blue-900 font-bold">Contributors</h3>
                  </div>
                  <span className="text-[11px] text-slate-500 font-mono">
                    {referredUsers.length} member{referredUsers.length !== 1 ? 's' : ''}
                  </span>
                </div>

                {referredUsers.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No contributors yet.</p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {referredUsers.map((u) => {
                      const initials = getInitialsFromUser(u);
                      const completeName = buildCompleteName(u);
                      const avatarUrl = getAvatarUrl(u.avatar);

                      return (
                        <button
                          key={u._id || u.id || u.email}
                          onClick={() => setSelectedContributor(u)}
                          title={completeName}
                          aria-label={completeName}
                          className="group w-9 h-9 rounded-full bg-blue-900 text-white flex items-center justify-center text-[11px] font-bold shadow-sm ring-2 ring-yellow-300 hover:bg-yellow-500 hover:text-blue-900 hover:ring-yellow-500 hover:scale-110 transition-all overflow-hidden"
                        >
                          {avatarUrl ? (
                            <img
                              src={avatarUrl}
                              alt={completeName}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                                e.currentTarget.parentElement.textContent = initials;
                              }}
                            />
                          ) : (
                            initials
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* SIDE PANEL */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              <div className="relative overflow-hidden bg-white rounded-xl shadow-sm p-4 flex flex-col justify-between">
                <div className="relative h-44 w-full rounded-lg overflow-hidden mb-2 bg-blue-50">
                  {latestPreview ? (
                    <img
                      className="w-full h-full object-cover object-top rounded-lg"
                      alt={`${latestChapter || "Thesis"} Preview`}
                      src={latestPreview}
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                        e.currentTarget.nextSibling.style.display = "flex";
                      }}
                    />
                  ) : null}

                  <div
                    className="w-full h-full flex flex-col items-center justify-center gap-1 text-slate-400"
                    style={{ display: latestPreview ? "none" : "flex" }}
                  >
                    <span className="material-symbols-outlined text-[36px] text-blue-200">description</span>
                    <span className="text-[11px] font-semibold uppercase tracking-wider">No Preview</span>
                  </div>

                  <div className="absolute inset-0 bg-gradient-to-t from-blue-900/80 via-blue-900/20 to-transparent pointer-events-none"></div>

                  {latestChapter && (
                    <div className="absolute top-2 left-2 bg-yellow-400 text-blue-950 text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider shadow z-10">
                      {latestChapter}
                    </div>
                  )}

                  <div className="absolute top-2 right-2 bg-blue-900/90 text-yellow-300 text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider shadow z-10">
                    PDF
                  </div>

                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-white">
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] uppercase tracking-wider text-yellow-200 font-semibold">
                        Latest Upload
                      </p>
                      <p className="text-[13px] font-semibold truncate">
                        {latestChapter || groupName}
                      </p>
                    </div>
                    {latestUrl && (
                      <button
                        onClick={() => window.open(latestUrl, "_blank")}
                        className="px-2 py-1 bg-yellow-400 hover:bg-yellow-300 text-blue-950 text-[10px] font-bold rounded shadow-md flex items-center gap-1 transition shrink-0"
                      >
                        <span className="material-symbols-outlined text-[12px]">open_in_new</span>
                        Open
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-1 text-xs">
                  {[
                    { label: 'Group', value: groupName },
                    { label: 'Section', value: sectionName },
                    { label: 'Subject', value: subjectTitle },
                    { label: 'Referral Code', value: referralCode },
                  ].map((r, i) => (
                    <div key={i} className="flex items-center justify-between py-1 bg-slate-50 px-2 rounded">
                      <span className="text-slate-500 text-[13px]">{r.label}</span>
                      <span className="font-mono text-blue-900 font-semibold text-xs truncate max-w-[140px]">
                        {r.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* ⭐ MENTORSHIP CARD — may adviser/co-adviser avatar */}
              <div className="bg-white rounded-xl p-4 shadow-sm">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] uppercase font-bold text-slate-500">
                    Mentorship & Advisory Board
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 pt-1">
                  {/* Adviser */}
                  <div className="p-2 bg-blue-50 rounded-lg flex items-center gap-2 border border-blue-100">
                    <div className="w-9 h-9 rounded-full bg-blue-900 text-yellow-200 flex items-center justify-center font-bold text-[13px] shrink-0 overflow-hidden ring-2 ring-blue-300">
                      {adviserAvatarUrl ? (
                        <img
                          src={adviserAvatarUrl}
                          alt={adviserName}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                            e.currentTarget.parentElement.textContent = getInitials(adviserName);
                          }}
                        />
                      ) : (
                        getInitials(adviserName)
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-slate-900 truncate">{adviserName}</p>
                      <p className="text-[11px] text-slate-500 truncate">Primary Adviser</p>
                    </div>
                  </div>

                  {/* Co-Adviser */}
                  <div className="p-2 bg-yellow-50 rounded-lg flex items-center gap-2 border border-yellow-200">
                    <div className="w-9 h-9 rounded-full bg-yellow-400 text-blue-900 flex items-center justify-center font-bold text-[13px] shrink-0 overflow-hidden ring-2 ring-yellow-300">
                      {coAdviserAvatarUrl ? (
                        <img
                          src={coAdviserAvatarUrl}
                          alt={coAdviserName}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                            e.currentTarget.parentElement.textContent = getInitials(coAdviserName);
                          }}
                        />
                      ) : (
                        getInitials(coAdviserName)
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-slate-900 truncate">{coAdviserName}</p>
                      <p className="text-[11px] text-slate-500 truncate">Co-Adviser</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Chapter Tracking */}
          <div className="mt-4 bg-white rounded-xl p-6 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-4">
              <div>
                <div className="flex items-center gap-1">
                  <span className="material-symbols-outlined text-blue-600 text-[24px]">timeline</span>
                  <h2 className="text-base text-blue-900 font-bold">
                    Chapter Tracking & Completion Pathway
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sequential progression — each chapter unlocks after the previous is proceeded by the Subject Instructor.
                </p>
              </div>
              <div className="flex items-center gap-1 bg-blue-50 p-1 rounded-lg border border-blue-100">
                <button
                  className={`px-2 py-1 rounded text-[11px] transition-all ${viewMode === 'full' ? 'bg-blue-600 text-white font-semibold shadow-sm' : 'text-blue-700 hover:text-blue-900'}`}
                  onClick={() => setViewMode('full')}
                >Full View</button>
                <button
                  className={`px-2 py-1 rounded text-[11px] transition-all ${viewMode === 'pending' ? 'bg-yellow-400 text-blue-900 font-semibold shadow-sm' : 'text-yellow-700 hover:text-yellow-900'}`}
                  onClick={() => setViewMode('pending')}
                >Pending Only</button>
              </div>
            </div>

            <div className="relative hidden xl:block py-2 mb-6">
              <div className="absolute top-6 left-6 right-6 h-0.5 bg-slate-300 -z-0"></div>
              <div
                className="absolute top-6 left-6 h-0.5 bg-gradient-to-r from-blue-600 to-yellow-400 -z-0"
                style={{
                  width: `${stepperNodes.length > 1
                    ? (doneChapters / (stepperNodes.length - 1)) * 100
                    : 0}%`,
                }}
              ></div>
              <div
                className="grid gap-1 relative z-10 text-center"
                style={{ gridTemplateColumns: `repeat(${stepperNodes.length}, minmax(0, 1fr))` }}
              >
                {stepperNodes.map((node) => (
                  <div key={node.id} className="flex flex-col items-center">
                    {node.status === 'done' && (
                      <div className="w-8 h-8 rounded-full bg-blue-600 text-yellow-200 flex items-center justify-center font-bold shadow-sm ring-2 ring-yellow-300">
                        <span className="material-symbols-outlined text-[16px]">check</span>
                      </div>
                    )}
                    {node.status === 'active' && node.rawStatus === 'completed' && (
                      <div className="w-8 h-8 rounded-full bg-yellow-400 text-blue-900 flex items-center justify-center font-bold shadow-sm ring-2 ring-yellow-200">
                        <span className="material-symbols-outlined text-[16px]">bolt</span>
                      </div>
                    )}
                    {node.status === 'active' && node.rawStatus === 'submitted' && (
                      <div className="w-8 h-8 rounded-full bg-blue-100 border-2 border-blue-500 text-blue-700 flex items-center justify-center font-bold shadow-sm">
                        <span className="material-symbols-outlined text-[16px]">hourglass_top</span>
                      </div>
                    )}
                    {node.status === 'active' && node.rawStatus === 'unlocked' && (
                      <div className="w-8 h-8 rounded-full bg-white border-2 border-blue-600 text-blue-600 flex items-center justify-center font-bold shadow-sm relative">
                        <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-ping absolute"></span>
                        <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span>
                      </div>
                    )}
                    {node.status === 'pending' && (
                      <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-500 flex items-center justify-center font-bold">
                        <span className="material-symbols-outlined text-[14px]">lock</span>
                      </div>
                    )}
                    <span className={`text-[10px] mt-2 truncate max-w-full ${
                      node.status === 'done'
                        ? 'font-bold text-blue-900'
                        : node.rawStatus === 'unlocked'
                        ? 'font-bold text-blue-700'
                        : node.rawStatus === 'completed'
                        ? 'font-bold text-yellow-800'
                        : 'font-medium text-slate-500'
                    }`}>
                      {node.title}
                    </span>
                    <span className={`text-[10px] font-mono ${
                      node.status === 'done'
                        ? 'text-yellow-700 font-semibold'
                        : node.rawStatus === 'unlocked'
                        ? 'text-blue-600'
                        : 'text-slate-500'
                    }`}>
                      {node.meta}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              {visibleMilestones.length === 0 && (
                <div className="text-center py-8 text-slate-500 text-xs">
                  No chapter progression available for this title yet.
                </div>
              )}

              {visibleMilestones.map((m) => {
                const parts = milestonesByChapter[m.chapter] || [];
                const partsDone = parts.filter(isMilestoneCompleted).length;

                return (
                  <div key={m.id} className="space-y-1">
                    {/* ── CHAPTER ROW ── */}
                    <div
                      className={`flex flex-col md:flex-row md:items-center justify-between p-2 rounded-lg transition-colors border ${
                        m.status === 'done'
                          ? 'bg-yellow-50 hover:bg-yellow-100 border-yellow-200'
                          : m.rawStatus === 'completed'
                          ? 'bg-yellow-50/60 hover:bg-yellow-100 border-yellow-200'
                          : m.rawStatus === 'submitted'
                          ? 'bg-blue-50 hover:bg-blue-100 border-blue-200'
                          : m.rawStatus === 'unlocked'
                          ? 'bg-white hover:bg-blue-50 border-blue-200'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                          m.status === 'done'
                            ? 'bg-blue-600 text-yellow-200'
                            : m.rawStatus === 'completed'
                            ? 'bg-yellow-400 text-blue-900'
                            : m.rawStatus === 'submitted'
                            ? 'bg-blue-100 text-blue-700 border border-blue-400'
                            : m.rawStatus === 'unlocked'
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-200 text-slate-500'
                        }`}>
                          <span className="material-symbols-outlined text-[16px]">
                            {m.status === 'done'
                              ? 'check_circle'
                              : m.rawStatus === 'completed'
                              ? 'bolt'
                              : m.rawStatus === 'submitted'
                              ? 'hourglass_top'
                              : m.rawStatus === 'unlocked'
                              ? 'lock_open'
                              : 'lock'}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className={`text-[13px] ${m.status === 'done' ? 'font-bold text-blue-900' : 'font-semibold text-slate-900'}`}>
                              {m.title}
                            </span>
                            {m.chapter === 'Full Manuscript' && (
                              <span className="text-[9px] font-bold bg-yellow-300 text-yellow-900 px-1.5 py-0.5 rounded">
                                FINAL GATE
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 truncate max-w-2xl">{m.desc}</p>
                        </div>
                      </div>
                      <div className="mt-2 md:mt-0 flex items-center gap-4 pl-10 md:pl-0">
                        <span className="text-xs font-mono text-slate-500">{m.date}</span>
                        <span className={`text-[11px] font-medium ${
                          m.status === 'done'
                            ? 'text-yellow-800'
                            : m.rawStatus === 'completed'
                            ? 'text-yellow-700'
                            : m.rawStatus === 'submitted'
                            ? 'text-blue-700'
                            : m.rawStatus === 'unlocked'
                            ? 'text-blue-600'
                            : 'text-slate-500'
                        }`}>{m.meta}</span>
                      </div>
                    </div>

                    {/* ── MILESTONES / PARTS (nasa ilalim ng chapter) ── */}
                    {parts.length > 0 && (
                      <div className="ml-6 md:ml-10 pl-4 border-l-2 border-blue-200 space-y-1">
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                            Milestones
                          </span>
                          <span className="text-[10px] font-mono text-blue-700 font-semibold">
                            {partsDone} / {parts.length} Completed
                          </span>
                        </div>

                        {parts.map((p) => {
                          const done = isMilestoneCompleted(p);
                          const files = urlsByMilestone[String(p._id)] || [];
                          return (
                            <div
                              key={p._id || p.label}
                              className={`px-2 py-1.5 rounded-md border text-xs ${
                                done
                                  ? 'bg-yellow-50/70 border-yellow-200'
                                  : 'bg-white border-slate-200'
                              }`}
                            >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start gap-2 min-w-0">
                                <span
                                  className={`material-symbols-outlined text-[16px] mt-0.5 shrink-0 ${
                                    done ? 'text-blue-600' : 'text-slate-400'
                                  }`}
                                >
                                  {done ? 'check_circle' : 'radio_button_unchecked'}
                                </span>
                                <div className="min-w-0">
                                  <p
                                    className={`font-semibold ${
                                      done ? 'text-slate-400 line-through' : 'text-slate-900'
                                    }`}
                                  >
                                    {p.label}
                                    {p.isRequired && !done && (
                                      <span className="ml-1 text-[9px] text-rose-600 font-bold">REQUIRED</span>
                                    )}
                                  </p>
                                  {p.description && (
                                    <p className="text-[11px] text-slate-500 leading-snug">{p.description}</p>
                                  )}
                                  {p.notes ? (
                                    <p className="text-[11px] text-blue-700 italic mt-0.5">Note: {p.notes}</p>
                                  ) : null}
                                </div>
                              </div>

                              <div className="flex flex-col items-end gap-1 shrink-0">
                                <div className="text-right">
                                  <span
                                    className={`block text-[10px] font-semibold ${
                                      done ? 'text-yellow-800' : 'text-slate-500'
                                    }`}
                                  >
                                    {p.status || 'Pending'}
                                  </span>
                                  {done && (
                                    <span className="block text-[10px] font-mono text-slate-500">
                                      {formatMilestoneDate(p.completedAt)}
                                    </span>
                                  )}
                                </div>
                                {files.length > 0 && (
                                  <span className="text-[10px] font-mono text-blue-700">
                                    {files.length} file{files.length !== 1 ? 's' : ''}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* ── FILES (lahat ng urls entries ng milestone na ito) ── */}
                            {files.length > 0 && (
                              <div className="mt-1.5 ml-6 space-y-1">
                                {files.map((hit, i) => {
                                  const { entry } = hit;
                                  const fileName = getFileNameFromEntry(entry);
                                  const uploadedAt = formatUploadDateTime(entry.uploadedAt);
                                  return (
                                    <div
                                      key={entry._id || `${entry.url}_${i}`}
                                      className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-50 border border-slate-200"
                                    >
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="material-symbols-outlined text-[15px] text-rose-600 shrink-0">
                                          picture_as_pdf
                                        </span>
                                        <div className="min-w-0">
                                          <p className="text-[11px] font-semibold text-slate-900 truncate" title={fileName}>
                                            {fileName}
                                            {i === 0 && (
                                              <span className="ml-1 text-[9px] font-bold bg-yellow-300 text-yellow-900 px-1 py-0.5 rounded align-middle">
                                                LATEST
                                              </span>
                                            )}
                                          </p>
                                          <p className="text-[10px] text-slate-500 truncate">
                                            {uploadedAt || '—'}
                                            {entry.remarks ? ` · Remarks: ${entry.remarks}` : ''}
                                          </p>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleOpenMilestoneFile(hit)}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-600 hover:bg-blue-900 text-white text-[10px] font-semibold transition-colors shadow-sm shrink-0"
                                      >
                                        <span className="material-symbols-outlined text-[13px]">visibility</span>
                                        View
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}