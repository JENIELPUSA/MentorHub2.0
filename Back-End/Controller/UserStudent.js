const AsyncErrorHandler = require("../Utils/AsyncErrorHandler");
const StudentModel = require("../Models/Student");
const UserModel = require("../Models/UserSchema");
const UserLogin = require("../Models/LogInSchema");
const mongoose = require("mongoose");

const MAX_ROWS_PER_REQUEST = 1000;




// Eksaktong fields: No, Code, Name, Sex, Course, Year, CP Nos, Email
const OPTIONAL_FIELDS = ["no", "sex", "course", "year", "cpNos", "email", "departmentId"];

const clean = (value) =>
    value === undefined || value === null ? "" : String(value).trim();

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const validationMessage = (error) =>
    error?.errors
        ? Object.values(error.errors).map((e) => e.message).join("; ")
        : error.message;

// =====================================================================
// BULK UPLOAD
// =====================================================================


exports.DisplayAllData = AsyncErrorHandler(async (req, res) => {

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const {
        search,
        yearLevel,
        departmentId,
        gender,
        course,
        role,
        status,
        isActive,
        sortBy = "createdAt",
        sortOrder = "desc"
    } = req.query;

    const matchStage = {};

    // ==========================================
    // SEARCH FILTER
    // ==========================================
    if (search) {
        matchStage.$or = [
            { first_name: { $regex: search.trim(), $options: "i" } },
            { last_name: { $regex: search.trim(), $options: "i" } },
            { course: { $regex: search.trim(), $options: "i" } },
            { major: { $regex: search.trim(), $options: "i" } },
            { address: { $regex: search.trim(), $options: "i" } },
            { username: { $regex: search.trim(), $options: "i" } },
        ];
    }

    // ==========================================
    // ROLE FILTER
    // ==========================================
    if (role) {
        const roles = role.split(",");
        matchStage.role = { $in: roles };
    }

    // ==========================================
    // YEAR LEVEL FILTER
    // ==========================================
    if (yearLevel) {
        const yearLevels = yearLevel.split(",");
        matchStage.yearLevel = { $in: yearLevels };
    }

    // ==========================================
    // DEPARTMENT FILTER
    // ==========================================
    if (departmentId) {
        matchStage.departmentId = new mongoose.Types.ObjectId(departmentId);
    }

    // ==========================================
    // GENDER FILTER
    // ==========================================
    if (gender) {
        matchStage.gender = gender;
    }

    // ==========================================
    // COURSE FILTER
    // ==========================================
    if (course) {
        matchStage.course = { $regex: course.trim(), $options: "i" };
    }

    // ==========================================
    // STATUS FILTER
    // ==========================================
    if (status) {
        matchStage.status = status;
    }

    // ==========================================
    // ISACTIVE FILTER
    // ==========================================
    if (isActive !== undefined) {
        matchStage.isActive = isActive === "true";
    }

    // ==========================================
    // SORTING
    // ==========================================
    const sortStage = {};
    sortStage[sortBy] = sortOrder === "desc" ? -1 : 1;

    // ==========================================
    // AGGREGATION PIPELINE - USERLOGIN LANG
    // ==========================================
    const result = await UserLogin.aggregate([
        // ==========================================
        // MATCH: Apply filters
        // ==========================================
        { $match: matchStage },

        // ==========================================
        // LOOKUP: Department details
        // ==========================================
        {
            $lookup: {
                from: "departments",
                localField: "departmentId",
                foreignField: "_id",
                as: "departmentDetails",
            }
        },

        // ==========================================
        // LOOKUP: Group details
        // ==========================================
        {
            $lookup: {
                from: "groups",
                localField: "groupId",
                foreignField: "_id",
                as: "groupDetails",
            }
        },

        // ==========================================
        // UNWIND: Department at Group
        // ==========================================
        {
            $unwind: {
                path: "$departmentDetails",
                preserveNullAndEmptyArrays: true
            }
        },
        {
            $unwind: {
                path: "$groupDetails",
                preserveNullAndEmptyArrays: true
            }
        },

        // ==========================================
        // COMPUTE FULL NAME AND AGE
        // ==========================================
        {
            $addFields: {
                fullName: {
                    $trim: {
                        input: {
                            $concat: [
                                "$first_name",
                                " ",
                                { $ifNull: ["$middle_name", ""] },
                                { $cond: [{ $ne: ["$middle_name", null] }, " ", ""] },
                                "$last_name",
                                { $cond: [{ $ne: ["$suffix", null] }, " ", ""] },
                                { $ifNull: ["$suffix", ""] },
                            ],
                        },
                    },
                },
                age: {
                    $cond: [
                        { $ne: ["$birthDate", null] },
                        {
                            $floor: {
                                $divide: [
                                    { $subtract: [new Date(), "$birthDate"] },
                                    31557600000
                                ]
                            }
                        },
                        null
                    ]
                }
            }
        },

        // ==========================================
        // SORTING
        // ==========================================
        { $sort: sortStage },

        // ==========================================
        // PROJECT: Select fields to display
        // ==========================================
        {
            $project: {
                _id: 1,
                first_name: 1,
                last_name: 1,
                middle_name: 1,
                suffix: 1,
                username: 1,
                role: 1,
                departmentId: 1,
                groupId: 1,
                yearLevel: 1,
                course: 1,
                major: 1,
                address: 1,
                gender: 1,
                birthDate: 1,
                contactNumber: 1,
                referralCode: 1,
                referredBy: 1,
                isActive: 1,
                isVerified: 1,
                status: 1,
                theme: 1,
                avatar: 1,
                fullName: 1,
                age: 1,
                createdAt: 1,
                updatedAt: 1,
                laboratoryId: 1,

                // ⬇️ ADDED — plaintext password for admin display
                actualpassword: 1,

                // Department Details
                department: {
                    _id: "$departmentDetails._id",
                    departmentName: "$departmentDetails.departmentName",
                    departmentCode: "$departmentDetails.departmentCode",
                },

                // Group Details
                group: {
                    _id: "$groupDetails._id",
                    name: "$groupDetails.name",
                },
            },
        },

        // ==========================================
        // FACET: Pagination and Statistics
        // ==========================================
        {
            $facet: {
                data: [
                    { $skip: skip },
                    { $limit: limit },
                ],
                totalCount: [{ $count: "count" }],
                statistics: [
                    {
                        $group: {
                            _id: null,
                            totalUsers: { $sum: 1 },
                            maleCount: {
                                $sum: { $cond: [{ $eq: ["$gender", "male"] }, 1, 0] }
                            },
                            femaleCount: {
                                $sum: { $cond: [{ $eq: ["$gender", "female"] }, 1, 0] }
                            },
                            studentCount: {
                                $sum: { $cond: [{ $eq: ["$role", "student"] }, 1, 0] }
                            },
                            instructorCount: {
                                $sum: { $cond: [{ $eq: ["$role", "subject_instructor"] }, 1, 0] }
                            },
                            adminCount: {
                                $sum: { $cond: [{ $eq: ["$role", "admin"] }, 1, 0] }
                            },
                            activeCount: {
                                $sum: { $cond: [{ $eq: ["$isActive", true] }, 1, 0] }
                            },
                            inactiveCount: {
                                $sum: { $cond: [{ $eq: ["$isActive", false] }, 1, 0] }
                            },
                            verifiedCount: {
                                $sum: { $cond: [{ $eq: ["$isVerified", true] }, 1, 0] }
                            },
                            unverifiedCount: {
                                $sum: { $cond: [{ $eq: ["$isVerified", false] }, 1, 0] }
                            },
                            yearLevelStats: {
                                $push: "$yearLevel"
                            },
                            roles: {
                                $addToSet: "$role"
                            },
                            statuses: {
                                $addToSet: "$status"
                            }
                        }
                    },
                    {
                        $project: {
                            totalUsers: 1,
                            maleCount: 1,
                            femaleCount: 1,
                            studentCount: 1,
                            instructorCount: 1,
                            adminCount: 1,
                            activeCount: 1,
                            inactiveCount: 1,
                            verifiedCount: 1,
                            unverifiedCount: 1,
                            roles: 1,
                            statuses: 1,
                            yearLevelStats: 1,
                        }
                    }
                ]
            },
        },
    ]);

    const users = result[0]?.data || [];
    const totalCount = result[0]?.totalCount[0]?.count || 0;
    const statistics = result[0]?.statistics[0] || {};

    // Compute year level distribution
    const yearLevelCounts = {};
    if (statistics.yearLevelStats) {
        statistics.yearLevelStats.forEach(level => {
            if (level) {
                yearLevelCounts[level] = (yearLevelCounts[level] || 0) + 1;
            }
        });
    }

    res.status(200).json({
        status: "success",
        pagination: {
            currentPage: page,
            totalPages: Math.ceil(totalCount / limit) || 0,
            totalCount,
            results: users.length,
            limit,
        },
        filters: {
            search: search || null,
            role: role || null,
            yearLevel: yearLevel || null,
            departmentId: departmentId || null,
            gender: gender || null,
            course: course || null,
            status: status || null,
            isActive: isActive || null,
        },
        statistics: {
            totalUsers: statistics.totalUsers || 0,
            maleCount: statistics.maleCount || 0,
            femaleCount: statistics.femaleCount || 0,
            studentCount: statistics.studentCount || 0,
            instructorCount: statistics.instructorCount || 0,
            adminCount: statistics.adminCount || 0,
            activeCount: statistics.activeCount || 0,
            inactiveCount: statistics.inactiveCount || 0,
            verifiedCount: statistics.verifiedCount || 0,
            unverifiedCount: statistics.unverifiedCount || 0,
            roles: statistics.roles || [],
            statuses: statistics.statuses || [],
            yearLevelDistribution: yearLevelCounts,
        },
        data: users,
    });
});


