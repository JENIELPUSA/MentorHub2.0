const AsyncErrorHandler = require("../Utils/AsyncErrorHandler");
const GroupModel = require("../Models/GroupName");
const mongoose = require("mongoose");
const UserLoginSchema = require("../Models/LogInSchema")
const ProposedTitle = require("../Models/ProposedTitle");
const NotificationSchema = require("../Models/NotificationSchema");
const Group = require("../Models/GroupName");
const ChapterMilestoneModel =require ("../Models/ChapterMilestoneSchema")


exports.createGroup = AsyncErrorHandler(async (req, res, next) => {
    const userId = req.user._id;

    const { name, sectionId } = req.body;

    // Basic validation
    if (!name || !sectionId) {
        return res.status(400).json({
            success: false,
            message: "Name and section ID are required",
        });
    }

    try {
        // Check if group name already exists in the same section
        const existingName = await GroupModel.findOne({
            name: { $regex: `^${name.trim()}$`, $options: "i" },
            sectionId
        });

        if (existingName) {
            return res.status(409).json({
                success: false,
                message: `Group name "${name}" already exists in this section.`,
            });
        }

        // =====================================================
        // GET MILESTONE TEMPLATES
        // ONLY SAME CREATED BY
        // =====================================================
        const milestoneTemplates = await ChapterMilestoneModel.find({
            createdBy: userId,
            groupId: null,
            proposedTitleId: null
        })
            .sort({ createdAt: 1 })
            .lean();

        // =====================================================
        // CREATE NEW GROUP
        // =====================================================
        const group = new GroupModel({
            name: name.trim(),
            sectionId
        });

        await group.save();

        // =====================================================
        // DUPLICATE MILESTONES
        // IS PUBLISHED = TRUE IMMEDIATELY
        // =====================================================
        let duplicatedCount = 0;

        if (milestoneTemplates.length > 0) {

            const milestoneDuplicates = milestoneTemplates.map(template => ({

                groupId: group._id,

                createdBy: userId,

                chapter: template.chapter,

                milestones: (template.milestones || []).map(milestone => ({
                    label: milestone.label,
                    description: milestone.description || "",
                    isRequired: milestone.isRequired,
                    status: "Pending",

                    // ALWAYS PUBLISHED WHEN DUPLICATED
                    isPublished: true,

                    completedAt: null,
                    completedBy: null,
                    notes: "",
                    order: milestone.order
                })),

                isAllRequiredCompleted: false,
                completedCount: 0,
                totalCount: (template.milestones || []).length,
                progressPercentage: 0
            }));

            const duplicatedMilestones =
                await ChapterMilestoneModel.insertMany(
                    milestoneDuplicates
                );

            duplicatedCount = duplicatedMilestones.length;

            console.log("====================================");
            console.log("GROUP MILESTONE DUPLICATION");
            console.log("GROUP ID:", String(group._id));
            console.log("CREATED BY:", String(userId));
            console.log("TEMPLATE COUNT:", milestoneTemplates.length);
            console.log("DUPLICATED COUNT:", duplicatedCount);
            console.log("IS PUBLISHED:", true);
            console.log("====================================");
        }

        // =====================================================
        // POPULATE SECTION DETAILS
        // =====================================================
        const populatedGroup = await GroupModel.aggregate([
            {
                $match: {
                    _id: group._id
                }
            },
            {
                $lookup: {
                    from: "sections",
                    localField: "sectionId",
                    foreignField: "_id",
                    as: "sectionDetails"
                }
            },
            {
                $addFields: {
                    sectionId: {
                        $arrayElemAt: ["$sectionDetails", 0]
                    }
                }
            },
            {
                $project: {
                    sectionDetails: 0
                }
            }
        ]);

        // =====================================================
        // RESPONSE
        // =====================================================
        return res.status(201).json({
            success: true,
            message: "Group created successfully",

            data: populatedGroup[0] || group,

            milestoneDuplication: {
                success: true,
                templateCount: milestoneTemplates.length,
                duplicatedCount,
                isPublished: true
            }
        });

    } catch (error) {

        console.error("Error creating group:", error);

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Group name already exists in this section."
            });
        }

        return res.status(500).json({
            success: false,
            message: "Failed to create group",
            error: error.message
        });
    }
});



exports.DisplayGroups = AsyncErrorHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const { search, sectionId, mentorId } = req.query;

    const matchStage = {};

    // Search by name or referral code
    if (search) {
        matchStage.$or = [
            { name: { $regex: search.trim(), $options: "i" } },
            { referralCode: { $regex: search.trim(), $options: "i" } }
        ];
    }

    // Filter by section
    if (sectionId) {
        matchStage.sectionId = new mongoose.Types.ObjectId(sectionId);
    }

    // Filter by mentor (assignedMentor)
    if (mentorId) {
        matchStage.assignedMentor = new mongoose.Types.ObjectId(mentorId);
    }

    const result = await GroupModel.aggregate([
        { $match: matchStage },
        { $sort: { createdAt: -1 } },

        // Lookup for section details
        {
            $lookup: {
                from: "sections",
                localField: "sectionId",
                foreignField: "_id",
                as: "sectionDetails"
            }
        },
        // Lookup for members details
        {
            $lookup: {
                from: "userloginschemas",
                localField: "members",
                foreignField: "_id",
                as: "membersDetails"
            }
        },
        // Lookup for assignedMentor details
        {
            $lookup: {
                from: "userloginschemas",
                localField: "assignedMentor",
                foreignField: "_id",
                as: "mentorDetails"
            }
        },
        // Lookup for adviserId details
        {
            $lookup: {
                from: "userloginschemas",
                localField: "adviserId",
                foreignField: "_id",
                as: "adviserDetails"
            }
        },
        // Lookup for coadviserId details
        {
            $lookup: {
                from: "userloginschemas",
                localField: "coadviserId",
                foreignField: "_id",
                as: "coadviserDetails"
            }
        },
        // Lookup for approvedTitle details
        {
            $lookup: {
                from: "proposedtitles",
                localField: "approvedTitleId",
                foreignField: "_id",
                as: "approvedTitleDetails"
            }
        },
        {
            $addFields: {
                sectionId: { $arrayElemAt: ["$sectionDetails", 0] },
                members: "$membersDetails",
                assignedMentor: { $arrayElemAt: ["$mentorDetails", 0] },
                adviserId: { $arrayElemAt: ["$adviserDetails", 0] },
                coadviserId: { $arrayElemAt: ["$coadviserDetails", 0] },
                approvedTitleId: { $arrayElemAt: ["$approvedTitleDetails", 0] }
            }
        },
        {
            $project: {
                sectionDetails: 0,
                membersDetails: 0,
                mentorDetails: 0,
                adviserDetails: 0,
                coadviserDetails: 0,
                approvedTitleDetails: 0,

                // Exclude sensitive fields from members
                "members.password": 0,
                "members.confirmPassword": 0,
                "members.passwordResetToken": 0,
                "members.passwordResetTokenExpires": 0,
                "members.__v": 0,
                "members.passwordChangedAt": 0,

                // Exclude sensitive fields from mentor
                "mentor.password": 0,
                "mentor.confirmPassword": 0,
                "mentor.passwordResetToken": 0,
                "mentor.passwordResetTokenExpires": 0,
                "mentor.__v": 0,
                "mentor.passwordChangedAt": 0,

                // Exclude sensitive fields from adviser
                "adviserId.password": 0,
                "adviserId.confirmPassword": 0,
                "adviserId.passwordResetToken": 0,
                "adviserId.passwordResetTokenExpires": 0,
                "adviserId.__v": 0,
                "adviserId.passwordChangedAt": 0,

                // Exclude sensitive fields from co-adviser
                "coadviserId.password": 0,
                "coadviserId.confirmPassword": 0,
                "coadviserId.passwordResetToken": 0,
                "coadviserId.passwordResetTokenExpires": 0,
                "coadviserId.__v": 0,
                "coadviserId.passwordChangedAt": 0
            }
        },
        {
            $facet: {
                data: [
                    { $skip: skip },
                    { $limit: limit },
                    {
                        $project: {
                            _id: 1,
                            name: 1,
                            referralCode: 1,
                            sectionId: 1,
                            members: 1,
                            assignedMentor: 1,
                            adviserId: 1,
                            coadviserId: 1,
                            adviserStatus: 1,
                            coadviserStatus: 1,
                            approvedTitleId: 1,
                            createdAt: 1,
                            updatedAt: 1,
                            // Add computed fields for easier use in frontend
                            hasAdviser: { $cond: [{ $ifNull: ["$adviserId", false] }, true, false] },
                            hasCoAdviser: { $cond: [{ $ifNull: ["$coadviserId", false] }, true, false] }
                        }
                    }
                ],
                totalCount: [{ $count: "count" }]
            }
        }
    ]);

    const groups = result[0].data || [];
    const totalCount = result[0].totalCount[0]?.count || 0;

    res.status(200).json({
        status: "success",
        currentPage: page,
        totalPages: Math.ceil(totalCount / limit),
        totalCount,
        results: groups.length,
        data: groups
    });
});


