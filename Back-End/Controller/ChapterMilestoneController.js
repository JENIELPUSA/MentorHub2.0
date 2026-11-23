const mongoose = require("mongoose");
const AsyncErrorHandler = require("../Utils/AsyncErrorHandler");
const ChapterMilestoneModel = require("../Models/ChapterMilestoneSchema");
const ProposedTitleModel = require("../Models/ProposedTitle");
const subjectSchema = require("../Models/SubjectSchema");
const sectionSchema = require("../Models/SectionSchema");
const groupSchema = require("../Models/GroupName");

exports.publishMilestone = AsyncErrorHandler(async (req, res) => {
    try {
        const userId = req.user?._id;
        // ==========================================
        // 1. VALIDATE USER
        // ==========================================
        if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        // ==========================================
        // 2. GET SELECTED PROPOSED TITLE ID
        // ==========================================
        const { proposedTitleId } = req.body;

        let selectedTitleId = null;

        if (
            proposedTitleId &&
            proposedTitleId !== "null" &&
            proposedTitleId !== "undefined"
        ) {
            if (!mongoose.Types.ObjectId.isValid(proposedTitleId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid Proposed Title ID.",
                });
            }

            selectedTitleId = new mongoose.Types.ObjectId(proposedTitleId);
        }

        // ==========================================
        // 3. GET ALL CHAPTER MILESTONES
        // ==========================================
        const allUserMilestones = await ChapterMilestoneModel.find({
            createdBy: userId,
        }).lean();

        // ==========================================
        // 4. SEPARATE TEMPLATE AND PUBLISHED RECORDS
        // ==========================================
        const milestoneTemplates = allUserMilestones.filter(
            item => !item.proposedTitleId
        );

        const publishedMilestones = allUserMilestones.filter(
            item => !!item.proposedTitleId
        );

        console.log("====================================");
        console.log("PUBLISH MILESTONE DEBUG");
        console.log("USER ID:", String(userId));
        console.log(
            "SELECTED TITLE:",
            selectedTitleId ? String(selectedTitleId) : "ALL"
        );
        console.log("TOTAL RECORDS:", allUserMilestones.length);
        console.log("TEMPLATE RECORDS:", milestoneTemplates.length);
        console.log("PUBLISHED RECORDS:", publishedMilestones.length);
        console.log("====================================");

        // ==========================================
        // 5. VALIDATE TEMPLATE
        // ==========================================
        if (!milestoneTemplates.length) {
            return res.status(404).json({
                success: false,
                message: "No Chapter Milestone templates found. Please create your milestone templates first.",
            });
        }

        // ==========================================
        // 6. GET SUBJECTS
        // ==========================================
        const subjects = await subjectSchema.find({
            createdBy: userId,
        })
            .select("_id")
            .lean();

        if (!subjects.length) {
            return res.status(200).json({
                success: true,
                message: "No subjects found.",
                proposedTitleCount: 0,
                templateCount: milestoneTemplates.length,
                createdCount: 0,
                addedCount: 0,
                unchangedCount: 0,
            });
        }

        const subjectIds = subjects.map(item => item._id);

        // ==========================================
        // 7. GET SECTIONS
        // ==========================================
        const sections = await sectionSchema.find({
            subjectId: { $in: subjectIds },
        })
            .select("_id")
            .lean();

        if (!sections.length) {
            return res.status(200).json({
                success: true,
                message: "No sections found.",
                proposedTitleCount: 0,
                templateCount: milestoneTemplates.length,
                createdCount: 0,
                addedCount: 0,
                unchangedCount: 0,
            });
        }

        const sectionIds = sections.map(item => item._id);

        // ==========================================
        // 8. GET GROUPS
        // ==========================================
        const groups = await groupSchema.find({
            sectionId: { $in: sectionIds },
        })
            .select("_id")
            .lean();

        if (!groups.length) {
            return res.status(200).json({
                success: true,
                message: "No groups found.",
                proposedTitleCount: 0,
                templateCount: milestoneTemplates.length,
                createdCount: 0,
                addedCount: 0,
                unchangedCount: 0,
            });
        }

        const groupIds = groups.map(item => item._id);

        // ==========================================
        // 9. GET PROPOSED TITLES
        // ==========================================
        const titleFilter = {
            groupId: { $in: groupIds },
        };

        if (selectedTitleId) {
            titleFilter._id = selectedTitleId;
        }

        const proposedTitles = await ProposedTitleModel.find(titleFilter)
            .select("_id groupId")
            .lean();

        if (!proposedTitles.length) {
            return res.status(200).json({
                success: true,
                message: "No Proposed Titles found.",
                proposedTitleCount: 0,
                templateCount: milestoneTemplates.length,
                createdCount: 0,
                addedCount: 0,
                unchangedCount: 0,
            });
        }

        const proposedTitleIds = proposedTitles.map(
            item => item._id
        );

        // ==========================================
        // 10. GET EXISTING PUBLISHED MILESTONES
        // ==========================================
        const existingMilestones = await ChapterMilestoneModel.find({
            proposedTitleId: { $in: proposedTitleIds },
            createdBy: userId,
        }).lean();

        // ==========================================
        // 11. GROUP EXISTING DOCUMENTS
        // ==========================================
        const existingMap = new Map();

        for (const document of existingMilestones) {
            const key = `${document.proposedTitleId}_${document.chapter}`;

            if (!existingMap.has(key)) {
                existingMap.set(key, []);
            }

            existingMap.get(key).push(document);
        }

        // ==========================================
        // 12. PREPARE BULK OPERATIONS
        // ==========================================
        const operations = [];

        let addedCount = 0;
        let unchangedCount = 0;

        for (const proposedTitle of proposedTitles) {

            for (const template of milestoneTemplates) {

                const key = `${proposedTitle._id}_${template.chapter}`;

                const existingDocuments = existingMap.get(key) || [];

                const templateItems = template.milestones || [];

                // ==========================================
                // 13. NO EXISTING DOCUMENT
                // CREATE NEW PUBLISHED MILESTONE
                // ==========================================
                if (existingDocuments.length === 0) {

                    const newMilestones = [];
                    const templateLabels = new Set();

                    for (const item of templateItems) {

                        const normalizedLabel = item.label
                            ?.trim()
                            .toLowerCase();

                        if (!normalizedLabel) continue;

                        if (templateLabels.has(normalizedLabel)) {
                            continue;
                        }

                        templateLabels.add(normalizedLabel);

                        newMilestones.push({
                            label: item.label,
                            description: item.description || "",
                            isRequired: item.isRequired,
                            status: "Pending",

                            // Published immediately upon copying
                            isPublished: true,

                            completedAt: null,
                            completedBy: null,
                            notes: "",
                            order: item.order,
                        });
                    }

                    if (newMilestones.length === 0) {
                        unchangedCount++;
                        continue;
                    }

                    operations.push({
                        updateOne: {
                            filter: {
                                proposedTitleId: proposedTitle._id,
                                chapter: template.chapter,
                                createdBy: userId,
                            },
                            update: {
                                $setOnInsert: {
                                    proposedTitleId: proposedTitle._id,
                                    groupId: proposedTitle.groupId,
                                    createdBy: userId,
                                    chapter: template.chapter,
                                    milestones: newMilestones,
                                },
                            },
                            upsert: true,
                        },
                    });

                    addedCount += newMilestones.length;

                    continue;
                }

                // ==========================================
                // 14. CHECK EXISTING DOCUMENTS
                // ==========================================
                let hasChanges = false;

                for (const existing of existingDocuments) {

                    const existingLabels = new Set(
                        (existing.milestones || [])
                            .map(item =>
                                item.label?.trim().toLowerCase()
                            )
                            .filter(Boolean)
                    );

                    const missingMilestones = [];

                    // ==========================================
                    // 15. GET MISSING MILESTONES ONLY
                    // ==========================================
                    for (const item of templateItems) {

                        const normalizedLabel = item.label
                            ?.trim()
                            .toLowerCase();

                        if (!normalizedLabel) {
                            continue;
                        }

                        if (existingLabels.has(normalizedLabel)) {
                            continue;
                        }

                        missingMilestones.push({
                            label: item.label,
                            description: item.description || "",
                            isRequired: item.isRequired,
                            status: "Pending",

                            // Published immediately upon copying
                            isPublished: true,

                            completedAt: null,
                            completedBy: null,
                            notes: "",
                            order: item.order,
                        });

                        existingLabels.add(normalizedLabel);
                    }

                    // ==========================================
                    // 16. ADD MISSING MILESTONES ONLY
                    // ==========================================
                    if (missingMilestones.length > 0) {

                        operations.push({
                            updateOne: {
                                filter: {
                                    _id: existing._id,
                                    proposedTitleId: proposedTitle._id,
                                    createdBy: userId,
                                },
                                update: {
                                    $push: {
                                        milestones: {
                                            $each: missingMilestones,
                                        },
                                    },
                                },
                            },
                        });

                        addedCount += missingMilestones.length;
                        hasChanges = true;
                    }
                }

                if (!hasChanges) {
                    unchangedCount++;
                }
            }
        }

        // ==========================================
        // 17. EXECUTE BULK WRITE
        // ==========================================
        let result = {
            upsertedCount: 0,
            modifiedCount: 0,
        };

        if (operations.length > 0) {
            result = await ChapterMilestoneModel.bulkWrite(
                operations,
                { ordered: false }
            );
        }

        // ==========================================
        // 18. RESPONSE
        // ==========================================
        return res.status(200).json({
            success: true,
            message: selectedTitleId
                ? "Milestones successfully published to the selected Proposed Title."
                : "Milestones successfully synchronized to all matching Proposed Titles.",

            userId: String(userId),

            publishingMode: selectedTitleId ? "single" : "all",

            selectedTitleId: selectedTitleId
                ? String(selectedTitleId)
                : null,

            proposedTitleCount: proposedTitles.length,
            templateCount: milestoneTemplates.length,

            createdCount: result.upsertedCount,
            addedCount,
            updatedDocuments: result.modifiedCount,
            unchangedCount,

            totalOperations: operations.length,
        });

    } catch (error) {
        console.error("Publish Milestone Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to publish milestones.",
            error: error.message,
        });
    }
});



