import React, { useState, useMemo, useContext, useEffect, useRef, useCallback } from 'react';
import {
    GraduationCap,
    Copy,
    CheckCircle2,
    UserPlus,
    FileSpreadsheet,
    Users,
    FileText,
    MessageSquare,
    Download,
    AlertCircle,
    QrCode,
    Clock,
    Sparkles,
    Loader2,
    UserCog,
    Mail,
    Calendar,
    ChevronDown,
    Hourglass,
    UserX,
    Shield,
    BadgeCheck,
    UserCircle,
    PieChart as PieChartIcon,
    TrendingUp,
    Link as LinkIcon,
    CheckCircle,
    XCircle,
    Activity,
    ExternalLink,
    FileCog,
    Eye, X
} from 'lucide-react';
import { ProposedTitleContext } from '../../contexts/ProposedTitleContext/ProposedTitleContext';
import { AuthContext } from '../../contexts/AuthContext';
import { GroupContext } from '../../contexts/GroupNameContext/GroupNameContext';
import { UserDisplayContext } from '../../contexts/UserManagementContext/UserManagementContext';
import { FormatContext } from '../../contexts/FormatContext/FormatContext';

import UserDashboardBanner from './components/UserDashboardBanner';
import { StatisticalContext } from '../../contexts/StatisticalContext/StatisticalContext';

// ============================
// HELPERS
// ============================
const formatDate = (dateStr) => {
    if (!dateStr) return 'N/A';
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
    });
};

const isWithinLast7Days = (dateStr) => {
    if (!dateStr) return false;
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return false;
    const now = new Date();
    const diffMs = now - date;
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    return diffMs >= 0 && diffMs <= sevenDaysMs;
};