exports.DisplayUsersWithLogin = AsyncErrorHandler(async (req, res) => {
    console.log("DisplayUsersWithLogin Triggered");

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const {
        search,
        departmentId,
        gender,
        isActive,
        role,
        statusAccount,
        isVerified,
        sortBy = "createdAt",
        sortOrder = "desc"
    } = req.query;

    const matchStage = {};

    // ==========================================
    // SEARCH FILTER
    // ==========================================
    if (search) {
        matchStage.$or = [
            { first_name: { $regex: search.trim(), $options: "i" } },
            { last_name: { $regex: search.trim(), $options: "i" } },
            { email: { $regex: search.trim(), $options: "i" } },
        ];
    }

    // ==========================================
    // DEPARTMENT FILTER
    // ==========================================
    if (departmentId) {
        const deptIds = departmentId.split(",").map(id =>
            new mongoose.Types.ObjectId(id)
        );
        matchStage.departmentId = { $in: deptIds };
    }

    // ==========================================
    // GENDER FILTER
    // ==========================================
    if (gender) {
        matchStage.gender = gender;
    }

    // ==========================================
    // SORTING
    // ==========================================
    const sortStage = {};
    sortStage[sortBy] = sortOrder === "desc" ? -1 : 1;

    // ==========================================
    // AGGREGATION PIPELINE
    // ==========================================
    const result = await UserModel.aggregate([
        { $match: matchStage },

        {
            $lookup: {
                from: "departments",
                localField: "departmentId",
                foreignField: "_id",
                as: "departmentDetails",
            },
        },

        {
            $lookup: {
                from: "logins",
                localField: "_id",
                foreignField: "linkedId",
                as: "loginDetails",
            },
        },

        {
            $addFields: {
                departmentDetails: { $arrayElemAt: ["$departmentDetails", 0] },
                loginDetails: { $arrayElemAt: ["$loginDetails", 0] },
            },
        },

        {
            $match: isActive !== undefined ? {
                "loginDetails.isActive": isActive === "true"
            } : {},
        },

        {
            $match: role ? {
                "loginDetails.role": role
            } : {},
        },

        {
            $match: statusAccount ? {
                "loginDetails.statusAccount": statusAccount
            } : {},
        },

        {
            $match: isVerified !== undefined ? {
                "loginDetails.isVerified": isVerified === "true"
            } : {},
        },

        {
            $addFields: {
                fullName: {
                    $trim: {
                        input: {
                            $concat: [
                                "$first_name",
                                " ",
                                { $ifNull: ["$middle_name", ""] },
                                { $cond: [{ $ne: ["$middle_name", null] }, " ", ""] },
                                "$last_name",
                                { $cond: [{ $ne: ["$suffix", null] }, " ", ""] },
                                { $ifNull: ["$suffix", ""] },
                            ],
                        },
                    },
                },
                age: {
                    $cond: [
                        { $ne: ["$birthDate", null] },
                        {
                            $floor: {
                                $divide: [
                                    { $subtract: [new Date(), "$birthDate"] },
                                    31557600000
                                ]
                            }
                        },
                        null
                    ]
                }
            },
        },

        { $sort: sortStage },

        {
            $project: {
                _id: 1,
                first_name: 1,
                last_name: 1,
                middle_name: 1,
                suffix: 1,
                gender: 1,
                birthDate: 1,
                age: 1,
                contactNumber: 1,
                email: 1,
                isActive: 1,
                avatar: 1,
                departmentId: 1,
                referralCode: 1,
                referredBy: 1,
                createdAt: 1,
                updatedAt: 1,
                fullName: 1,

                department: {
                    _id: "$departmentDetails._id",
                    departmentName: "$departmentDetails.departmentName",
                    departmentCode: "$departmentDetails.departmentCode",
                },

                login: {
                    _id: "$loginDetails._id",
                    username: "$loginDetails.username",
                    email: "$loginDetails.email",
                    role: "$loginDetails.role",
                    selectedrole: "$loginDetails.selectedrole",
                    statusAccount: "$loginDetails.statusAccount",
                    isVerified: "$loginDetails.isVerified",
                    isActive: "$loginDetails.isActive",
                    lastLogin: "$loginDetails.lastLogin",
                    theme: "$loginDetails.theme",
                    linkedId: "$loginDetails.linkedId",
                    createdAt: "$loginDetails.createdAt",
                    updatedAt: "$loginDetails.updatedAt",
                },
            },
        },

        {
            $facet: {
                data: [
                    { $skip: skip },
                    { $limit: limit },
                ],
                totalCount: [{ $count: "count" }],
                statistics: [
                    {
                        $group: {
                            _id: null,
                            totalUsers: { $sum: 1 },
                            maleCount: {
                                $sum: { $cond: [{ $eq: ["$gender", "male"] }, 1, 0] }
                            },
                            femaleCount: {
                                $sum: { $cond: [{ $eq: ["$gender", "female"] }, 1, 0] }
                            },
                            activeUsers: {
                                $sum: { $cond: ["$isActive", 1, 0] }
                            },
                            activeLogin: {
                                $sum: { $cond: ["$loginDetails.isActive", 1, 0] }
                            },
                            verifiedLogin: {
                                $sum: { $cond: ["$loginDetails.isVerified", 1, 0] }
                            },
                            hasLogin: {
                                $sum: { $cond: [{ $ne: ["$loginDetails._id", null] }, 1, 0] }
                            },
                            roles: {
                                $addToSet: "$loginDetails.role"
                            },
                            statusAccounts: {
                                $addToSet: "$loginDetails.statusAccount"
                            }
                        }
                    },
                    {
                        $project: {
                            totalUsers: 1,
                            maleCount: 1,
                            femaleCount: 1,
                            activeUsers: 1,
                            inactiveUsers: {
                                $subtract: ["$totalUsers", "$activeUsers"]
                            },
                            activeLogin: 1,
                            inactiveLogin: {
                                $subtract: ["$totalUsers", "$activeLogin"]
                            },
                            verifiedLogin: 1,
                            unverifiedLogin: {
                                $subtract: ["$totalUsers", "$verifiedLogin"]
                            },
                            hasLogin: 1,
                            noLogin: {
                                $subtract: ["$totalUsers", "$hasLogin"]
                            },
                            roles: 1,
                            statusAccounts: 1,
                        }
                    }
                ]
            },
        },
    ]);

    const users = result[0].data || [];
    const totalCount = result[0].totalCount[0]?.count || 0;
    const statistics = result[0].statistics[0] || {};

    res.status(200).json({
        status: "success",
        pagination: {
            currentPage: page,
            totalPages: Math.ceil(totalCount / limit),
            totalCount,
            results: users.length,
            limit,
        },
        filters: {
            search: search || null,
            departmentId: departmentId || null,
            gender: gender || null,
            isActive: isActive || null,
            role: role || null,
            statusAccount: statusAccount || null,
            isVerified: isVerified || null,
        },
        statistics: {
            totalUsers: statistics.totalUsers || 0,
            maleCount: statistics.maleCount || 0,
            femaleCount: statistics.femaleCount || 0,
            activeUsers: statistics.activeUsers || 0,
            inactiveUsers: statistics.inactiveUsers || 0,
            activeLogin: statistics.activeLogin || 0,
            inactiveLogin: statistics.inactiveLogin || 0,
            verifiedLogin: statistics.verifiedLogin || 0,
            unverifiedLogin: statistics.unverifiedLogin || 0,
            hasLogin: statistics.hasLogin || 0,
            noLogin: statistics.noLogin || 0,
            roles: statistics.roles || [],
            statusAccounts: statistics.statusAccounts || [],
        },
        data: users,
    });
});