const VALID_CHAPTERS = [
    "Chapter 1",
    "Chapter 2",
    "Chapter 3",
    "Chapter 4",
    "Chapter 5",
    "Appendices",
    "Full Manuscript",
    "Others",
];

const VALID_STATUSES = ["Pending", "In Progress", "Completed", "Skipped"];

const toObjectId = (id) =>
    mongoose.Types.ObjectId.isValid(id) ? new mongoose.Types.ObjectId(id) : null;

const resolveCreatorId = (req, titleDoc) =>
    req.user?._id || req.body?.createdBy || titleDoc?.uploadedBy || null;

const mapChecklistItems = (checklist = []) =>
    Array.isArray(checklist)
        ? checklist.map((c, ci) => ({
            ...(c._id ? { _id: c._id } : {}),
            label: typeof c === "string" ? c : c.label,
            description: typeof c === "string" ? "" : c.description || "",
            isRequired: typeof c === "string" ? true : c.isRequired !== false,
            order: typeof c === "string" ? ci + 1 : c.order ?? ci + 1,
            status: typeof c === "string" ? "Pending" : c.status || "Pending",
            notes: typeof c === "string" ? "" : c.notes || "",
            completedAt: c?.completedAt || null,
            completedBy: c?.completedBy || null,
        }))
        : [];