exports.getSingleGroup = AsyncErrorHandler(async (req, res) => {
    try {
        const { referredBy } = req.params;

        // ==========================================
        // 1. GET ALL USERS WITH SAME referredBy
        // ==========================================
        const users = await UserLoginSchema.find({
            referredBy: referredBy
        }).lean();

        if (!users || users.length === 0) {
            return res.status(404).json({
                status: "fail",
                message: "No users found with this referral code",
                referralCode: referredBy
            });
        }

        // ==========================================
        // 2. GET THE referralCode FROM USER
        // ==========================================
        const referralCode = users[0].referredBy;

        // ==========================================
        // 3. FIND GROUP USING referralCode
        // ==========================================
        const group = await Group.findOne({
            referralCode: referralCode
        }).lean();

        // ==========================================
        // 4. GET GROUP ID + LOOKUP ADVISER & CO-ADVISER
        // ==========================================
        const groupId = group?._id || null;

        let proposedTitles = [];

        if (groupId) {
            proposedTitles = await ProposedTitle.find({ groupId })
                .populate({
                    path: 'adviserId',
                    model: 'UserLoginSchema',
                    select: 'first_name last_name middle_name suffix username email role'
                })
                .populate({
                    path: 'coAdviserId',
                    model: 'UserLoginSchema',
                    select: 'first_name last_name middle_name suffix username email role'
                })
                .populate({
                    path: 'uploadedBy',
                    model: 'UserLoginSchema',
                    select: 'first_name last_name middle_name suffix username email role'
                })
                .lean();
        }

        // ==========================================
        // 5. CONVERT MAP FIELDS → PLAIN OBJECTS
        //    (para makita lahat ng fields sa JSON)
        // ==========================================
        const mapToPlainObject = (val) => {
            if (!val) return {};
            if (val instanceof Map) return Object.fromEntries(val);
            if (typeof val === 'object' && !Array.isArray(val)) return val;
            return {};
        };

        proposedTitles = proposedTitles.map((t) => ({
            ...t,
            // Map fields → plain objects (para lumabas sa JSON)
            chapterProgressionApprovals: mapToPlainObject(t.chapterProgressionApprovals),
            chapterProgressionApprovedAt: mapToPlainObject(t.chapterProgressionApprovedAt),
            chapterProgressionApprovedBy: mapToPlainObject(t.chapterProgressionApprovedBy),
        }));

        // ==========================================
        // 6. FORMAT USERS
        // ==========================================
        const formattedUsers = users.map(user => ({
            id: user._id,
            first_name: user.first_name,
            last_name: user.last_name,
            middle_name: user.middle_name,
            suffix: user.suffix,
            username: user.username,
            email: user.username,
            role: user.role,
            status: user.status,
            referredBy: user.referredBy,
            createdAt: user.createdAt,
            updatedAt: user.updatedAt
        }));

        // ==========================================
        // 7. RESPONSE
        // ==========================================
        return res.status(200).json({
            status: "success",
            message: `${users.length} user(s) found with referral code: ${referralCode}`,
            count: users.length,
            data: formattedUsers,
            group: group || null,
            proposedTitles: proposedTitles
        });

    } catch (error) {
        console.error("getSingleGroup Error:", error);

        return res.status(500).json({
            status: "error",
            message: "Something went wrong while getting the group",
            error: error.message
        });
    }
});



