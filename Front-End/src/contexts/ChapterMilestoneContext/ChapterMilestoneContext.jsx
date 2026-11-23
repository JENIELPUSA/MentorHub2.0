// src/contexts/ChapterMilestoneContext/ChapterMilestoneContext.jsx

import React, {
    createContext,
    useState,
    useContext,
    useEffect,
    useCallback,
    useMemo,
    useRef,
} from "react";
import axios from "axios";
import { AuthContext } from "../AuthContext";

export const ChapterMilestoneContext = createContext(null);

// ============================================================
// HELPERS
// ============================================================

const is2xx = (res) => !!res && res.status >= 200 && res.status < 300;

const extractError = (error, fallback = "Something went wrong") =>
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    error?.message ||
    fallback;

const unwrap = (res) => res?.data?.data ?? res?.data ?? null;

const getPagination = (res) => ({
    currentPage: res?.data?.currentPage ?? 1,
    totalPages: res?.data?.totalPages ?? 0,
    totalCount: res?.data?.totalCount ?? 0,
    results: res?.data?.results ?? 0,
});

// ============================================================
// PROVIDER
// ============================================================

export const ChapterMilestoneProvider = ({ children }) => {
    const { authToken } = useContext(AuthContext);

    // ==========================================================
    // REFS
    // ==========================================================

    const tokenRef = useRef(authToken);
    tokenRef.current = authToken;

    const mountedRef = useRef(true);
    const pendingRef = useRef(0);
    const lastFetchedToken = useRef(null);

    const listRequestRef = useRef(0);
    const singleRequestRef = useRef(0);
    const publishRequestRef = useRef(0);

    // Cache the last params used to fetch, so mutation syncs
    // hit the SAME filter and don't drop title/group scoping.
    const lastFetchParamsRef = useRef({});

    // ==========================================================
    // STATES
    // ==========================================================

    const [chapterMilestones, setChapterMilestones] = useState([]);
    const [currentMilestone, setCurrentMilestone] = useState(null);
    const [customError, setCustomError] = useState("");
    const [isLoading, setIsLoading] = useState(false);

    // Publish-specific states (kept separate from isLoading so
    // the publish button can be disabled independently).
    const [isPublishing, setIsPublishing] = useState(false);
    const [publishResult, setPublishResult] = useState(null);

    const [pagination, setPagination] = useState({
        currentPage: 1,
        totalPages: 0,
        totalCount: 0,
        results: 0,
    });

    // ==========================================================
    // MOUNT / UNMOUNT
    // ==========================================================

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    // ==========================================================
    // LOADING HANDLER
    // ==========================================================

    const inc = useCallback(() => {
        pendingRef.current += 1;
        if (pendingRef.current === 1 && mountedRef.current) {
            setIsLoading(true);
        }
    }, []);

    const dec = useCallback(() => {
        pendingRef.current = Math.max(0, pendingRef.current - 1);
        if (pendingRef.current === 0 && mountedRef.current) {
            setIsLoading(false);
        }
    }, []);

    // ==========================================================
    // API CONFIGURATION
    // ==========================================================

    const BASE_URL =
        import.meta.env.VITE_REACT_APP_BACKEND_BASEURL || "";

    const API = useMemo(() => {
        if (!BASE_URL) {
            console.error("VITE_REACT_APP_BACKEND_BASEURL is not set");
        }
        return `${BASE_URL}/api/v1/chapter-milestones`;
    }, [BASE_URL]);

    const authConfig = useCallback((extra = {}) => {
        const token = tokenRef.current;
        const headers = {
            ...extra.headers,
            "Cache-Control": "no-cache",
        };
        // Only attach Authorization when we actually have a token.
        if (token) headers.Authorization = `Bearer ${token}`;

        return {
            ...extra,
            withCredentials: true,
            headers,
        };
    }, []);

    // ==========================================================
    // SHARED HELPERS
    // ==========================================================

    const isAuthenticated = useCallback(() => !!tokenRef.current, []);

    const authError = useCallback(
        () => ({ success: false, error: "Not authenticated" }),
        []
    );

    const handleError = useCallback((error, fallback, label) => {
        const msg = extractError(error, fallback);
        console.error(`${label}:`, msg);
        if (mountedRef.current) setCustomError(msg);
        return { success: false, error: msg };
    }, []);

    // Patch a single doc inside chapterMilestones, in place.
    const patchListWithDoc = useCallback((doc) => {
        if (!doc?._id || !mountedRef.current) return;
        setChapterMilestones((prev) => {
            const idx = prev.findIndex((c) => c._id === doc._id);
            if (idx === -1) return [doc, ...prev];
            const next = prev.slice();
            next[idx] = doc;
            return next;
        });
    }, []);

    const removeFromList = useCallback((id) => {
        if (!id || !mountedRef.current) return;
        setChapterMilestones((prev) => prev.filter((c) => c._id !== id));
    }, []);

    // ==========================================================
    // GET ALL
    // ==========================================================

    const fetchChapterMilestones = useCallback(
        async (params = {}) => {
            const requestToken = tokenRef.current;
            if (!requestToken) return authError();

            lastFetchParamsRef.current = { ...params };

            const requestId = ++listRequestRef.current;
            inc();

            try {
                const res = await axios.get(API, authConfig({ params }));

                if (!is2xx(res)) {
                    return { success: false, error: `HTTP ${res?.status}` };
                }

                const list = unwrap(res) || [];

                if (
                    requestToken !== tokenRef.current ||
                    requestId !== listRequestRef.current ||
                    !mountedRef.current
                ) {
                    return { success: true, data: list, stale: true };
                }

                const normalizedList = Array.isArray(list) ? list : [];
                setChapterMilestones(normalizedList);
                setPagination(getPagination(res));
                setCustomError("");

                return { success: true, data: normalizedList };
            } catch (error) {
                if (requestToken !== tokenRef.current) {
                    return { success: false, error: "Authentication changed" };
                }
                return handleError(
                    error,
                    "Error fetching chapter milestones",
                    "Fetch ChapterMilestones Error"
                );
            } finally {
                dec();
            }
        },
        [API, authConfig, inc, dec, authError, handleError]
    );

    // Internal refresh that reuses last params (so mutations
    // stay scoped to title/group).
    const refreshWithLastParams = useCallback(
        () => fetchChapterMilestones(lastFetchParamsRef.current || {}),
        [fetchChapterMilestones]
    );

    // ==========================================================
    // GET SINGLE
    // ==========================================================

    const getSingleChapterMilestone = useCallback(
        async (id) => {
            const requestToken = tokenRef.current;
            if (!requestToken || !id) return authError();

            const requestId = ++singleRequestRef.current;
            inc();

            try {
                const res = await axios.get(`${API}/${id}`, authConfig());
                if (!is2xx(res)) {
                    return { success: false, error: `HTTP ${res?.status}` };
                }

                const data = unwrap(res);

                if (
                    requestToken !== tokenRef.current ||
                    requestId !== singleRequestRef.current ||
                    !mountedRef.current
                ) {
                    return { success: true, data, stale: true };
                }

                setCurrentMilestone(data);
                if (data?._id) patchListWithDoc(data);
                setCustomError("");

                return { success: true, data };
            } catch (error) {
                return handleError(
                    error,
                    "Error fetching milestone",
                    "getSingleChapterMilestone"
                );
            } finally {
                dec();
            }
        },
        [API, authConfig, inc, dec, authError, handleError, patchListWithDoc]
    );

    const refreshMilestone = getSingleChapterMilestone;

    // ==========================================================
    // GET BY TITLE AND CHAPTER
    // ==========================================================

    const getByTitleAndChapter = useCallback(
        async (titleId, chapter) => {
            if (!isAuthenticated()) return authError();
            if (!titleId || !chapter) {
                return {
                    success: false,
                    error: "titleId and chapter are required",
                };
            }

            const requestToken = tokenRef.current;
            inc();

            try {
                const url = `${API}/title/${titleId}/${encodeURIComponent(chapter)}`;
                const res = await axios.get(url, authConfig());
                if (!is2xx(res)) {
                    return { success: false, error: `HTTP ${res?.status}` };
                }

                const data = unwrap(res);
                if (requestToken !== tokenRef.current) {
                    return { success: false, error: "Authentication changed" };
                }

                if (data?._id) patchListWithDoc(data);
                return { success: true, data };
            } catch (error) {
                return handleError(
                    error,
                    "Error fetching milestone",
                    "getByTitleAndChapter"
                );
            } finally {
                dec();
            }
        },
        [API, authConfig, inc, dec, isAuthenticated, authError, handleError, patchListWithDoc]
    );

    // ==========================================================
    // GET SIMPLE
    // ==========================================================

    const getAllChapterMilestonesSimple = useCallback(async () => {
        const requestToken = tokenRef.current;
        if (!requestToken) return { ...authError(), data: [] };

        inc();
        try {
            const res = await axios.get(`${API}/simple`, authConfig());
            if (!is2xx(res)) {
                return {
                    success: false,
                    error: `HTTP ${res?.status}`,
                    data: [],
                };
            }

            const list = unwrap(res) || [];
            if (requestToken !== tokenRef.current) {
                return {
                    success: false,
                    error: "Authentication changed",
                    data: [],
                };
            }

            return {
                success: true,
                data: Array.isArray(list) ? list : [],
            };
        } catch (error) {
            return {
                ...handleError(
                    error,
                    "Error fetching milestones",
                    "getAllChapterMilestonesSimple"
                ),
                data: [],
            };
        } finally {
            dec();
        }
    }, [API, authConfig, inc, dec, authError, handleError]);

    // ==========================================================
    // PUBLISH (synchronize templates -> proposed titles)
    // ==========================================================

    const publishMilestone = useCallback(async () => {
        const requestToken = tokenRef.current;
        if (!requestToken) return authError();

        const requestId = ++publishRequestRef.current;

        if (mountedRef.current) {
            setIsPublishing(true);
            setPublishResult(null);
            setCustomError("");
        }

        inc();
        try {

            const res = await axios.post(`${API}/publish`, {}, authConfig());

            if (!is2xx(res)) {
                return {
                    success: false,
                    error: res?.data?.message || `HTTP ${res?.status}`,
                };
            }

            const summary = res?.data ?? null;

            // Stale guard: token changed, newer publish, or unmounted.
            if (
                requestToken !== tokenRef.current ||
                requestId !== publishRequestRef.current ||
                !mountedRef.current
            ) {
                return { success: true, data: summary, stale: true };
            }

            setPublishResult(summary);

            // Refresh the list with the SAME filters so the UI
            // reflects the newly created/added milestones.
            await refreshWithLastParams();

            return { success: true, data: summary };
        } catch (error) {
            return handleError(
                error,
                "Error publishing milestones",
                "publishMilestone"
            );
        } finally {
            if (requestId === publishRequestRef.current && mountedRef.current) {
                setIsPublishing(false);
            }
            dec();
        }
    }, [API, authConfig, refreshWithLastParams, inc, dec, authError, handleError]);

    const clearPublishResult = useCallback(() => {
        if (mountedRef.current) setPublishResult(null);
    }, []);

    // ==========================================================
    // CREATE
    // ==========================================================

    const createChapterMilestone = useCallback(
        async (values, { silent = false } = {}) => {
            const requestToken = tokenRef.current;
            if (!requestToken) return authError();

            inc();
            try {
                const res = await axios.post(API, values, authConfig());
                if (!is2xx(res)) {
                    return {
                        success: false,
                        error: res?.data?.message || `HTTP ${res?.status}`,
                    };
                }

                const data = unwrap(res);

                if (requestToken !== tokenRef.current || !mountedRef.current) {
                    return { success: true, data, stale: true };
                }

                if (data?._id) {
                    setCurrentMilestone(data);
                    patchListWithDoc(data);
                }
                setCustomError("");

                if (!silent) await refreshWithLastParams();

                return { success: true, data };
            } catch (error) {
                return handleError(
                    error,
                    "Error creating chapter milestone",
                    "createChapterMilestone"
                );
            } finally {
                dec();
            }
        },
        [
            API,
            authConfig,
            refreshWithLastParams,
            inc,
            dec,
            authError,
            handleError,
            patchListWithDoc,
        ]
    );

    const updateChapterMilestone = useCallback(async (chapterId, milestoneId, payload) => {
        try {
            const res = await axios.patch(
                `${API_URL}/api/v1/chapter-milestones/${chapterId}/milestones/${milestoneId}`,
                payload // { label, description, isRequired }
            );

            const updatedDoc = res.data.data;

            setChapterMilestones((prev) =>
                prev.map((c) =>
                    normalizeMongoId(c._id) === normalizeMongoId(updatedDoc._id)
                        ? updatedDoc
                        : c
                )
            );

            return { success: true, data: updatedDoc };
        } catch (err) {
            return {
                success: false,
                error: err.response?.data?.message || err.message,
            };
        }
    }, []);

    // ==========================================================
    // DELETE
    // ==========================================================

    const deleteChapterMilestone = useCallback(
        async (id) => {
            const requestToken = tokenRef.current;
            if (!requestToken || !id) return authError();

            inc();
            try {
                const res = await axios.delete(`${API}/${id}`, authConfig());
                if (!is2xx(res)) {
                    return {
                        success: false,
                        error: res?.data?.message || `HTTP ${res?.status}`,
                    };
                }

                if (requestToken !== tokenRef.current) {
                    return { success: true, stale: true };
                }

                if (mountedRef.current) {
                    setCurrentMilestone((prev) => (prev?._id === id ? null : prev));
                    removeFromList(id);
                }

                await refreshWithLastParams();
                return { success: true };
            } catch (error) {
                return handleError(
                    error,
                    "Error deleting chapter milestone",
                    "deleteChapterMilestone"
                );
            } finally {
                dec();
            }
        },
        [
            API,
            authConfig,
            refreshWithLastParams,
            inc,
            dec,
            authError,
            handleError,
            removeFromList,
        ]
    );

    // ==========================================================
    // RESET
    // ==========================================================

    const resetMilestones = useCallback(
        async (id) => {
            const requestToken = tokenRef.current;
            if (!requestToken || !id) return authError();

            inc();
            try {
                const res = await axios.patch(
                    `${API}/${id}/reset`,
                    {},
                    authConfig()
                );
                if (!is2xx(res)) {
                    return {
                        success: false,
                        error: res?.data?.message || `HTTP ${res?.status}`,
                    };
                }

                const data = unwrap(res);

                if (requestToken !== tokenRef.current || !mountedRef.current) {
                    return { success: true, data, stale: true };
                }

                if (data?._id) {
                    setCurrentMilestone(data);
                    patchListWithDoc(data);
                }

                await refreshWithLastParams();
                return { success: true, data };
            } catch (error) {
                return handleError(
                    error,
                    "Error resetting milestones",
                    "resetMilestones"
                );
            } finally {
                dec();
            }
        },
        [
            API,
            authConfig,
            refreshWithLastParams,
            inc,
            dec,
            authError,
            handleError,
            patchListWithDoc,
        ]
    );

    // ==========================================================
    // MILESTONE ITEM REQUEST HANDLER
    // ==========================================================

    const milestoneItemRequest = useCallback(
        async ({
            id,
            itemId,
            payload = {},
            method = "patch",
            endpoint = "",
            fallback = "Error processing milestone item",
            label = "milestoneItemRequest",
        }) => {
            const requestToken = tokenRef.current;
            if (!requestToken || !id) return authError();
            if (method !== "post" && !itemId) return authError();

            inc();
            try {
                const url = `${API}/${id}${endpoint}`;
                const res = await axios[method](
                    url,
                    ...(method === "delete"
                        ? [authConfig()]
                        : [payload, authConfig()])
                );

                if (!is2xx(res)) {
                    return {
                        success: false,
                        error: res?.data?.message || `HTTP ${res?.status}`,
                    };
                }

                const data = unwrap(res);

                if (requestToken !== tokenRef.current || !mountedRef.current) {
                    return { success: true, data, stale: true };
                }

                if (data?._id) {
                    setCurrentMilestone(data);
                    patchListWithDoc(data);
                }
                setCustomError("");

                return { success: true, data };
            } catch (error) {
                return handleError(error, fallback, label);
            } finally {
                dec();
            }
        },
        [API, authConfig, inc, dec, authError, handleError, patchListWithDoc]
    );

    const addMilestoneItem = useCallback(
        (id, payload) =>
            milestoneItemRequest({
                id,
                payload,
                method: "post",
                endpoint: "/milestones",
                fallback: "Error adding milestone item",
                label: "addMilestoneItem",
            }),
        [milestoneItemRequest]
    );

    const updateMilestoneItem = useCallback(
        (id, itemId, payload) =>
            milestoneItemRequest({
                id,
                itemId,
                payload,
                method: "patch",
                endpoint: `/milestones/${itemId}`,
                fallback: "Error updating milestone item",
                label: "updateMilestoneItem",
            }),
        [milestoneItemRequest]
    );

    const deleteMilestoneItem = useCallback(
        (id, itemId) =>
            milestoneItemRequest({
                id,
                itemId,
                method: "delete",
                endpoint: `/milestones/${itemId}`,
                fallback: "Error deleting milestone item",
                label: "deleteMilestoneItem",
            }),
        [milestoneItemRequest]
    );

    const completeMilestoneItem = useCallback(
        (id, itemId, payload = {}) =>
            milestoneItemRequest({
                id,
                itemId,
                payload,
                method: "patch",
                endpoint: `/milestones/${itemId}/complete`,
                fallback: "Error completing milestone item",
                label: "completeMilestoneItem",
            }),
        [milestoneItemRequest]
    );

    const uncompleteMilestoneItem = useCallback(
        (id, itemId) =>
            milestoneItemRequest({
                id,
                itemId,
                method: "patch",
                endpoint: `/milestones/${itemId}/uncomplete`,
                fallback: "Error uncompleting milestone item",
                label: "uncompleteMilestoneItem",
            }),
        [milestoneItemRequest]
    );

    // ==========================================================
    // CHECKLIST ITEM REQUEST HANDLER
    // ==========================================================

    const checklistItemRequest = useCallback(
        async ({
            id,
            itemId,
            checklistId,
            payload = {},
            method = "patch",
            action = "",
            fallback = "Error processing checklist item",
            label = "checklistItemRequest",
        }) => {
            const requestToken = tokenRef.current;
            if (
                !requestToken ||
                !id ||
                !itemId ||
                (method !== "post" && !checklistId && action !== "add")
            ) {
                return authError();
            }

            inc();
            try {
                const baseUrl = `${API}/${id}/milestones/${itemId}/checklist`;
                const url =
                    action === "add"
                        ? baseUrl
                        : `${baseUrl}/${checklistId}${action ? `/${action}` : ""}`;

                const res = await axios[method](
                    url,
                    ...(method === "delete"
                        ? [authConfig()]
                        : [payload, authConfig()])
                );

                if (!is2xx(res)) {
                    return {
                        success: false,
                        error: res?.data?.message || `HTTP ${res?.status}`,
                    };
                }

                const data = unwrap(res);

                if (requestToken !== tokenRef.current || !mountedRef.current) {
                    return { success: true, data, stale: true };
                }

                if (data?._id) {
                    setCurrentMilestone(data);
                    patchListWithDoc(data);
                }
                setCustomError("");

                return { success: true, data };
            } catch (error) {
                return handleError(error, fallback, label);
            } finally {
                dec();
            }
        },
        [API, authConfig, inc, dec, authError, handleError, patchListWithDoc]
    );

    const addChecklistItem = useCallback(
        (id, itemId, payload) =>
            checklistItemRequest({
                id,
                itemId,
                payload,
                method: "post",
                action: "add",
                fallback: "Error adding checklist item",
                label: "addChecklistItem",
            }),
        [checklistItemRequest]
    );

    const updateChecklistItem = useCallback(
        (id, itemId, checklistId, payload) =>
            checklistItemRequest({
                id,
                itemId,
                checklistId,
                payload,
                method: "patch",
                fallback: "Error updating checklist item",
                label: "updateChecklistItem",
            }),
        [checklistItemRequest]
    );

    const deleteChecklistItem = useCallback(
        (id, itemId, checklistId) =>
            checklistItemRequest({
                id,
                itemId,
                checklistId,
                method: "delete",
                fallback: "Error deleting checklist item",
                label: "deleteChecklistItem",
            }),
        [checklistItemRequest]
    );

    const completeChecklistItem = useCallback(
        (id, itemId, checklistId, payload = {}) =>
            checklistItemRequest({
                id,
                itemId,
                checklistId,
                payload,
                method: "patch",
                action: "complete",
                fallback: "Error completing checklist item",
                label: "completeChecklistItem",
            }),
        [checklistItemRequest]
    );

    const uncompleteChecklistItem = useCallback(
        (id, itemId, checklistId) =>
            checklistItemRequest({
                id,
                itemId,
                checklistId,
                method: "patch",
                action: "uncomplete",
                fallback: "Error uncompleting checklist item",
                label: "uncompleteChecklistItem",
            }),
        [checklistItemRequest]
    );

    // ==========================================================
    // AUTHENTICATION CHANGE
    // ==========================================================

    useEffect(() => {
        if (!authToken) {
            lastFetchedToken.current = null;
            listRequestRef.current += 1;
            singleRequestRef.current += 1;
            publishRequestRef.current += 1;

            setChapterMilestones([]);
            setCurrentMilestone(null);
            setPublishResult(null);
            setIsPublishing(false);
            setPagination({
                currentPage: 1,
                totalPages: 0,
                totalCount: 0,
                results: 0,
            });
            setCustomError("");
            return;
        }

        if (lastFetchedToken.current === authToken) return;
        lastFetchedToken.current = authToken;

        fetchChapterMilestones();
    }, [authToken, fetchChapterMilestones]);

    // ==========================================================
    // CONTEXT VALUE
    // ==========================================================

    const value = useMemo(
        () => ({
            chapterMilestones,
            currentMilestone,
            isLoading,
            pagination,
            customError,
            setCustomError,

            // publish
            isPublishing,
            publishResult,
            publishMilestone,
            clearPublishResult,

            fetchChapterMilestones,
            getSingleChapterMilestone,
            refreshMilestone,
            getByTitleAndChapter,
            getAllChapterMilestonesSimple,

            createChapterMilestone,
            updateChapterMilestone,
            deleteChapterMilestone,
            resetMilestones,

            addMilestoneItem,
            updateMilestoneItem,
            completeMilestoneItem,
            uncompleteMilestoneItem,
            deleteMilestoneItem,

            addChecklistItem,
            updateChecklistItem,
            completeChecklistItem,
            uncompleteChecklistItem,
            deleteChecklistItem,
        }),
        [
            chapterMilestones,
            currentMilestone,
            isLoading,
            pagination,
            customError,

            isPublishing,
            publishResult,
            publishMilestone,
            clearPublishResult,

            fetchChapterMilestones,
            getSingleChapterMilestone,
            refreshMilestone,
            getByTitleAndChapter,
            getAllChapterMilestonesSimple,

            createChapterMilestone,
            updateChapterMilestone,
            deleteChapterMilestone,
            resetMilestones,

            addMilestoneItem,
            updateMilestoneItem,
            completeMilestoneItem,
            uncompleteMilestoneItem,
            deleteMilestoneItem,

            addChecklistItem,
            updateChecklistItem,
            completeChecklistItem,
            uncompleteChecklistItem,
            deleteChecklistItem,
        ]
    );

    return (
        <ChapterMilestoneContext.Provider value={value}>
            {children}
        </ChapterMilestoneContext.Provider>
    );
};

export const useChapterMilestone = () => {
    const context = useContext(ChapterMilestoneContext);
    if (!context) {
        throw new Error(
            "useChapterMilestone must be used inside ChapterMilestoneProvider"
        );
    }
    return context;
};