const buildInitialMilestones = (milestones, chapter) => {
    if (Array.isArray(milestones) && milestones.length > 0) {
        return milestones.map((m, i) => ({
            label: m.label,
            description: m.description || "",
            isRequired: m.isRequired !== false,
            order: m.order ?? i + 1,
            status: m.status || "Pending",
            notes: m.notes || "",
            checklist: mapChecklistItems(m.checklist),
        }));
    }

    const template = ProposedTitleModel.MILESTONE_TEMPLATES?.[chapter] || [];
    return template.map((m, i) => ({
        label: m.label,
        description: m.description || "",
        isRequired: m.isRequired !== false,
        order: m.order ?? i + 1,
        status: "Pending",
        notes: m.notes || "",
        checklist: mapChecklistItems(m.checklist),
    }));
};




exports.createChapterMilestone = AsyncErrorHandler(async (req, res, next) => {
    try {
        const { chapter, milestones } = req.body;
        const userId = req.user?._id;

        // 1. Validate user
        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized: userId is required",
            });
        }

        // 2. Validate chapter
        if (!chapter || !VALID_CHAPTERS.includes(chapter)) {
            return res.status(400).json({
                success: false,
                message: `Invalid chapter. Must be one of: ${VALID_CHAPTERS.join(", ")}`,
            });
        }

        // 3. Check if THIS USER already has this chapter published
        const publishedMilestone = await ChapterMilestoneModel.findOne({
            createdBy: userId,
            chapter: chapter,
            proposedTitleId: { $ne: null },
        });

        if (publishedMilestone) {
            return res.status(404).json({
                success: false,
                message: `${chapter} is already published. You are no longer allowed to add milestones.`,
            });
        }

        // 4. Check if THIS USER already created this chapter
        const existingMilestone = await ChapterMilestoneModel.findOne({
            createdBy: userId,
            chapter: chapter,
            proposedTitleId: null,
        });

        if (existingMilestone) {
            return res.status(409).json({
                success: false,
                message: `You already created a milestone template for ${chapter}.`,
            });
        }

        // 5. Create milestone template
        const chapterMilestone = await ChapterMilestoneModel.create({
            proposedTitleId: null,
            groupId: null,
            createdBy: userId,
            chapter: chapter,
            milestones: buildInitialMilestones(milestones, chapter),
        });

        // 6. Success response
        return res.status(201).json({
            success: true,
            message: "Chapter milestone template created successfully.",
            data: chapterMilestone,
        });

    } catch (error) {
        console.error("Error in createChapterMilestone:", error);

        // 7. Handle duplicate key error
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: `You already have a milestone template for ${req.body.chapter}.`,
            });
        }

        return res.status(500).json({
            success: false,
            message: "Failed to create chapter milestone.",
            error: error.message,
        });
    }
});