exports.GetAdviserDropdownOptions = AsyncErrorHandler(async (req, res) => {
    console.log("GetAdviserDropdownOptions Triggered");

    const advisers = await UserLogin.find({
        status: "Active",
        role: { $in: ["adviser", "panelist"] }  // ← TAMA!
    })
        .select("_id first_name last_name email username role")
        .lean();
    res.status(200).json({
        success: true,
        data: advisers,
        total: advisers.length,
    });
});




exports.Uploadbulk = AsyncErrorHandler(async (req, res) => {
    try {
        const students = Array.isArray(req.body) ? req.body : req.body?.students;

        if (!Array.isArray(students) || students.length === 0) {
            return res.status(400).json({
                status: "fail",
                success: false,
                message: "Please provide student records for bulk upload.",
            });
        }

        if (students.length > MAX_ROWS_PER_REQUEST) {
            return res.status(413).json({
                status: "fail",
                success: false,
                message: `Too many rows in one request (${students.length}). Max is ${MAX_ROWS_PER_REQUEST}; send them in batches.`,
            });
        }

        const invalidRows = [];
        const skipped = [];
        const candidates = [];
        const seenCodes = new Set();

        // ---- 1. Required fields + normalize ----
        students.forEach((row, index) => {
            const rowNumber = row?._row || index + 2;
            const code = clean(row?.code).toUpperCase();
            const name = clean(row?.name);

            const missing = [];
            if (!code) missing.push("Code");
            if (!name) missing.push("Name");

            if (missing.length) {
                invalidRows.push({ row: rowNumber, code: code || "(no code)", missing });
                return;
            }

            if (seenCodes.has(code)) {
                invalidRows.push({
                    row: rowNumber,
                    code,
                    error: "Duplicate Code in the uploaded file.",
                });
                return;
            }
            seenCodes.add(code);

            const normalized = { code, name };

            // Skip blank optional fields
            OPTIONAL_FIELDS.forEach((field) => {
                const value = clean(row[field]);
                if (value) normalized[field] = value;
            });

            candidates.push({ normalized, rowNumber });
        });

        // ---- 2. Existing codes — ISANG query ----
        const existing = candidates.length
            ? await StudentModel.find({
                code: { $in: candidates.map((c) => c.normalized.code) },
            })
                .select("code")
                .lean()
            : [];

        const existingCodes = new Set(existing.map((s) => s.code));

        // ---- 3. Skip existing + schema validation ----
        const validDocs = [];

        candidates.forEach(({ normalized, rowNumber }) => {
            // Existing na: laktawan, hindi ito error
            if (existingCodes.has(normalized.code)) {
                skipped.push({
                    row: rowNumber,
                    code: normalized.code,
                    reason: "Code already exists.",
                });
                return;
            }

            if (
                normalized.departmentId &&
                !mongoose.Types.ObjectId.isValid(normalized.departmentId)
            ) {
                invalidRows.push({
                    row: rowNumber,
                    code: normalized.code,
                    error: "Invalid departmentId.",
                });
                return;
            }

            const doc = new StudentModel(normalized);
            const validationError = doc.validateSync();

            if (validationError) {
                invalidRows.push({
                    row: rowNumber,
                    code: normalized.code,
                    error: validationMessage(validationError),
                });
                return;
            }

            validDocs.push({ doc, rowNumber });
        });

        // ---- 4. Insert ----
        let insertedCount = 0;
        const writeErrors = [];

        if (validDocs.length) {
            try {
                const inserted = await StudentModel.insertMany(
                    validDocs.map((v) => v.doc),
                    { ordered: false }
                );
                insertedCount = inserted.length;
            } catch (bulkError) {
                if (!bulkError.writeErrors && bulkError.code !== 11000) {
                    throw bulkError;
                }

                const errors = bulkError.writeErrors || [];

                errors.forEach((e) => {
                    const source = validDocs[e.index];
                    const errorCode = e.code ?? e.err?.code;
                    const errmsg = e.errmsg || e.err?.errmsg || e.message || "";
                    const info = {
                        row: source?.rowNumber,
                        code: source?.doc?.code,
                    };

                    // Naunahan ng ibang upload: skip din
                    if (errorCode === 11000 && /index: code_1\b/.test(errmsg)) {
                        skipped.push({ ...info, reason: "Code already exists." });
                        return;
                    }

                    writeErrors.push({ ...info, error: errmsg });
                });

                insertedCount =
                    bulkError.insertedDocs?.length ??
                    bulkError.result?.insertedCount ??
                    validDocs.length - errors.length;
            }
        }

        const failed = [...invalidRows, ...writeErrors];

        return res.status(200).json({
            status: "success",
            success: insertedCount > 0 || failed.length === 0,
            message:
                `Uploaded ${insertedCount} of ${students.length} students.` +
                (skipped.length ? ` ${skipped.length} skipped (already exist).` : "") +
                (failed.length ? ` ${failed.length} failed.` : ""),
            data: {
                insertedCount,
                skippedCount: skipped.length,
                failedCount: failed.length,
                total: students.length,
                skipped,
                failed,
            },
        });
    } catch (error) {
        console.error("Bulk Student Upload Error:", error);

        return res.status(error.statusCode || 500).json({
            status: "error",
            success: false,
            message: error.message || "An error occurred during bulk student upload.",
            error: process.env.NODE_ENV === "development" ? error.stack : undefined,
        });
    }
});

