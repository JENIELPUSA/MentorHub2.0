const AsyncErrorHandler = require("../Utils/AsyncErrorHandler");
const SectionModel = require("../Models/SectionSchema");
const mongoose = require("mongoose");
const group = require("../Models/GroupName");


exports.createSection = AsyncErrorHandler(async (req, res, next) => {
    const { name, subjectId } = req.body;

    // Basic validation
    if (!name) {
        return res.status(400).json({
            success: false,
            message: "Section name is required",
        });
    }

    if (!subjectId) {
        return res.status(400).json({
            success: false,
            message: "Subject ID is required",
        });
    }

    // Check if section name already exists for this subject
    const existingSection = await SectionModel.findOne({
        name,
        subjectId,
    });

    if (existingSection) {
        return res.status(400).json({
            success: false,
            message: "A section with this name already exists in this subject",
        });
    }

    const section = await SectionModel.create({
        name,
        subjectId,
    });

    // Use lookup to get subject details
    const populatedSection = await SectionModel.aggregate([
        { $match: { _id: section._id } },
        {
            $lookup: {
                from: "subjects",
                localField: "subjectId",
                foreignField: "_id",
                as: "subjectDetails",
            },
        },
        {
            $addFields: {
                subjectId: { $arrayElemAt: ["$subjectDetails", 0] },
            },
        },
        {
            $project: {
                subjectDetails: 0,
                "subjectId.__v": 0,
            },
        },
    ]);

    const dataToSend = populatedSection[0] || section;

    // =========================================================
    // SOCKET.IO — Notify all relevant clients
    // =========================================================
    try {
        const io = req.app.get("io");
        if (io) {
            // Extract subjectId — pwedeng populated object o raw ObjectId
            const subjectIdValue =
                dataToSend?.subjectId?._id || dataToSend?.subjectId || subjectId;

            // Broadcast sa lahat ng authenticated users
            io.to("all-roles").emit("section:created", {
                data: dataToSend,
                subjectId: subjectIdValue, // ✅ explicit subjectId sa top level
                subject: dataToSend?.subjectId || null, // ✅ subject details (kung populated)
                createdBy: {
                    userId: req.user?._id,
                    role: req.user?.role,
                    username: req.user?.username,
                },
                timestamp: new Date(),
            });

            // Notify admins separately
            io.to("role:admin").emit("admin:section:created", {
                data: dataToSend,
                subjectId: subjectIdValue, // ✅ explicit subjectId
                subject: dataToSend?.subjectId || null,
                timestamp: new Date(),
            });

            console.log(
                `📡 Socket broadcast: section:created (sectionId=${dataToSend._id}, subjectId=${subjectIdValue})`
            );
        } else {
            console.warn("⚠️ Socket.IO not available on req.app");
        }
    } catch (socketErr) {
        console.error("❌ Socket broadcast error:", socketErr);
    }

    return res.status(201).json({
        status: "Success",
        message: "Section created successfully",
        data: dataToSend,
    });
});


const ProposedTitle = require("../Models/ProposedTitle");