exports.DisplayChapterMilestones = AsyncErrorHandler(async (req, res) => {
    const userId = req.user._id;
    const role = req.user.role?.toLowerCase().trim();

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, parseInt(req.query.limit, 10) || 10);
    const skip = (page - 1) * limit;

    const { search, chapter, proposedTitleId, groupId } = req.query;

    const matchStage = {};

    // ==========================================
    // ROLE-BASED FILTER
    // ==========================================
    if (role === "subject_instructor") {
        // Subject Instructor: Own records only
        matchStage.createdBy = toObjectId(userId);
    }
    else if (role === "adviser") {
        // Adviser: Display ALL records
        // No createdBy restriction
    }

    // ==========================================
    // SEARCH FILTER
    // ==========================================
    if (search && search.trim()) {
        const regex = {
            $regex: search.trim(),
            $options: "i",
        };

        matchStage.$or = [
            { chapter: regex },
            { "milestones.label": regex },
            { "milestones.description": regex },
            { "milestones.checklist.label": regex },
        ];
    }

    // ==========================================
    // ADDITIONAL FILTERS
    // ==========================================
    if (chapter) {
        matchStage.chapter = chapter;
    }

    if (proposedTitleId) {
        const validTitleId = toObjectId(proposedTitleId);

        if (validTitleId) {
            matchStage.proposedTitleId = validTitleId;
        }
    }

    if (groupId) {
        const validGroupId = toObjectId(groupId);

        if (validGroupId) {
            matchStage.groupId = validGroupId;
        }
    }

    // ==========================================
    // AGGREGATION
    // ==========================================
    const result = await ChapterMilestoneModel.aggregate([
        {
            $match: matchStage,
        },
        {
            $sort: {
                createdAt: -1,
            },
        },
        {
            $facet: {
                data: [
                    { $skip: skip },
                    { $limit: limit },
                    {
                        $project: {
                            _id: 1,
                            proposedTitleId: 1,
                            groupId: 1,
                            createdBy: 1,
                            chapter: 1,
                            milestones: 1,
                            isAllRequiredCompleted: 1,
                            completedCount: 1,
                            totalCount: 1,
                            progressPercentage: 1,
                            createdAt: 1,
                            updatedAt: 1,
                        },
                    },
                ],
                totalCount: [
                    { $count: "count" },
                ],
            },
        },
    ]);

    // ==========================================
    // RESPONSE
    // ==========================================
    const chapterMilestones = result[0]?.data || [];
    const totalCount = result[0]?.totalCount?.[0]?.count || 0;

    return res.status(200).json({
        status: "success",
        currentPage: page,
        totalPages: Math.ceil(totalCount / limit),
        totalCount,
        results: chapterMilestones.length,
        data: chapterMilestones,
    });
});