exports.getgroupdetails = AsyncErrorHandler(async (req, res) => {
    try {
        const { referredBy } = req.params;

        console.log("referredBy:", referredBy);

        const cleanReferralCode = referredBy
            ? referredBy.toUpperCase().trim()
            : "";

        const groupResult = await GroupModel.aggregate([

            // =====================================================
            // 1. FIND GROUP
            // =====================================================
            {
                $match: {
                    referralCode: cleanReferralCode
                }
            },

            // =====================================================
            // 2. SECTION
            // =====================================================
            {
                $lookup: {
                    from: "sections",
                    localField: "sectionId",
                    foreignField: "_id",
                    as: "section"
                }
            },
            {
                $unwind: {
                    path: "$section",
                    preserveNullAndEmptyArrays: true
                }
            },

            // =====================================================
            // 3. SUBJECT
            // =====================================================
            {
                $lookup: {
                    from: "subjects",
                    localField: "section.subjectId",
                    foreignField: "_id",
                    as: "section.subject"
                }
            },
            {
                $unwind: {
                    path: "$section.subject",
                    preserveNullAndEmptyArrays: true
                }
            },

            // =====================================================
            // 4. FORMAT
            // =====================================================
            {
                $lookup: {
                    from: "formats",
                    localField: "section.subject.formatID",
                    foreignField: "_id",
                    as: "section.subject.formatDetails"
                }
            },
            {
                $unwind: {
                    path: "$section.subject.formatDetails",
                    preserveNullAndEmptyArrays: true
                }
            },

            // =====================================================
            // 5. FORMAT UPLOADER
            // =====================================================
            {
                $lookup: {
                    from: "userloginschemas",
                    localField: "section.subject.formatDetails.uploadedBy",
                    foreignField: "_id",
                    as: "section.subject.formatDetails.uploaderDetails"
                }
            },
            {
                $unwind: {
                    path: "$section.subject.formatDetails.uploaderDetails",
                    preserveNullAndEmptyArrays: true
                }
            },

            // =====================================================
            // 6. MEMBERS
            // =====================================================
            {
                $lookup: {
                    from: "userlogins",
                    localField: "members",
                    foreignField: "_id",
                    as: "membersDetails"
                }
            },

            // =====================================================
            // 7. ASSIGNED MENTORS
            // =====================================================
            {
                $lookup: {
                    from: "userlogins",
                    localField: "assignedMentor",
                    foreignField: "_id",
                    as: "assignedMentorDetails"
                }
            },

            // =====================================================
            // 8. FIND PROPOSED TITLE USING GROUP ID
            // =====================================================
            {
                $lookup: {
                    from: "proposedtitles",
                    let: {
                        currentGroupId: "$_id"
                    },
                    pipeline: [
                        {
                            $match: {
                                $expr: {
                                    $eq: [
                                        "$groupId",
                                        "$$currentGroupId"
                                    ]
                                }
                            }
                        },
                        {
                            $project: {
                                _id: 1,
                                title: 1,
                                groupId: 1,
                                status: 1,
                                titleUrlTracking: 1,
                                createdAt: 1,
                                updatedAt: 1
                            }
                        }
                    ],
                    as: "proposedTitleDetails"
                }
            },

            // =====================================================
            // 9. UNWIND PROPOSED TITLE
            // =====================================================
            {
                $unwind: {
                    path: "$proposedTitleDetails",
                    preserveNullAndEmptyArrays: true
                }
            },

            // =====================================================
            // 10. UNWIND TITLE URL TRACKING
            // =====================================================
            {
                $unwind: {
                    path: "$proposedTitleDetails.titleUrlTracking",
                    preserveNullAndEmptyArrays: true
                }
            },

            // =====================================================
            // 11. MATCH CHAPTER MILESTONE
            //     RETURN ALL CHAPTER MILESTONE DETAILS
            // =====================================================
            {
                $lookup: {
                    from: "chaptermilestones",

                    let: {
                        chapterMilestoneId:
                            "$proposedTitleDetails.titleUrlTracking.chapter_milestone",

                        subMilestoneId:
                            "$proposedTitleDetails.titleUrlTracking.subMilestoneId"
                    },

                    pipeline: [
                        {
                            $match: {
                                $expr: {
                                    $eq: [
                                        "$_id",
                                        "$$chapterMilestoneId"
                                    ]
                                }
                            }
                        },

                        // MATCH THE SPECIFIC SUB-MILESTONE
                        // WITHOUT REMOVING OTHER MILESTONES
                        {
                            $addFields: {
                                matchedMilestone: {
                                    $arrayElemAt: [
                                        {
                                            $filter: {
                                                input: {
                                                    $ifNull: [
                                                        "$milestones",
                                                        []
                                                    ]
                                                },
                                                as: "item",
                                                cond: {
                                                    $eq: [
                                                        "$$item._id",
                                                        "$$subMilestoneId"
                                                    ]
                                                }
                                            }
                                        },
                                        0
                                    ]
                                }
                            }
                        },

                        // RETURN ALL SCHEMA FIELDS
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

                                // SPECIFIC MATCHED MILESTONE
                                matchedMilestone: 1
                            }
                        }
                    ],

                    as: "matchedChapterMilestone"
                }
            },

            // =====================================================
            // 12. BUILD UPLOAD DATA
            // =====================================================
            {
                $addFields: {
                    milestoneUpload: {
                        $cond: [
                            {
                                $and: [
                                    {
                                        $ne: [
                                            "$proposedTitleDetails._id",
                                            null
                                        ]
                                    },
                                    {
                                        $ne: [
                                            "$proposedTitleDetails.titleUrlTracking",
                                            null
                                        ]
                                    }
                                ]
                            },
                            {
                                proposedTitleId:
                                    "$proposedTitleDetails._id",

                                title:
                                    "$proposedTitleDetails.title",

                                chapter:
                                    "$proposedTitleDetails.titleUrlTracking.chapter",

                                chapterMilestoneId:
                                    "$proposedTitleDetails.titleUrlTracking.chapter_milestone",

                                subMilestoneId:
                                    "$proposedTitleDetails.titleUrlTracking.subMilestoneId",

                                milestoneId:
                                    "$proposedTitleDetails.titleUrlTracking.milestoneId",

                                milestoneIds:
                                    "$proposedTitleDetails.titleUrlTracking.milestoneIds",

                                milestoneLabel:
                                    "$proposedTitleDetails.titleUrlTracking.milestoneLabel",

                                url:
                                    "$proposedTitleDetails.titleUrlTracking.url",

                                urls:
                                    "$proposedTitleDetails.titleUrlTracking.urls",

                                fileName:
                                    "$proposedTitleDetails.titleUrlTracking.fileName",

                                remarks:
                                    "$proposedTitleDetails.titleUrlTracking.remarks",

                                // PROPOSED TITLE UPLOAD STATUS
                                status:
                                    "$proposedTitleDetails.titleUrlTracking.status",

                                uploadedBy:
                                    "$proposedTitleDetails.titleUrlTracking.uploadedBy",

                                uploadedAt:
                                    "$proposedTitleDetails.titleUrlTracking.uploadedAt",

                                // MATCHED MILESTONE STATUS
                                milestoneStatus: {
                                    $arrayElemAt: [
                                        "$matchedChapterMilestone.matchedMilestone.status",
                                        0
                                    ]
                                },

                                // COMPLETE CHAPTER MILESTONE DOCUMENT
                                chapterMilestone: {
                                    $arrayElemAt: [
                                        "$matchedChapterMilestone",
                                        0
                                    ]
                                }
                            },
                            null
                        ]
                    }
                }
            },

            // =====================================================
            // 13. GROUP UPLOADS
            // =====================================================
            {
                $group: {
                    _id: "$_id",

                    groupData: {
                        $first: "$$ROOT"
                    },

                    milestoneUploads: {
                        $push: "$milestoneUpload"
                    }
                }
            },

            // =====================================================
            // 14. FILTER NULL UPLOADS
            // =====================================================
            {
                $addFields: {
                    "groupData.milestoneUploads": {
                        $filter: {
                            input: "$milestoneUploads",
                            as: "upload",
                            cond: {
                                $ne: [
                                    "$$upload",
                                    null
                                ]
                            }
                        }
                    }
                }
            },

            // =====================================================
            // 15. RESTORE GROUP ROOT
            // =====================================================
            {
                $replaceRoot: {
                    newRoot: "$groupData"
                }
            },

            // =====================================================
            // 16. FINAL PROJECT
            // =====================================================
            {
                $project: {
                    _id: 1,
                    name: 1,
                    referralCode: 1,
                    approvedTitleId: 1,
                    createdAt: 1,
                    updatedAt: 1,

                    memberCount: {
                        $size: {
                            $ifNull: ["$members", []]
                        }
                    },

                    mentorCount: {
                        $size: {
                            $ifNull: ["$assignedMentor", []]
                        }
                    },

                    section: {
                        _id: "$section._id",
                        name: "$section.name",

                        subject: {
                            _id: "$section.subject._id",
                            title: "$section.subject.title",
                            createdBy: "$section.subject.createdBy",
                            formatID: "$section.subject.formatID",
                            createdAt: "$section.subject.createdAt",
                            updatedAt: "$section.subject.updatedAt",

                            formatDetails: {
                                _id: "$section.subject.formatDetails._id",
                                titleFormat: "$section.subject.formatDetails.titleFormat",
                                description: "$section.subject.formatDetails.description",
                                fileUrl: "$section.subject.formatDetails.fileUrl",
                                type: "$section.subject.formatDetails.type",

                                uploadedBy: {
                                    _id: "$section.subject.formatDetails.uploaderDetails._id",
                                    first_name: "$section.subject.formatDetails.uploaderDetails.first_name",
                                    last_name: "$section.subject.formatDetails.uploaderDetails.last_name",
                                    username: "$section.subject.formatDetails.uploaderDetails.username",
                                    email: "$section.subject.formatDetails.uploaderDetails.username",
                                    role: "$section.subject.formatDetails.uploaderDetails.role",
                                    avatar: "$section.subject.formatDetails.uploaderDetails.avatar"
                                },

                                createdAt: "$section.subject.formatDetails.createdAt",
                                updatedAt: "$section.subject.formatDetails.updatedAt"
                            }
                        }
                    },

                    members: {
                        $map: {
                            input: "$membersDetails",
                            as: "m",
                            in: {
                                _id: "$$m._id",
                                first_name: "$$m.first_name",
                                last_name: "$$m.last_name",
                                email: "$$m.username",
                                avatar: "$$m.avatar"
                            }
                        }
                    },

                    assignedMentor: {
                        $map: {
                            input: "$assignedMentorDetails",
                            as: "mentor",
                            in: {
                                _id: "$$mentor._id",
                                first_name: "$$mentor.first_name",
                                last_name: "$$mentor.last_name",
                                email: "$$mentor.username",
                                avatar: "$$mentor.avatar"
                            }
                        }
                    },

                    milestoneUploads: 1
                }
            }
        ]);

        // =========================================================
        // 17. GET REFERRED USERS
        // =========================================================
        const users = await UserLoginSchema.find({
            referredBy: cleanReferralCode
        });

        if (
            (!groupResult || groupResult.length === 0) &&
            (!users || users.length === 0)
        ) {
            return res.status(404).json({
                status: "fail",
                message: "No group or users found with this referral code",
                referralCode: referredBy
            });
        }

        // =========================================================
        // 18. FORMAT USERS
        // =========================================================
        const formattedUsers = users.map(user => ({
            id: user._id,
            first_name: user.first_name,
            last_name: user.last_name,
            middle_name: user.middle_name,
            suffix: user.suffix,
            username: user.username,
            email: user.username,
            role: user.role,
            status: user.status,
            referredBy: user.referredBy,
            avatar: user.avatar || {
                url: "",
                public_id: ""
            },
            createdAt: user.createdAt,
            updatedAt: user.updatedAt
        }));

        // =========================================================
        // 19. RESPONSE
        // =========================================================
        return res.status(200).json({
            status: "success",
            message: `Group details and referred users retrieved for code: ${cleanReferralCode}`,
            userCount: formattedUsers.length,
            group: groupResult.length > 0
                ? groupResult[0]
                : null,
            referredUsers: formattedUsers
        });

    } catch (error) {
        console.error("getgroupdetails error:", error);

        return res.status(500).json({
            status: "error",
            message: "Failed to retrieve group details",
            error: error.message
        });
    }
});



exports.updateGroup = AsyncErrorHandler(async (req, res) => {
    const { name, referralCode, sectionId, members, assignedMentor, approvedTitleId } = req.body;

    const existingGroup = await GroupModel.findById(req.params.id);
    if (!existingGroup) {
        return res.status(404).json({
            status: "fail",
            message: "Group not found",
        });
    }

    // Check if referral code already exists (if changing)
    if (referralCode && referralCode !== existingGroup.referralCode) {
        const codeExists = await GroupModel.findOne({
            referralCode,
            _id: { $ne: req.params.id }
        });
        if (codeExists) {
            return res.status(400).json({
                status: "fail",
                message: "Referral code already exists",
            });
        }
    }

    // Check if name already exists in the same section (if changing)
    if (name && name !== existingGroup.name && sectionId) {
        const nameExists = await GroupModel.findOne({
            name,
            sectionId,
            _id: { $ne: req.params.id }
        });
        if (nameExists) {
            return res.status(400).json({
                status: "fail",
                message: "A group with this name already exists in this section",
            });
        }
    }

    const group = await GroupModel.findByIdAndUpdate(
        req.params.id,
        {
            name,
            referralCode,
            sectionId,
            members,
            assignedMentor,
            approvedTitleId
        },
        {
            new: true,
            runValidators: true,
        }
    );

    // Populate the updated group
    const populatedResult = await GroupModel.aggregate([
        { $match: { _id: group._id } },
        {
            $lookup: {
                from: "sections",
                localField: "sectionId",
                foreignField: "_id",
                as: "sectionDetails"
            }
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "members",
                foreignField: "_id",
                as: "membersDetails"
            }
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "assignedMentor",
                foreignField: "_id",
                as: "mentorDetails"
            }
        },
        {
            $lookup: {
                from: "proposedtitles",
                localField: "approvedTitleId",
                foreignField: "_id",
                as: "approvedTitleDetails"
            }
        },
        {
            $addFields: {
                sectionId: { $arrayElemAt: ["$sectionDetails", 0] },
                members: "$membersDetails",
                assignedMentor: "$mentorDetails",
                approvedTitleId: { $arrayElemAt: ["$approvedTitleDetails", 0] }
            }
        },
        {
            $project: {
                sectionDetails: 0,
                membersDetails: 0,
                mentorDetails: 0,
                approvedTitleDetails: 0,
                "members.password": 0,
                "members.confirmPassword": 0,
                "members.passwordResetToken": 0,
                "members.passwordResetTokenExpires": 0,
                "members.__v": 0,
                "members.passwordChangedAt": 0,
                "mentor.password": 0,
                "mentor.confirmPassword": 0,
                "mentor.passwordResetToken": 0,
                "mentor.passwordResetTokenExpires": 0,
                "mentor.__v": 0,
                "mentor.passwordChangedAt": 0
            }
        }
    ]);

    res.status(200).json({
        status: "success",
        message: "Group updated successfully",
        data: populatedResult[0] || group,
    });
});