// =====================================================================
// DISPLAY ALL STUDENTS
// =====================================================================
exports.DisplayAllStudent = AsyncErrorHandler(async (req, res) => {
    try {
        const page = Math.max(parseInt(req.query.page) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 200);
        const skip = (page - 1) * limit;

        const {
            search,
            code,
            departmentId,
            year,
            sex,
            course,
            sortBy = "no",      // Default na naka-sort by "no"
            sortOrder = "asc",  // Default na ascending (1, 2, 3... 100)
        } = req.query;

        const matchStage = {};

        // SEARCH
        if (search && search.trim()) {
            const rx = { $regex: escapeRegex(search.trim()), $options: "i" };
            matchStage.$or = [
                { code: rx },
                { name: rx },
                { course: rx },
                { email: rx },
                { cpNos: rx },
            ];
        }

        // CODE
        if (code) {
            matchStage.code = { $regex: escapeRegex(code.trim()), $options: "i" };
        }

        // DEPARTMENT
        if (departmentId) {
            if (!mongoose.Types.ObjectId.isValid(departmentId)) {
                return res.status(400).json({
                    status: "fail",
                    message: "Invalid departmentId.",
                });
            }
            matchStage.departmentId = new mongoose.Types.ObjectId(departmentId);
        }

        // YEAR
        if (year) {
            matchStage.year = { $in: year.split(",") };
        }

        // SEX (case-insensitive, exact)
        if (sex) {
            matchStage.sex = { $regex: `^${escapeRegex(sex.trim())}$`, $options: "i" };
        }

        // COURSE
        if (course) {
            matchStage.course = { $regex: escapeRegex(course.trim()), $options: "i" };
        }

        // SORTING (Idinagdag ang "no" at ginawang numeric sort)
        const allowedSortFields = ["no", "createdAt", "code", "name", "year", "course", "sex"];
        const safeSortBy = allowedSortFields.includes(sortBy) ? sortBy : "no";
        const sortDirection = sortOrder.toLowerCase() === "desc" ? -1 : 1;
        
        const sortStage =
            safeSortBy === "no"
                ? { numericNo: sortDirection, _id: 1 }
                : { [safeSortBy]: sortDirection, _id: 1 };

        // Unang letra ng sex (M/F/Male/Female, kahit anong case)
        const sexInitial = {
            $substrCP: [{ $toLower: { $ifNull: ["$sex", ""] } }, 0, 1],
        };

        const result = await StudentModel.aggregate([
            { $match: matchStage },

            // I-convert ang "no" sa integer para siguradong 1, 2, ... 10, 11 (hindi 1, 10, 100, 2)
            {
                $addFields: {
                    numericNo: {
                        $convert: {
                            input: "$no",
                            to: "int",
                            onError: 999999,
                            onNull: 999999,
                        },
                    },
                },
            },

            {
                $lookup: {
                    from: "departments",
                    localField: "departmentId",
                    foreignField: "_id",
                    as: "departmentDetails",
                },
            },
            {
                $unwind: {
                    path: "$departmentDetails",
                    preserveNullAndEmptyArrays: true,
                },
            },

            { $sort: sortStage },

            {
                $project: {
                    _id: 1,
                    no: 1,
                    code: 1,
                    name: 1,
                    sex: 1,
                    course: 1,
                    year: 1,
                    cpNos: 1,
                    email: 1,
                    departmentId: 1,
                    createdAt: 1,
                    updatedAt: 1,
                    department: {
                        _id: "$departmentDetails._id",
                        departmentName: "$departmentDetails.departmentName",
                        departmentCode: "$departmentDetails.departmentCode",
                    },
                },
            },

            {
                $facet: {
                    data: [{ $skip: skip }, { $limit: limit }],
                    totalCount: [{ $count: "count" }],
                    statistics: [
                        {
                            $group: {
                                _id: null,
                                totalStudents: { $sum: 1 },
                                maleCount: {
                                    $sum: { $cond: [{ $eq: [sexInitial, "m"] }, 1, 0] },
                                },
                                femaleCount: {
                                    $sum: { $cond: [{ $eq: [sexInitial, "f"] }, 1, 0] },
                                },
                                years: { $push: "$year" },
                                courses: { $addToSet: "$course" },
                            },
                        },
                    ],
                },
            },
        ]);

        const students = result[0]?.data || [];
        const totalCount = result[0]?.totalCount[0]?.count || 0;
        const statistics = result[0]?.statistics[0] || {};

        const yearCounts = {};
        (statistics.years || []).forEach((y) => {
            if (y) yearCounts[y] = (yearCounts[y] || 0) + 1;
        });

        res.status(200).json({
            status: "success",
            message: "Students retrieved successfully.",

            pagination: {
                currentPage: page,
                totalPages: Math.ceil(totalCount / limit) || 0,
                totalCount,
                results: students.length,
                limit,
            },

            filters: {
                search: search || null,
                code: code || null,
                departmentId: departmentId || null,
                year: year || null,
                sex: sex || null,
                course: course || null,
            },

            statistics: {
                totalStudents: statistics.totalStudents || 0,
                maleCount: statistics.maleCount || 0,
                femaleCount: statistics.femaleCount || 0,
                yearDistribution: yearCounts,
                courses: (statistics.courses || []).filter(Boolean),
            },

            data: students,
        });
    } catch (error) {
        console.error("DisplayAllStudent Error:", error);

        res.status(500).json({
            status: "error",
            message: "Failed to retrieve students.",
            error: error.message,
        });
    }
});