exports.getSingleChapterMilestone = AsyncErrorHandler(async (req, res) => {
    const chapterMilestone = await ChapterMilestoneModel.findById(req.params.id)
        .populate("proposedTitleId", "title status track groupId")
        .populate("groupId", "name")
        .populate("createdBy", "name email");

    if (!chapterMilestone) {
        return res.status(404).json({ status: "fail", message: "Chapter milestone not found" });
    }

    res.status(200).json({ status: "success", data: chapterMilestone });
});


exports.getChapterMilestoneByTitleAndChapter = AsyncErrorHandler(async (req, res) => {
    try {
        const { titleId, chapter } = req.params;

        const role = req.user.role?.toLowerCase().trim();

        // ==========================================
        // VALIDATE CHAPTER
        // ==========================================
        if (!VALID_CHAPTERS.includes(chapter)) {
            return res.status(400).json({
                status: "fail",
                message: "Invalid chapter",
            });
        }

        // ==========================================
        // CHECK PROPOSED TITLE ID
        // ==========================================
        if (!titleId || titleId === "null" || titleId === "undefined") {
            return res.status(200).json({
                status: "success",
                message: "No proposed title assigned yet",
                data: null,
            });
        }

        if (!mongoose.Types.ObjectId.isValid(titleId)) {
            return res.status(400).json({
                status: "fail",
                message: "Invalid proposed title ID",
            });
        }

        // ==========================================
        // CHECK PROPOSED TITLE
        // ==========================================
        const titleExists = await ProposedTitleModel.findById(titleId);

        if (!titleExists) {
            return res.status(404).json({
                status: "fail",
                message: "Proposed title not found",
                data: null,
            });
        }

        // ==========================================
        // BUILD QUERY
        // ==========================================
        const query = {
            chapter,
            proposedTitleId: new mongoose.Types.ObjectId(titleId),
        };

        // ==========================================
        // ROLE-BASED FILTER
        // ==========================================
        if (role === "subject_instructor") {

            const createdBy = resolveCreatorId(req, titleExists);

            if (!createdBy) {
                return res.status(400).json({
                    status: "fail",
                    message: "Cannot identify milestone creator",
                });
            }

            query.createdBy = createdBy;

        } else if (role === "adviser") {

            // Adviser: Display milestones from ALL creators

        }

        // ==========================================
        // FIND CHAPTER MILESTONE
        // ==========================================
        const chapterMilestone = await ChapterMilestoneModel.findOne(query)
            .sort({ updatedAt: -1, createdAt: -1 })
            .lean();

        // ==========================================
        // FILTER PUBLISHED MILESTONE ITEMS ONLY
        // ==========================================
        if (chapterMilestone) {
            chapterMilestone.milestones = (
                chapterMilestone.milestones || []
            ).filter(item => item.isPublished === true);
        }

        // ==========================================
        // RESPONSE
        // ==========================================
        return res.status(200).json({
            status: "success",
            message: chapterMilestone
                ? "Published chapter milestones found"
                : "No existing chapter milestone found",
            data: chapterMilestone || null,
        });

    } catch (error) {
        console.error("getChapterMilestoneByTitleAndChapter Error:", error);

        return res.status(500).json({
            status: "error",
            message: "Failed to retrieve chapter milestone",
            error: error.message,
        });
    }
});


exports.updateChapterMilestone = AsyncErrorHandler(async (req, res) => {

    const { milestones } = req.body;

    const existingMilestone = await ChapterMilestoneModel.findById(req.params.id);
    if (!existingMilestone) {
        return res.status(404).json({ status: "fail", message: "Chapter milestone not found" });
    }

    if (Array.isArray(milestones)) {
        existingMilestone.milestones = milestones.map((m, i) => ({
            ...(m._id ? { _id: m._id } : {}),
            label: m.label,
            description: m.description || "",
            isRequired: m.isRequired !== false,
            order: m.order ?? i + 1,
            status: m.status || "Pending",
            notes: m.notes || "",
            completedAt: m.completedAt || null,
            completedBy: m.completedBy || null,
            checklist: mapChecklistItems(m.checklist),
        }));
    }

    await existingMilestone.save();

    res.status(200).json({
        status: "success",
        message: "Chapter milestone updated successfully",
        data: existingMilestone,
    });
});