exports.DisplaySections = AsyncErrorHandler(async (req, res, next) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const skip = (page - 1) * limit;

        const userId = req.user._id;
        const role = req.user.role;

        const { subjectId } = req.params;
        const { search } = req.query;

        if (!subjectId || !mongoose.Types.ObjectId.isValid(subjectId)) {
            return res.status(400).json({
                status: "fail",
                message: "Valid Subject ID is required"
            });
        }

        const matchStage = {};

        // ==========================================
        // ADVISER FILTER
        // ==========================================
        if (role === "adviser") {

            const adviserGroups = await group.find({
                $or: [
                    { adviserId: userId },
                    { coadviserId: userId }
                ]
            }).select("sectionId");

            const sectionIds = adviserGroups
                .map(item => item.sectionId)
                .filter(Boolean);

            if (sectionIds.length === 0) {
                return res.status(200).json({
                    status: "success",
                    currentPage: page,
                    totalPages: 0,
                    totalCount: 0,
                    results: 0,
                    data: []
                });
            }

            matchStage._id = { $in: sectionIds };
        }

        matchStage.subjectId = new mongoose.Types.ObjectId(subjectId);

        // ==========================================
        // SEARCH FILTER
        // ==========================================
        if (search && search.trim()) {
            matchStage.name = {
                $regex: search.trim(),
                $options: "i"
            };
        }

        // ==========================================
        // AGGREGATION PIPELINE
        // ==========================================
        const result = await SectionModel.aggregate([

            // MATCH SECTION
            {
                $match: matchStage
            },

            // SORT
            {
                $sort: {
                    createdAt: -1
                }
            },

            // ==========================================
            // JOIN SUBJECT
            // ==========================================
            {
                $lookup: {
                    from: "subjects",
                    localField: "subjectId",
                    foreignField: "_id",
                    as: "subjectDetails"
                }
            },
            {
                $addFields: {
                    subjectId: {
                        $arrayElemAt: ["$subjectDetails", 0]
                    }
                }
            },

            // ==========================================
            // JOIN FORMAT USING formatID
            // ==========================================
            {
                $lookup: {
                    from: "formats",
                    localField: "formatID",
                    foreignField: "_id",
                    as: "formatDetails"
                }
            },
            {
                $addFields: {
                    formatDetails: {
                        $arrayElemAt: ["$formatDetails", 0]
                    }
                }
            },

            // ==========================================
            // REMOVE SUBJECT SENSITIVE DATA
            // ==========================================
            {
                $project: {
                    subjectDetails: 0,
                    "subjectId.__v": 0,
                    "subjectId.password": 0,
                    "subjectId.confirmPassword": 0,
                    "subjectId.passwordResetToken": 0,
                    "subjectId.passwordResetTokenExpires": 0,
                    "subjectId.passwordChangedAt": 0
                }
            },

            // ==========================================
            // JOIN GROUP
            // ==========================================
            {
                $lookup: {
                    from: "groups",
                    localField: "_id",
                    foreignField: "sectionId",
                    as: "groupDetails"
                }
            },
            {
                $addFields: {
                    groupDetails: {
                        $arrayElemAt: ["$groupDetails", 0]
                    }
                }
            },

            // ==========================================
            // JOIN ADVISER DETAILS
            // ==========================================
            {
                $lookup: {
                    from: "userloginschemas",
                    localField: "groupDetails.adviserId",
                    foreignField: "_id",
                    as: "adviserDetails"
                }
            },
            {
                $addFields: {
                    adviserDetails: {
                        $arrayElemAt: ["$adviserDetails", 0]
                    }
                }
            },

            // ==========================================
            // JOIN CO-ADVISER DETAILS
            // ==========================================
            {
                $lookup: {
                    from: "userloginschemas",
                    localField: "groupDetails.coadviserId",
                    foreignField: "_id",
                    as: "coadviserDetails"
                }
            },
            {
                $addFields: {
                    coadviserDetails: {
                        $arrayElemAt: ["$coadviserDetails", 0]
                    }
                }
            },

            // ==========================================
            // REMOVE SENSITIVE USER DATA
            // ==========================================
            {
                $project: {
                    "adviserDetails.password": 0,
                    "adviserDetails.confirmPassword": 0,
                    "adviserDetails.passwordResetToken": 0,
                    "adviserDetails.passwordResetTokenExpires": 0,
                    "adviserDetails.passwordChangedAt": 0,
                    "adviserDetails.__v": 0,

                    "coadviserDetails.password": 0,
                    "coadviserDetails.confirmPassword": 0,
                    "coadviserDetails.passwordResetToken": 0,
                    "coadviserDetails.passwordResetTokenExpires": 0,
                    "coadviserDetails.passwordChangedAt": 0,
                    "coadviserDetails.__v": 0
                }
            },

            // ==========================================
            // PAGINATION
            // ==========================================
            {
                $facet: {

                    data: [
                        {
                            $skip: skip
                        },
                        {
                            $limit: limit
                        },
                        {
                            $project: {
                                _id: 1,
                                name: 1,
                                subjectId: 1,

                                // FORMAT DETAILS
                                formatID: 1,
                                formatDetails: 1,

                                createdAt: 1,
                                updatedAt: 1,

                                groupDetails: 1,
                                adviserDetails: 1,
                                coadviserDetails: 1
                            }
                        }
                    ],

                    totalCount: [
                        {
                            $count: "count"
                        }
                    ]
                }
            }
        ]);

        // ==========================================
        // EXTRACT RESULTS
        // ==========================================
        const sections = result[0].data || [];

        const totalCount =
            result[0].totalCount[0]?.count || 0;

        // ==========================================
        // MATCH SECTION TO GROUP TO PROPOSED TITLE
        // ==========================================
        for (const section of sections) {

            console.log("\n========== SECTION DETAILS ==========");
            console.log("Section ID:", section._id.toString());
            console.log("Section Name:", section.name);

            // MATCH SECTION ID TO GROUP
            const matchedGroups = await group.find({
                sectionId: section._id
            }).select("_id sectionId");

            if (matchedGroups.length > 0) {

                // GET MATCHED GROUP IDS
                const groupIds = matchedGroups.map(
                    item => item._id
                );

                // MATCH GROUP ID TO PROPOSED TITLE
                const proposedTitles = await ProposedTitle.find({
                    groupId: {
                        $in: groupIds
                    }
                }).select("_id groupId title");

                // INCLUDE PROPOSED TITLES
                section.proposedTitles = proposedTitles;

            } else {

                section.proposedTitles = [];

                console.log(
                    "No Group Found for Section:",
                    section._id.toString()
                );
            }

            console.log("Format Details:", section.formatDetails);
            console.log("Proposed Titles:", section.proposedTitles);
        }
        res.status(200).json({
            status: "success",
            currentPage: page,
            totalPages: Math.ceil(totalCount / limit),
            totalCount,
            results: sections.length,
            data: sections
        });

    } catch (error) {
        console.error("DisplaySections Error:", error);

        return res.status(500).json({
            status: "error",
            message: "Failed to retrieve sections.",
            error: error.message
        });
    }
});