exports.Approved_and_Reject = AsyncErrorHandler(async (req, res) => {
    try {
        const { referralCode } = req.params;
        const { status } = req.body;
        const userId = req.user?._id;

        // =========================================================
        // VALIDATIONS
        // =========================================================
        if (!userId) {
            return res.status(400).json({
                status: "fail",
                message: "userId is required.",
            });
        }

        if (!status) {
            return res.status(400).json({
                status: "fail",
                message: "Status is required.",
            });
        }

        if (!["confirm", "rejected"].includes(status)) {
            return res.status(400).json({
                status: "fail",
                message: "Status must be either confirm or rejected.",
            });
        }

        if (!referralCode || !referralCode.trim()) {
            return res.status(400).json({
                status: "fail",
                message: "Referral code is required.",
            });
        }

        // =========================================================
        // FIND GROUP
        // =========================================================
        const existingGroup = await GroupModel.findOne({
            referralCode: referralCode.toUpperCase().trim(),
        });

        if (!existingGroup) {
            return res.status(404).json({
                status: "fail",
                message: "Group not found.",
            });
        }

        // =========================================================
        // DETERMINE ACTOR + UPDATE STATUS
        // =========================================================
        let actorRole = null;

        if (
            existingGroup.adviserId &&
            existingGroup.adviserId.toString() === userId.toString()
        ) {
            existingGroup.adviserStatus = status;
            actorRole = "adviser";
        } else if (
            existingGroup.coadviserId &&
            existingGroup.coadviserId.toString() === userId.toString()
        ) {
            existingGroup.coadviserStatus = status;
            actorRole = "co-adviser";
        } else {
            return res.status(403).json({
                status: "fail",
                message:
                    "The provided userId is not the adviser or co-adviser of this group.",
            });
        }

        await existingGroup.save();

        // =========================================================
        // ✅ NOTIFY — SAME LOGIC AS createProposedTitle
        //    Recipients: role === "subject_instructor" + role === "student"
        //    via UserLoginSchema (referredBy = group.referralCode)
        // =========================================================
        try {
            const io = req.app.get("io");

            console.log("════════════════════════════════════════");
            console.log("📬 [NOTIFY] APPROVED/REJECT DEBUG");
            console.log("────────────────────────────────────────");
            console.log("🆔 groupId:", existingGroup._id);
            console.log("📛 groupName:", existingGroup.name || "(not found)");
            console.log("🔑 referralCode:", existingGroup.referralCode);
            console.log("🎭 actorRole:", actorRole);
            console.log("📊 status:", status);

            const referralCodeValue = existingGroup.referralCode || null;

            // -------------------------------------------------------
            // 1) COLLECT RECIPIENTS — Student + Subject Instructor ONLY
            // -------------------------------------------------------
            const recipientIds = new Set();

            if (referralCodeValue) {
                // (a) subject_instructor(s) attached sa referralCode
                const subjectInstructors = await UserLoginSchema.find({
                    referredBy: referralCodeValue,
                    role: "subject_instructor",
                    status: "Active",
                }).select("_id username first_name last_name");

                console.log("────────────────────────────────────────");
                console.log(
                    `👨‍🏫 Subject Instructors matched: ${subjectInstructors.length}`
                );
                subjectInstructors.forEach((u, i) => {
                    console.log(
                        `   ${i + 1}. ${u._id} | ${u.username} | ${u.first_name} ${u.last_name}`
                    );
                    recipientIds.add(u._id.toString());
                });

                // (b) student(s) attached sa referralCode
                const students = await UserLoginSchema.find({
                    referredBy: referralCodeValue,
                    role: "student",
                    status: "Active",
                }).select("_id username first_name last_name");

                console.log("────────────────────────────────────────");
                console.log(`🎓 Students matched: ${students.length}`);
                students.forEach((u, i) => {
                    console.log(
                        `   ${i + 1}. ${u._id} | ${u.username} | ${u.first_name} ${u.last_name}`
                    );
                    recipientIds.add(u._id.toString());
                });
            } else {
                console.log("⚠️  Walang referralCode — walang recipients");
            }

            console.log("────────────────────────────────────────");
            console.log(`🎯 TOTAL SPECIFIC RECIPIENTS: ${recipientIds.size}`);
            console.log("📋 Final IDs:", [...recipientIds]);

            // -------------------------------------------------------
            // 2) INSERT + EMIT (per specific user)
            // -------------------------------------------------------
            if (recipientIds.size > 0) {
                const isConfirm = status === "confirm";

                const notifTitle = isConfirm
                    ? "Group Adviser Confirmed"
                    : "Group Adviser Rejected";

                const notifMessage = isConfirm
                    ? `${actorRole === "adviser" ? "Adviser" : "Co-adviser"} confirmed for group "${existingGroup.name || existingGroup.referralCode}".`
                    : `${actorRole === "adviser" ? "Adviser" : "Co-adviser"} rejected for group "${existingGroup.name || existingGroup.referralCode}".`;

                const notifType = isConfirm ? "GroupConfirmed" : "GroupRejected";
                const notifPriority = isConfirm ? "Normal" : "High";
                const notifActionUrl = `/groups/${existingGroup._id}`;

                const notifications = [...recipientIds].map((rid) => ({
                    groupId: existingGroup._id,
                    recipient: [rid],
                    uploadedBy: [userId],
                    type: notifType,
                    title: notifTitle,        // ✅ pareho sa socket
                    message: notifMessage,    // ✅ pareho sa socket
                    referenceId: existingGroup._id,
                    referenceModel: "Group",
                    actionUrl: notifActionUrl,
                    priority: notifPriority,
                    metadata: {
                        groupId: existingGroup._id,
                        referralCode: existingGroup.referralCode,
                        actorRole,
                        actorId: userId,
                        status, // "confirm" | "rejected"
                    },
                    isRead: false,
                }));

                const saved = await NotificationSchema.insertMany(notifications);
                console.log(`✅ [NOTIFY] Inserted ${saved.length} notifications`);

                // -----------------------------------------------------
                // SOCKET — parehong message, specific user room
                // -----------------------------------------------------
                try {
                    if (io) {
                        saved.forEach((notif) => {
                            const targetRoom = `user:${notif.recipient[0]}`;
                            io.to(targetRoom).emit("notification:new", {
                                data: notif,
                                // ✅ Pareho sa DB
                                title: notifTitle,
                                message: notifMessage,
                                type: notifType,
                                priority: notifPriority,
                                actionUrl: notifActionUrl,
                                referenceId: existingGroup._id,
                                referenceModel: "Group",
                                // Extra context
                                groupId: existingGroup._id,
                                referralCode: existingGroup.referralCode,
                                actorRole,
                                status,
                                createdBy: {
                                    userId: req.user?._id,
                                    role: req.user?.role,
                                    username: req.user?.username,
                                },
                                timestamp: new Date(),
                            });
                            console.log(
                                `📡 [SOCKET] Emitted → ${targetRoom} | "${notifMessage}"`
                            );
                        });
                    } else {
                        console.warn("⚠️  Walang io instance — skip socket emit");
                    }
                } catch (socketErr) {
                    console.error(
                        "[SOCKET] Approved_and_Reject emit error:",
                        socketErr.message
                    );
                }
            } else {
                console.log("⚠️  Walang recipients — walang notification na na-save");
            }

            console.log("════════════════════════════════════════\n");
        } catch (notifyErr) {
            console.error("[NOTIFY] Approved_and_Reject error:", notifyErr);
        }

        // =========================================================
        // RESPONSE
        // =========================================================
        return res.status(200).json({
            status: "success",
            message: `${actorRole === "adviser" ? "Adviser" : "Co-adviser"
                } status successfully updated to ${status}.`,
            data: {
                groupId: existingGroup._id,
                referralCode: existingGroup.referralCode,
                userId,
                role: actorRole,
                adviserStatus: existingGroup.adviserStatus,
                coadviserStatus: existingGroup.coadviserStatus,
            },
        });
    } catch (error) {
        console.error("Error in Approved_and_Reject:", error);

        return res.status(500).json({
            status: "error",
            message: "An error occurred while updating the group status.",
            error: error.message,
        });
    }
});