const toLocalDateKey = (date) => {
    const d = new Date(date);
    if (isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

const CHART_PALETTE = ['#1e3a8a', '#3b82f6', '#60a5fa', '#93c5fd', '#fbbf24', '#fde68a', '#fef3c7'];

const getAdviserStatusDisplay = (status) => {
    const statusConfigs = {
        approved: {
            bg: 'bg-blue-100',
            text: 'text-blue-800',
            icon: BadgeCheck,
            label: 'Approved ✓',
            description: 'Adviser has been approved',
        },
        pending: {
            bg: 'bg-yellow-100',
            text: 'text-yellow-800',
            icon: Hourglass,
            label: 'Waiting for Approval ⏳',
            description: 'Request is pending approval',
        },
        rejected: {
            bg: 'bg-rose-100',
            text: 'text-rose-800',
            icon: X,
            label: 'Rejected ✗',
            description: 'Request has been rejected',
        },
    };
    const config = statusConfigs[status] || statusConfigs.pending;
    const Icon = config.icon;
    return {
        badge: (
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${config.bg} ${config.text} border-current/20`}>
                <Icon className="w-3.5 h-3.5" />
                {config.label}
            </span>
        ),
        description: config.description,
        isPending: status === 'pending',
        isApproved: status === 'approved',
        isRejected: status === 'rejected',
    };
};

// ============================
// PIE CHART
// ============================
const PieChart = ({ data, size = 200, thickness = 44, title, subtitle }) => {
    const hasData = Array.isArray(data) && data.length > 0;
    const total = hasData ? data.reduce((sum, d) => sum + d.value, 0) : 0;
    const safeTotal = total || 1;
    const radius = (size - thickness) / 2;
    const center = size / 2;
    const circumference = 2 * Math.PI * radius;

    let cumulativePercent = 0;
    const segments = hasData
        ? data.map((d, i) => {
            const percent = d.value / safeTotal;
            const dashArray = `${percent * circumference} ${circumference}`;
            const dashOffset = -cumulativePercent * circumference;
            cumulativePercent += percent;
            return {
                ...d,
                percent,
                dashArray,
                dashOffset,
                key: i,
                color: d.color || CHART_PALETTE[i % CHART_PALETTE.length],
            };
        })
        : [];

    return (
        <div className="bg-white rounded-2xl border border-blue-200 p-5 shadow-md shadow-blue-900/10 h-full flex flex-col">
            <div className="flex items-center gap-2 mb-4 shrink-0">
                <div className="p-2 bg-blue-100 rounded-lg">
                    <PieChartIcon className="w-4 h-4 text-blue-900" />
                </div>
                <div>
                    <h3 className="text-sm font-bold text-blue-950">
                        {title || 'Chart'}
                    </h3>
                    {subtitle && (
                        <p className="text-[10px] text-blue-600/80">{subtitle}</p>
                    )}
                </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4 flex-1 min-h-0">
                <div className="relative shrink-0" style={{ width: size, height: size }}>
                    <svg width={size} height={size} className="-rotate-90">
                        <circle cx={center} cy={center} r={radius} fill="none" stroke="currentColor"
                            strokeWidth={thickness} className="text-blue-50" />
                        {segments.map((seg) => (
                            <circle key={seg.key} cx={center} cy={center} r={radius} fill="none"
                                stroke={seg.color} strokeWidth={thickness} strokeDasharray={seg.dashArray}
                                strokeDashoffset={seg.dashOffset} strokeLinecap="butt"
                                className="transition-all duration-700 ease-out" />
                        ))}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                        <span className="text-2xl font-extrabold text-blue-950">{total}</span>
                        <span className="text-[10px] uppercase tracking-wider text-blue-600 font-semibold">
                            Total
                        </span>
                    </div>
                </div>

                <div className="flex-1 w-full space-y-2 overflow-y-auto min-h-0">
                    {!hasData ? (
                        <div className="flex flex-col items-center justify-center py-4 text-center">
                            <PieChartIcon className="w-8 h-8 text-blue-200 mb-2" />
                            <p className="text-xs font-semibold text-blue-700">No data yet</p>
                        </div>
                    ) : (
                        segments.map((seg) => (
                            <div key={seg.key} className="flex items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: seg.color }} />
                                    <span className="text-blue-950 truncate font-medium">{seg.label}</span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <span className="font-bold text-blue-950">{seg.value}</span>
                                    <span className="text-rose-600 text-[10px] w-10 text-right font-semibold">
                                        {Math.round(seg.percent * 100)}%
                                    </span>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
};

// ============================
// MINI STAT
// ============================
const MiniStat = ({ label, value, sub, tone = 'blue', icon: Icon }) => {
    const tones = {
        blue: 'bg-blue-50 border-blue-200 text-blue-800',
        sky: 'bg-blue-50 border-blue-300 text-blue-800',
        yellow: 'bg-yellow-50 border-yellow-300 text-yellow-800',
        white: 'bg-white border-blue-200 text-blue-800',
        red: 'bg-rose-50 border-rose-200 text-rose-800',
    };
    return (
        <div className={`rounded-xl border p-3 ${tones[tone]}`}>
            <div className="flex items-center justify-between">
                <p className="text-[10px] font-semibold uppercase tracking-wider opacity-70">{label}</p>
                {Icon && <Icon className="w-3.5 h-3.5 opacity-70" />}
            </div>
            <p className="text-xl font-extrabold mt-1">{value ?? 0}</p>
            {sub && <p className="text-[10px] opacity-70 mt-0.5">{sub}</p>}
        </div>
    );
};

// ============================
// STATISTICAL: REFERRED USERS CARD
// ============================
const StatisticalReferredUsersCard = ({
    userCount,
    referralCode,
    sectionName,
    subjectTitle,
    status,
    updatedAt,
    onCopyReferralCode,
    onViewQR,
    statisticsCards,
    statisticsLoading,
    statisticsError,
    onRefreshStatistics,
}) => {
    const statusBadge = () => {
        if (status === 'success')
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-100 text-blue-800 border border-blue-200">
                    <CheckCircle2 className="w-3 h-3" /> success
                </span>
            );
        if (status === 'loading')
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-yellow-100 text-yellow-800 border border-yellow-200">
                    <Clock className="w-3 h-3 animate-pulse" /> loading
                </span>
            );
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                <AlertCircle className="w-3 h-3" /> error
            </span>
        );
    };

    return (
        <div className="bg-white rounded-2xl border border-blue-200 shadow-md shadow-blue-900/10 p-5 space-y-5">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <div className="p-2 bg-blue-100 rounded-lg">
                        <Users className="w-4 h-4 text-blue-900" />
                    </div>
                    <div>
                        <h3 className="text-sm font-bold text-blue-950">
                            Statistical: Referred Users
                        </h3>
                        <p className="text-[10px] text-blue-600/80">
                            Referral summary at statistics overview
                        </p>
                    </div>
                </div>
                <button
                    onClick={onRefreshStatistics}
                    disabled={statisticsLoading}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-900 hover:bg-blue-950 text-white disabled:opacity-50 flex items-center gap-1 shadow-sm transition"
                >
                    {statisticsLoading ? (
                        <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading…</>
                    ) : (
                        <><CheckCircle2 className="w-3.5 h-3.5" /> Refresh</>
                    )}
                </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="rounded-xl border p-3 bg-blue-50 border-blue-200 text-blue-800">
                    <p className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
                        Active students via referral
                    </p>
                    <p className="text-xl font-extrabold mt-1">{userCount ?? 0}</p>
                </div>

                <div className="rounded-xl border p-3 bg-white border-blue-200">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-500">Referral Code</p>
                    <div className="flex items-center gap-1 mt-1">
                        <span className="font-mono font-bold text-sm text-blue-950">{referralCode || 'N/A'}</span>
                        <button onClick={onCopyReferralCode} title="Copy code" className="p-1 rounded hover:bg-yellow-100 text-blue-700 transition">
                            <Copy className="w-3.5 h-3.5" />
                        </button>
                    </div>
                </div>

                <div className="rounded-xl border p-3 bg-white border-blue-200">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-500">Class Section</p>
                    <p className="text-sm font-bold mt-1 text-blue-950 truncate">{sectionName || 'N/A'}</p>
                </div>

                <div className="rounded-xl border p-3 bg-white border-blue-200 col-span-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-500">Subject Code Title</p>
                    <p className="text-sm font-bold mt-1 text-blue-950 truncate">{subjectTitle || 'N/A'}</p>
                </div>

                <div className="rounded-xl border p-3 bg-white border-blue-200">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-500">Response Status</p>
                    <div className="mt-1">{statusBadge()}</div>
                    <p className="text-[9px] text-blue-400 mt-1">Updated: {updatedAt}</p>
                </div>
            </div>

            {statisticsError && (
                <div className="p-2 text-[11px] bg-rose-50 border border-rose-200 rounded-lg text-rose-700 flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {statisticsError}
                </div>
            )}
        </div>
    );
};

// ============================
// MILESTONE SUMMARY STATS (top strip)
// ============================
const MilestoneSummaryStrip = ({ milestoneStatus = [], chapterRows = [], pendingRequired = [] }) => {
    const completed = milestoneStatus.find((s) => s.label === 'Completed')?.count ?? 0;
    const pending = milestoneStatus.find((s) => s.label === 'Pending')?.count ?? 0;
    const total = completed + pending;
    const overall = total ? Math.round((completed / total) * 100) : 0;
    const chaptersDone = chapterRows.filter((c) => c.progress === 100).length;

    return (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <MiniStat label="Total Milestones" value={total} tone="blue" icon={FileText} />
            <MiniStat label="Completed" value={completed} tone="sky" icon={CheckCircle2} />
            <MiniStat label="Pending" value={pending} tone="yellow" icon={Hourglass} />
            <MiniStat
                label="Overall Progress"
                value={`${overall}%`}
                sub={`${chaptersDone}/${chapterRows.length} chapters done`}
                tone="blue"
                icon={TrendingUp}
            />
            <MiniStat
                label="Required Left"
                value={pendingRequired.length}
                sub="Needed to finish"
                tone="red"
                icon={Clock}
            />
        </div>
    );
};

// ============================
// CHAPTER PROGRESS CARD
// ============================
const ChapterProgressCard = ({ rows = [] }) => {
    const sorted = useMemo(
        () => [...rows].sort((a, b) => (a.chapterOrder ?? 0) - (b.chapterOrder ?? 0)),
        [rows]
    );
    const totalDone = sorted.reduce((s, r) => s + (r.completed || 0), 0);
    const totalAll = sorted.reduce((s, r) => s + (r.total || 0), 0);
    const overall = totalAll ? Math.round((totalDone / totalAll) * 100) : 0;

    return (
        <div className="bg-white rounded-2xl border border-blue-200 p-5 shadow-md shadow-blue-900/10 h-full flex flex-col">
            <div className="flex items-center justify-between mb-4 shrink-0">
                <div className="flex items-center gap-2">
                    <div className="p-2 bg-blue-100 rounded-lg">
                        <TrendingUp className="w-4 h-4 text-blue-900" />
                    </div>
                    <div>
                        <h3 className="text-sm font-bold text-blue-950">Chapter Progress</h3>
                        <p className="text-[10px] text-blue-600/80">Milestones completed per chapter</p>
                    </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-blue-900 text-yellow-300">
                    {overall}% overall
                </span>
            </div>

            {sorted.length === 0 ? (
                <p className="text-xs text-blue-400 text-center py-6">No chapters yet</p>
            ) : (
                <ul className="space-y-3 flex-1 overflow-y-auto min-h-0 pr-1">
                    {sorted.map((r) => (
                        <li key={r.chapter}>
                            <div className="flex items-center justify-between text-xs mb-1">
                                <span className="font-semibold text-blue-950">{r.chapter}</span>
                                <span className="text-blue-600">
                                    {r.completed}/{r.total} • <strong>{r.progress}%</strong>
                                </span>
                            </div>
                            <div className="h-2.5 w-full bg-blue-50 rounded-full overflow-hidden border border-blue-100">
                                <div
                                    className={`h-full rounded-full transition-all duration-700 ${r.progress === 100 ? 'bg-yellow-400' : 'bg-blue-600'}`}
                                    style={{ width: `${r.progress}%` }}
                                />
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

// ============================
// MILESTONE WAVE GRAPH (Completed + Pending combined)
// ============================
const smoothPath = (pts) => {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] || pts[i];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[i + 2] || p2;
        const c1x = p1.x + (p2.x - p0.x) / 6;
        const c1y = p1.y + (p2.y - p0.y) / 6;
        const c2x = p2.x - (p3.x - p1.x) / 6;
        const c2y = p2.y - (p3.y - p1.y) / 6;
        d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
    }
    return d;
};

const shortChapter = (name = '') =>
    name.replace('Chapter ', 'Chapter ').replace('Full Manuscript', 'Manuscript');

const MilestoneWaveCard = ({ chapters = [], recent = [], pending = [] }) => {
    const rows = useMemo(
        () => [...chapters].sort((a, b) => (a.chapterOrder ?? 0) - (b.chapterOrder ?? 0)),
        [chapters]
    );
    const [activeIdx, setActiveIdx] = useState(null);
    const [hoverIdx, setHoverIdx] = useState(null);

    // Sukatin ang totoong width para hindi ma-scale (lumaki) ang font ng SVG
    const wrapRef = useRef(null);
    const [width, setWidth] = useState(0);
    useEffect(() => {
        const el = wrapRef.current;
        if (!el) return undefined;
        const update = () => setWidth(el.clientWidth);
        update();
        if (typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', update);
            return () => window.removeEventListener('resize', update);
        }
        const ro = new ResizeObserver(update);
        ro.observe(el);
        return () => ro.disconnect();
    }, [rows.length]);

    const W = Math.max(width, 320);
    const H = 220;
    const pad = { l: 30, r: 28, t: 14, b: 28 };
    const innerW = W - pad.l - pad.r;
    const innerH = H - pad.t - pad.b;
    const baseY = pad.t + innerH;

    const rawMax = Math.max(1, ...rows.map((r) => Math.max(r.completed || 0, r.pending || 0)));
    const maxY = Math.ceil(rawMax / 2) * 2 || 2;
    const stepX = rows.length > 1 ? innerW / (rows.length - 1) : 0;

    const toPoint = (value, i) => ({
        x: pad.l + (rows.length > 1 ? i * stepX : innerW / 2),
        y: baseY - (value / maxY) * innerH,
    });

    const completedPts = rows.map((r, i) => toPoint(r.completed || 0, i));
    const pendingPts = rows.map((r, i) => toPoint(r.pending || 0, i));

    const areaPath = (pts) =>
        pts.length < 2
            ? ''
            : `${smoothPath(pts)} L ${pts[pts.length - 1].x} ${baseY} L ${pts[0].x} ${baseY} Z`;

    const defaultIdx = Math.max(0, rows.findIndex((r) => (r.pending || 0) > 0));
    const selected = activeIdx ?? defaultIdx;
    const selRow = rows[selected];
    const selRecent = selRow ? recent.filter((m) => m.chapter === selRow.chapter) : [];
    const selPending = selRow ? pending.filter((m) => m.chapter === selRow.chapter) : [];

    const totalCompleted = rows.reduce((sum, r) => sum + (r.completed || 0), 0);
    const totalPending = rows.reduce((sum, r) => sum + (r.pending || 0), 0);

    const hoverRow = hoverIdx != null ? rows[hoverIdx] : null;
    const tooltipLeft =
        hoverIdx != null
            ? Math.min(Math.max(completedPts[hoverIdx].x - 70, 4), Math.max(W - 144, 4))
            : 0;

    return (
        <div className="bg-white rounded-2xl border border-blue-200 p-5 shadow-md shadow-blue-900/10 h-full flex flex-col">
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 mb-4 shrink-0">
                <div>
                    <h3 className="text-sm font-semibold text-blue-950">Milestone Flow</h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                        Completed and pending milestones per chapter
                    </p>
                </div>
                <div className="flex items-center gap-4 text-[11px] text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-blue-800" />
                        Completed
                        <strong className="font-semibold text-blue-950">{totalCompleted}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                        Pending
                        <strong className="font-semibold text-blue-950">{totalPending}</strong>
                    </span>
                </div>
            </div>

            {rows.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
                    <Activity className="w-8 h-8 text-blue-200 mb-2" />
                    <p className="text-xs text-slate-500">No milestone data yet</p>
                </div>
            ) : (
                <>
                    {/* Chart (naka-pixel size, walang scaling) */}
                    <div ref={wrapRef} className="relative w-full shrink-0" style={{ height: H }}>
                        {width > 0 && (
                            <svg
                                width={W}
                                height={H}
                                className="block"
                                role="img"
                                aria-label="Wave graph of completed and pending milestones per chapter"
                                onMouseLeave={() => setHoverIdx(null)}
                            >
                                <defs>
                                    <linearGradient id="waveCompletedFill" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor="#1e3a8a" stopOpacity="0.22" />
                                        <stop offset="100%" stopColor="#1e3a8a" stopOpacity="0" />
                                    </linearGradient>
                                    <linearGradient id="wavePendingFill" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.28" />
                                        <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
                                    </linearGradient>
                                </defs>

                                {/* grid + y labels */}
                                {[0, 0.5, 1].map((t) => {
                                    const y = baseY - t * innerH;
                                    return (
                                        <g key={t}>
                                            <line
                                                x1={pad.l}
                                                x2={W - pad.r}
                                                y1={y}
                                                y2={y}
                                                stroke="#e2e8f0"
                                                strokeWidth="1"
                                                strokeDasharray={t === 0 ? '0' : '3 4'}
                                            />
                                            <text
                                                x={pad.l - 8}
                                                y={y + 3.5}
                                                textAnchor="end"
                                                fontSize="10"
                                                fill="#94a3b8"
                                            >
                                                {Math.round(t * maxY)}
                                            </text>
                                        </g>
                                    );
                                })}

                                {/* selected guide */}
                                <line
                                    x1={completedPts[selected].x}
                                    x2={completedPts[selected].x}
                                    y1={pad.t}
                                    y2={baseY}
                                    stroke="#cbd5e1"
                                    strokeWidth="1"
                                />

                                {/* areas */}
                                <path d={areaPath(pendingPts)} fill="url(#wavePendingFill)" />
                                <path d={areaPath(completedPts)} fill="url(#waveCompletedFill)" />

                                {/* lines */}
                                <path
                                    d={smoothPath(pendingPts)}
                                    fill="none"
                                    stroke="#f59e0b"
                                    strokeWidth="1.75"
                                    strokeLinecap="round"
                                />
                                <path
                                    d={smoothPath(completedPts)}
                                    fill="none"
                                    stroke="#1e3a8a"
                                    strokeWidth="1.75"
                                    strokeLinecap="round"
                                />

                                {/* points, x labels, hit areas */}
                                {rows.map((r, i) => {
                                    const isSel = i === selected;
                                    const isHover = i === hoverIdx;
                                    const big = isSel || isHover;
                                    return (
                                        <g key={r.chapter}>
                                            <circle
                                                cx={pendingPts[i].x}
                                                cy={pendingPts[i].y}
                                                r={big ? 4 : 2.75}
                                                fill="#fff"
                                                stroke="#f59e0b"
                                                strokeWidth="1.5"
                                            />
                                            <circle
                                                cx={completedPts[i].x}
                                                cy={completedPts[i].y}
                                                r={big ? 4 : 2.75}
                                                fill="#fff"
                                                stroke="#1e3a8a"
                                                strokeWidth="1.5"
                                            />
                                            <text
                                                x={completedPts[i].x}
                                                y={H - 8}
                                                textAnchor="middle"
                                                fontSize="11"
                                                fontWeight={isSel ? 600 : 400}
                                                fill={isSel ? '#1e3a8a' : '#64748b'}
                                            >
                                                {shortChapter(r.chapter)}
                                            </text>
                                            <rect
                                                x={completedPts[i].x - (stepX || innerW) / 2}
                                                y={0}
                                                width={stepX || innerW}
                                                height={H}
                                                fill="transparent"
                                                className="cursor-pointer"
                                                onMouseEnter={() => setHoverIdx(i)}
                                                onClick={() => setActiveIdx(i)}
                                            />
                                        </g>
                                    );
                                })}
                            </svg>
                        )}

                        {/* Tooltip */}
                        {hoverRow && (
                            <div
                                className="pointer-events-none absolute top-0 w-[140px] rounded-lg border border-slate-200 bg-white px-2.5 py-2 shadow-md"
                                style={{ left: tooltipLeft }}
                            >
                                <p className="text-[11px] font-semibold text-blue-950 truncate">
                                    {hoverRow.chapter}
                                </p>
                                <div className="mt-1 space-y-0.5 text-[11px] text-slate-600">
                                    <p className="flex items-center justify-between">
                                        <span className="inline-flex items-center gap-1.5">
                                            <span className="w-2 h-2 rounded-full bg-blue-800" />
                                            Completed
                                        </span>
                                        <strong className="font-semibold text-blue-950">{hoverRow.completed}</strong>
                                    </p>
                                    <p className="flex items-center justify-between">
                                        <span className="inline-flex items-center gap-1.5">
                                            <span className="w-2 h-2 rounded-full bg-amber-400" />
                                            Pending
                                        </span>
                                        <strong className="font-semibold text-blue-950">{hoverRow.pending}</strong>
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Selected chapter detail */}
                    {selRow && (
                        <div className="mt-4 flex-1 min-h-0 border-t border-slate-100 pt-4">
                            <div className="flex items-baseline justify-between mb-3">
                                <p className="text-xs font-semibold text-blue-950">{selRow.chapter}</p>
                                <p className="text-[11px] text-slate-500">
                                    {selRow.completed} of {selRow.total} done ({selRow.progress}%)
                                </p>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                                <div>
                                    <p className="text-[11px] font-medium text-slate-500 mb-1.5">
                                        Recently completed
                                    </p>
                                    {selRecent.length === 0 ? (
                                        <p className="text-[11px] text-slate-400">None in the latest list</p>
                                    ) : (
                                        <ul className="divide-y divide-slate-100">
                                            {selRecent.map((m) => (
                                                <li key={m.milestoneId} className="flex items-start gap-2 py-1.5">
                                                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-blue-800 shrink-0" />
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-[12px] text-blue-950 truncate">{m.label}</p>
                                                        <p className="text-[10px] text-slate-400 truncate">
                                                            {m.completedBy?.fullName || m.completedBy?.role || ''}
                                                            {m.completedAt ? ` · ${formatDate(m.completedAt)}` : ''}
                                                        </p>
                                                    </div>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>

                                <div>
                                    <p className="text-[11px] font-medium text-slate-500 mb-1.5">
                                        Pending required
                                    </p>
                                    {selPending.length === 0 ? (
                                        <p className="text-[11px] text-slate-400">None in the latest list</p>
                                    ) : (
                                        <ul className="divide-y divide-slate-100">
                                            {selPending.map((m) => (
                                                <li key={m.milestoneId} className="flex items-center gap-2 py-1.5">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                                                    <p className="text-[12px] text-blue-950 truncate">{m.label}</p>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                </>
            )}
        </div>
    );
};

// ============================
// COMMENTS LIST CARD
// ============================
const CommentsListCard = ({ comments = [] }) => {
    const getInitials = (author) => {
        const f = author?.first_name?.[0] || '';
        const l = author?.last_name?.[0] || '';
        return (f + l).toUpperCase() || '?';
    };

    const getSeverityStyle = (sev) =>
    ({
        info: 'bg-blue-100 text-blue-800 border-blue-200',
        minor: 'bg-yellow-100 text-yellow-800 border-yellow-200',
        major: 'bg-yellow-200 text-yellow-900 border-yellow-300',
        critical: 'bg-rose-100 text-rose-800 border-rose-200',
    }[sev] ||
        'bg-slate-100 text-slate-700 border-slate-200');

    const newCount = comments.filter((c) => isWithinLast7Days(c.createdAt)).length;

    return (
        <div className="bg-white rounded-2xl border border-blue-200 p-5 shadow-md shadow-blue-900/10 h-full flex flex-col">
            <div className="flex items-center justify-between mb-4 shrink-0">
                <div className="flex items-center gap-2">
                    <div className="p-2 bg-blue-100 rounded-lg">
                        <MessageSquare className="w-4 h-4 text-blue-900" />
                    </div>
                    <div>
                        <h3 className="text-sm font-bold text-blue-950">Recent Comments</h3>
                        <p className="text-[10px] text-blue-600/80">
                            Comments linked to your URL tracking
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-1.5">
                    {newCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-full bg-rose-500 text-white shadow-sm">
                            <Sparkles className="w-3 h-3" />
                            {newCount} new
                        </span>
                    )}
                    <span className="text-[10px] font-semibold px-2 py-1 rounded-full bg-blue-100 text-blue-800 border border-blue-200">
                        {comments.length}
                    </span>
                </div>
            </div>

            {comments.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-8 text-center min-h-[280px]">
                    <MessageSquare className="w-10 h-10 text-blue-200 mb-2" />
                    <p className="text-xs font-semibold text-blue-800">No comments yet</p>
                    <p className="text-[10px] text-blue-400">
                        They will appear here when someone comments on the URL tracking.
                    </p>
                </div>
            ) : (
                <ul className="flex-1 overflow-y-auto divide-y divide-blue-100 pr-1 min-h-0">
                    {comments.map((c) => {
                        const isNew = isWithinLast7Days(c.createdAt);

                        return (
                            <li key={c._id} className="py-3 flex items-start gap-3">
                                <div className="w-9 h-9 rounded-full bg-blue-900 text-yellow-300 font-bold text-xs flex items-center justify-center shrink-0">
                                    {getInitials(c.author)}
                                </div>

                                <div className="flex-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-xs font-bold text-blue-950">
                                            {c.author
                                                ? `${c.author.first_name || ''} ${c.author.last_name || ''}`.trim() || 'Unknown'
                                                : 'Unknown User'}
                                        </span>

                                        {isNew && (
                                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider rounded bg-rose-500 text-white shadow-sm animate-pulse">
                                                <Sparkles className="w-2.5 h-2.5" />
                                                New
                                            </span>
                                        )}

                                        {c.author?.role && (
                                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider rounded bg-blue-100 text-blue-800 border border-blue-200">
                                                <Shield className="w-2.5 h-2.5" />
                                                {c.author.role}
                                            </span>
                                        )}
                                        {c.author?.email && (
                                            <span className="inline-flex items-center gap-1 text-[10px] text-blue-500">
                                                <Mail className="w-2.5 h-2.5" />
                                                {c.author.email}
                                            </span>
                                        )}
                                    </div>

                                    <p className="text-xs text-blue-900 mt-1 break-words">
                                        {c.text || <em className="text-blue-400">(no text)</em>}
                                    </p>

                                    <div className="mt-2 p-2 rounded-lg bg-blue-50 border border-blue-200">
                                        <div className="flex items-center gap-1.5 text-[10px] text-blue-600">
                                            <FileText className="w-3 h-3 shrink-0" />
                                            <span className="font-semibold text-blue-950 truncate">
                                                {c.proposedTitle?.title || c.title || 'Untitled'}
                                            </span>
                                            {c.proposedTitle?.status && (
                                                <span className="ml-1 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-blue-100 text-blue-800 uppercase border border-blue-200">
                                                    {c.proposedTitle.status}
                                                </span>
                                            )}
                                        </div>

                                        {c.proposedTitle?.description && (
                                            <p className="mt-1 ml-4 text-[10px] text-blue-600 italic line-clamp-2">
                                                {c.proposedTitle.description}
                                            </p>
                                        )}

                                        {c.urlTracking && (
                                            <div className="flex items-center gap-1.5 mt-1 text-[10px] text-blue-600">
                                                <LinkIcon className="w-3 h-3 shrink-0" />
                                                <span className="font-medium truncate">
                                                    {c.urlTracking.label || c.urlTracking.url || 'Untitled chapter'}
                                                </span>
                                                {c.urlTracking.isCompleted ? (
                                                    <span className="inline-flex items-center gap-0.5 text-blue-700 text-[9px] font-semibold">
                                                        <CheckCircle className="w-2.5 h-2.5" /> Completed
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-0.5 text-rose-600 text-[9px] font-semibold">
                                                        <Clock className="w-2.5 h-2.5" /> In progress
                                                    </span>
                                                )}
                                            </div>
                                        )}

                                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px]">
                                            {c.adviser?.fullName && (
                                                <span className="inline-flex items-center gap-1 text-blue-600">
                                                    <UserCog className="w-2.5 h-2.5" />
                                                    <span className="font-semibold">Adviser:</span> {c.adviser.fullName}
                                                </span>
                                            )}
                                            {c.coAdviser?.fullName && (
                                                <span className="inline-flex items-center gap-1 text-blue-500">
                                                    <UserCircle className="w-2.5 h-2.5" />
                                                    <span className="font-semibold">Co-Adviser:</span> {c.coAdviser.fullName}
                                                </span>
                                            )}
                                            {!c.adviser?.fullName && !c.coAdviser?.fullName && (
                                                <span className="text-blue-400 italic text-[9px]">
                                                    No adviser assigned
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                                        {c.severity && (
                                            <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border ${getSeverityStyle(c.severity)}`}>
                                                {c.severity}
                                            </span>
                                        )}
                                        {c.annotationType && (
                                            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 border border-blue-200">
                                                {c.annotationType}
                                            </span>
                                        )}
                                        {c.isResolved ? (
                                            <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-blue-700">
                                                <CheckCircle className="w-2.5 h-2.5" /> Resolved
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-rose-600">
                                                <AlertCircle className="w-2.5 h-2.5" /> Unresolved
                                            </span>
                                        )}
                                        <span className="inline-flex items-center gap-0.5 text-[9px] text-blue-500">
                                            <Calendar className="w-2.5 h-2.5" />
                                            {formatDate(c.createdAt)}
                                        </span>
                                        {c.groupName && (
                                            <span className="text-[9px] text-blue-400">
                                                • {c.groupName}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
};

// ============================
// TOP COMMENTED URLS CARD
// ============================
const TopCommentedUrlsCard = ({ rows = [], onViewFile }) => {
    if (!rows || rows.length === 0) return null;

    const getFileName = (row) => {
        try {
            const raw = decodeURIComponent((row.url || '').split('/').pop() || '');
            return raw.replace(/^mentorhub_\d+_/, '') || 'document.pdf';
        } catch {
            return 'document.pdf';
        }
    };

    return (
        <div className="bg-white rounded-2xl border border-blue-200 p-5 shadow-md shadow-blue-900/10 h-full flex flex-col">
            <div className="flex items-center justify-between mb-3 shrink-0">
                <div className="flex items-center gap-2">
                    <div className="p-2 bg-blue-100 rounded-lg">
                        <LinkIcon className="w-4 h-4 text-blue-900" />
                    </div>
                    <div>
                        <h3 className="text-sm font-bold text-blue-950">
                            Uploaded Files
                        </h3>
                        <p className="text-[10px] text-blue-600/80">
                            Files with their comment counts
                        </p>
                    </div>
                </div>
                <span className="text-[10px] font-semibold px-2 py-1 rounded-full bg-blue-100 text-blue-800 border border-blue-200">
                    {rows.length}
                </span>
            </div>
            <div className="flex-1 overflow-auto min-h-0">
                <table className="min-w-full text-xs">
                    <thead className="sticky top-0 bg-white z-10">
                        <tr className="text-left text-blue-700 border-b border-blue-200">
                            <th className="py-2 pr-3">File</th>
                            <th className="py-2 pr-3">Group</th>
                            <th className="py-2 pr-3 text-right">Comments</th>
                            <th className="py-2 pr-3 text-right">Unresolved</th>
                            <th className="py-2 text-right">View</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => {
                            const fileName = getFileName(row);
                            return (
                                <tr
                                    key={String(row.urlId)}
                                    className="border-b border-blue-100 last:border-0 hover:bg-yellow-50 transition"
                                >
                                    <td className="py-2 pr-3 max-w-[240px]">
                                        <p className="truncate font-medium text-blue-950" title={fileName}>{fileName}</p>
                                        <p className="truncate text-[10px] text-blue-500" title={row.title}>{row.title}</p>
                                    </td>
                                    <td className="py-2 pr-3 text-blue-800">{row.groupName}</td>
                                    <td className="py-2 pr-3 text-right font-semibold text-blue-950">{row.commentCount}</td>
                                    <td className="py-2 pr-3 text-right text-rose-600 font-semibold">
                                        {row.unresolvedCount}
                                    </td>
                                    <td className="py-2 text-right">
                                        <button
                                            onClick={() => onViewFile?.({ url: row.url, title: row.title, fileName })}
                                            className="p-1.5 rounded-lg bg-blue-100 hover:bg-blue-200 text-blue-900 transition"
                                            title="View file"
                                        >
                                            <Eye className="w-3.5 h-3.5" />
                                        </button>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

// ============================
// MAIN COMPONENT
// ============================
export default function UserDashboard() {
    const { authToken, referredBy, role, first_name, last_name } = useContext(AuthContext);
    const {
        FetchProposedTitles,
        statisticsCards,
        statisticsCharts,
        statisticsLoading,
        statisticsError,
        FetchStatistics,
        RefreshStatistics,
    } = useContext(ProposedTitleContext);

    useContext(StatisticalContext);

    const { advisers, advisersLoading } = useContext(UserDisplayContext);
    const { getGroupDetails, groupDetails, assignAdviserAndCoAdviser } = useContext(GroupContext);
    const { formats } = useContext(FormatContext);

    const [toastMessage, setToastMessage] = useState(null);
    const [showQrModal, setShowQrModal] = useState(false);
    const [selectedUserModal, setSelectedUserModal] = useState(null);

    const [showAdviserModal, setShowAdviserModal] = useState(false);
    const [adviserModalType, setAdviserModalType] = useState('adviser');
    const [selectedAdviserId, setSelectedAdviserId] = useState('');
    const [availableUsers, setAvailableUsers] = useState([]);
    const [isAssigning, setIsAssigning] = useState(false);
    const [assignError, setAssignError] = useState('');
    const [selectedGroup, setSelectedGroup] = useState(null);

    const [fileViewModal, setFileViewModal] = useState({
        open: false,
        url: '',
        title: '',
        fileName: '',
    });

    const isFetching = useRef(false);

    useEffect(() => {
        if (authToken) FetchProposedTitles(1, 10);
    }, [authToken]);

    useEffect(() => {
        if (authToken) FetchStatistics({});
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [authToken]);

    useEffect(() => {
        if (isFetching.current) return;
        if (referredBy) {
            isFetching.current = true;
            getGroupDetails(referredBy).finally(() => {
                isFetching.current = false;
            });
        }
    }, [referredBy]);

    useEffect(() => {
        if (groupDetails && groupDetails.group) setSelectedGroup(groupDetails.group);
    }, [groupDetails]);

    const displayData = useMemo(() => {
        if (groupDetails && groupDetails.group) {
            return {
                group: groupDetails.group,
                referredUsers: groupDetails.referredUsers || [],
                userCount: groupDetails.userCount || 0,
                status: groupDetails.status || 'success',
            };
        }
        return {
            group: {
                _id: '',
                name: 'Loading...',
                referralCode: 'N/A',
                section: { name: 'N/A', subject: { title: 'N/A', createdBy: 'N/A' }, formatID: null },
                memberCount: 0,
                members: [],
                createdAt: '',
                updatedAt: '',
            },
            referredUsers: [],
            userCount: 0,
            status: 'loading',
        };
    }, [groupDetails]);

    // ---------- CHART DATA (from statisticsCharts) ----------
    const commentsByTypeData = useMemo(() => {
        const raw = statisticsCharts?.commentsByType || [];
        return raw.map((d, i) => ({
            label: d.label,
            value: d.count ?? d.value ?? 0,
            color: CHART_PALETTE[i % CHART_PALETTE.length],
        }));
    }, [statisticsCharts]);

    const milestoneStatusData = useMemo(() => {
        const colorMap = { Completed: '#1e3a8a', Pending: '#fbbf24' };
        return (statisticsCharts?.milestoneStatus || []).map((d, i) => ({
            label: d.label,
            value: d.count ?? 0,
            color: colorMap[d.label] || CHART_PALETTE[i % CHART_PALETTE.length],
        }));
    }, [statisticsCharts]);

    const getAdviserFromGroup = useCallback(() => {
        const currentGroup = selectedGroup || displayData.group;
        let adviser = null;
        let coadviser = null;

        if (currentGroup.adviserId) {
            const adviserId = currentGroup.adviserId._id || currentGroup.adviserId;
            adviser = advisers?.find((a) => a._id === adviserId) || null;
            if (!adviser && currentGroup.adviserId._id) adviser = currentGroup.adviserId;
        }
        if (currentGroup.coadviserId) {
            const coadviserId = currentGroup.coadviserId._id || currentGroup.coadviserId;
            coadviser = advisers?.find((a) => a._id === coadviserId) || null;
            if (!coadviser && currentGroup.coadviserId._id) coadviser = currentGroup.coadviserId;
        }
        return { adviser, coadviser };
    }, [selectedGroup, displayData.group, advisers]);

    const getCurrentAdviserDisplay = useCallback(() => {
        const { adviser, coadviser } = getAdviserFromGroup();
        const currentGroup = selectedGroup || displayData.group;

        let adviserDisplay = { exists: false };
        let coadviserDisplay = { exists: false };

        if (adviser) {
            adviserDisplay = {
                exists: true,
                name: `${adviser.first_name || ''} ${adviser.last_name || ''}`.trim() || 'Unknown Adviser',
                username: adviser.username,
                role: adviser.role,
                status: currentGroup?.adviserStatus || 'pending',
                id: adviser._id,
                email: adviser.username || adviser.email,
                _id: adviser._id,
                first_name: adviser.first_name,
                last_name: adviser.last_name,
                adviserStatus: currentGroup?.adviserStatus || 'pending',
            };
        }
        if (coadviser) {
            coadviserDisplay = {
                exists: true,
                name: `${coadviser.first_name || ''} ${coadviser.last_name || ''}`.trim() || 'Unknown Co-Adviser',
                username: coadviser.username,
                role: coadviser.role,
                status: currentGroup?.coadviserStatus || 'pending',
                id: coadviser._id,
                email: coadviser.username || coadviser.email,
                _id: coadviser._id,
                first_name: coadviser.first_name,
                last_name: coadviser.last_name,
                coadviserStatus: currentGroup?.coadviserStatus || 'pending',
            };
        }
        return { adviserDisplay, coadviserDisplay };
    }, [getAdviserFromGroup, selectedGroup, displayData.group]);

    const triggerToast = (msg, type = 'success') => {
        setToastMessage({ msg, type });
        setTimeout(() => setToastMessage(null), 2800);
    };

    const copyToClipboard = (text, label) => {
        navigator.clipboard.writeText(text);
        triggerToast(label || 'Copied to clipboard!');
    };

    const handleViewFile = ({ url, title, fileName }) => {
        setFileViewModal({ open: true, url, title, fileName });
    };

    const handleOpenAdviserModal = (type) => {
        setAdviserModalType(type);
        setShowAdviserModal(true);
        setSelectedAdviserId('');
        setAssignError('');

        const currentGroup = selectedGroup || displayData.group;
        setSelectedGroup(currentGroup);

        if (advisers && advisers.length > 0) {
            const available = advisers.filter((u) => {
                const isCurrentAdviser = currentGroup.adviserId?._id === u._id || currentGroup.adviserId === u._id;
                const isCurrentCoAdviser = currentGroup.coadviserId?._id === u._id || currentGroup.coadviserId === u._id;
                if (type === 'adviser') return !isCurrentAdviser && !isCurrentCoAdviser;
                return !isCurrentCoAdviser && !isCurrentAdviser;
            });
            setAvailableUsers(available);
            if (available.length === 0) {
                setAssignError(`No available ${type === 'adviser' ? 'advisers' : 'co-advisers'} to assign`);
            }
        } else {
            setAvailableUsers([]);
            if (!advisersLoading) setAssignError('No advisers or panelists available');
        }
    };

    const handleCloseAdviserModal = () => {
        setShowAdviserModal(false);
        setAssignError('');
        setSelectedAdviserId('');
        setIsAssigning(false);
    };

    const handleAssignAdviser = async () => {
        if (!selectedAdviserId) {
            setAssignError('Please select an adviser');
            return;
        }
        setIsAssigning(true);
        setAssignError('');
        try {
            const currentGroup = selectedGroup || displayData.group;
            const selectedUser = availableUsers.find((u) => u._id === selectedAdviserId);
            let adviserId = currentGroup.adviserId?._id || currentGroup.adviserId || null;
            let coadviserId = currentGroup.coadviserId?._id || currentGroup.coadviserId || null;

            if (adviserModalType === 'adviser') adviserId = selectedAdviserId;
            else coadviserId = selectedAdviserId;

            const result = await assignAdviserAndCoAdviser(currentGroup._id, adviserId, coadviserId);

            if (result.success) {
                const updatedGroup = {
                    ...currentGroup,
                    adviserId: adviserModalType === 'adviser'
                        ? selectedUser || { _id: selectedAdviserId, first_name: 'Loading...', last_name: '' }
                        : currentGroup.adviserId,
                    coadviserId: adviserModalType === 'coadviser'
                        ? selectedUser || { _id: selectedAdviserId, first_name: 'Loading...', last_name: '' }
                        : currentGroup.coadviserId,
                    adviserStatus: adviserModalType === 'adviser' ? 'pending' : currentGroup.adviserStatus,
                    coadviserStatus: adviserModalType === 'coadviser' ? 'pending' : currentGroup.coadviserStatus,
                };
                setSelectedGroup(updatedGroup);
                triggerToast(`Successfully assigned ${adviserModalType === 'adviser' ? 'Adviser' : 'Co-Adviser'}!`);
                handleCloseAdviserModal();
                if (referredBy) await getGroupDetails(referredBy);
            } else {
                setAssignError(result.message || result.error || 'Failed to assign adviser');
            }
        } catch (error) {
            setAssignError(error.message || 'Failed to assign adviser');
        } finally {
            setIsAssigning(false);
        }
    };

    const handleRemoveAdviser = async (type) => {
        const currentGroup = selectedGroup || displayData.group;
        if (!currentGroup) {
            triggerToast('No group selected', 'error');
            return;
        }
        const confirmMessage = type === 'adviser'
            ? 'Are you sure you want to remove the Adviser?'
            : 'Are you sure you want to remove the Co-Adviser?';
        if (!window.confirm(confirmMessage)) return;

        try {
            let adviserId = currentGroup.adviserId?._id || currentGroup.adviserId || null;
            let coadviserId = currentGroup.coadviserId?._id || currentGroup.coadviserId || null;
            if (type === 'adviser') adviserId = null;
            else coadviserId = null;

            const result = await assignAdviserAndCoAdviser(currentGroup._id, adviserId, coadviserId);
            if (result.success) {
                const updatedGroup = {
                    ...currentGroup,
                    adviserId: adviserId ? currentGroup.adviserId : null,
                    coadviserId: coadviserId ? currentGroup.coadviserId : null,
                    adviserStatus: type === 'adviser' ? null : currentGroup.adviserStatus,
                    coadviserStatus: type === 'coadviser' ? null : currentGroup.coadviserStatus,
                };
                setSelectedGroup(updatedGroup);
                triggerToast(`Successfully removed ${type === 'adviser' ? 'Adviser' : 'Co-Adviser'}`);
                if (referredBy) await getGroupDetails(referredBy);
            } else {
                setAssignError(result.message || result.error || 'Failed to remove adviser');
            }
        } catch (error) {
            setAssignError(error.message || 'Failed to remove adviser');
        }
    };

    const renderAdviserStatusBadge = (status, type) => {
        const statusDisplay = getAdviserStatusDisplay(status);
        return (
            <div className="flex flex-col gap-0.5">
                {statusDisplay.badge}
                {statusDisplay.isPending && (
                    <p className="text-[10px] text-yellow-700">
                        This request is waiting for approval from the approver
                    </p>
                )}
                {statusDisplay.isApproved && (
                    <p className="text-[10px] text-blue-700">
                        {type === 'adviser' ? 'Adviser' : 'Co-adviser'} has been approved and can now manage the group
                    </p>
                )}
                {statusDisplay.isRejected && (
                    <p className="text-[10px] text-rose-700">
                        Request has been rejected. Please contact the approver.
                    </p>
                )}
            </div>
        );
    };

    const handleCopyReferralCode = () => {
        const referralCode = displayData?.group?.referralCode;

        if (!referralCode) {
            copyToClipboard('No referral code available', '⚠️ No referral code to copy');
            return;
        }

        const baseUrl = (
            import.meta.env.VITE_FRONTEND_URL ||
            window.location.origin
        ).replace(/\/$/, '');

        const referralUrl = `${baseUrl}/register?ref=${encodeURIComponent(referralCode)}`;
        copyToClipboard(referralUrl, 'Referral link copied!');
    };

    const { adviserDisplay, coadviserDisplay } = getCurrentAdviserDisplay();

    const hasComments = (statisticsCharts?.recentComments || []).length > 0
        || (statisticsCharts?.commentsByType || []).length > 0;

    return (
        <div className="min-h-screen font-sans bg-gradient-to-b from-blue-100 via-blue-50 to-sky-50 text-blue-950 transition-colors duration-200">
            {/* TOAST */}
            {toastMessage && (
                <div className={`fixed top-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold shadow-2xl shadow-blue-900/20 transition-all duration-300 ${toastMessage.type === 'error'
                    ? 'bg-rose-600 text-white'
                    : 'bg-blue-900 text-white border-l-4 border-yellow-400'
                    }`}>
                    {toastMessage.type === 'error' ? (
                        <AlertCircle className="w-4 h-4" />
                    ) : (
                        <CheckCircle2 className="w-4 h-4 text-yellow-300" />
                    )}
                    <span>{toastMessage.msg}</span>
                </div>
            )}

            {/* ADVISER MODAL */}
            {showAdviserModal && (
                <div
                    className="fixed inset-0 z-[1000] bg-blue-950/60 backdrop-blur-sm flex items-center justify-center animate-fadeIn"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) handleCloseAdviserModal();
                    }}
                >
                    <div className="bg-white rounded-2xl shadow-2xl shadow-blue-900/20 max-w-md w-full mx-4 p-6 border border-blue-200">
                        <div className="flex items-center justify-between mb-4">

                            <div className="flex items-center gap-2">
                                <div className="p-2 bg-blue-100 rounded-lg">
                                    <UserCog className="w-5 h-5 text-blue-900" />
                                </div>
                                <h3 className="text-lg font-bold text-blue-950">
                                    {adviserModalType === 'adviser' ? 'Assign Adviser' : 'Assign Co-Adviser'}
                                </h3>
                            </div>
                            <button
                                onClick={handleCloseAdviserModal}
                                className="p-1 text-blue-400 hover:text-blue-700 hover:bg-blue-100 rounded-lg transition"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <p className="text-sm text-blue-600 mb-4">
                            {adviserModalType === 'adviser'
                                ? 'Select a main adviser to assign to this group. The request will need approval.'
                                : 'Select a co-adviser to assist the main adviser. The request will need approval.'}
                        </p>

                        <div className="mb-4 space-y-2">
                            {adviserDisplay.exists && (
                                <div className="flex items-center justify-between p-3 bg-blue-50 rounded-xl border border-blue-200">
                                    <div className="flex items-center gap-2">
                                        <div className="p-1.5 bg-blue-100 rounded-lg">
                                            <UserCog className="w-4 h-4 text-blue-900" />
                                        </div>
                                        <div>
                                            <p className="text-xs text-blue-500 font-medium uppercase tracking-wider">Main Adviser</p>
                                            <p className="text-sm font-semibold text-blue-950">{adviserDisplay.name}</p>
                                            <div className="mt-1">{renderAdviserStatusBadge(adviserDisplay.status, 'adviser')}</div>
                                        </div>
                                    </div>
                                    {adviserDisplay.status !== 'pending' && (
                                        <button
                                            onClick={() => handleRemoveAdviser('adviser')}
                                            className="p-1.5 text-blue-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                                            title="Remove Adviser"
                                        >
                                            <UserX className="w-4 h-4" />
                                        </button>
                                    )}
                                </div>
                            )}

                            {coadviserDisplay.exists && (
                                <div className="flex items-center justify-between p-3 bg-blue-50 rounded-xl border border-blue-200">
                                    <div className="flex items-center gap-2">
                                        <div className="p-1.5 bg-blue-100 rounded-lg">
                                            <UserCircle className="w-4 h-4 text-blue-900" />
                                        </div>
                                        <div>
                                            <p className="text-xs text-blue-500 font-medium uppercase tracking-wider">Co-Adviser</p>
                                            <p className="text-sm font-semibold text-blue-950">{coadviserDisplay.name}</p>
                                            <div className="mt-1">{renderAdviserStatusBadge(coadviserDisplay.status, 'coadviser')}</div>
                                        </div>
                                    </div>
                                    {coadviserDisplay.status !== 'pending' && (
                                        <button
                                            onClick={() => handleRemoveAdviser('coadviser')}
                                            className="p-1.5 text-blue-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                                            title="Remove Co-Adviser"
                                        >
                                            <UserX className="w-4 h-4" />
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>

                        {assignError && (
                            <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-700">
                                {assignError}
                            </div>
                        )}

                        <div className="mb-4">
                            <label className="block text-sm font-medium text-blue-800 mb-1">
                                Select {adviserModalType === 'adviser' ? 'Adviser' : 'Co-Adviser'}
                            </label>
                            {advisersLoading ? (
                                <div className="flex items-center justify-center py-4">
                                    <Loader2 className="w-5 h-5 animate-spin text-blue-900" />
                                    <span className="ml-2 text-sm text-blue-600">Loading advisers...</span>
                                </div>
                            ) : (
                                <div className="relative">
                                    <select
                                        value={selectedAdviserId}
                                        onChange={(e) => {
                                            setSelectedAdviserId(e.target.value);
                                            setAssignError('');
                                        }}
                                        className="w-full px-4 py-2.5 border border-blue-200 rounded-xl focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 outline-none appearance-none bg-blue-50 text-blue-950"
                                    >
                                        <option value="">Select an adviser...</option>
                                        {availableUsers.length === 0 ? (
                                            <option value="" disabled>No available advisers</option>
                                        ) : (
                                            availableUsers.map((u) => (
                                                <option key={u._id} value={u._id}>
                                                    {u.first_name} {u.last_name}
                                                    {u.username ? ` (${u.username})` : ''}
                                                    {u.role ? ` - ${u.role}` : ''}
                                                </option>
                                            ))
                                        )}
                                    </select>
                                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-400 pointer-events-none" />
                                </div>
                            )}
                            {availableUsers.length === 0 && !advisersLoading && (
                                <p className="text-xs text-blue-500 mt-1">
                                    No advisers or panelists available to assign
                                </p>
                            )}
                        </div>

                        <div className="mb-4 p-3 bg-yellow-50 border border-yellow-300 rounded-lg">
                            <p className="text-xs text-yellow-800 flex items-center gap-1.5">
                                <Hourglass className="w-4 h-4" />
                                <span>Once assigned, this request will need approval before it becomes active.</span>
                            </p>
                        </div>

                        <div className="flex gap-2 mt-6">
                            <button
                                onClick={handleAssignAdviser}
                                disabled={isAssigning || !selectedAdviserId}
                                className="flex-1 px-4 py-2 bg-blue-900 hover:bg-blue-950 text-white font-semibold rounded-xl transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-sm"
                            >
                                {isAssigning ? (
                                    <><Loader2 className="w-4 h-4 animate-spin" /> Assigning...</>
                                ) : (
                                    <><UserPlus className="w-4 h-4" /> Assign {adviserModalType === 'adviser' ? 'Adviser' : 'Co-Adviser'}</>
                                )}
                            </button>
                            <button
                                onClick={handleCloseAdviserModal}
                                className="px-4 py-2 bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 font-semibold rounded-xl transition"
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MAIN CONTENT */}
            <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
                <UserDashboardBanner
                    first_name={first_name}
                    last_name={last_name}
                    role={role}
                    displayData={displayData}
                    adviserDisplay={adviserDisplay}
                    coadviserDisplay={coadviserDisplay}
                    onAssignAdviser={() => handleOpenAdviserModal('adviser')}
                    onAssignCoAdviser={() => handleOpenAdviserModal('coadviser')}
                    onProposeTitle={() =>
                        document.getElementById('proposed-title-section')?.scrollIntoView({ behavior: 'smooth' })
                    }
                    advisers={advisers}
                    advisersLoading={advisersLoading}
                />

                <StatisticalReferredUsersCard
                    userCount={displayData.userCount}
                    referralCode={displayData.group.referralCode}
                    sectionName={displayData.group.section?.name || 'N/A'}
                    subjectTitle={displayData.group.section?.subject?.title || 'N/A'}
                    status={displayData.status}
                    updatedAt={formatDate(displayData.group.updatedAt)}
                    onCopyReferralCode={handleCopyReferralCode}
                    onViewQR={() => setShowQrModal(true)}
                    statisticsCards={statisticsCards}
                    statisticsLoading={statisticsLoading}
                    statisticsError={statisticsError}
                    onRefreshStatistics={() => RefreshStatistics()}
                />

                {statisticsCharts && (
                    <>
                        {/* MILESTONE SUMMARY */}
                        <MilestoneSummaryStrip
                            milestoneStatus={statisticsCharts.milestoneStatus || []}
                            chapterRows={statisticsCharts.milestoneProgressByChapter || []}
                            pendingRequired={statisticsCharts.pendingRequiredMilestones || []}
                        />

                        {/* ROW 1: PIES + CHAPTER PROGRESS */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            <div className="min-h-[280px]">
                                <PieChart
                                    data={milestoneStatusData}
                                    size={170}
                                    thickness={38}
                                    title="Milestone Status"
                                    subtitle="Completed vs pending"
                                />
                            </div>
                            <div className="h-[280px]">
                                <ChapterProgressCard rows={statisticsCharts.milestoneProgressByChapter || []} />
                            </div>
                        </div>

                        {/* ROW 2: COMBINED WAVE GRAPH */}
                        <div>
                            <MilestoneWaveCard
                                chapters={statisticsCharts.milestoneProgressByChapter || []}
                                recent={statisticsCharts.recentlyCompletedMilestones || []}
                                pending={statisticsCharts.pendingRequiredMilestones || []}
                            />
                        </div>

                        {/* ROW 3: FILES */}
                        <div className="h-[420px]">
                            <TopCommentedUrlsCard
                                rows={statisticsCharts.commentsByUrl || []}
                                onViewFile={handleViewFile}
                            />
                        </div>

                        {/* ROW 4: COMMENTS (only when there is comment data) */}
                        {hasComments && (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                <div className="min-h-[280px]">
                                    <PieChart
                                        data={commentsByTypeData}
                                        size={170}
                                        thickness={38}
                                        title="Comments by Type"
                                        subtitle="Distribution of annotation types"
                                    />
                                </div>
                                <div className="h-[480px]">
                                    <CommentsListCard comments={statisticsCharts.recentComments || []} />
                                </div>
                            </div>
                        )}
                    </>
                )}
            </main>

            {/* FOOTER */}
            <footer className="mt-auto bg-blue-900 border-t-4 border-yellow-400 py-4 transition-colors">
                <div className="max-w-7xl mx-auto px-4 text-center text-xs text-blue-200">
                    Academic Group & Referral Management Dashboard &bull; Code: <strong className="text-yellow-300">{displayData.group.referralCode}</strong>
                </div>
            </footer>

            {/* QR MODAL */}
            {showQrModal && (
                <div className="fixed inset-0 z-50 bg-blue-950/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl border border-blue-200 w-full max-w-sm p-6 shadow-2xl shadow-blue-900/30 text-center space-y-4">
                        <h3 className="font-bold text-blue-950">Referral Code QR</h3>
                        <p className="text-xs text-blue-600">
                            Scan to join section <strong>{displayData.group.section?.name || 'N/A'}</strong>
                        </p>
                        <div className="flex justify-center py-2">
                            <div className="p-3 bg-blue-50 border-2 border-yellow-400 rounded-2xl shadow-inner">
                                <QrCode className="w-40 h-40 text-blue-900" />
                            </div>
                        </div>
                        <button
                            onClick={() => setShowQrModal(false)}
                            className="w-full py-2 bg-blue-900 hover:bg-blue-950 text-white font-semibold text-xs rounded-xl transition shadow-sm"
                        >
                            Close
                        </button>
                    </div>
                </div>
            )}

            {/* STUDENT DETAIL MODAL */}
            {selectedUserModal && (
                <div className="fixed inset-0 z-50 bg-blue-950/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl border border-blue-200 w-full max-w-md p-6 shadow-2xl shadow-blue-900/30 space-y-4">
                        <div className="flex justify-between items-start border-b border-blue-100 pb-3">
                            <div className="flex items-center gap-3">
                                <div className="w-12 h-12 rounded-full bg-blue-900 text-yellow-300 font-bold flex items-center justify-center text-lg">
                                    {selectedUserModal.first_name?.[0] || '?'}{selectedUserModal.last_name?.[0] || '?'}
                                </div>
                                <div>
                                    <h3 className="font-bold text-blue-950 text-base">
                                        {`${selectedUserModal.first_name || ''} ${selectedUserModal.middle_name ? selectedUserModal.middle_name + ' ' : ''}${selectedUserModal.last_name || ''} ${selectedUserModal.suffix || ''}`.trim() || 'Unnamed User'}
                                    </h3>
                                    <p className="text-xs text-blue-500">
                                        {selectedUserModal.email || selectedUserModal.username || 'No email'}
                                    </p>
                                </div>
                            </div>
                            <button onClick={() => setSelectedUserModal(null)} className="text-blue-400 hover:text-blue-700 p-1">
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="space-y-2 text-xs">
                            <div className="flex justify-between py-1 border-b border-blue-100">
                                <span className="text-blue-500">User ID:</span>
                                <span className="font-mono text-blue-900">{selectedUserModal.id || selectedUserModal._id}</span>
                            </div>
                            <div className="flex justify-between py-1 border-b border-blue-100">
                                <span className="text-blue-500">Role:</span>
                                <span className="font-semibold text-blue-700 uppercase">{selectedUserModal.role || 'student'}</span>
                            </div>
                            <div className="flex justify-between py-1 border-b border-blue-100">
                                <span className="text-blue-500">Status:</span>
                                <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-semibold">{selectedUserModal.status || 'Active'}</span>
                            </div>
                            <div className="flex justify-between py-1 border-b border-blue-100">
                                <span className="text-blue-500">Referred By Code:</span>
                                <span className="font-mono font-bold text-blue-700">{selectedUserModal.referredBy || displayData.group.referralCode}</span>
                            </div>
                            <div className="flex justify-between py-1">
                                <span className="text-blue-500">Registration Date:</span>
                                <span className="text-blue-900">{formatDate(selectedUserModal.createdAt)}</span>
                            </div>
                        </div>

                        <div className="pt-2">
                            <button
                                onClick={() => setSelectedUserModal(null)}
                                className="w-full py-2 bg-blue-900 hover:bg-blue-950 text-white font-semibold text-xs rounded-xl transition shadow-sm"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* FILE VIEW MODAL */}
            {fileViewModal.open && (
                <div className="fixed inset-0 z-50 bg-blue-950/80 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl border border-blue-200 w-full max-w-5xl max-h-[90vh] flex flex-col shadow-2xl shadow-blue-900/30 overflow-hidden">
                        <div className="p-4 border-b border-blue-200 flex items-center justify-between bg-blue-50">
                            <div className="flex items-center gap-2 min-w-0">
                                <FileText className="w-5 h-5 text-blue-900 shrink-0" />
                                <h3 className="font-bold text-blue-950 truncate" title={fileViewModal.title}>
                                    {fileViewModal.title || 'File Viewer'}
                                </h3>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <a
                                    href={fileViewModal.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-3 py-1 bg-blue-100 hover:bg-blue-200 text-blue-900 text-xs font-semibold rounded-lg transition flex items-center gap-1 shadow-sm"
                                >
                                    <ExternalLink className="w-3.5 h-3.5" /> Open Tab
                                </a>
                                <button
                                    onClick={() => {
                                        if (fileViewModal.url) {
                                            const link = document.createElement('a');
                                            link.href = fileViewModal.url;
                                            link.download = fileViewModal.fileName || 'document.pdf';
                                            document.body.appendChild(link);
                                            link.click();
                                            document.body.removeChild(link);
                                            triggerToast('Download started!');
                                        }
                                    }}
                                    className="px-3 py-1 bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold rounded-lg transition flex items-center gap-1 shadow-sm"
                                >
                                    <Download className="w-3.5 h-3.5" /> Download
                                </button>
                                <button
                                    onClick={() => setFileViewModal({ open: false, url: '', title: '', fileName: '' })}
                                    className="p-1.5 hover:bg-blue-100 rounded-lg transition text-blue-500"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>
                        <div className="flex-1 p-2 bg-blue-50/50 min-h-[500px]">
                            {fileViewModal.url && /\.pdf($|\?)/i.test(fileViewModal.url) ? (
                                <iframe
                                    src={fileViewModal.url}
                                    className="w-full h-[600px] rounded-lg bg-white border border-blue-200"
                                    title="PDF Viewer"
                                />
                            ) : fileViewModal.url && fileViewModal.url.match(/\.(jpeg|jpg|gif|png|webp|svg)$/i) ? (
                                <img
                                    src={fileViewModal.url}
                                    alt={fileViewModal.title || 'File preview'}
                                    className="w-full h-auto max-h-[600px] object-contain bg-white rounded-lg border border-blue-200"
                                />
                            ) : (
                                <div className="flex flex-col items-center justify-center h-full p-8 text-center bg-white rounded-lg border border-blue-200">
                                    <FileText className="w-20 h-20 text-blue-200 mb-4" />
                                    <p className="text-blue-800 font-medium">Preview not available</p>
                                    <p className="text-xs text-blue-500 mt-1">Click Download to save the file</p>
                                    <button
                                        onClick={() => {
                                            if (fileViewModal.url) window.open(fileViewModal.url, '_blank');
                                        }}
                                        className="mt-4 px-4 py-2 bg-blue-900 hover:bg-blue-950 text-white text-sm font-semibold rounded-lg transition shadow-sm"
                                    >
                                        Open in New Tab
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}