exports.updateMilestoneItem = AsyncErrorHandler(async (req, res) => {
    const { id, itemId } = req.params;

    const chapterMilestone = await ChapterMilestoneModel.findById(id);
    if (!chapterMilestone) {
        return res.status(404).json({ status: "fail", message: "Chapter milestone not found" });
    }

    const item = chapterMilestone.milestones.id(itemId);
    if (!item) {
        return res.status(404).json({ status: "fail", message: "Milestone item not found" });
    }

    const { status, notes, label, description, isRequired, order } = req.body;

    if (status !== undefined) {
        if (!VALID_STATUSES.includes(status)) {
            return res.status(400).json({
                status: "fail",
                message: `Invalid status. Must be one of: ${VALID_STATUSES.join(", ")}`,
            });
        }
        item.status = status;
        if (status === "Completed") {
            item.completedAt = item.completedAt || new Date();
            item.completedBy = req.user?._id || item.completedBy || null;
        } else {
            item.completedAt = null;
            item.completedBy = null;
        }
    }

    if (notes !== undefined) item.notes = notes;
    if (label !== undefined) item.label = label;
    if (description !== undefined) item.description = description;
    if (isRequired !== undefined) item.isRequired = !!isRequired;
    if (order !== undefined) item.order = order;

    await chapterMilestone.save();

    res.status(200).json({
        status: "success",
        message: "Milestone item updated successfully",
        data: chapterMilestone,
    });
});

exports.addMilestoneItem = AsyncErrorHandler(async (req, res, next) => {
    try {
        const userId = req.user?._id;
        if (!userId) {
            return res.status(401).json({ status: "fail", message: "Unauthorized: userId is required" });
        }

        const chapterMilestone = await ChapterMilestoneModel.findById(req.params.id);
        if (!chapterMilestone) {
            return res.status(404).json({ status: "fail", message: "Chapter milestone not found" });
        }

        const { label, description, isRequired, order, notes, checklist } = req.body;

        if (!label || !label.trim()) {
            return res.status(400).json({ status: "fail", message: "label is required" });
        }

        // Fallback kung walang createdBy ang lumang ChapterMilestone document
        if (!chapterMilestone.createdBy) {
            chapterMilestone.createdBy = userId;
        }

        chapterMilestone.milestones.push({
            label: label.trim(),
            description: description || "",
            isRequired: isRequired !== false,
            order: order ?? chapterMilestone.milestones.length + 1,
            notes: notes || "",
            status: "Pending",
            checklist: mapChecklistItems(checklist),
            createdBy: userId,
        });

        await chapterMilestone.save();

        return res.status(201).json({
            status: "success",
            message: "Milestone item added successfully",
            data: chapterMilestone,
        });
    } catch (error) {
        console.error("Error in addMilestoneItem:", error);
        return res.status(500).json({
            status: "error",
            message: "Failed to add milestone item",
            error: error.message,
        });
    }
});

exports.completeMilestoneItem = AsyncErrorHandler(async (req, res) => {
    const { id, itemId } = req.params;

    const chapterMilestone = await ChapterMilestoneModel.findById(id);
    if (!chapterMilestone) {
        return res.status(404).json({ status: "fail", message: "Chapter milestone not found" });
    }

    const item = chapterMilestone.milestones.id(itemId);
    if (!item) {
        return res.status(404).json({ status: "fail", message: "Milestone item not found" });
    }

    item.status = "Completed";
    item.completedAt = new Date();
    item.completedBy = req.user?._id || null;
    if (req.body?.notes) item.notes = req.body.notes;

    await chapterMilestone.save();

    res.status(200).json({
        status: "success",
        message: "Milestone marked completed",
        data: chapterMilestone,
    });
});

exports.uncompleteMilestoneItem = AsyncErrorHandler(async (req, res) => {
    const { id, itemId } = req.params;

    const chapterMilestone = await ChapterMilestoneModel.findById(id);
    if (!chapterMilestone) {
        return res.status(404).json({ status: "fail", message: "Chapter milestone not found" });
    }

    const item = chapterMilestone.milestones.id(itemId);
    if (!item) {
        return res.status(404).json({ status: "fail", message: "Milestone item not found" });
    }

    item.status = "Pending";
    item.completedAt = null;
    item.completedBy = null;

    await chapterMilestone.save();

    res.status(200).json({
        status: "success",
        message: "Milestone marked pending",
        data: chapterMilestone,
    });
});