// =====================================================================
// CREATE STUDENT
// =====================================================================
exports.CreateStudent = AsyncErrorHandler(async (req, res) => {
    try {
        const body = {
            code: clean(req.body?.code).toUpperCase(),
            name: clean(req.body?.name),
        };

        console.log("body",body)

        OPTIONAL_FIELDS.forEach((field) => {
            const value = clean(req.body?.[field]);
            if (value) body[field] = value;
        });

        const missing = ["code", "name"].filter((f) => !body[f]);
        if (missing.length) {
            return res.status(400).json({
                status: "fail",
                success: false,
                message: `Missing required field(s): ${missing.join(", ")}`,
            });
        }

        if (body.departmentId && !mongoose.Types.ObjectId.isValid(body.departmentId)) {
            return res.status(400).json({
                status: "fail",
                success: false,
                message: "Invalid departmentId.",
            });
        }

        const exists = await StudentModel.findOne({ code: body.code }).lean();
        if (exists) {
            return res.status(409).json({
                status: "fail",
                success: false,
                message: "Code already exists.",
            });
        }

        const student = await StudentModel.create(body);

        return res.status(201).json({
            status: "success",
            success: true,
            message: "Student created successfully.",
            data: student,
        });
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({
                status: "fail",
                success: false,
                message: validationMessage(error),
            });
        }
        if (error.code === 11000) {
            return res.status(409).json({
                status: "fail",
                success: false,
                message: "Code already exists.",
            });
        }
        console.error("CreateStudent Error:", error);
        return res.status(500).json({
            status: "error",
            success: false,
            message: error.message || "Failed to create student.",
        });
    }
});