exports.AssignAdviserandCoAdviser = AsyncErrorHandler(async (req, res) => {
    const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const { adviserId, coadviserId } = req.body;
    const groupId = req.params.id;

    console.log(`\n🚀 [${requestId}] AssignAdviserandCoAdviser START`);
    console.log(`📥 [${requestId}] Body:`, { adviserId, coadviserId, groupId });

    // ==========================================
    // 1. VALIDATE groupId
    // ==========================================
    if (!groupId) {
        console.log(`❌ [${requestId}] groupId is missing!`);
        return res.status(400).json({
            status: "fail",
            message: "Group ID is required",
        });
    }

    // ==========================================
    // 2. BLOCK: same user as adviser & co-adviser
    // ==========================================
    if (
        adviserId && coadviserId &&
        adviserId !== 'null' && coadviserId !== 'null' &&
        adviserId.toString() === coadviserId.toString()
    ) {
        console.log(`❌ [${requestId}] Same user cannot be both Adviser and Co-Adviser`);
        return res.status(400).json({
            status: "fail",
            message: "The same user cannot be both Adviser and Co-Adviser.",
        });
    }

    // ==========================================
    // 3. FIND GROUP
    // ==========================================
    const group = await GroupModel.findById(groupId);
    if (!group) {
        console.log(`❌ [${requestId}] Group not found: ${groupId}`);
        return res.status(404).json({
            status: "fail",
            message: "Group not found",
        });
    }

    // ==========================================
    // 4. TRACK CHANGES
    // ==========================================
    const previousAdviserId = group.adviserId ? group.adviserId.toString() : null;
    const previousCoAdviserId = group.coadviserId ? group.coadviserId.toString() : null;

    let adviserAssigned = null;
    let coAdviserAssigned = null;
    let adviserRemoved = false;
    let coAdviserRemoved = false;

    // ==========================================
    // 5. VALIDATE & SET ADVISER
    // ==========================================
    if (adviserId) {
        console.log(`🔍 [${requestId}] Checking adviser: ${adviserId}`);
        const adviserExists = await UserLoginSchema.findById(adviserId);
        if (!adviserExists) {
            console.log(`❌ [${requestId}] Adviser not found: ${adviserId}`);
            return res.status(404).json({
                status: "fail",
                message: "Adviser not found",
            });
        }
        console.log(`✅ [${requestId}] Adviser exists: ${adviserExists.first_name} ${adviserExists.last_name}`);

        group.adviserId = adviserId;
        adviserAssigned = adviserExists;

    } else if (adviserId === null || adviserId === 'null') {
        group.adviserId = null;
        adviserRemoved = !!previousAdviserId;
    }

    // ==========================================
    // 6. VALIDATE & SET CO-ADVISER
    // ==========================================
    if (coadviserId) {
        console.log(`🔍 [${requestId}] Checking co-adviser: ${coadviserId}`);
        const coadviserExists = await UserLoginSchema.findById(coadviserId);
        if (!coadviserExists) {
            console.log(`❌ [${requestId}] Co-adviser not found: ${coadviserId}`);
            return res.status(404).json({
                status: "fail",
                message: "Co-adviser not found",
            });
        }
        console.log(`✅ [${requestId}] Co-adviser exists: ${coadviserExists.first_name} ${coadviserExists.last_name}`);

        group.coadviserId = coadviserId;
        coAdviserAssigned = coadviserExists;

    } else if (coadviserId === null || coadviserId === 'null') {
        group.coadviserId = null;
        coAdviserRemoved = !!previousCoAdviserId;
    }

    console.log(`📝 [${requestId}] Updated group data:`, {
        adviserId: group.adviserId,
        coadviserId: group.coadviserId,
    });

    // ==========================================
    // 7. SAVE GROUP
    // ==========================================
    await group.save();
    console.log(`✅ [${requestId}] Group updated successfully: ${group.name}`);

    // ==========================================
    // 8. BUILD NOTIFICATIONS
    // ==========================================
    const notificationsToCreate = [];
    const uploaderId = req.user?._id || req.userId;
    const uploaderIdStr = uploaderId ? uploaderId.toString() : null;
    const groupName = group.name || "the group";

    if (!uploaderId) {
        console.warn(`⚠️ [${requestId}] uploaderId is missing — notifications may fail validation.`);
    }

    // 🔥 HELPER: check kung subject_instructor ang role ng isang user doc
    const isSubjectInstructor = (userDoc) => {
        if (!userDoc) return false;
        const role = (userDoc.role || "").toString().trim().toLowerCase();
        return role === "subject_instructor" || role === "subject instructor";
    };

    // 🔥 HELPER: fetch role ng isang user by ID (para sa previous adviser/co-adviser)
    const getRoleById = async (userId) => {
        try {
            const user = await UserLoginSchema.findById(userId).select("role");
            return user?.role || null;
        } catch (e) {
            console.warn(`⚠️ [${requestId}] Could not fetch role for ${userId}:`, e.message);
            return null;
        }
    };

    // 🔥 HELPER: check kung subject_instructor ang role string
    const isSubjectInstructorRole = (roleStr) => {
        const role = (roleStr || "").toString().trim().toLowerCase();
        return role === "subject_instructor" || role === "subject instructor";
    };

    // --- Bagong Adviser na na-assign ---
    if (adviserAssigned) {
        if (isSubjectInstructor(adviserAssigned)) {
            console.log(`ℹ️ [${requestId}] Skipping adviser notification — user is subject_instructor.`);
        } else {
            const isReassignment =
                previousAdviserId && previousAdviserId !== adviserAssigned._id.toString();

            notificationsToCreate.push({
                groupId: group._id,
                recipient: [adviserAssigned._id],  // ✅ SPECIFIC ADVISER LANG
                uploadedBy: [uploaderId],
                type: isReassignment ? "Reminder" : "Information",
                title: isReassignment
                    ? "You have been reassigned as Adviser"
                    : "You have been assigned as Adviser",
                message: `You are now the ${isReassignment ? "new " : ""}adviser of "${groupName}".`,
                referenceId: group._id,
                referenceModel: "Group",
                actionUrl: `/groups/${group._id}`,
                priority: "High",
                metadata: {
                    role: "Adviser",
                    previousAdviserId: previousAdviserId || null,
                    groupName,
                    requestId,
                },
            });
        }
    }

    // --- Bagong Co-Adviser na na-assign ---
    if (coAdviserAssigned) {
        if (isSubjectInstructor(coAdviserAssigned)) {
            console.log(`ℹ️ [${requestId}] Skipping co-adviser notification — user is subject_instructor.`);
        } else {
            const isReassignment =
                previousCoAdviserId && previousCoAdviserId !== coAdviserAssigned._id.toString();

            notificationsToCreate.push({
                groupId: group._id,
                recipient: [coAdviserAssigned._id],  // ✅ SPECIFIC CO-ADVISER LANG
                uploadedBy: [uploaderId],
                type: isReassignment ? "Reminder" : "Information",
                title: isReassignment
                    ? "You have been reassigned as Co-Adviser"
                    : "You have been assigned as Co-Adviser",
                message: `You are now the ${isReassignment ? "new " : ""}co-adviser of "${groupName}".`,
                referenceId: group._id,
                referenceModel: "Group",
                actionUrl: `/groups/${group._id}`,
                priority: "High",
                metadata: {
                    role: "Co-Adviser",
                    previousCoAdviserId: previousCoAdviserId || null,
                    groupName,
                    requestId,
                },
            });
        }
    }

    // --- Previous Adviser removed/replaced ---
    if (
        previousAdviserId &&
        previousAdviserId !== (adviserAssigned?._id?.toString() || null)
    ) {
        const prevAdviserRole = await getRoleById(previousAdviserId);

        if (isSubjectInstructorRole(prevAdviserRole)) {
            console.log(`ℹ️ [${requestId}] Skipping removal notif — previous adviser is subject_instructor (${previousAdviserId}).`);
        } else {
            notificationsToCreate.push({
                groupId: group._id,
                recipient: [previousAdviserId],  // ✅ SPECIFIC PREVIOUS ADVISER LANG
                uploadedBy: [uploaderId],
                type: "Reminder",
                title: adviserRemoved
                    ? "You have been removed as Adviser"
                    : "You have been replaced as Adviser",
                message: adviserRemoved
                    ? `You are no longer the adviser of "${groupName}".`
                    : `Another adviser has been assigned to "${groupName}".`,
                referenceId: group._id,
                referenceModel: "Group",
                actionUrl: `/groups/${group._id}`,
                priority: "Normal",
                metadata: { role: "Adviser", action: "removed", groupName, requestId },
            });
        }
    }

    // --- Previous Co-Adviser removed/replaced ---
    if (
        previousCoAdviserId &&
        previousCoAdviserId !== (coAdviserAssigned?._id?.toString() || null)
    ) {
        const prevCoAdviserRole = await getRoleById(previousCoAdviserId);

        if (isSubjectInstructorRole(prevCoAdviserRole)) {
            console.log(`ℹ️ [${requestId}] Skipping removal notif — previous co-adviser is subject_instructor (${previousCoAdviserId}).`);
        } else {
            notificationsToCreate.push({
                groupId: group._id,
                recipient: [previousCoAdviserId],  // ✅ SPECIFIC PREVIOUS CO-ADVISER LANG
                uploadedBy: [uploaderId],
                type: "Reminder",
                title: coAdviserRemoved
                    ? "You have been removed as Co-Adviser"
                    : "You have been replaced as Co-Adviser",
                message: coAdviserRemoved
                    ? `You are no longer the co-adviser of "${groupName}".`
                    : `Another co-adviser has been assigned to "${groupName}".`,
                referenceId: group._id,
                referenceModel: "Group",
                actionUrl: `/groups/${group._id}`,
                priority: "Normal",
                metadata: { role: "Co-Adviser", action: "removed", groupName, requestId },
            });
        }
    }

    // ==========================================
    // 9. DEDUPE
    // ==========================================
    const seen = new Set();
    const dedupedNotifications = notificationsToCreate.filter((n) => {
        const key = `${n.recipient[0]}-${n.title}-${n.referenceId}`;
        if (seen.has(key)) {
            console.log(`⚠️ [${requestId}] Duplicate notification skipped: ${key}`);
            return false;
        }
        seen.add(key);
        return true;
    });

    // ==========================================
    // 9.5 SELF-NOTIFICATION FILTER
    // ==========================================
    const finalNotifications = dedupedNotifications.filter((n) => {
        const recipientIdStr = n.recipient?.[0]?.toString();
        if (recipientIdStr && uploaderIdStr && recipientIdStr === uploaderIdStr) {
            console.log(`ℹ️ [${requestId}] Skipping self-notification to uploader: ${recipientIdStr} (title="${n.title}")`);
            return false;
        }
        return true;
    });

    console.log(`🔔 [${requestId}] Notifications to create: ${finalNotifications.length} (after dedupe+self-filter)`);
    finalNotifications.forEach((n, i) => {
        console.log(`   [${i}] recipient=${n.recipient[0]} type=${n.type} title="${n.title}"`);
    });

    // ==========================================
    // 10. INSERT NOTIFICATIONS + SOCKET.IO EMIT
    // ==========================================
    if (finalNotifications.length > 0) {
        try {
            const inserted = await NotificationSchema.insertMany(finalNotifications);
            console.log(`✅ [${requestId}] Inserted ${inserted.length} notification(s).`);

            // 🔥 SOCKET.IO — specific recipient lang, walang broadcast
            try {
                const io = req.app.get("io");

                if (io) {
                    inserted.forEach((notif) => {
                        const targetRoom = `user:${notif.recipient[0]}`;
                        io.to(targetRoom).emit("notification:new", {
                            data: notif,
                            // ✅ Top-level — pareho sa DB
                            title: notif.title,
                            message: notif.message,
                            type: notif.type,
                            priority: notif.priority,
                            actionUrl: notif.actionUrl,
                            referenceId: notif.referenceId,
                            referenceModel: notif.referenceModel,
                            // Extra context
                            groupId: notif.groupId,
                            createdBy: {
                                userId: req.user?._id,
                                role: req.user?.role,
                                username: req.user?.username,
                            },
                            timestamp: new Date(),
                        });
                        console.log(`📡 [${requestId}] [SOCKET] Emitted → ${targetRoom} | "${notif.title}"`);
                    });
                } else {
                    console.warn(`⚠️ [${requestId}] Walang io instance — skip socket emit`);
                }
            } catch (socketErr) {
                console.error(`❌ [${requestId}] [SOCKET] emit error:`, socketErr.message);
            }
        } catch (notifErr) {
            console.error(`❌ [${requestId}] Failed to create notifications:`, notifErr.message);
            console.error(notifErr.errors || notifErr);
            // Hindi ibabalik ang 500 — successful pa rin ang assignment.
        }
    } else {
        console.log(`ℹ️ [${requestId}] No notifications to create.`);
    }

    // ==========================================
    // 11. POPULATE RESULT
    // ==========================================
    const populatedResult = await GroupModel.aggregate([
        { $match: { _id: group._id } },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "adviserId",
                foreignField: "_id",
                as: "adviserDetails",
            },
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "coadviserId",
                foreignField: "_id",
                as: "coadviserDetails",
            },
        },
        {
            $lookup: {
                from: "sections",
                localField: "sectionId",
                foreignField: "_id",
                as: "sectionDetails",
            },
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "members",
                foreignField: "_id",
                as: "membersDetails",
            },
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "assignedMentor",
                foreignField: "_id",
                as: "mentorDetails",
            },
        },
        {
            $lookup: {
                from: "proposedtitles",
                localField: "approvedTitleId",
                foreignField: "_id",
                as: "approvedTitleDetails",
            },
        },
        {
            $addFields: {
                adviserId: { $arrayElemAt: ["$adviserDetails", 0] },
                coadviserId: { $arrayElemAt: ["$coadviserDetails", 0] },
                sectionId: { $arrayElemAt: ["$sectionDetails", 0] },
                members: "$membersDetails",
                assignedMentor: "$mentorDetails",
                approvedTitleId: { $arrayElemAt: ["$approvedTitleDetails", 0] },
            },
        },
        {
            $project: {
                adviserDetails: 0,
                coadviserDetails: 0,
                sectionDetails: 0,
                membersDetails: 0,
                mentorDetails: 0,
                approvedTitleDetails: 0,
                "members.password": 0,
                "members.confirmPassword": 0,
                "members.passwordResetToken": 0,
                "members.passwordResetTokenExpires": 0,
                "members.__v": 0,
                "members.passwordChangedAt": 0,
                "adviserId.password": 0,
                "adviserId.confirmPassword": 0,
                "adviserId.passwordResetToken": 0,
                "adviserId.passwordResetTokenExpires": 0,
                "adviserId.__v": 0,
                "adviserId.passwordChangedAt": 0,
                "coadviserId.password": 0,
                "coadviserId.confirmPassword": 0,
                "coadviserId.passwordResetToken": 0,
                "coadviserId.passwordResetTokenExpires": 0,
                "coadviserId.__v": 0,
                "coadviserId.passwordChangedAt": 0,
                "mentor.password": 0,
                "mentor.confirmPassword": 0,
                "mentor.passwordResetToken": 0,
                "mentor.passwordResetTokenExpires": 0,
                "mentor.__v": 0,
                "mentor.passwordChangedAt": 0,
            },
        },
    ]);

    // ==========================================
    // 12. RESPONSE
    // ==========================================
    console.log(`🏁 [${requestId}] AssignAdviserandCoAdviser END\n`);

    return res.status(200).json({
        status: "success",
        message: "Adviser and Co-adviser assigned successfully",
        data: populatedResult[0] || group,
        notificationsCreated: finalNotifications.length,
    });
});