exports.deleteMilestoneItem = AsyncErrorHandler(async (req, res) => {
    const { id, itemId } = req.params;

    const chapterMilestone = await ChapterMilestoneModel.findById(id);
    if (!chapterMilestone) {
        return res.status(404).json({ status: "fail", message: "Chapter milestone not found" });
    }

    const item = chapterMilestone.milestones.id(itemId);
    if (!item) {
        return res.status(404).json({ status: "fail", message: "Milestone item not found" });
    }

    item.deleteOne();
    await chapterMilestone.save();

    res.status(200).json({
        status: "success",
        message: "Milestone item deleted successfully",
        data: chapterMilestone,
    });
});

exports.resetMilestones = AsyncErrorHandler(async (req, res) => {
    const chapterMilestone = await ChapterMilestoneModel.findById(req.params.id);
    if (!chapterMilestone) {
        return res.status(404).json({ status: "fail", message: "Chapter milestone not found" });
    }

    await chapterMilestone.resetMilestones();

    res.status(200).json({
        status: "success",
        message: "Milestones and checklists reset to Pending",
        data: chapterMilestone,
    });
});

exports.deleteChapterMilestone = AsyncErrorHandler(async (req, res) => {
    // OPTIMIZED: Isang query lang na nagha-hanap at nagde-delete agad
    const deletedMilestone = await ChapterMilestoneModel.findByIdAndDelete(req.params.id);

    // Kung walang nabalik, ibig sabihin hindi nahanap ang ID sa database
    if (!deletedMilestone) {
        return res.status(404).json({
            status: "fail",
            message: "Chapter milestone not found"
        });
    }

    res.status(200).json({
        status: "success",
        message: "Chapter milestone deleted successfully",
        data: {
            milestone: deletedMilestone // Optional: Ibalik yung data ng na-delete para sa frontend/audit
        }
    });
});

exports.getAllChapterMilestonesSimple = AsyncErrorHandler(async (req, res) => {
    const chapterMilestones = await ChapterMilestoneModel.find()
        .select("chapter proposedTitleId progressPercentage isAllRequiredCompleted")
        .sort({ chapter: 1 });

    res.status(200).json({
        status: "success",
        count: chapterMilestones.length,
        data: chapterMilestones,
    });
});

exports.addChecklistItem = AsyncErrorHandler(async (req, res) => {
    const { id, itemId } = req.params;

    const chapterMilestone = await ChapterMilestoneModel.findById(id);
    if (!chapterMilestone) {
        return res.status(404).json({ status: "fail", message: "Chapter milestone not found" });
    }

    const milestone = chapterMilestone.milestones.id(itemId);
    if (!milestone) {
        return res.status(404).json({ status: "fail", message: "Milestone item not found" });
    }

    const { label, description, isRequired, order, notes } = req.body;
    if (!label || !label.trim()) {
        return res.status(400).json({ status: "fail", message: "label is required" });
    }

    milestone.checklist.push({
        label: label.trim(),
        description: description || "",
        isRequired: isRequired !== false,
        order: order ?? milestone.checklist.length + 1,
        notes: notes || "",
        status: "Pending",
    });

    await chapterMilestone.save();

    res.status(201).json({
        status: "success",
        message: "Checklist item added successfully",
        data: chapterMilestone,
    });
});