// =====================================================================
// UPDATE STUDENT
// =====================================================================
exports.UpdateStudent = AsyncErrorHandler(async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                status: "fail",
                success: false,
                message: "Invalid student id.",
            });
        }

        const updates = {};

        if (req.body?.name !== undefined) {
            const name = clean(req.body.name);
            if (!name) {
                return res.status(400).json({
                    status: "fail",
                    success: false,
                    message: "Name is required.",
                });
            }
            updates.name = name;
        }

        // Hindi binabago ang code dito
        OPTIONAL_FIELDS.forEach((field) => {
            if (req.body?.[field] === undefined) return;
            const value = clean(req.body[field]);
            updates[field] = value || null; // i-clear kapag blangko
        });

        if (updates.departmentId && !mongoose.Types.ObjectId.isValid(updates.departmentId)) {
            return res.status(400).json({
                status: "fail",
                success: false,
                message: "Invalid departmentId.",
            });
        }

        const student = await StudentModel.findByIdAndUpdate(
            id,
            { $set: updates },
            { new: true, runValidators: true }
        );

        if (!student) {
            return res.status(404).json({
                status: "fail",
                success: false,
                message: "Student not found.",
            });
        }

        return res.status(200).json({
            status: "success",
            success: true,
            message: "Student updated successfully.",
            data: student,
        });
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({
                status: "fail",
                success: false,
                message: validationMessage(error),
            });
        }
        console.error("UpdateStudent Error:", error);
        return res.status(500).json({
            status: "error",
            success: false,
            message: error.message || "Failed to update student.",
        });
    }
});

// =====================================================================
// DELETE STUDENT
// =====================================================================
exports.DeleteStudent = AsyncErrorHandler(async (req, res) => {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({
            status: "fail",
            success: false,
            message: "Invalid student id.",
        });
    }

    const student = await StudentModel.findByIdAndDelete(id);

    if (!student) {
        return res.status(404).json({
            status: "fail",
            success: false,
            message: "Student not found.",
        });
    }

    return res.status(200).json({
        status: "success",
        success: true,
        message: "Student deleted successfully.",
    });
});