// ==========================================
// DELETE GROUP
// ==========================================
exports.deleteGroup = AsyncErrorHandler(async (req, res) => {
    const group = await GroupModel.findById(req.params.id);

    if (!group) {
        return res.status(404).json({
            status: "fail",
            message: "Group not found",
        });
    }

    await GroupModel.findByIdAndDelete(req.params.id);

    res.status(200).json({
        status: "success",
        message: "Group deleted successfully",
    });
});

// ==========================================
// ADD MEMBER TO GROUP
// ==========================================
exports.addMemberToGroup = AsyncErrorHandler(async (req, res) => {
    const { userId } = req.body;
    const { id } = req.params;

    if (!userId) {
        return res.status(400).json({
            status: "fail",
            message: "User ID is required",
        });
    }

    const group = await GroupModel.findById(id);
    if (!group) {
        return res.status(404).json({
            status: "fail",
            message: "Group not found",
        });
    }

    // Check if user is already a member
    if (group.members.includes(userId)) {
        return res.status(400).json({
            status: "fail",
            message: "User is already a member of this group",
        });
    }

    // Add member
    group.members.push(userId);
    await group.save();

    // Populate and return updated group
    const updatedGroup = await GroupModel.aggregate([
        { $match: { _id: group._id } },
        {
            $lookup: {
                from: "sections",
                localField: "sectionId",
                foreignField: "_id",
                as: "sectionDetails"
            }
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "members",
                foreignField: "_id",
                as: "membersDetails"
            }
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "assignedMentor",
                foreignField: "_id",
                as: "mentorDetails"
            }
        },
        {
            $lookup: {
                from: "proposedtitles",
                localField: "approvedTitleId",
                foreignField: "_id",
                as: "approvedTitleDetails"
            }
        },
        {
            $addFields: {
                sectionId: { $arrayElemAt: ["$sectionDetails", 0] },
                members: "$membersDetails",
                assignedMentor: "$mentorDetails",
                approvedTitleId: { $arrayElemAt: ["$approvedTitleDetails", 0] }
            }
        },
        {
            $project: {
                sectionDetails: 0,
                membersDetails: 0,
                mentorDetails: 0,
                approvedTitleDetails: 0,
                "members.password": 0,
                "members.confirmPassword": 0,
                "members.passwordResetToken": 0,
                "members.passwordResetTokenExpires": 0,
                "members.__v": 0,
                "members.passwordChangedAt": 0,
                "mentor.password": 0,
                "mentor.confirmPassword": 0,
                "mentor.passwordResetToken": 0,
                "mentor.passwordResetTokenExpires": 0,
                "mentor.__v": 0,
                "mentor.passwordChangedAt": 0
            }
        }
    ]);

    res.status(200).json({
        status: "success",
        message: "Member added successfully",
        data: updatedGroup[0] || group
    });
});