// ==========================================
// GET SECTIONS BY SUBJECT
// ==========================================
exports.getSectionsBySubject = AsyncErrorHandler(async (req, res) => {
    const { subjectId } = req.params;

    const sections = await SectionModel.aggregate([
        {
            $match: {
                subjectId: new mongoose.Types.ObjectId(subjectId)
            }
        },
        { $sort: { name: 1 } },
        {
            $lookup: {
                from: "subjects",
                localField: "subjectId",
                foreignField: "_id",
                as: "subjectDetails"
            }
        },
        {
            $addFields: {
                subjectId: { $arrayElemAt: ["$subjectDetails", 0] }
            }
        },
        {
            $project: {
                subjectDetails: 0,
                "subjectId.__v": 0
            }
        }
    ]);

    res.status(200).json({
        status: "success",
        count: sections.length,
        data: sections
    });
});

// ==========================================
// GET SINGLE SECTION
// ==========================================
exports.getSingleSection = AsyncErrorHandler(async (req, res) => {
    const sectionId = req.params.id;

    const result = await SectionModel.aggregate([
        {
            $match: {
                _id: new mongoose.Types.ObjectId(sectionId)
            }
        },
        {
            $lookup: {
                from: "subjects",
                localField: "subjectId",
                foreignField: "_id",
                as: "subjectDetails"
            }
        },
        {
            $addFields: {
                subjectId: { $arrayElemAt: ["$subjectDetails", 0] }
            }
        },
        {
            $project: {
                subjectDetails: 0,
                "subjectId.__v": 0
            }
        }
    ]);

    // Check if section exists
    if (!result || result.length === 0) {
        return res.status(404).json({
            status: "fail",
            message: "Section not found",
        });
    }

    res.status(200).json({
        status: "success",
        data: result[0],
    });
});

// ==========================================
// UPDATE SECTION
//Added formatID handling (now lives in Section)
// ==========================================
exports.updateSection = AsyncErrorHandler(async (req, res) => {
    const { name, subjectId, formatID } = req.body;
    const sectionId = req.params.id;

    // Find the section first
    const existingSection = await SectionModel.findById(sectionId);

    if (!existingSection) {
        return res.status(404).json({
            status: "fail",
            message: "Section not found",
        });
    }

    // Check if section name already exists (excluding current section)
    if (name && name !== existingSection.name) {
        const targetSubjectId = subjectId || existingSection.subjectId;
        const nameExists = await SectionModel.findOne({
            name,
            subjectId: targetSubjectId,
            _id: { $ne: sectionId }
        });

        if (nameExists) {
            return res.status(400).json({
                status: "fail",
                message: "A section with this name already exists in this subject",
            });
        }
    }

    // ==========================================
    //VALIDATE formatID (kung binigay)
    // ==========================================
    if (formatID !== undefined && formatID !== null && formatID !== '') {
        // Check kung valid ObjectId
        if (!require('mongoose').Types.ObjectId.isValid(formatID)) {
            return res.status(400).json({
                status: "fail",
                message: "Invalid formatID",
            });
        }

        // Check kung existing ang Format
        const FormatModel = require('../Models/FormatSchema');
        const formatExists = await FormatModel.findById(formatID);
        if (!formatExists) {
            return res.status(404).json({
                status: "fail",
                message: "Format not found",
            });
        }
    }

    // ==========================================
    // BUILD UPDATE PAYLOAD
    // ==========================================
    const updateData = {};
    if (name) updateData.name = name;
    if (subjectId) updateData.subjectId = subjectId;

    // ⭐ formatID — pwede null (para i-unassign), pwede valid ObjectId
    if (formatID !== undefined) {
        updateData.formatID = formatID || null;
    }

    const section = await SectionModel.findByIdAndUpdate(
        sectionId,
        updateData,
        {
            new: true,
            runValidators: true,
        }
    );

    // ==========================================
    // POPULATE — subjectId + formatID
    // ==========================================
    const populatedResult = await SectionModel.aggregate([
        { $match: { _id: section._id } },
        // ⭐ Lookup subject
        {
            $lookup: {
                from: "subjects",
                localField: "subjectId",
                foreignField: "_id",
                as: "subjectDetails"
            }
        },
        // ⭐ Lookup format (bagong field)
        {
            $lookup: {
                from: "formats",
                localField: "formatID",
                foreignField: "_id",
                as: "formatDetails"
            }
        },
        {
            $addFields: {
                subjectId: { $arrayElemAt: ["$subjectDetails", 0] },
                formatID: { $arrayElemAt: ["$formatDetails", 0] }
            }
        },
        {
            $project: {
                subjectDetails: 0,
                formatDetails: 0,
                "subjectId.__v": 0
            }
        }
    ]);

    res.status(200).json({
        status: "success",
        message: "Section updated successfully",
        data: populatedResult[0] || section,
    });
});