exports.updateChecklistItem = AsyncErrorHandler(async (req, res) => {
    const { id, itemId, checklistId } = req.params;

    const chapterMilestone = await ChapterMilestoneModel.findById(id);
    if (!chapterMilestone) {
        return res.status(404).json({ status: "fail", message: "Chapter milestone not found" });
    }

    const milestone = chapterMilestone.milestones.id(itemId);
    if (!milestone) {
        return res.status(404).json({ status: "fail", message: "Milestone item not found" });
    }

    const checklist = milestone.checklist.id(checklistId);
    if (!checklist) {
        return res.status(404).json({ status: "fail", message: "Checklist item not found" });
    }

    const { status, notes, label, description, isRequired, order } = req.body;

    if (status !== undefined) {
        if (!VALID_STATUSES.includes(status)) {
            return res.status(400).json({
                status: "fail",
                message: `Invalid status. Must be one of: ${VALID_STATUSES.join(", ")}`,
            });
        }
        checklist.status = status;
        if (status === "Completed") {
            checklist.completedAt = checklist.completedAt || new Date();
            checklist.completedBy = req.user?._id || checklist.completedBy || null;
        } else {
            checklist.completedAt = null;
            checklist.completedBy = null;
            if (milestone.status === "Completed") {
                milestone.status = "In Progress";
                milestone.completedAt = null;
                milestone.completedBy = null;
            }
        }
    }

    if (notes !== undefined) checklist.notes = notes;
    if (label !== undefined) checklist.label = label;
    if (description !== undefined) checklist.description = description;
    if (isRequired !== undefined) checklist.isRequired = !!isRequired;
    if (order !== undefined) checklist.order = order;

    await chapterMilestone.save();

    res.status(200).json({
        status: "success",
        message: "Checklist item updated successfully",
        data: chapterMilestone,
    });
});

exports.completeChecklistItem = AsyncErrorHandler(async (req, res) => {
    const { id, itemId, checklistId } = req.params;

    const chapterMilestone = await ChapterMilestoneModel.findById(id);
    if (!chapterMilestone) {
        return res.status(404).json({ status: "fail", message: "Chapter milestone not found" });
    }

    const milestone = chapterMilestone.milestones.id(itemId);
    if (!milestone) {
        return res.status(404).json({ status: "fail", message: "Milestone item not found" });
    }

    const checklist = milestone.checklist.id(checklistId);
    if (!checklist) {
        return res.status(404).json({ status: "fail", message: "Checklist item not found" });
    }

    checklist.status = "Completed";
    checklist.completedAt = new Date();
    checklist.completedBy = req.user?._id || null;
    if (req.body?.notes) checklist.notes = req.body.notes;

    // Set milestone to In Progress if it was still Pending
    if (milestone.status === "Pending") {
        milestone.status = "In Progress";
    }

    await chapterMilestone.save();

    res.status(200).json({
        status: "success",
        message: "Checklist marked completed",
        data: chapterMilestone,
    });
});

exports.uncompleteChecklistItem = AsyncErrorHandler(async (req, res) => {
    const { id, itemId, checklistId } = req.params;

    const chapterMilestone = await ChapterMilestoneModel.findById(id);
    if (!chapterMilestone) {
        return res.status(404).json({ status: "fail", message: "Chapter milestone not found" });
    }

    const milestone = chapterMilestone.milestones.id(itemId);
    if (!milestone) {
        return res.status(404).json({ status: "fail", message: "Milestone item not found" });
    }

    const checklist = milestone.checklist.id(checklistId);
    if (!checklist) {
        return res.status(404).json({ status: "fail", message: "Checklist item not found" });
    }

    checklist.status = "Pending";
    checklist.completedAt = null;
    checklist.completedBy = null;

    // Revert parent milestone if it was auto-completed
    if (milestone.status === "Completed") {
        milestone.status = "In Progress";
        milestone.completedAt = null;
        milestone.completedBy = null;
    }

    await chapterMilestone.save();

    res.status(200).json({
        status: "success",
        message: "Checklist marked pending",
        data: chapterMilestone,
    });
});

exports.deleteChecklistItem = AsyncErrorHandler(async (req, res) => {
    const { id, itemId, checklistId } = req.params;

    const chapterMilestone = await ChapterMilestoneModel.findById(id);
    if (!chapterMilestone) {
        return res.status(404).json({ status: "fail", message: "Chapter milestone not found" });
    }

    const milestone = chapterMilestone.milestones.id(itemId);
    if (!milestone) {
        return res.status(404).json({ status: "fail", message: "Milestone item not found" });
    }

    const checklist = milestone.checklist.id(checklistId);
    if (!checklist) {
        return res.status(404).json({ status: "fail", message: "Checklist item not found" });
    }

    checklist.deleteOne();
    await chapterMilestone.save();

    res.status(200).json({
        status: "success",
        message: "Checklist item deleted successfully",
        data: chapterMilestone,
    });
});