// ==========================================
// REMOVE MEMBER FROM GROUP
// ==========================================
exports.removeMemberFromGroup = AsyncErrorHandler(async (req, res) => {
    const { userId } = req.body;
    const { id } = req.params;

    if (!userId) {
        return res.status(400).json({
            status: "fail",
            message: "User ID is required",
        });
    }

    const group = await GroupModel.findById(id);
    if (!group) {
        return res.status(404).json({
            status: "fail",
            message: "Group not found",
        });
    }

    // Check if user is a member
    if (!group.members.includes(userId)) {
        return res.status(400).json({
            status: "fail",
            message: "User is not a member of this group",
        });
    }

    // Remove member
    group.members = group.members.filter(
        member => member.toString() !== userId
    );
    await group.save();

    res.status(200).json({
        status: "success",
        message: "Member removed successfully",
        data: group
    });
});

// ==========================================
// ASSIGN MENTOR TO GROUP
// ==========================================
exports.assignMentor = AsyncErrorHandler(async (req, res) => {
    const { mentorId } = req.body;
    const { id } = req.params;

    if (!mentorId) {
        return res.status(400).json({
            status: "fail",
            message: "Mentor ID is required",
        });
    }

    const group = await GroupModel.findById(id);
    if (!group) {
        return res.status(404).json({
            status: "fail",
            message: "Group not found",
        });
    }

    // Check if mentor is already assigned
    if (group.assignedMentor.includes(mentorId)) {
        return res.status(400).json({
            status: "fail",
            message: "Mentor is already assigned to this group",
        });
    }

    // Assign mentor
    group.assignedMentor.push(mentorId);
    await group.save();

    // Populate and return updated group
    const updatedGroup = await GroupModel.aggregate([
        { $match: { _id: group._id } },
        {
            $lookup: {
                from: "sections",
                localField: "sectionId",
                foreignField: "_id",
                as: "sectionDetails"
            }
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "members",
                foreignField: "_id",
                as: "membersDetails"
            }
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "assignedMentor",
                foreignField: "_id",
                as: "mentorDetails"
            }
        },
        {
            $lookup: {
                from: "proposedtitles",
                localField: "approvedTitleId",
                foreignField: "_id",
                as: "approvedTitleDetails"
            }
        },
        {
            $addFields: {
                sectionId: { $arrayElemAt: ["$sectionDetails", 0] },
                members: "$membersDetails",
                assignedMentor: "$mentorDetails",
                approvedTitleId: { $arrayElemAt: ["$approvedTitleDetails", 0] }
            }
        },
        {
            $project: {
                sectionDetails: 0,
                membersDetails: 0,
                mentorDetails: 0,
                approvedTitleDetails: 0,
                "members.password": 0,
                "members.confirmPassword": 0,
                "members.passwordResetToken": 0,
                "members.passwordResetTokenExpires": 0,
                "members.__v": 0,
                "members.passwordChangedAt": 0,
                "mentor.password": 0,
                "mentor.confirmPassword": 0,
                "mentor.passwordResetToken": 0,
                "mentor.passwordResetTokenExpires": 0,
                "mentor.__v": 0,
                "mentor.passwordChangedAt": 0
            }
        }
    ]);

    res.status(200).json({
        status: "success",
        message: "Mentor assigned successfully",
        data: updatedGroup[0] || group
    });
});

// ==========================================
// GET GROUPS BY SECTION
// ==========================================
exports.getGroupsBySection = AsyncErrorHandler(async (req, res) => {
    const { sectionId } = req.params;

    const groups = await GroupModel.aggregate([
        {
            $match: {
                sectionId: new mongoose.Types.ObjectId(sectionId)
            }
        },
        { $sort: { name: 1 } },
        {
            $lookup: {
                from: "sections",
                localField: "sectionId",
                foreignField: "_id",
                as: "sectionDetails"
            }
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "members",
                foreignField: "_id",
                as: "membersDetails"
            }
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "assignedMentor",
                foreignField: "_id",
                as: "mentorDetails"
            }
        },
        {
            $addFields: {
                sectionId: { $arrayElemAt: ["$sectionDetails", 0] },
                members: "$membersDetails",
                assignedMentor: "$mentorDetails"
            }
        },
        {
            $project: {
                sectionDetails: 0,
                membersDetails: 0,
                mentorDetails: 0,
                "members.password": 0,
                "members.confirmPassword": 0,
                "members.passwordResetToken": 0,
                "members.passwordResetTokenExpires": 0,
                "members.__v": 0,
                "members.passwordChangedAt": 0,
                "mentor.password": 0,
                "mentor.confirmPassword": 0,
                "mentor.passwordResetToken": 0,
                "mentor.passwordResetTokenExpires": 0,
                "mentor.__v": 0,
                "mentor.passwordChangedAt": 0
            }
        }
    ]);

    res.status(200).json({
        status: "success",
        count: groups.length,
        data: groups
    });
});

// ==========================================
// GET GROUPS BY MENTOR
// ==========================================
exports.getGroupsByMentor = AsyncErrorHandler(async (req, res) => {
    const { mentorId } = req.params;

    const groups = await GroupModel.aggregate([
        {
            $match: {
                assignedMentor: new mongoose.Types.ObjectId(mentorId)
            }
        },
        { $sort: { name: 1 } },
        {
            $lookup: {
                from: "sections",
                localField: "sectionId",
                foreignField: "_id",
                as: "sectionDetails"
            }
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "members",
                foreignField: "_id",
                as: "membersDetails"
            }
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "assignedMentor",
                foreignField: "_id",
                as: "mentorDetails"
            }
        },
        {
            $addFields: {
                sectionId: { $arrayElemAt: ["$sectionDetails", 0] },
                members: "$membersDetails",
                assignedMentor: "$mentorDetails"
            }
        },
        {
            $project: {
                sectionDetails: 0,
                membersDetails: 0,
                mentorDetails: 0,
                "members.password": 0,
                "members.confirmPassword": 0,
                "members.passwordResetToken": 0,
                "members.passwordResetTokenExpires": 0,
                "members.__v": 0,
                "members.passwordChangedAt": 0,
                "mentor.password": 0,
                "mentor.confirmPassword": 0,
                "mentor.passwordResetToken": 0,
                "mentor.passwordResetTokenExpires": 0,
                "mentor.__v": 0,
                "mentor.passwordChangedAt": 0
            }
        }
    ]);

    res.status(200).json({
        status: "success",
        count: groups.length,
        data: groups
    });
});

// ==========================================
// GET GROUP BY REFERRAL CODE
// ==========================================
exports.getGroupByReferralCode = AsyncErrorHandler(async (req, res) => {
    const { referralCode } = req.params;

    const result = await GroupModel.aggregate([
        {
            $match: {
                referralCode: referralCode
            }
        },
        {
            $lookup: {
                from: "sections",
                localField: "sectionId",
                foreignField: "_id",
                as: "sectionDetails"
            }
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "members",
                foreignField: "_id",
                as: "membersDetails"
            }
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "assignedMentor",
                foreignField: "_id",
                as: "mentorDetails"
            }
        },
        {
            $lookup: {
                from: "proposedtitles",
                localField: "approvedTitleId",
                foreignField: "_id",
                as: "approvedTitleDetails"
            }
        },

        // ==========================================
        // 🔗 LOOKUP FOR SUBJECT (through sectionDetails.subjectId)
        // ==========================================
        {
            $lookup: {
                from: "subjects",
                localField: "sectionDetails.subjectId",   // ✅ SA SECTION
                foreignField: "_id",
                as: "subjectDetails"
            }
        },
        {
            $addFields: {
                subjectDetails: { $arrayElemAt: ["$subjectDetails", 0] }
            }
        },

        // ==========================================
        // 🔗 LOOKUP FOR FORMAT (through subject.formatID)
        // ==========================================
        {
            $lookup: {
                from: "formats",
                localField: "subjectDetails.formatID",
                foreignField: "_id",
                as: "formatDetails"
            }
        },
        {
            $addFields: {
                formatDetails: { $arrayElemAt: ["$formatDetails", 0] }
            }
        },

        // ==========================================
        // 🔗 LOOKUP FOR FORMAT UPLOADER (optional)
        // ==========================================
        {
            $lookup: {
                from: "userloginschemas",
                localField: "formatDetails.uploadedBy",
                foreignField: "_id",
                as: "formatUploaderDetails"
            }
        },
        {
            $addFields: {
                "formatDetails.uploadedBy": { $arrayElemAt: ["$formatUploaderDetails", 0] }
            }
        },

        {
            $addFields: {
                sectionId: { $arrayElemAt: ["$sectionDetails", 0] },
                members: "$membersDetails",
                assignedMentor: "$mentorDetails",
                approvedTitleId: { $arrayElemAt: ["$approvedTitleDetails", 0] }
            }
        },
        {
            $project: {
                sectionDetails: 0,
                membersDetails: 0,
                mentorDetails: 0,
                approvedTitleDetails: 0,
                formatUploaderDetails: 0,

                // Exclude sensitive fields from members
                "members.password": 0,
                "members.confirmPassword": 0,
                "members.passwordResetToken": 0,
                "members.passwordResetTokenExpires": 0,
                "members.__v": 0,
                "members.passwordChangedAt": 0,

                // Exclude sensitive fields from mentor
                "mentor.password": 0,
                "mentor.confirmPassword": 0,
                "mentor.passwordResetToken": 0,
                "mentor.passwordResetTokenExpires": 0,
                "mentor.__v": 0,
                "mentor.passwordChangedAt": 0,

                // Exclude sensitive fields from format uploader
                "formatDetails.uploadedBy.password": 0,
                "formatDetails.uploadedBy.confirmPassword": 0,
                "formatDetails.uploadedBy.passwordResetToken": 0,
                "formatDetails.uploadedBy.passwordResetTokenExpires": 0,
                "formatDetails.uploadedBy.__v": 0,
                "formatDetails.uploadedBy.passwordChangedAt": 0
            }
        }
    ]);

    console.log("result", result);

    if (!result || result.length === 0) {
        return res.status(404).json({
            status: "fail",
            message: "Group not found",
        });
    }

    // ==========================================
    // 🔹 DAGDAG: Kunin ang groupId at hanapin ang mga ProposedTitle
    // ==========================================
    const groupId = result[0]._id;

    const proposedTitles = await ProposedTitle.find({ groupId: groupId })
        .populate({
            path: 'uploadedBy',
            model: 'UserLoginSchema',
            select: 'first_name last_name id_number email role'
        })
        .sort({ createdAt: -1 });

    // ==========================================
    // 🔹 I-MERGE ang proposedTitles sa loob ng data
    // ==========================================
    const groupData = {
        ...result[0],
        proposedTitles: proposedTitles,
        proposedTitlesCount: proposedTitles.length,
    };

    // ==========================================
    // 🔹 RESPONSE — nasa loob na ng data ang proposedTitles
    // ==========================================
    res.status(200).json({
        status: "success",
        data: groupData,
    });
});