// ==========================================
// DELETE SECTION
// ==========================================
exports.deleteSection = AsyncErrorHandler(async (req, res) => {
    const sectionId = req.params.id;

    // Find the section first
    const section = await SectionModel.findById(sectionId);

    if (!section) {
        return res.status(404).json({
            status: "fail",
            message: "Section not found",
        });
    }

    await SectionModel.findByIdAndDelete(sectionId);

    res.status(200).json({
        status: "success",
        message: "Section deleted successfully",
    });
});

// ==========================================
// GET ALL SECTIONS SIMPLE (FOR DROPDOWNS)
// ==========================================
exports.getAllSectionsSimple = AsyncErrorHandler(async (req, res) => {
    const { subjectId } = req.query;

    const matchStage = {};

    // If subjectId is provided, filter sections by subject
    if (subjectId) {
        matchStage.subjectId = new mongoose.Types.ObjectId(subjectId);
    }

    const sections = await SectionModel.aggregate([
        { $match: matchStage },
        { $sort: { name: 1 } },
        {
            $project: {
                _id: 1,
                name: 1,
                subjectId: 1
            }
        }
    ]);

    res.status(200).json({
        status: "success",
        count: sections.length,
        data: sections
    });
});

// ==========================================
// GET SECTIONS BY USER (FOR ADMIN/SUPER ADMIN)
// ==========================================
exports.getSectionsByUser = AsyncErrorHandler(async (req, res) => {
    const { userId } = req.params;

    // Since wala tayong SubjectModel, we cannot filter by user
    // Instead, get all sections
    const sections = await SectionModel.aggregate([
        { $sort: { createdAt: -1 } },
        {
            $lookup: {
                from: "subjects",
                localField: "subjectId",
                foreignField: "_id",
                as: "subjectDetails"
            }
        },
        {
            $addFields: {
                subjectId: { $arrayElemAt: ["$subjectDetails", 0] }
            }
        },
        {
            $project: {
                subjectDetails: 0,
                "subjectId.__v": 0
            }
        }
    ]);

    res.status(200).json({
        status: "success",
        count: sections.length,
        data: sections
    });
});

// ==========================================
// BULK CREATE SECTIONS
// ==========================================
exports.bulkCreateSections = AsyncErrorHandler(async (req, res) => {
    const { sections, subjectId } = req.body;

    if (!sections || !Array.isArray(sections) || sections.length === 0) {
        return res.status(400).json({
            success: false,
            message: "Please provide an array of section names",
        });
    }

    if (!subjectId) {
        return res.status(400).json({
            success: false,
            message: "Subject ID is required",
        });
    }

    // Prepare bulk operations
    const sectionsToCreate = sections.map(name => ({
        name: name.trim(),
        subjectId
    }));

    // Check for duplicates
    const existingNames = await SectionModel.find({
        subjectId,
        name: { $in: sections.map(s => s.trim()) }
    }).select('name');

    const existingNameSet = new Set(existingNames.map(s => s.name));

    const filteredSections = sectionsToCreate.filter(
        s => !existingNameSet.has(s.name)
    );

    if (filteredSections.length === 0) {
        return res.status(400).json({
            success: false,
            message: "All section names already exist in this subject",
        });
    }

    const createdSections = await SectionModel.insertMany(filteredSections);

    // Populate subject details
    const populatedSections = await SectionModel.aggregate([
        { $match: { _id: { $in: createdSections.map(s => s._id) } } },
        {
            $lookup: {
                from: "subjects",
                localField: "subjectId",
                foreignField: "_id",
                as: "subjectDetails"
            }
        },
        {
            $addFields: {
                subjectId: { $arrayElemAt: ["$subjectDetails", 0] }
            }
        },
        {
            $project: {
                subjectDetails: 0,
                "subjectId.__v": 0
            }
        }
    ]);

    res.status(201).json({
        status: "success",
        message: `${createdSections.length} sections created successfully`,
        data: populatedSections,
        skipped: sections.length - createdSections.length,
        skippedNames: existingNames.map(s => s.name)
    });
});