// ==========================================
// GET SIMPLE GROUPS LIST (FOR DROPDOWNS)
// ==========================================
exports.getSimpleGroups = AsyncErrorHandler(async (req, res) => {
    const groups = await GroupModel.aggregate([
        { $sort: { name: 1 } },
        {
            $project: {
                _id: 1,
                name: 1,
                referralCode: 1,
                memberCount: { $size: "$members" }
            }
        }
    ]);

    res.status(200).json({
        status: "success",
        count: groups.length,
        data: groups
    });
});

// ==========================================
// GET GROUPS WITH NO MENTOR
// ==========================================
exports.getGroupsWithoutMentor = AsyncErrorHandler(async (req, res) => {
    const groups = await GroupModel.aggregate([
        {
            $match: {
                assignedMentor: { $size: 0 }
            }
        },
        { $sort: { name: 1 } },
        {
            $lookup: {
                from: "sections",
                localField: "sectionId",
                foreignField: "_id",
                as: "sectionDetails"
            }
        },
        {
            $lookup: {
                from: "userloginschemas",
                localField: "members",
                foreignField: "_id",
                as: "membersDetails"
            }
        },
        {
            $addFields: {
                sectionId: { $arrayElemAt: ["$sectionDetails", 0] },
                members: "$membersDetails"
            }
        },
        {
            $project: {
                sectionDetails: 0,
                membersDetails: 0,
                "members.password": 0,
                "members.confirmPassword": 0,
                "members.passwordResetToken": 0,
                "members.passwordResetTokenExpires": 0,
                "members.__v": 0,
                "members.passwordChangedAt": 0
            }
        }
    ]);

    res.status(200).json({
        status: "success",
        count: groups.length,
        data: groups
    });
});


exports.getGroupByUserId = AsyncErrorHandler(async (req, res) => {
    const userId = req.user._id;

    console.log("🔍 Looking for user ID:", userId);

    // Find ALL groups where user is adviser or co-adviser
    const groups = await GroupModel.find({
        $or: [
            { adviserId: userId },
            { coadviserId: userId }
        ]
    })

        .populate({
            path: 'members',
            model: 'UserLoginSchema',
            select: 'firstName lastName email profilePicture'
        })
        .populate({
            path: 'sectionId',
            populate: {
                path: 'subjectId',
                model: 'Subject',
                select: 'subjectName subjectCode description'
            }
        })
        .populate({
            path: 'adviserId',
            model: 'UserLoginSchema',
            select: 'firstName lastName email'
        })
        .populate({
            path: 'coadviserId',
            model: 'UserLoginSchema',
            select: 'firstName lastName email'
        })
        // TANGGAL NA ANG .populate('approvedTitleId')
        .lean();

    // Check kung walang nakitang grupo
    if (!groups || groups.length === 0) {
        return res.status(404).json({
            status: "fail",
            message: "No groups found where user is assigned as Adviser or Co-Adviser",
            debug: {
                userId: userId.toString()
            }
        });
    }

    // I-process ang bawat grupo para matukoy ang role
    const processedGroups = groups.map(group => {
        let foundIn = null;
        const userIdStr = userId.toString();

        // Safe checking para sa adviserId at coadviserId
        const adviserId = group.adviserId?._id?.toString() || group.adviserId?.toString();
        const coadviserId = group.coadviserId?._id?.toString() || group.coadviserId?.toString();

        if (adviserId === userIdStr) {
            foundIn = 'adviser';
        } else if (coadviserId === userIdStr) {
            foundIn = 'coadviser';
        }

        return {
            ...group,
            foundIn: foundIn,
            isAdviser: foundIn === 'adviser',
            isCoAdviser: foundIn === 'coadviser',
            memberCount: group.members?.length || 0
            // TANGGAL NA ANG hasApprovedTitle
        };
    });

    // Ibalik ang lahat ng grupo
    res.status(200).json({
        status: "success",
        data: processedGroups,
        totalGroups: processedGroups.length,
        summary: {
            asAdviser: processedGroups.filter(g => g.isAdviser).length,
            asCoAdviser: processedGroups.filter(g => g.isCoAdviser).length
        }
    });
});


const SubjectSchema = require("../Models/SubjectSchema");
const Section = require("../Models/SectionSchema")

// ==========================================
// GET GROUPS FOR DEFENSE
// ==========================================
exports.getGroupForDefense = AsyncErrorHandler(async (req, res) => {
    const userId = req.user._id;

    // Validate userId
    if (!userId) {
        return res.status(401).json({
            success: false,
            message: "Unauthorized. User ID not found.",
        });
    }

    // Step 1: Find all subjects created by this user
    const subjects = await SubjectSchema.find({ createdBy: userId });

    if (!subjects || subjects.length === 0) {
        return res.status(404).json({
            success: false,
            message: "No subjects found for this user.",
        });
    }

    // Step 2: Extract subjectIds
    const subjectIds = subjects.map((s) => s._id);

    // Step 3: Find sections matching those subjectIds
    const sections = await Section.find({ subjectId: { $in: subjectIds } });

    if (!sections || sections.length === 0) {
        return res.status(404).json({
            success: false,
            message: "No sections found for this user's subjects.",
        });
    }

    // Step 4: Extract sectionIds
    const sectionIds = sections.map((s) => s._id);

    // Step 5: Find groups matching those sectionIds
    const groups = await Group.find({ sectionId: { $in: sectionIds } })
        .select("_id name")
        .sort({ createdAt: -1 });

    if (!groups || groups.length === 0) {
        return res.status(404).json({
            success: false,
            message: "No groups found for this user's sections.",
        });
    }

    // Step 6: Extract groupIds
    const groupIds = groups.map((g) => g._id);

    // Step 7: Find ProposedTitles with status === 'ready'
    const readyTitles = await ProposedTitle.find({
        groupId: { $in: groupIds },
        status: "Ready for Defense",
    }).select("groupId");

    // Step 8: Build a Set of groupIds na may ready title
    const readyGroupIds = new Set(
        readyTitles.map((t) => t.groupId.toString())
    );

    // Step 9: Filter — groups lang na may ready title
    const filteredGroups = groups
        .filter((group) => readyGroupIds.has(group._id.toString()))
        .map((group) => ({
            groupId: group._id,
            groupName: group.name,
        }));

    if (filteredGroups.length === 0) {
        return res.status(404).json({
            success: false,
            message: "No groups found with a ready proposed title.",
        });
    }

    // ==========================================
    // Step 10: Kunin ang users na role === 'adviser' o 'panelist' (ISA LANG QUERY)
    // ==========================================
    const panelMembers = await UserLoginSchema.find({
        role: { $in: ["adviser", "panelist"] },
    }).select("_id first_name last_name middle_name suffix email role");

    // Helper para i-format ang full name
    const formatName = (u) =>
        [u.first_name, u.middle_name, u.last_name]
            .filter(Boolean)
            .join(" ") + (u.suffix ? ` ${u.suffix}` : "");

    // ==========================================
    // Step 11: Return response
    // ==========================================
    return res.status(200).json({
        status: "Success",
        results: {
            groups: filteredGroups.length,
            panelMembers: panelMembers.length,
        },
        data: {
            groups: filteredGroups,
            panelMembers: panelMembers.map((u) => ({
                userId: u._id,
                fullName: formatName(u),
                email: u.email,
                role: u.role,        // ✅ 'adviser' o 'panelist'
            })),
        },
    });
});