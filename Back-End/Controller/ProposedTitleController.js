const AsyncErrorHandler = require("../Utils/AsyncErrorHandler");
const ProposedTitleModel = require("./../Models/ProposedTitle");
const GroupModel = require("../Models/GroupName")
const path = require("path");
const mongoose = require("mongoose");
const axios = require("axios");
const fs = require("fs");
const UserLoginModel = require("../Models/LogInSchema")


const { pdf } = require("pdf-to-img");

const Group = require("./../Models/GroupName");
const NotificationSchema = require("../Models/NotificationSchema");
const UserLoginSchema = require("../Models/LogInSchema");


const cloudinary = require("cloudinary").v2;

// ============================================================
//  CLOUDINARY CONFIG
// ============================================================
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});


// ============================================================
// CHAPTER CONFIG
// ============================================================
const REQUIRED_CHAPTERS = ["Chapter 1", "Chapter 2", "Chapter 3", "Chapter 4", "Chapter 5"];

// ============================================================
//  EXISTING HELPERS (UNCHANGED)
// ============================================================
function syncChapterCompletion(doc) {
  if (!doc || !Array.isArray(doc.titleUrlTracking)) {
    if (doc) {
      doc.completedChapters = [];
      doc.isAllChaptersCompleted = false;
    }
    return doc;
  }
  const completedSet = new Set();
  doc.titleUrlTracking.forEach((t) => {
    if (t.isCompleted === true && t.chapter) completedSet.add(t.chapter);
  });
  doc.completedChapters = Array.from(completedSet);
  doc.isAllChaptersCompleted = REQUIRED_CHAPTERS.every((ch) => completedSet.has(ch));
  return doc;
}


const buildObjectivesStage = () => ({
  $ifNull: ["$objectives", []],
});

const buildAdviserLookupStages = () => [
  {
    $lookup: {
      from: "userloginschemas",
      localField: "adviserId",
      foreignField: "_id",
      as: "adviserInfo",
    },
  },
  { $unwind: { path: "$adviserInfo", preserveNullAndEmptyArrays: true } },
  {
    $lookup: {
      from: "userloginschemas",
      localField: "coAdviserId",
      foreignField: "_id",
      as: "coAdviserInfo",
    },
  },
  { $unwind: { path: "$coAdviserInfo", preserveNullAndEmptyArrays: true } },
];


const buildReviewedByLookupStage = () => ({
  $lookup: {
    from: "userloginschemas",
    let: { reviewerIds: { $ifNull: ["$reviewedBy.reviewerId", []] } },
    pipeline: [
      { $match: { $expr: { $in: ["$_id", "$$reviewerIds"] } } },
      {
        $project: {
          first_name: 1,
          last_name: 1,
          email: 1,
          role: 1,
          full_name: {
            $concat: [
              { $ifNull: ["$first_name", ""] },
              " ",
              { $ifNull: ["$last_name", ""] },
            ],
          },
        },
      },
    ],
    as: "reviewerProfiles",
  },
});

const buildReviewsWithProfilesStage = () => ({
  $map: {
    input: { $ifNull: ["$reviewedBy", []] },
    as: "rev",
    in: {
      reviewerId: "$$rev.reviewerId",
      reviewerProfile: {
        $arrayElemAt: [
          {
            $filter: {
              input: "$reviewerProfiles",
              as: "p",
              cond: { $eq: ["$$p._id", "$$rev.reviewerId"] },
            },
          },
          0,
        ],
      },
      decision: "$$rev.decision",
      feedback: "$$rev.feedback",
      scores: "$$rev.scores",
      reviewedAt: "$$rev.reviewedAt",
    },
  },
});


const ChapterMilestone = require("../Models/ChapterMilestoneSchema");
// Paalala: mongoose, AsyncErrorHandler, UserLoginSchema, Group, ProposedTitleModel
// ay naka-import na sa taas ng controller mo (gaya ng dati).

const CHAPTERS = ChapterMilestone.CHAPTERS || [
  "Chapter 1",
  "Chapter 2",
  "Chapter 3",
  "Chapter 4",
  "Chapter 5",
  "Full Manuscript"
];

const ONE_YEAR_AGO = () => new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);

const monthNames = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
];

// ---------- helpers ----------
const userProjection = (path) => ({
  _id: `$${path}._id`,
  first_name: `$${path}.first_name`,
  last_name: `$${path}.last_name`,
  email: `$${path}.email`,
  role: `$${path}.role`,
  fullName: {
    $trim: {
      input: {
        $concat: [
          { $ifNull: [`$${path}.first_name`, ""] },
          " ",
          { $ifNull: [`$${path}.last_name`, ""] }
        ]
      }
    }
  }
});

const percent = (part, total) => ({
  $cond: [
    { $gt: [total, 0] },
    { $round: [{ $multiply: [{ $divide: [part, total] }, 100] }, 0] },
    0
  ]
});

const countWhere = (input, cond) => ({
  $size: { $filter: { input, as: "c", cond } }
});

const nonEmptyUrlFilter = {
  $filter: {
    input: { $ifNull: ["$titleUrlTracking", []] },
    as: "tracking",
    cond: {
      $and: [
        { $ne: ["$$tracking.url", null] },
        { $ne: ["$$tracking.url", ""] }
      ]
    }
  }
};

// =====================================================================
// I-match ang titleUrlTracking.urls.milestoneId -> ChapterMilestone.milestones._id
// gamit ang groupCompletedMilestones (galing sa lookup by groupId).
// Completed lang ang matitira.
// =====================================================================
const completedMilestoneLinkStages = [
  { $unwind: "$titleUrlTracking" },
  { $unwind: "$titleUrlTracking.urls" },
  { $match: { "titleUrlTracking.urls.milestoneId": { $nin: [null, ""] } } },
  {
    $addFields: {
      matchedMilestone: {
        $arrayElemAt: [
          {
            $filter: {
              input: { $ifNull: ["$groupCompletedMilestones", []] },
              as: "cm",
              cond: {
                $eq: [
                  { $toString: "$$cm.milestone._id" },
                  { $toString: "$titleUrlTracking.urls.milestoneId" }
                ]
              }
            }
          },
          0
        ]
      },
      trackingComments: {
        $filter: {
          input: { $ifNull: ["$urlComments", []] },
          as: "c",
          cond: { $eq: ["$$c.proposedTitleId", "$titleUrlTracking._id"] }
        }
      }
    }
  },
  { $match: { matchedMilestone: { $ne: null } } }
];

exports.GetProposedTitleStatistics = AsyncErrorHandler(async (req, res) => {
  try {
    const { groupId, dateFrom, dateTo } = req.query;
    const role = req.user.role?.toLowerCase().trim();
    const userObjectId = new mongoose.Types.ObjectId(req.user._id);

    console.log("\n========== GET PROPOSED TITLE STATISTICS ==========");
    console.log("QUERY:", req.query, "| USER:", req.user._id, "| ROLE:", role);

    // Group name: sinusuportahan ang "name" at "groupName" na field ng Group schema
    const GROUP_NAME_EXPR = {
      $ifNull: ["$groupInfo.name", "$groupInfo.groupName"]
    };
    const GROUP_NAME_OR_UNASSIGNED = {
      $ifNull: [GROUP_NAME_EXPR, "Unassigned"]
    };

    const needsGroupFilter = ["adviser", "coadviser", "panelist"].includes(role);

    // =================================================================
    // TARGET GROUP (isang group lang ang kukunin)
    // =================================================================
    let targetGroupId = null;

    if (role === "student") {
      // Student: laging sarili niyang group, hindi mapapalitan ng query param
      const student = await UserLoginSchema.findById(userObjectId)
        .select("referredBy")
        .lean();

      const studentGroup = student?.referredBy
        ? await Group.findOne({ referralCode: student.referredBy })
            .select("_id")
            .lean()
        : null;

      // Walang group -> dummy id para walang tumugma
      targetGroupId = studentGroup?._id ?? new mongoose.Types.ObjectId();
    } else if (groupId) {
      if (!mongoose.Types.ObjectId.isValid(groupId)) {
        return res.status(400).json({
          status: "fail",
          message: "Invalid groupId"
        });
      }
      targetGroupId = new mongoose.Types.ObjectId(groupId);
    }

    // Adviser / coadviser / panelist: dapat kabilang sila sa group na pinili
    if (needsGroupFilter && targetGroupId) {
      const allowed = await Group.exists({
        _id: targetGroupId,
        $or: [
          { adviserId: userObjectId },
          { coadviserId: userObjectId },
          { panelistIds: userObjectId }
        ]
      });
      if (!allowed) {
        return res.status(403).json({
          status: "fail",
          message: "Not allowed for this group"
        });
      }
    }

    // =================================================================
    // MATCH STAGE
    // =================================================================
    const matchStage = {};

    if (targetGroupId) matchStage.groupId = targetGroupId;

    if (dateFrom || dateTo) {
      matchStage.createdAt = {};
      if (dateFrom) matchStage.createdAt.$gte = new Date(dateFrom);
      if (dateTo) {
        const endDate = new Date(dateTo);
        endDate.setHours(23, 59, 59, 999);
        matchStage.createdAt.$lte = endDate;
      }
    }

    console.log("MATCH STAGE:", JSON.stringify(matchStage));
    console.log("TARGET GROUP:", targetGroupId ? String(targetGroupId) : null);
    console.log("NEEDS GROUP FILTER:", needsGroupFilter);

    // =================================================================
    // MAIN PIPELINE (ProposedTitle)
    // =================================================================
    const pipeline = [
      { $match: matchStage },
      {
        $lookup: {
          from: "groups",
          localField: "groupId",
          foreignField: "_id",
          as: "groupInfo"
        }
      },
      { $unwind: { path: "$groupInfo", preserveNullAndEmptyArrays: true } },
      ...(needsGroupFilter
        ? [
            {
              $match: {
                $or: [
                  { "groupInfo.adviserId": userObjectId },
                  { "groupInfo.coadviserId": userObjectId },
                  { "groupInfo.panelistIds": userObjectId }
                ]
              }
            }
          ]
        : []),

      // ---------- lahat ng comments ng bawat tracking ----------
      {
        $lookup: {
          from: "comments",
          let: {
            trackingIds: {
              $map: {
                input: { $ifNull: ["$titleUrlTracking", []] },
                as: "tracking",
                in: "$$tracking._id"
              }
            }
          },
          pipeline: [
            { $match: { $expr: { $in: ["$proposedTitleId", "$$trackingIds"] } } },
            {
              $lookup: {
                from: "userloginschemas",
                localField: "userId",
                foreignField: "_id",
                as: "author"
              }
            },
            { $unwind: { path: "$author", preserveNullAndEmptyArrays: true } },
            {
              $project: {
                _id: 1,
                proposedTitleId: 1,
                userId: 1,
                text: 1,
                pageNumber: 1,
                position: 1,
                selectedText: 1,
                color: 1,
                annotationType: 1,
                annotationLabel: 1,
                severity: 1,
                authorRole: 1,
                isResolved: 1,
                resolvedBy: 1,
                resolvedAt: 1,
                parentCommentId: 1,
                createdAt: 1,
                updatedAt: 1,
                author: {
                  _id: "$author._id",
                  first_name: "$author.first_name",
                  last_name: "$author.last_name",
                  email: "$author.email",
                  role: "$author.role"
                }
              }
            }
          ],
          as: "urlComments"
        }
      },

      // ---------- COMPLETED milestones ng SAME GROUP ----------
      {
        $lookup: {
          from: "chaptermilestones",
          let: { gid: "$groupId" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $ne: ["$$gid", null] },
                    { $eq: ["$groupId", "$$gid"] }
                  ]
                }
              }
            },
            { $unwind: "$milestones" },
            { $match: { "milestones.status": "Completed" } },
            {
              $project: {
                _id: 1,
                chapter: 1,
                groupId: 1,
                milestone: "$milestones"
              }
            }
          ],
          as: "groupCompletedMilestones"
        }
      },

      {
        $facet: {
          // ---------------- PROPOSAL STATS ----------------
          summary: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                approved: { $sum: { $cond: [{ $eq: ["$status", "Approved"] }, 1, 0] } },
                pending: { $sum: { $cond: [{ $eq: ["$status", "Pending"] }, 1, 0] } },
                rejected: { $sum: { $cond: [{ $eq: ["$status", "Rejected"] }, 1, 0] } },
                forRevision: {
                  $sum: {
                    $cond: [{ $in: ["$status", ["Revision", "For Revision"]] }, 1, 0]
                  }
                }
              }
            }
          ],

          byStatus: [
            { $group: { _id: "$status", count: { $sum: 1 } } },
            { $sort: { count: -1 } }
          ],

          byMonth: [
            {
              $group: {
                _id: { year: { $year: "$createdAt" }, month: { $month: "$createdAt" } },
                count: { $sum: 1 }
              }
            },
            { $sort: { "_id.year": 1, "_id.month": 1 } }
          ],

          byGroup: [
            {
              $group: {
                _id: "$groupId",
                groupName: { $first: GROUP_NAME_EXPR },
                count: { $sum: 1 }
              }
            },
            { $sort: { count: -1 } },
            { $limit: 10 },
            {
              $project: {
                _id: 0,
                groupId: "$_id",
                groupName: { $ifNull: ["$groupName", "Unassigned"] },
                count: 1
              }
            }
          ],

          // ---------------- URL STATS ----------------
          totalUrls: [
            { $project: { urlCount: { $size: nonEmptyUrlFilter } } },
            { $group: { _id: null, totalUrls: { $sum: "$urlCount" } } }
          ],

          urlCoverage: [
            { $project: { hasUrl: { $gt: [{ $size: nonEmptyUrlFilter }, 0] } } },
            {
              $group: {
                _id: null,
                withUrls: { $sum: { $cond: ["$hasUrl", 1, 0] } },
                withoutUrls: { $sum: { $cond: ["$hasUrl", 0, 1] } }
              }
            }
          ],

          urlsByGroup: [
            {
              $project: {
                groupId: 1,
                groupName: GROUP_NAME_OR_UNASSIGNED,
                urlCount: { $size: nonEmptyUrlFilter }
              }
            },
            {
              $group: {
                _id: "$groupId",
                groupName: { $first: "$groupName" },
                urlCount: { $sum: "$urlCount" }
              }
            },
            { $sort: { urlCount: -1 } },
            { $limit: 10 },
            { $project: { _id: 0, groupId: "$_id", groupName: 1, urlCount: 1 } }
          ],

          // ---------------- COMMENT STATS ----------------
          commentStats: [
            { $unwind: "$urlComments" },
            {
              $group: {
                _id: null,
                totalComments: { $sum: 1 },
                resolved: {
                  $sum: { $cond: [{ $eq: ["$urlComments.isResolved", true] }, 1, 0] }
                },
                unresolved: {
                  $sum: { $cond: [{ $ne: ["$urlComments.isResolved", true] }, 1, 0] }
                },
                replies: {
                  $sum: {
                    $cond: [
                      { $ne: [{ $ifNull: ["$urlComments.parentCommentId", null] }, null] },
                      1,
                      0
                    ]
                  }
                }
              }
            }
          ],

          commentsByType: [
            { $unwind: "$urlComments" },
            { $group: { _id: "$urlComments.annotationType", count: { $sum: 1 } } },
            { $sort: { count: -1 } }
          ],

          commentsBySeverity: [
            { $unwind: "$urlComments" },
            { $group: { _id: "$urlComments.severity", count: { $sum: 1 } } },
            { $sort: { count: -1 } }
          ],

          // sino ang pinaka-maraming comment (adviser / panelist / etc.)
          commentsByAuthorRole: [
            { $unwind: "$urlComments" },
            {
              $group: {
                _id: {
                  $ifNull: ["$urlComments.authorRole", "$urlComments.author.role"]
                },
                count: { $sum: 1 },
                resolved: {
                  $sum: { $cond: [{ $eq: ["$urlComments.isResolved", true] }, 1, 0] }
                }
              }
            },
            { $sort: { count: -1 } }
          ],

          // top reviewers
          topCommenters: [
            { $unwind: "$urlComments" },
            {
              $group: {
                _id: "$urlComments.userId",
                author: { $first: "$urlComments.author" },
                count: { $sum: 1 }
              }
            },
            { $sort: { count: -1 } },
            { $limit: 10 },
            { $project: { _id: 0, userId: "$_id", author: 1, count: 1 } }
          ],

          // Gumamit ng urlComments na na-fetch na (walang dagdag na lookup)
          commentsByUrl: [
            { $unwind: "$titleUrlTracking" },
            {
              $addFields: {
                urlCommentDocs: {
                  $filter: {
                    input: { $ifNull: ["$urlComments", []] },
                    as: "c",
                    cond: { $eq: ["$$c.proposedTitleId", "$titleUrlTracking._id"] }
                  }
                }
              }
            },
            {
              $project: {
                proposedTitleId: "$_id",
                urlId: "$titleUrlTracking._id",
                urlLabel: { $ifNull: ["$titleUrlTracking.label", "$titleUrlTracking.url"] },
                url: "$titleUrlTracking.url",
                title: "$title",
                groupName: GROUP_NAME_OR_UNASSIGNED,
                commentCount: { $size: "$urlCommentDocs" },
                unresolvedCount: countWhere("$urlCommentDocs", {
                  $ne: ["$$c.isResolved", true]
                })
              }
            },
            { $sort: { commentCount: -1 } },
            { $limit: 10 }
          ],

          commentsByGroup: [
            { $unwind: "$urlComments" },
            {
              $group: {
                _id: "$groupId",
                groupName: { $first: GROUP_NAME_EXPR },
                count: { $sum: 1 }
              }
            },
            { $sort: { count: -1 } },
            { $limit: 10 },
            {
              $project: {
                _id: 0,
                groupId: "$_id",
                groupName: { $ifNull: ["$groupName", "Unassigned"] },
                count: 1
              }
            }
          ],

          commentsByMonth: [
            { $unwind: "$urlComments" },
            {
              $group: {
                _id: {
                  year: { $year: "$urlComments.createdAt" },
                  month: { $month: "$urlComments.createdAt" }
                },
                count: { $sum: 1 }
              }
            },
            { $sort: { "_id.year": 1, "_id.month": 1 } }
          ],

          commentActivityByDate: [
            { $unwind: "$urlComments" },
            { $match: { "urlComments.createdAt": { $gte: ONE_YEAR_AGO() } } },
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: "%Y-%m-%d",
                    date: "$urlComments.createdAt",
                    timezone: "Asia/Manila"
                  }
                },
                count: { $sum: 1 }
              }
            },
            { $sort: { _id: 1 } }
          ],

          proposalActivityByDate: [
            { $match: { createdAt: { $gte: ONE_YEAR_AGO() } } },
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: "%Y-%m-%d",
                    date: "$createdAt",
                    timezone: "Asia/Manila"
                  }
                },
                count: { $sum: 1 }
              }
            },
            { $sort: { _id: 1 } }
          ],

          // proposals + comments per araw (heatmap)
          activityByDate: [
            {
              $project: {
                activities: {
                  $concatArrays: [
                    [{ date: "$createdAt", type: "proposal" }],
                    {
                      $map: {
                        input: { $ifNull: ["$urlComments", []] },
                        as: "comment",
                        in: { date: "$$comment.createdAt", type: "comment" }
                      }
                    }
                  ]
                }
              }
            },
            { $unwind: "$activities" },
            { $match: { "activities.date": { $gte: ONE_YEAR_AGO() } } },
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: "%Y-%m-%d",
                    date: "$activities.date",
                    timezone: "Asia/Manila"
                  }
                },
                proposals: {
                  $sum: { $cond: [{ $eq: ["$activities.type", "proposal"] }, 1, 0] }
                },
                comments: {
                  $sum: { $cond: [{ $eq: ["$activities.type", "comment"] }, 1, 0] }
                }
              }
            },
            {
              $project: {
                _id: 0,
                date: "$_id",
                proposals: 1,
                comments: 1,
                count: { $add: ["$proposals", "$comments"] }
              }
            },
            { $sort: { date: 1 } }
          ],

          // ---------------- MILESTONE GRAPH (COMPLETED + MATCH BY GROUP) ----------------
          milestoneGraph: [
            ...completedMilestoneLinkStages,
            // dedupe per milestone + tracking
            {
              $group: {
                _id: {
                  milestoneId: "$matchedMilestone.milestone._id",
                  trackingId: "$titleUrlTracking._id"
                },
                chapterMilestoneId: { $first: "$matchedMilestone._id" },
                chapter: { $first: "$matchedMilestone.chapter" },
                groupId: { $first: "$groupId" },
                groupName: { $first: GROUP_NAME_EXPR },
                proposedTitleId: { $first: "$_id" },
                milestone: { $first: "$matchedMilestone.milestone" },
                comments: { $first: "$trackingComments" }
              }
            },
            {
              $group: {
                _id: "$_id.milestoneId",
                chapterMilestoneId: { $first: "$chapterMilestoneId" },
                chapter: { $first: "$chapter" },
                groupId: { $first: "$groupId" },
                groupName: { $first: "$groupName" },
                milestone: { $first: "$milestone" },
                trackingIds: { $addToSet: "$_id.trackingId" },
                proposedTitleIds: { $addToSet: "$proposedTitleId" },
                commentCount: { $sum: { $size: "$comments" } },
                resolvedCount: {
                  $sum: countWhere("$comments", { $eq: ["$$c.isResolved", true] })
                },
                unresolvedCount: {
                  $sum: countWhere("$comments", { $ne: ["$$c.isResolved", true] })
                },
                replyCount: {
                  $sum: countWhere("$comments", {
                    $ne: [{ $ifNull: ["$$c.parentCommentId", null] }, null]
                  })
                }
              }
            },
            {
              $project: {
                _id: 0,
                milestoneId: "$_id",
                chapterMilestoneId: 1,
                chapter: { $ifNull: ["$chapter", "Unassigned"] },
                chapterOrder: { $indexOfArray: [CHAPTERS, "$chapter"] },
                groupId: 1,
                groupName: { $ifNull: ["$groupName", "Unassigned"] },
                label: { $ifNull: ["$milestone.label", "Untitled"] },
                order: { $ifNull: ["$milestone.order", 999] },
                isRequired: "$milestone.isRequired",
                isPublished: "$milestone.isPublished",
                completedAt: "$milestone.completedAt",
                completedBy: "$milestone.completedBy",
                milestone: 1,
                trackingIds: 1,
                proposedTitleIds: 1,
                trackingCount: { $size: "$trackingIds" },
                commentCount: 1,
                resolvedCount: 1,
                unresolvedCount: 1,
                replyCount: 1,
                resolutionRate: percent("$resolvedCount", "$commentCount")
              }
            },
            { $sort: { chapterOrder: 1, order: 1 } }
          ],

          // ---------------- RECENT COMMENTS (sa completed milestones lang) ----------------
          recentComments: [
            ...completedMilestoneLinkStages,
            { $unwind: "$trackingComments" },
            {
              $group: {
                _id: {
                  commentId: "$trackingComments._id",
                  milestoneId: "$matchedMilestone.milestone._id"
                },
                doc: { $first: "$$ROOT" }
              }
            },
            { $replaceRoot: { newRoot: "$doc" } },
            { $sort: { "trackingComments.createdAt": -1 } },
            { $limit: 20 },
            {
              $lookup: {
                from: "userloginschemas",
                localField: "groupInfo.adviserId",
                foreignField: "_id",
                as: "adviserUser"
              }
            },
            { $unwind: { path: "$adviserUser", preserveNullAndEmptyArrays: true } },
            {
              $lookup: {
                from: "userloginschemas",
                localField: "groupInfo.coadviserId",
                foreignField: "_id",
                as: "coAdviserUser"
              }
            },
            { $unwind: { path: "$coAdviserUser", preserveNullAndEmptyArrays: true } },
            {
              $project: {
                _id: "$trackingComments._id",
                proposedTitleId: "$trackingComments.proposedTitleId",
                text: "$trackingComments.text",
                pageNumber: "$trackingComments.pageNumber",
                position: "$trackingComments.position",
                selectedText: "$trackingComments.selectedText",
                color: "$trackingComments.color",
                annotationType: "$trackingComments.annotationType",
                annotationLabel: "$trackingComments.annotationLabel",
                severity: "$trackingComments.severity",
                authorRole: "$trackingComments.authorRole",
                isResolved: "$trackingComments.isResolved",
                resolvedBy: "$trackingComments.resolvedBy",
                resolvedAt: "$trackingComments.resolvedAt",
                parentCommentId: "$trackingComments.parentCommentId",
                createdAt: "$trackingComments.createdAt",
                updatedAt: "$trackingComments.updatedAt",
                userId: "$trackingComments.userId",
                author: "$trackingComments.author",
                titleId: "$_id",
                proposedTitle: {
                  _id: "$_id",
                  title: { $ifNull: ["$title", "Untitled"] },
                  description: { $ifNull: ["$description", ""] },
                  status: { $ifNull: ["$status", "Unknown"] }
                },
                groupId: 1,
                groupName: GROUP_NAME_OR_UNASSIGNED,
                adviser: userProjection("adviserUser"),
                coAdviser: userProjection("coAdviserUser"),
                urlTracking: {
                  _id: "$titleUrlTracking._id",
                  label: { $ifNull: ["$titleUrlTracking.label", "$titleUrlTracking.url"] },
                  chapter: "$titleUrlTracking.chapter",
                  url: "$titleUrlTracking.url",
                  chapter_milestone: "$titleUrlTracking.chapter_milestone",
                  submittedUrl: "$titleUrlTracking.urls",
                  isCompleted: { $ifNull: ["$titleUrlTracking.isCompleted", false] },
                  completedAt: "$titleUrlTracking.completedAt"
                },
                chapterMilestone: {
                  _id: "$matchedMilestone._id",
                  chapter: "$matchedMilestone.chapter",
                  groupId: "$matchedMilestone.groupId"
                },
                milestone: "$matchedMilestone.milestone",
                milestoneId: "$matchedMilestone.milestone._id"
              }
            }
          ],

          mentorship: [
            { $limit: 1 },
            {
              $lookup: {
                from: "userloginschemas",
                localField: "groupInfo.adviserId",
                foreignField: "_id",
                as: "adviserUser"
              }
            },
            { $unwind: { path: "$adviserUser", preserveNullAndEmptyArrays: true } },
            {
              $lookup: {
                from: "userloginschemas",
                localField: "groupInfo.coadviserId",
                foreignField: "_id",
                as: "coAdviserUser"
              }
            },
            { $unwind: { path: "$coAdviserUser", preserveNullAndEmptyArrays: true } },
            {
              $project: {
                _id: 0,
                title: { $ifNull: ["$title", "Untitled"] },
                description: { $ifNull: ["$description", ""] },
                status: { $ifNull: ["$status", "Unknown"] },
                groupName: GROUP_NAME_OR_UNASSIGNED,
                referralCode: "$groupInfo.referralCode",
                adviser: userProjection("adviserUser"),
                coAdviser: userProjection("coAdviserUser")
              }
            }
          ],

          // groupId na pasok sa filter (fallback lang kapag walang targetGroupId)
          scopeGroupIds: [
            { $match: { groupId: { $ne: null } } },
            { $group: { _id: null, ids: { $addToSet: "$groupId" } } }
          ]
        }
      }
    ];

    const result = await ProposedTitleModel.aggregate(pipeline);
    const r = result[0] || {};

    // =================================================================
    // MILESTONE ANALYTICS (diretso sa ChapterMilestone, by groupId)
    // =================================================================
    // Kapag may targetGroupId (student o may piniling group): ISANG group lang.
    // Kung wala (admin/adviser na walang piniling group): sundin ang scope ng proposals.
    const milestoneGroupIds = targetGroupId
      ? [targetGroupId]
      : r.scopeGroupIds?.[0]?.ids || [];

    const [ms = {}] = milestoneGroupIds.length
      ? await ChapterMilestone.aggregate([
          { $match: { groupId: { $in: milestoneGroupIds } } },
          { $unwind: "$milestones" },
          {
            $addFields: {
              isCompleted: { $eq: ["$milestones.status", "Completed"] },
              chapterOrder: { $indexOfArray: [CHAPTERS, "$chapter"] }
            }
          },
          {
            $facet: {
              overall: [
                {
                  $group: {
                    _id: null,
                    total: { $sum: 1 },
                    completed: { $sum: { $cond: ["$isCompleted", 1, 0] } },
                    requiredTotal: { $sum: { $cond: ["$milestones.isRequired", 1, 0] } },
                    requiredCompleted: {
                      $sum: {
                        $cond: [{ $and: ["$milestones.isRequired", "$isCompleted"] }, 1, 0]
                      }
                    },
                    published: { $sum: { $cond: ["$milestones.isPublished", 1, 0] } }
                  }
                }
              ],

              byChapter: [
                {
                  $group: {
                    _id: "$chapter",
                    chapterOrder: { $first: "$chapterOrder" },
                    total: { $sum: 1 },
                    completed: { $sum: { $cond: ["$isCompleted", 1, 0] } },
                    requiredTotal: { $sum: { $cond: ["$milestones.isRequired", 1, 0] } },
                    requiredCompleted: {
                      $sum: {
                        $cond: [{ $and: ["$milestones.isRequired", "$isCompleted"] }, 1, 0]
                      }
                    }
                  }
                },
                {
                  $project: {
                    _id: 0,
                    chapter: "$_id",
                    chapterOrder: 1,
                    total: 1,
                    completed: 1,
                    pending: { $subtract: ["$total", "$completed"] },
                    requiredTotal: 1,
                    requiredCompleted: 1,
                    progress: percent("$completed", "$total")
                  }
                },
                { $sort: { chapterOrder: 1 } }
              ],

              byStatus: [
                { $group: { _id: "$milestones.status", count: { $sum: 1 } } },
                { $project: { _id: 0, label: { $ifNull: ["$_id", "Unknown"] }, count: 1 } },
                { $sort: { count: -1 } }
              ],

              byGroup: [
                {
                  $group: {
                    _id: "$groupId",
                    total: { $sum: 1 },
                    completed: { $sum: { $cond: ["$isCompleted", 1, 0] } }
                  }
                },
                { $lookup: { from: "groups", localField: "_id", foreignField: "_id", as: "g" } },
                { $unwind: { path: "$g", preserveNullAndEmptyArrays: true } },
                {
                  $project: {
                    _id: 0,
                    groupId: "$_id",
                    groupName: {
                      $ifNull: [{ $ifNull: ["$g.name", "$g.groupName"] }, "Unassigned"]
                    },
                    total: 1,
                    completed: 1,
                    progress: percent("$completed", "$total")
                  }
                },
                { $sort: { progress: -1 } }
              ],

              completionTimeline: [
                { $match: { isCompleted: true, "milestones.completedAt": { $ne: null } } },
                {
                  $group: {
                    _id: {
                      $dateToString: {
                        format: "%Y-%m-%d",
                        date: "$milestones.completedAt",
                        timezone: "Asia/Manila"
                      }
                    },
                    count: { $sum: 1 }
                  }
                },
                { $project: { _id: 0, date: "$_id", count: 1 } },
                { $sort: { date: 1 } }
              ],

              completionByMonth: [
                { $match: { isCompleted: true, "milestones.completedAt": { $ne: null } } },
                {
                  $group: {
                    _id: {
                      year: { $year: "$milestones.completedAt" },
                      month: { $month: "$milestones.completedAt" }
                    },
                    count: { $sum: 1 }
                  }
                },
                { $sort: { "_id.year": 1, "_id.month": 1 } }
              ],

              recentlyCompleted: [
                { $match: { isCompleted: true } },
                { $sort: { "milestones.completedAt": -1 } },
                { $limit: 10 },
                {
                  $lookup: {
                    from: "userloginschemas",
                    localField: "milestones.completedBy",
                    foreignField: "_id",
                    as: "u"
                  }
                },
                { $unwind: { path: "$u", preserveNullAndEmptyArrays: true } },
                {
                  $project: {
                    _id: 0,
                    chapterMilestoneId: "$_id",
                    groupId: 1,
                    chapter: 1,
                    milestoneId: "$milestones._id",
                    label: "$milestones.label",
                    completedAt: "$milestones.completedAt",
                    completedBy: userProjection("u")
                  }
                }
              ],

              // Mga pending na REQUIRED milestone (to-do / bottleneck list)
              pendingRequired: [
                { $match: { isCompleted: false, "milestones.isRequired": true } },
                { $sort: { chapterOrder: 1, "milestones.order": 1 } },
                { $limit: 20 },
                {
                  $project: {
                    _id: 0,
                    chapterMilestoneId: "$_id",
                    groupId: 1,
                    chapter: 1,
                    milestoneId: "$milestones._id",
                    label: "$milestones.label",
                    status: "$milestones.status",
                    order: "$milestones.order"
                  }
                }
              ]
            }
          }
        ])
      : [{}];

    const msOverall = ms.overall?.[0] || {
      total: 0,
      completed: 0,
      requiredTotal: 0,
      requiredCompleted: 0,
      published: 0
    };

    // =================================================================
    // MILESTONE CHART SHAPES (para sa frontend)
    // =================================================================
    const milestoneGraphData = r.milestoneGraph || [];

    const chaptersMap = {};
    milestoneGraphData.forEach((item) => {
      (chaptersMap[item.chapter] ||= []).push(item);
    });

    const milestoneChartByChapter = Object.keys(chaptersMap)
      .sort((a, b) => CHAPTERS.indexOf(a) - CHAPTERS.indexOf(b))
      .map((chapter) => ({
        chapter,
        milestones: chaptersMap[chapter].map((m) => ({
          label: m.label,
          milestoneId: String(m.milestoneId),
          completedAt: m.completedAt,
          commentCount: m.commentCount,
          resolvedCount: m.resolvedCount,
          unresolvedCount: m.unresolvedCount
        })),
        totalComments: chaptersMap[chapter].reduce((s, m) => s + m.commentCount, 0),
        totalResolved: chaptersMap[chapter].reduce((s, m) => s + m.resolvedCount, 0),
        totalUnresolved: chaptersMap[chapter].reduce((s, m) => s + m.unresolvedCount, 0)
      }));

    const milestoneChartFlat = milestoneGraphData.map((m) => ({
      label: `${m.chapter} - ${m.label}`,
      chapter: m.chapter,
      milestoneId: String(m.milestoneId),
      groupName: m.groupName,
      count: m.commentCount,
      resolved: m.resolvedCount,
      unresolved: m.unresolvedCount
    }));

    // Pagsamahin: progress per chapter + comments per chapter (combo chart)
    const chapterOverview = CHAPTERS.map((chapter) => {
      const p = (ms.byChapter || []).find((c) => c.chapter === chapter);
      const c = milestoneChartByChapter.find((x) => x.chapter === chapter);
      return {
        chapter,
        totalMilestones: p?.total || 0,
        completedMilestones: p?.completed || 0,
        pendingMilestones: p?.pending || 0,
        progress: p?.progress || 0,
        comments: c?.totalComments || 0,
        unresolvedComments: c?.totalUnresolved || 0
      };
    }).filter((x) => x.totalMilestones > 0 || x.comments > 0);

    // =================================================================
    // CARDS
    // =================================================================
    const summary = r.summary?.[0] || {
      total: 0, approved: 0, pending: 0, rejected: 0, forRevision: 0
    };
    const coverage = r.urlCoverage?.[0] || { withUrls: 0, withoutUrls: 0 };
    const commentStats = r.commentStats?.[0] || {
      totalComments: 0, resolved: 0, unresolved: 0, replies: 0
    };
    const totalUrls = r.totalUrls?.[0]?.totalUrls || 0;
    const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);

    const uniqueProposedTitleIds = [
      ...new Set([
        ...(r.recentComments || []).map((c) => String(c.titleId)),
        ...milestoneGraphData.flatMap((m) => (m.proposedTitleIds || []).map(String)),
        ...(r.commentsByUrl || []).map((u) => String(u.proposedTitleId))
      ])
    ];

    console.log("\n========== PROPOSED TITLE STATISTICS ==========");
    console.log({
      targetGroupId: targetGroupId ? String(targetGroupId) : null,
      milestoneGroupIds: milestoneGroupIds.length,
      totalProposedTitles: summary.total,
      totalComments: commentStats.totalComments,
      completedMilestones: msOverall.completed,
      totalMilestones: msOverall.total,
      milestoneGraphPoints: milestoneChartFlat.length,
      recentComments: r.recentComments?.length || 0,
      uniqueProposedTitleIds: uniqueProposedTitleIds.length
    });

    return res.status(200).json({
      status: "success",

      mentorship: r.mentorship?.[0] || null,

      cards: {
        // proposals
        total: summary.total,
        approved: summary.approved,
        pending: summary.pending,
        rejected: summary.rejected,
        forRevision: summary.forRevision,
        approvalRate: pct(summary.approved, summary.total),

        // urls
        totalUrls,
        withUrls: coverage.withUrls,
        withoutUrls: coverage.withoutUrls,

        // comments
        totalComments: commentStats.totalComments,
        resolvedComments: commentStats.resolved,
        unresolvedComments: commentStats.unresolved,
        commentReplies: commentStats.replies,
        resolutionRate: pct(commentStats.resolved, commentStats.totalComments),

        // milestones
        totalMilestones: msOverall.total,
        completedMilestones: msOverall.completed,
        pendingMilestones: msOverall.total - msOverall.completed,
        milestoneProgress: pct(msOverall.completed, msOverall.total),
        requiredMilestones: msOverall.requiredTotal,
        requiredCompleted: msOverall.requiredCompleted,
        requiredProgress: pct(msOverall.requiredCompleted, msOverall.requiredTotal),
        publishedMilestones: msOverall.published,
        completedMilestonesWithComments: milestoneGraphData.filter(
          (m) => m.commentCount > 0
        ).length
      },

      charts: {
        byStatus: (r.byStatus || []).map((i) => ({ label: i._id || "Unknown", count: i.count })),
        byMonth: (r.byMonth || []).map((i) => ({
          label: `${monthNames[i._id.month - 1]} ${i._id.year}`,
          count: i.count
        })),
        byGroup: r.byGroup || [],
        urlsByGroup: r.urlsByGroup || [],

        commentsByType: (r.commentsByType || []).map((i) => ({
          label: i._id || "Unknown",
          count: i.count
        })),
        commentsBySeverity: (r.commentsBySeverity || []).map((i) => ({
          label: i._id || "Unknown",
          count: i.count
        })),
        commentsByAuthorRole: (r.commentsByAuthorRole || []).map((i) => ({
          label: i._id || "Unknown",
          count: i.count,
          resolved: i.resolved
        })),
        topCommenters: r.topCommenters || [],
        commentsByUrl: r.commentsByUrl || [],
        commentsByGroup: r.commentsByGroup || [],
        commentsByMonth: (r.commentsByMonth || []).map((i) => ({
          label: `${monthNames[i._id.month - 1]} ${i._id.year}`,
          count: i.count
        })),
        commentActivityByDate: (r.commentActivityByDate || []).map((i) => ({
          date: i._id,
          count: i.count
        })),
        proposalActivityByDate: (r.proposalActivityByDate || []).map((i) => ({
          date: i._id,
          count: i.count
        })),
        activityByDate: r.activityByDate || [],

        // completed milestones na naka-link sa url + comments
        commentsByMilestone: milestoneChartFlat,
        commentsByMilestoneByChapter: milestoneChartByChapter,
        commentsByMilestoneRaw: milestoneGraphData,
        recentComments: r.recentComments || [],

        // milestone progress
        chapterOverview,
        milestoneProgressByChapter: ms.byChapter || [],
        milestoneStatus: ms.byStatus || [],
        milestoneProgressByGroup: ms.byGroup || [],
        milestoneCompletionTimeline: ms.completionTimeline || [],
        milestoneCompletionByMonth: (ms.completionByMonth || []).map((i) => ({
          label: `${monthNames[i._id.month - 1]} ${i._id.year}`,
          count: i.count
        })),
        recentlyCompletedMilestones: ms.recentlyCompleted || [],
        pendingRequiredMilestones: ms.pendingRequired || []
      }
    });
  } catch (error) {
    console.error("GetProposedTitleStatistics error:", error);
    return res.status(500).json({
      status: "error",
      message: error.message
    });
  }
});


exports.GetByTrackingID = AsyncErrorHandler(async (req, res) => {
  const { trackingId } = req.params;

  if (!trackingId) {
    return res.status(400).json({ status: "fail", message: "trackingId is required" });
  }

  const cleanedTrackingId = String(trackingId)
    .trim()
    .replace(/[:"'\s]+/g, "");

  if (!mongoose.Types.ObjectId.isValid(cleanedTrackingId)) {
    return res.status(400).json({
      status: "fail",
      message: `Invalid trackingId format: "${cleanedTrackingId}"`,
    });
  }

  const role = (req.user.role || "").toLowerCase().trim();
  const userId = req.user._id;
  const userIdStr = String(userId);
  const trackingObjectId = new mongoose.Types.ObjectId(cleanedTrackingId);

  // ============================================================
  // STEP 1: FETCH ProposedTitle
  // ⭐ Hanapin sa titleUrlTracking._id O sa titleUrlTracking.urls._id
  // ============================================================
  let submission;
  try {
    submission = await ProposedTitleModel.findOne({
      $or: [
        { "titleUrlTracking._id": trackingObjectId },
        { "titleUrlTracking.urls._id": trackingObjectId },
      ],
    }).lean();
  } catch (err) {
    console.error("❌ [STEP 1] Error:", err);
    return res.status(500).json({
      status: "fail",
      message: "Error fetching submission",
      detail: err.message,
    });
  }

  if (!submission) {
    return res.status(404).json({ status: "fail", message: "Submission not found" });
  }

  console.log("📄 ProposedTitle found:", {
    _id: String(submission._id),
    groupId: String(submission.groupId || ""),
    uploadedBy: String(submission.uploadedBy || ""),
  });

  // ============================================================
  // STEP 2: FETCH Group
  // ============================================================
  const groupId = submission.groupId;
  let group = null;

  if (groupId) {
    try {
      group = await GroupModel.findById(groupId).lean();
    } catch (err) {
      console.error("❌ [STEP 2] Error fetching Group:", err);
    }
  }

  if (!group) {
    console.warn("⚠️ Group not found for groupId:", String(groupId || ""));
  } else {
    console.log("📦 Group found:", {
      _id: String(group._id),
      name: group.name,
      referralCode: group.referralCode,
      membersCount: (group.members || []).length,
    });
  }

  // ============================================================
  // STEP 3: ROLE-SPECIFIC ACCESS CHECK
  // ============================================================
  const groupInfo = group || {};
  const toStrArr = (v) => {
    if (!v) return [];
    const arr = Array.isArray(v) ? v : [v];
    return arr
      .map((x) => {
        if (x == null) return null;
        if (typeof x === "object" && x._id) return String(x._id);
        if (typeof x === "object" && x.userId) return String(x.userId);
        if (typeof x === "object" && x.user && x.user._id) return String(x.user._id);
        return String(x);
      })
      .filter(Boolean);
  };

  let hasAccess = false;
  const accessFlags = {};

  // ------------------------------------------------------------
  // STUDENT ROLE — referredBy check
  // ------------------------------------------------------------
  if (role === "student") {
    // Special case: kung siya ang uploader, may access agad
    const isUploader = String(submission.uploadedBy) === userIdStr;
    accessFlags.isUploader = isUploader;

    if (isUploader) {
      hasAccess = true;
      console.log(" STUDENT ACCESS: uploader ng submission");
    } else {
      // Check referredBy → referralCode
      let currentUser = null;
      try {
        currentUser = await UserLoginModel.findById(userId)
          .select("_id referredBy first_name last_name email role")
          .lean();
      } catch (err) {
        console.error("❌ [STUDENT] Error fetching UserLogin:", err);
      }

      const userReferredBy = currentUser?.referredBy
        ? String(currentUser.referredBy).trim().toUpperCase()
        : null;
      const groupReferralCode = group?.referralCode
        ? String(group.referralCode).trim().toUpperCase()
        : null;

      const isMemberViaReferredBy =
        !!userReferredBy &&
        !!groupReferralCode &&
        userReferredBy === groupReferralCode;

      accessFlags.userReferredBy = userReferredBy;
      accessFlags.groupReferralCode = groupReferralCode;
      accessFlags.isMemberViaReferredBy = isMemberViaReferredBy;

      // Fallback: check din sa Group.members array kung may laman
      const groupMembers = toStrArr(groupInfo.members);
      const isMemberViaArray = groupMembers.includes(userIdStr);
      accessFlags.isMemberViaArray = isMemberViaArray;
      accessFlags.groupMembers = groupMembers;

      hasAccess = isMemberViaReferredBy || isMemberViaArray;

      console.log("🔍 STUDENT MEMBERSHIP CHECK:", {
        userIdStr,
        isUploader,
        userReferredBy,
        groupReferralCode,
        isMemberViaReferredBy,
        isMemberViaArray,
        hasAccess,
      });
    }
  }

  // ------------------------------------------------------------
  // NON-STUDENT ROLES
  // ------------------------------------------------------------
  else {
    const isAdviser = [
      groupInfo.adviserId,
      groupInfo.adviser?._id,
      groupInfo.adviser,
      ...toStrArr(groupInfo.advisers),
      ...toStrArr(groupInfo.assignedAdviser),
    ]
      .filter(Boolean)
      .map(String)
      .includes(userIdStr);

    const isCoAdviser = [
      groupInfo.coadviserId,
      groupInfo.coAdviserId,
      groupInfo.coadviser?._id,
      groupInfo.coAdviser?._id,
      groupInfo.coadviser,
      groupInfo.coAdviser,
      ...toStrArr(groupInfo.coadvisers),
      ...toStrArr(groupInfo.coAdvisers),
      ...toStrArr(groupInfo.assignedCoAdviser),
    ]
      .filter(Boolean)
      .map(String)
      .includes(userIdStr);

    const isPanelist = [
      ...toStrArr(groupInfo.panelistIds),
      ...toStrArr(groupInfo.panelists),
      ...toStrArr(groupInfo.assignedPanelists),
      ...toStrArr(groupInfo.panelMembers),
      ...toStrArr(groupInfo.panelMemberIds),
      ...toStrArr(groupInfo.panel),
      ...toStrArr(groupInfo.panelIds),
    ].includes(userIdStr);

    const isSubjectInstructor = role === "subject_instructor";
    const isAdmin = ["admin", "organizer"].includes(role);

    accessFlags.isAdviser = isAdviser;
    accessFlags.isCoAdviser = isCoAdviser;
    accessFlags.isPanelist = isPanelist;
    accessFlags.isSubjectInstructor = isSubjectInstructor;
    accessFlags.isAdmin = isAdmin;

    hasAccess =
      isAdviser ||
      isCoAdviser ||
      isPanelist ||
      isSubjectInstructor ||
      isAdmin;
  }

  console.log("🧮 ACCESS FLAGS:", { role, userIdStr, ...accessFlags, hasAccess });

  if (!hasAccess) {
    console.warn(`[GetByTrackingID] ⚠️ 403 DENIED — role="${role}" userId="${userIdStr}"`);
    return res.status(403).json({
      status: "fail",
      message: "You are not allowed to access this submission",
    });
  }

  // ============================================================
  // STEP 4: FIND TRACKING ENTRY → FALLBACK SA urls[] → RESOLVE URL
  // ============================================================
  const trackingList = Array.isArray(submission.titleUrlTracking)
    ? submission.titleUrlTracking
    : [];

  // 1) Hanapin muna sa titleUrlTracking._id
  let tracking =
    trackingList.find((t) => String(t._id) === cleanedTrackingId) || null;

  // 2) Kung wala, hanapin sa titleUrlTracking[].urls[]._id
  let urlEntry = null;
  if (!tracking) {
    for (const t of trackingList) {
      const found = (t.urls || []).find((u) => String(u._id) === cleanedTrackingId);
      if (found) {
        urlEntry = found;
        tracking = t; // parent tracking entry (chapter, atbp.)
        break;
      }
    }
  }

  const matchedBy = urlEntry
    ? "titleUrlTracking.urls._id"
    : tracking
      ? "titleUrlTracking._id"
      : null;

  console.log("🔎 Resolve by:", matchedBy, {
    id: cleanedTrackingId,
    parentTrackingId: tracking ? String(tracking._id) : null,
    chapter: tracking?.chapter || null,
  });

  // Walang tumugma sa alinman → huwag mag-fallback sa submission.fileUrl
  if (!matchedBy) {
    return res.status(404).json({
      status: "fail",
      message: "No tracking or file entry matches this id",
    });
  }

  // url ng file entry ang mauuna, kung hindi, url ng tracking
  const remoteUrl =
    urlEntry?.url || tracking?.url || tracking?.titleUrl || submission.fileUrl;

  if (!remoteUrl) {
    return res.status(404).json({ status: "fail", message: "PDF URL not found" });
  }

  // filename: galing sa urls entry kung meron
  const resolvedFileName = String(
    urlEntry?.fileName || submission.fileName || "document.pdf"
  ).replace(/["\r\n]/g, "");

  // ============================================================
  // STEP 5: STREAM PDF
  // ============================================================
  try {
    console.log("📄 Fetching PDF from Cloudinary:", remoteUrl);

    const remoteResponse = await axios.get(remoteUrl, {
      responseType: "stream",
      timeout: 60000,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; PDFProxy/1.0)" },
      validateStatus: (s) => s >= 200 && s < 400,
    });

    const contentType =
      remoteResponse.headers["content-type"] ||
      submission.fileType ||
      "application/pdf";

    res.setHeader("Content-Type", contentType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${resolvedFileName}"`
    );
    if (remoteResponse.headers["content-length"]) {
      res.setHeader("Content-Length", remoteResponse.headers["content-length"]);
    }
    res.setHeader("Cache-Control", "private, max-age=300");

    remoteResponse.data.on("error", (streamErr) => {
      console.error("❌ [STEP 5] Stream error:", streamErr.message);
      if (!res.headersSent) {
        res.status(502).json({
          status: "fail",
          message: "Stream interrupted",
          detail: streamErr.message,
        });
      } else {
        res.end();
      }
    });

    remoteResponse.data.pipe(res);
  } catch (err) {
    console.error("❌ [STEP 5] PDF Proxy Error:", err.message);
    if (!res.headersSent) {
      return res.status(502).json({
        status: "fail",
        message: "Failed to fetch PDF",
        detail: err.message,
      });
    } else {
      try {
        res.end();
      } catch (endErr) {
        console.error("❌ Error ending response:", endErr.message);
      }
    }
  }
});


exports.DisplayProposedTitles = AsyncErrorHandler(async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 5;
  const skip = (page - 1) * limit;

  const {
    search,
    status,
    dateFrom,
    dateTo,
    groupId,
    track,
    scopeStatus,
    assignedTo,
  } = req.query;

  const role = req.user.role;
  const userId = req.user._id;
  const userObjectId = new mongoose.Types.ObjectId(userId);

  const matchStage = {};

  // ============================================================
  // STUDENT FILTER
  // ============================================================
  if (role === "student") {
    const studentUser = await UserLoginSchema.findById(userObjectId)
      .select("referredBy")
      .lean();

    let studentGroupId = null;

    if (studentUser && studentUser.referredBy) {
      const studentGroup = await Group.findOne({
        referralCode: studentUser.referredBy,
      })
        .select("_id")
        .lean();

      if (studentGroup) {
        studentGroupId = studentGroup._id;
      }
    }

    if (studentGroupId) {
      matchStage.groupId = studentGroupId;
    } else {
      matchStage.groupId = new mongoose.Types.ObjectId();
    }
  }

  // ============================================================
  // GROUP ID FILTER
  // ============================================================
  if (groupId && mongoose.Types.ObjectId.isValid(groupId)) {
    matchStage.groupId = new mongoose.Types.ObjectId(groupId);
  }

  // ============================================================
  // SEARCH FILTER
  // ============================================================
  if (search) {
    matchStage.$or = [
      { title: { $regex: search.trim(), $options: "i" } },
      { description: { $regex: search.trim(), $options: "i" } },
      { topicCode: { $regex: search.trim(), $options: "i" } },
    ];
  }

  // ============================================================
  // OTHER FILTERS
  // ============================================================
  if (status) matchStage.status = status;
  if (track) matchStage.track = track;
  if (scopeStatus) matchStage.scopeStatus = scopeStatus;

  if (assignedTo && mongoose.Types.ObjectId.isValid(assignedTo)) {
    matchStage.assignedReviewers = new mongoose.Types.ObjectId(assignedTo);
  }

  if (dateFrom || dateTo) {
    matchStage.createdAt = {};

    if (dateFrom) {
      matchStage.createdAt.$gte = new Date(dateFrom);
    }

    if (dateTo) {
      const endOfDay = new Date(dateTo);
      endOfDay.setHours(23, 59, 59, 999);
      matchStage.createdAt.$lte = endOfDay;
    }
  }

  // ============================================================
  // ROLE MATCH STAGE
  // ============================================================
  let roleMatchStage = null;

  if (
    role === "adviser" ||
    role === "coadviser" ||
    role === "panelist"
  ) {
    roleMatchStage = {
      $or: [
        { "groupInfo.adviserId": userObjectId },
        { "groupInfo.coadviserId": userObjectId },
        { "groupInfo.panelistIds": userObjectId },
      ],
    };
  }

  // ============================================================
  // SUBJECT INSTRUCTOR ROLE MATCH
  // Subject.createdBy = logged-in user
  // ============================================================
  else if (role === "subject_instructor") {
    roleMatchStage = {
      "subjectInfo.createdBy": userObjectId,
    };
  }

  // ============================================================
  // AGGREGATION
  // ============================================================
  const result = await ProposedTitleModel.aggregate([
    {
      $match: matchStage,
    },

    // ============================================================
    // GROUP LOOKUP
    // ProposedTitle.groupId → Group._id
    // ============================================================
    {
      $lookup: {
        from: "groups",
        localField: "groupId",
        foreignField: "_id",
        as: "groupInfo",
      },
    },

    {
      $unwind: {
        path: "$groupInfo",
        preserveNullAndEmptyArrays: true,
      },
    },

    // ============================================================
    // SECTION LOOKUP
    // Group.sectionId → Section._id
    // ============================================================
    {
      $lookup: {
        from: "sections",
        localField: "groupInfo.sectionId",
        foreignField: "_id",
        as: "sectionInfo",
      },
    },

    {
      $unwind: {
        path: "$sectionInfo",
        preserveNullAndEmptyArrays: true,
      },
    },

    // ============================================================
    // SUBJECT LOOKUP
    // Section.subjectId → Subject._id
    // ============================================================
    {
      $lookup: {
        from: "subjects",
        localField: "sectionInfo.subjectId",
        foreignField: "_id",
        as: "subjectInfo",
      },
    },

    {
      $unwind: {
        path: "$subjectInfo",
        preserveNullAndEmptyArrays: true,
      },
    },

    // ============================================================
    // ROLE MATCH
    // ============================================================
    ...(roleMatchStage ? [{ $match: roleMatchStage }] : []),

    ...buildAdviserLookupStages(),

    // ============================================================
    // UPLOADER LOOKUP
    // ============================================================
    {
      $lookup: {
        from: "userloginschemas",
        localField: "uploadedBy",
        foreignField: "_id",
        as: "uploaderInfo",
      },
    },

    {
      $unwind: {
        path: "$uploaderInfo",
        preserveNullAndEmptyArrays: true,
      },
    },

    // ============================================================
    // COMMENTS LOOKUP
    // ============================================================
    {
      $lookup: {
        from: "comments",
        localField: "_id",
        foreignField: "proposedTitleId",
        as: "comments",
      },
    },

    {
      $unwind: {
        path: "$comments",
        preserveNullAndEmptyArrays: true,
      },
    },

    // ============================================================
    // COMMENT AUTHOR LOOKUP
    // ============================================================
    {
      $lookup: {
        from: "userloginschemas",
        localField: "comments.userId",
        foreignField: "_id",
        as: "commentAuthorInfo",
      },
    },

    {
      $unwind: {
        path: "$commentAuthorInfo",
        preserveNullAndEmptyArrays: true,
      },
    },

    // ============================================================
    // GROUP DOCUMENTS
    // ============================================================
    {
      $group: {
        _id: "$_id",

        title: { $first: "$title" },
        description: { $first: "$description" },
        status: { $first: "$status" },
        remarks: { $first: "$remarks" },
        createdAt: { $first: "$createdAt" },
        updatedAt: { $first: "$updatedAt" },

        fileName: { $first: "$fileName" },
        fileUrl: { $first: "$fileUrl" },
        fileType: { $first: "$fileType" },
        isPdf: { $first: "$isPdf" },

        adviser: { $first: "$adviser" },
        coAdviser: { $first: "$coAdviser" },

        isRevesion: { $first: "$isRevesion" },
        titleUrlTracking: { $first: "$titleUrlTracking" },
        task: { $first: "$task" },
        completedChapters: { $first: "$completedChapters" },
        isAllChaptersCompleted: { $first: "$isAllChaptersCompleted" },

        groupInfo: { $first: "$groupInfo" },
        uploaderInfo: { $first: "$uploaderInfo" },

        topicCode: { $first: "$topicCode" },
        track: { $first: "$track" },
        revisionNumber: { $first: "$revisionNumber" },
        revisionRequestedAt: { $first: "$revisionRequestedAt" },
        groupStatus: { $first: "$groupStatus" },

        adviserId: { $first: "$adviserId" },
        coAdviserId: { $first: "$coAdviserId" },

        adviserInfo: { $first: "$adviserInfo" },
        coAdviserInfo: { $first: "$coAdviserInfo" },

        rubric: { $first: "$rubric" },
        noveltyScore: { $first: "$noveltyScore" },
        feasibilityScore: { $first: "$feasibilityScore" },
        scopeStatus: { $first: "$scopeStatus" },

        panelDecision: { $first: "$panelDecision" },
        panelFeedback: { $first: "$panelFeedback" },

        reviewDeadline: { $first: "$reviewDeadline" },
        assignedReviewers: { $first: "$assignedReviewers" },
        reviewedBy: { $first: "$reviewedBy" },

        commentCount: { $first: "$commentCount" },
        objectives: { $first: "$objectives" },
        sdgGoals: { $first: "$sdgGoals" },
        defenseSchedule: { $first: "$defenseSchedule" },

        isUrgent: { $first: "$isUrgent" },
        priority: { $first: "$priority" },

        chapterProgressionApprovals: {
          $first: "$chapterProgressionApprovals",
        },

        chapterProgressionApprovedBy: {
          $first: "$chapterProgressionApprovedBy",
        },

        chapterProgressionApprovedAt: {
          $first: "$chapterProgressionApprovedAt",
        },

        nextAllowedChapter: { $first: "$nextAllowedChapter" },
        lockedChapters: { $first: "$lockedChapters" },

        comments: {
          $push: {
            _id: "$comments._id",
            text: "$comments.text",
            userId: "$comments.userId",
            createdAt: "$comments.createdAt",
            updatedAt: "$comments.updatedAt",

            author: {
              _id: "$commentAuthorInfo._id",
              first_name: "$commentAuthorInfo.first_name",
              last_name: "$commentAuthorInfo.last_name",
              id_number: "$commentAuthorInfo.id_number",
              email: "$commentAuthorInfo.email",
              role: "$commentAuthorInfo.role",
            },
          },
        },
      },
    },

    // ============================================================
    // SORT COMMENTS
    // ============================================================
    {
      $addFields: {
        comments: {
          $sortArray: {
            input: {
              $filter: {
                input: "$comments",
                as: "comment",
                cond: {
                  $ne: ["$$comment._id", null],
                },
              },
            },
            sortBy: {
              createdAt: 1,
            },
          },
        },
      },
    },

    // ============================================================
    // REVIEWED BY LOOKUP
    // ============================================================
    buildReviewedByLookupStage(),

    {
      $addFields: {
        reviewsWithProfiles: buildReviewsWithProfilesStage(),
      },
    },

    {
      $sort: {
        priority: -1,
        createdAt: -1,
      },
    },

    // ============================================================
    // FACET
    // ============================================================
    {
      $facet: {
        data: [
          { $skip: skip },
          { $limit: limit },

          {
            $project: {
              _id: 1,
              title: 1,
              description: 1,
              status: 1,
              remarks: 1,
              createdAt: 1,
              updatedAt: 1,

              fileName: 1,
              fileUrl: 1,
              fileType: 1,
              isPdf: 1,

              adviser: 1,
              coAdviser: 1,

              titleUrlTracking: 1,
              task: 1,
              isRevesion: 1,

              completion: buildCompletionStage(),
              isFullyCompleted: buildIsFullyCompletedStage(),
              chapterCompletion: buildChapterCompletionStage(),

              chapterProgressionApprovals: 1,
              chapterProgressionApprovedBy: 1,
              chapterProgressionApprovedAt: 1,
              nextAllowedChapter: 1,
              lockedChapters: 1,

              topicCode: 1,
              track: 1,
              revisionNumber: 1,
              revisionRequestedAt: 1,
              groupStatus: 1,

              adviserId: 1,
              coAdviserId: 1,

              rubric: buildRubricStage(),
              noveltyScore: 1,
              feasibilityScore: 1,
              scopeStatus: 1,

              panelDecision: 1,
              panelFeedback: 1,

              reviewDeadline: 1,
              assignedReviewers: 1,
              reviewedBy: 1,
              reviewsWithProfiles: 1,

              commentCount: {
                $ifNull: [
                  "$commentCount",
                  { $size: "$comments" },
                ],
              },

              objectives: buildObjectivesStage(),

              sdgGoals: {
                $ifNull: ["$sdgGoals", []],
              },

              defenseSchedule: buildDefenseScheduleStage(),

              isUrgent: 1,
              priority: 1,

              adviserInfo: {
                _id: "$adviserInfo._id",
                first_name: "$adviserInfo.first_name",
                last_name: "$adviserInfo.last_name",
                email: "$adviserInfo.email",
                role: "$adviserInfo.role",
                avatar: "$adviserInfo.avatar",

                full_name: {
                  $concat: [
                    { $ifNull: ["$adviserInfo.first_name", ""] },
                    " ",
                    { $ifNull: ["$adviserInfo.last_name", ""] },
                  ],
                },
              },

              coAdviserInfo: {
                _id: "$coAdviserInfo._id",
                first_name: "$coAdviserInfo.first_name",
                last_name: "$coAdviserInfo.last_name",
                email: "$coAdviserInfo.email",
                role: "$coAdviserInfo.role",
                avatar: "$coAdviserInfo.avatar",

                full_name: {
                  $concat: [
                    { $ifNull: ["$coAdviserInfo.first_name", ""] },
                    " ",
                    { $ifNull: ["$coAdviserInfo.last_name", ""] },
                  ],
                },
              },

              groupName: {
                $ifNull: ["$groupInfo.groupName", "N/A"],
              },

              uploaderName: {
                $ifNull: [
                  {
                    $concat: [
                      "$uploaderInfo.first_name",
                      " ",
                      "$uploaderInfo.last_name",
                    ],
                  },
                  "N/A",
                ],
              },

              uploaderIdNumber: {
                $ifNull: ["$uploaderInfo.id_number", "N/A"],
              },

              uploaderAvatar: "$uploaderInfo.avatar",

              comments: 1,

              commentCountActual: {
                $size: "$comments",
              },

              groupInfo: 1,
              uploaderInfo: 1,
            },
          },
        ],

        totalCount: [
          { $count: "count" },
        ],
      },
    },
  ]);

  const proposedTitles = result[0]?.data || [];
  const totalCount = result[0]?.totalCount?.[0]?.count || 0;
  const totalPages = Math.ceil(totalCount / limit);

  // ============================================================
  // FAST PREVIEW — cache-first, concurrency 2, timeout 8s
  // ============================================================
  const PREVIEW_CACHE_DIR = path.join(
    process.cwd(),
    "cache",
    "previews"
  );

  function readCachedPreview(cacheKey) {
    try {
      const file = path.join(
        PREVIEW_CACHE_DIR,
        `${cacheKey}.png`
      );

      if (fs.existsSync(file)) {
        const b64 = fs.readFileSync(file).toString("base64");
        return `data:image/png;base64,${b64}`;
      }
    } catch (_) { }

    return null;
  }

  function writeCachedPreview(cacheKey, dataUrl) {
    try {
      fs.mkdirSync(PREVIEW_CACHE_DIR, {
        recursive: true,
      });

      const base64 = dataUrl.split(",")[1];

      fs.writeFileSync(
        path.join(PREVIEW_CACHE_DIR, `${cacheKey}.png`),
        Buffer.from(base64, "base64")
      );
    } catch (_) { }
  }

  async function renderPreview(item, latest) {
    const cacheKey = `${item._id}_${latest.chapter || "ch"}_${new Date(
      latest.date || 0
    ).getTime()}`;

    const cached = readCachedPreview(cacheKey);

    if (cached) return cached;

    try {
      const pdfBuffer = await resolvePdfBuffer(latest.url);
      const doc = await pdf(pdfBuffer, { scale: 1.0 });
      const firstPage = await doc.getPage(1);

      const base64 = Buffer.from(firstPage).toString("base64");
      const dataUrl = `data:image/png;base64,${base64}`;

      writeCachedPreview(cacheKey, dataUrl);

      return dataUrl;
    } catch (err) {
      console.error(`[Preview] ${item._id}:`, err.message);
      return null;
    }
  }

  async function runWithLimit(items, limitCount, workerFn) {
    const queue = [...items];
    const results = [];

    const workers = Array.from(
      { length: limitCount },
      async () => {
        while (queue.length) {
          const item = queue.shift();

          if (!item) break;

          const res = await workerFn(item);
          results.push(res);
        }
      }
    );

    await Promise.all(workers);

    return results;
  }

  // ============================================================
  // ATTACH latestTracking
  // ============================================================
  const itemsWithLatest = proposedTitles.map((item) => {
    const tracking = item.titleUrlTracking || [];
    const latest = getLatestTracking(tracking);

    item.latestTracking = latest
      ? {
        chapter: latest.chapter || null,
        url: latest.url || null,
        date: latest.date || null,
        action: latest.action || null,
        isCompleted: latest.isCompleted || false,
        remarks: latest.remarks || "",
        preview: null,
        isPdf: isPdfUrl(latest.url),
      }
      : null;

    return item;
  });

  // ============================================================
  // GENERATE PREVIEWS — concurrency 2, 8s timeout
  // ============================================================
  await runWithLimit(itemsWithLatest, 2, async (item) => {
    if (!item.latestTracking) return item;

    if (item.latestTracking.isPdf) {
      const preview = await Promise.race([
        renderPreview(item, item.latestTracking),
        new Promise((resolve) =>
          setTimeout(() => resolve(null), 8000)
        ),
      ]);

      item.latestTracking.preview = preview;
    } else if (item.latestTracking.url) {
      item.latestTracking.preview = item.latestTracking.url;
    }

    return item;
  });

  // ============================================================
  // RESPONSE
  // ============================================================
  res.status(200).json({
    status: "success",
    currentPage: page,
    totalPages,
    totalCount,
    results: itemsWithLatest.length,
    data: itemsWithLatest,
  });
});

// ============================================================
//  HELPER — Upload buffer to Cloudinary
// ============================================================
const uploadToCloudinary = (buffer, options = {}) => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        resource_type: "auto",
        folder: "mentorhub/thesis",
        timeout: 120000,
        ...options,
      },
      (err, result) => {
        if (err) return reject(err);
        resolve(result);
      }
    );
    stream.end(buffer);
  });
};

exports.createProposedTitle = AsyncErrorHandler(async (req, res) => {
  try {
    const {
      title,
      description,
      remarks,
      status,
      groupId,
      action,
      titleId,
      chapter,
      chapterName,
      chapterMilestoneId,
      subMilestoneId,
      milestoneId,
      milestoneIds,
      milestoneLabel,
      track,
      objectives,
      sdgGoals,
      reviewDeadline,
      assignedReviewers,
      scopeStatus,
      rubric,
    } = req.body;

    console.log("chapter", chapter);

    const io = req.app.get("io");
    const isRevision = action === "revision";
    const finalChapter = chapterName || chapter || "Chapter 1";

    let parsedMilestoneIds = [];

    try {
      if (Array.isArray(milestoneIds)) {
        parsedMilestoneIds = milestoneIds;
      } else if (
        typeof milestoneIds === "string" &&
        milestoneIds.trim()
      ) {
        parsedMilestoneIds = JSON.parse(milestoneIds);
      }

      if (!Array.isArray(parsedMilestoneIds)) {
        return res.status(400).json({
          status: false,
          message: "milestoneIds must be an array",
        });
      }
    } catch (error) {
      return res.status(400).json({
        status: false,
        message: "Invalid milestoneIds format. Expected a JSON array.",
      });
    }

    const milestoneObjectIds = [
      chapterMilestoneId,
      subMilestoneId,
      milestoneId,
      ...parsedMilestoneIds,
    ].filter(Boolean);

    const invalidMilestoneId = milestoneObjectIds.find(
      (id) => !mongoose.Types.ObjectId.isValid(id)
    );

    if (invalidMilestoneId) {
      return res.status(400).json({
        status: false,
        message: "Invalid milestone ID",
        invalidId: invalidMilestoneId,
      });
    }

    const milestoneTrackingData = {
      chapter_milestone: chapterMilestoneId
        ? new mongoose.Types.ObjectId(chapterMilestoneId)
        : null,

      subMilestoneId: subMilestoneId
        ? new mongoose.Types.ObjectId(subMilestoneId)
        : null,

      milestoneId: milestoneId
        ? new mongoose.Types.ObjectId(milestoneId)
        : null,

      milestoneIds: parsedMilestoneIds.map(
        (id) => new mongoose.Types.ObjectId(id)
      ),

      milestoneLabel: milestoneLabel || "",
    };

    console.log("MILESTONE TRACKING DATA:", milestoneTrackingData);

    // ========================================================
    // CLOUDINARY FILE UPLOAD
    // ========================================================

    let fileData = {};

    if (req.file) {
      console.log("Uploading file to Cloudinary...");

      console.log("FILE:", {
        originalname: req.file.originalname,
        size: `${(req.file.size / 1024).toFixed(2)} KB`,
        mimetype: req.file.mimetype,
      });

      if (
        !process.env.CLOUDINARY_CLOUD_NAME ||
        !process.env.CLOUDINARY_API_KEY ||
        !process.env.CLOUDINARY_API_SECRET
      ) {
        throw new Error("Cloudinary env vars not set");
      }

      const result = await uploadToCloudinary(req.file.buffer, {
        folder: "mentorhub/thesis",
        resource_type: "auto",
        public_id: `mentorhub_${Date.now()}_${req.file.originalname.replace(
          /\.[^/.]+$/,
          ""
        )}`,
      });

      fileData = {
        fileUrl: result.secure_url,
        fileName: req.file.originalname,
        publicId: result.public_id,
        fileType: req.file.mimetype,
        isPdf: req.file.mimetype === "application/pdf",
      };

      console.log("FILE UPLOADED:", fileData);
    } else {
      console.log("No file provided.");
    }

    // ========================================================
    // URL HELPERS
    // ========================================================

    const sameId = (a, b) => String(a || "") === String(b || "");

    const cleanRemarks =
      typeof remarks === "string" ? remarks.trim() : "";

    const effectiveMilestoneId =
      subMilestoneId || milestoneId || null;

    // Create URL history entry
    const buildUrlEntry = (defaultRemarks = "") => ({
      url: fileData.fileUrl,
      milestoneId: effectiveMilestoneId
        ? new mongoose.Types.ObjectId(effectiveMilestoneId)
        : null,
      remarks: cleanRemarks || defaultRemarks,
      fileName: fileData.fileName || "",
      uploadedBy: req.user?.linkId || null,
      uploadedAt: new Date(),
    });

    // Get latest URL from urls[]
    const getLatestMilestoneUrl = (trackingEntry) => {
      const urls = Array.isArray(trackingEntry.urls)
        ? trackingEntry.urls.filter((item) => item?.url)
        : [];

      if (urls.length > 0) {
        const latestUpload = urls.reduce((latest, current) => {
          const latestDate = new Date(
            latest.uploadedAt || 0
          ).getTime();

          const currentDate = new Date(
            current.uploadedAt || 0
          ).getTime();

          return currentDate >= latestDate ? current : latest;
        });

        return latestUpload.url;
      }

      return trackingEntry.url || "";
    };

    // Sync trackingEntry.url with latest URL in urls[]
    const syncLatestTrackingUrls = (tracking = []) => {
      for (const entry of tracking) {
        const latestUrl = getLatestMilestoneUrl(entry);

        if (!latestUrl) {
          throw new Error(
            `Missing URL in titleUrlTracking for chapter: ${entry.chapter || "Unknown"}.`
          );
        }

        entry.url = latestUrl;
      }
    };

    // Find same chapter + same chapter milestone + same sub-milestone
    const findSameMilestoneEntry = (tracking = []) =>
      tracking.find(
        (t) =>
          t.chapter === finalChapter &&
          sameId(t.chapter_milestone, chapterMilestoneId) &&
          (t.urls || []).some((u) =>
            sameId(u.milestoneId, effectiveMilestoneId)
          )
      );

    // ========================================================
    // REVISION PATH
    // ========================================================

    if (isRevision) {
      if (!titleId) {
        return res.status(400).json({
          status: false,
          message: "titleId is required for revision",
        });
      }

      if (!fileData.fileUrl) {
        return res.status(400).json({
          status: false,
          message: "Revision file is required",
        });
      }

      const existing = await ProposedTitleModel.findById(titleId);

      if (!existing) {
        return res.status(404).json({
          status: false,
          message: "Proposed title not found",
        });
      }

      if (!Array.isArray(existing.titleUrlTracking)) {
        existing.titleUrlTracking = [];
      }

      const lastEntry =
        existing.titleUrlTracking[
          existing.titleUrlTracking.length - 1
        ];

      if (
        lastEntry?.publicId &&
        lastEntry.publicId === fileData.publicId
      ) {
        return res.status(400).json({
          status: false,
          message: "This file was already submitted.",
        });
      }

      // Find existing tracking entry for the same milestone
      const sameEntry = findSameMilestoneEntry(
        existing.titleUrlTracking
      );

      const newUrlEntry = buildUrlEntry("");

      if (sameEntry) {
        // Preserve legacy URL in history
        if (
          (!Array.isArray(sameEntry.urls) ||
            sameEntry.urls.length === 0) &&
          sameEntry.url
        ) {
          sameEntry.urls = [
            {
              url: sameEntry.url,
              milestoneId:
                sameEntry.milestoneId ||
                effectiveMilestoneId ||
                null,
              remarks: sameEntry.remarks || "",
              fileName: sameEntry.fileName || "",
              uploadedBy: null,
              uploadedAt: sameEntry.date || new Date(),
            },
          ];
        }

        if (!Array.isArray(sameEntry.urls)) {
          sameEntry.urls = [];
        }

        // Add new upload to history
        sameEntry.urls.push(newUrlEntry);

        // Always update main URL to latest upload
        sameEntry.url = newUrlEntry.url;
        sameEntry.date = new Date();
        sameEntry.action = "revision";

        sameEntry.fileName = fileData.fileName;
        sameEntry.publicId = fileData.publicId;
        sameEntry.fileType = fileData.fileType;
        sameEntry.isPdf = fileData.isPdf;

        sameEntry.isCompleted = false;
        sameEntry.completedAt = null;
        sameEntry.completedBy = null;
      } else {
        // Different chapter/milestone: create a new tracking entry
        existing.titleUrlTracking.push({
          chapter: finalChapter,

          ...milestoneTrackingData,

          url: newUrlEntry.url,
          urls: [newUrlEntry],
          date: new Date(),
          action: "revision",

          fileName: fileData.fileName,
          publicId: fileData.publicId,
          fileType: fileData.fileType,
          isPdf: fileData.isPdf,

          isCompleted: false,
          completedAt: null,
          completedBy: null,
        });
      }

      // Sync every tracking entry with its latest upload
      syncLatestTrackingUrls(existing.titleUrlTracking);

      existing.fileUrl = fileData.fileUrl;
      existing.fileName = fileData.fileName;
      existing.publicId = fileData.publicId;
      existing.fileType = fileData.fileType;
      existing.isPdf = fileData.isPdf;

      if (typeof description === "string") {
        existing.description = description.trim();
      }

      if (title && title !== "undefined" && title.trim() !== "") {
        existing.title = title.trim();
      }

      if (track) existing.track = track;

      if (Array.isArray(objectives)) {
        existing.objectives = objectives;
      }

      if (Array.isArray(sdgGoals)) {
        existing.sdgGoals = sdgGoals;
      }

      if (reviewDeadline) {
        existing.reviewDeadline = new Date(reviewDeadline);
      }

      if (Array.isArray(assignedReviewers)) {
        existing.assignedReviewers = assignedReviewers
          .filter((id) => mongoose.Types.ObjectId.isValid(id))
          .map((id) => new mongoose.Types.ObjectId(id));
      }

      if (scopeStatus) {
        existing.scopeStatus = scopeStatus;
      }

      if (rubric && typeof rubric === "object") {
        existing.rubric = {
          ...existing.rubric,
          ...rubric,
        };
      }

      existing.adviser = false;
      existing.coAdviser = false;
      existing.adviserReady = false;
      existing.coAdviserReady = false;
      existing.isSelected = false;
      existing.isArchived = false;
      existing.status = "Revision";

      delete req.body.status;

      await existing.save();

      console.log(
        "SAVED REVISION MILESTONE DATA:",
        existing.titleUrlTracking
      );

      // ========================================================
      // NOTIFICATION — REVISION
      // ========================================================

      try {
        const revisionGroup = await Group.findById(
          existing.groupId
        ).select("referralCode name");

        const revisionReferralCode =
          revisionGroup?.referralCode || null;

        const revisionExtraIds = [
          existing.adviserId,
          existing.coAdviserId,
          ...(Array.isArray(existing.assignedReviewers)
            ? existing.assignedReviewers
            : []),
        ].filter(Boolean);

        const revisionRecipientIds = new Set(
          revisionExtraIds.map((id) => id.toString())
        );

        if (revisionReferralCode) {
          const subjectInstructors = await UserLoginSchema.find({
            referredBy: revisionReferralCode,
            role: "subject_instructor",
            status: "Active",
          }).select("_id username first_name last_name");

          subjectInstructors.forEach((u) =>
            revisionRecipientIds.add(u._id.toString())
          );
        }

        if (revisionRecipientIds.size > 0) {
          const notifTitle = "Revision Submitted";

          const notifMessage = `Revision uploaded for "${existing.title || "Untitled"}" — ${finalChapter}`;

          const notifType = "Reminder";
          const notifPriority = "Normal";

          const notifActionUrl = `/proposed-titles/${existing._id}`;

          const revisionNotifications = [
            ...revisionRecipientIds,
          ].map((userId) => ({
            groupId: existing.groupId,
            recipient: [userId],
            uploadedBy: [req.user.linkId],
            type: notifType,
            title: notifTitle,
            message: notifMessage,
            referenceId: existing._id,
            referenceModel: "ProposedTitle",
            actionUrl: notifActionUrl,
            priority: notifPriority,

            metadata: {
              titleId: existing._id,
              groupId: existing.groupId,
              chapter: finalChapter,
              chapterMilestoneId,
              subMilestoneId,
              milestoneId,
              milestoneIds: parsedMilestoneIds,
              milestoneLabel,
              action: "revision",
              createdBy: req.user.linkId,
            },

            isRead: false,
          }));

          const saved = await NotificationSchema.insertMany(
            revisionNotifications
          );

          if (io) {
            saved.forEach((notif) => {
              const targetRoom = `user:${notif.recipient[0]}`;

              io.to(targetRoom).emit("notification:new", {
                data: notif,
                title: notifTitle,
                message: notifMessage,
                type: notifType,
                priority: notifPriority,
                actionUrl: notifActionUrl,
                referenceId: existing._id,
                referenceModel: "ProposedTitle",
                titleId: existing._id,
                groupId: existing.groupId,
                chapter: finalChapter,
                action: "revision",

                createdBy: {
                  userId: req.user?._id,
                  role: req.user?.role,
                  username: req.user?.username,
                },

                timestamp: new Date(),
              });
            });
          }
        }
      } catch (notifyErr) {
        console.error("[NOTIFY] revision error:", notifyErr);
      }

      return res.status(200).json({
        status: true,
        message: "Revision uploaded successfully",
        data: existing,
      });
    }

    // ========================================================
    // CREATE PATH
    // ========================================================

    const group = await Group.findById(groupId).select(
      "adviserId coadviserId referralCode groupStatus name"
    );

    if (!group) {
      return res.status(404).json({
        status: false,
        message: "Group not found.",
      });
    }

    const cleanTitle =
      title && title !== "undefined" ? title.trim() : "";

    if (!cleanTitle) {
      return res.status(400).json({
        status: false,
        message: "Title is required",
      });
    }

    if (!fileData.fileUrl) {
      return res.status(400).json({
        status: false,
        message: "File is required",
      });
    }

    await ProposedTitleModel.deleteMany({ groupId });

    const createStatus = status?.trim() || "Pending";

    // Build initial upload entry only once
    const initialUrlEntry = buildUrlEntry("Initial submission.");

    const proposedTitle = await ProposedTitleModel.create({
      title: cleanTitle,
      description,
      status: createStatus,
      groupId,
      uploadedBy: req.user.linkId,

      completedChapters: [],
      isAllChaptersCompleted: false,

      titleUrlTracking: [
        {
          chapter: finalChapter,

          ...milestoneTrackingData,

          // Main URL is the latest uploaded URL
          url: initialUrlEntry.url,

          // Complete upload history
          urls: [initialUrlEntry],

          date: new Date(),
          action: "create",

          fileName: fileData.fileName,
          publicId: fileData.publicId,
          fileType: fileData.fileType,
          isPdf: fileData.isPdf,

          isCompleted: false,
          completedAt: null,
          completedBy: null,
        },
      ],

      ...fileData,

      track: track || undefined,

      groupStatus: group.groupStatus || "Pending Acceptance",

      adviserId: group.adviserId || null,
      coAdviserId: group.coadviserId || null,

      scopeStatus: scopeStatus || "Pending",

      reviewDeadline: reviewDeadline
        ? new Date(reviewDeadline)
        : null,

      assignedReviewers: Array.isArray(assignedReviewers)
        ? assignedReviewers
            .filter((id) => mongoose.Types.ObjectId.isValid(id))
            .map((id) => new mongoose.Types.ObjectId(id))
        : [],

      objectives: Array.isArray(objectives)
        ? objectives
        : [],

      sdgGoals: Array.isArray(sdgGoals)
        ? sdgGoals
        : [],

      rubric:
        rubric && typeof rubric === "object"
          ? rubric
          : undefined,
    });

    console.log(
      "SAVED CREATE MILESTONE DATA:",
      proposedTitle.titleUrlTracking[0]
    );

    // ========================================================
    // NOTIFICATION — CREATE
    // ========================================================

    try {
      const createReferralCode = group?.referralCode || null;

      const createExtraIds = [
        proposedTitle.adviserId,
        proposedTitle.coAdviserId,
        ...(Array.isArray(proposedTitle.assignedReviewers)
          ? proposedTitle.assignedReviewers
          : []),
      ].filter(Boolean);

      const createRecipientIds = new Set(
        createExtraIds.map((id) => id.toString())
      );

      if (createReferralCode) {
        const subjectInstructors = await UserLoginSchema.find({
          referredBy: createReferralCode,
          role: "subject_instructor",
          status: "Active",
        }).select("_id username first_name last_name");

        subjectInstructors.forEach((u) =>
          createRecipientIds.add(u._id.toString())
        );
      }

      if (createRecipientIds.size > 0) {
        const notifTitle = "New Proposed Title";

        const notifMessage = `"${proposedTitle.title || "Untitled"}" submitted — ${finalChapter}`;

        const notifType = "ProposedTitleCreated";
        const notifPriority = "Normal";

        const notifActionUrl = `/proposed-titles/${proposedTitle._id}`;

        const createNotifications = [
          ...createRecipientIds,
        ].map((userId) => ({
          groupId,
          recipient: [userId],
          uploadedBy: [req.user.linkId],
          type: notifType,
          title: notifTitle,
          message: notifMessage,
          referenceId: proposedTitle._id,
          referenceModel: "ProposedTitle",
          actionUrl: notifActionUrl,
          priority: notifPriority,

          metadata: {
            titleId: proposedTitle._id,
            groupId,
            chapter: finalChapter,
            chapterMilestoneId,
            subMilestoneId,
            milestoneId,
            milestoneIds: parsedMilestoneIds,
            milestoneLabel,
            action: "create",
            createdBy: req.user.linkId,
          },

          isRead: false,
        }));

        const saved = await NotificationSchema.insertMany(
          createNotifications
        );

        if (io) {
          saved.forEach((notif) => {
            const targetRoom = `user:${notif.recipient[0]}`;

            io.to(targetRoom).emit("notification:new", {
              data: notif,
              title: notifTitle,
              message: notifMessage,
              type: notifType,
              priority: notifPriority,
              actionUrl: notifActionUrl,
              referenceId: proposedTitle._id,
              referenceModel: "ProposedTitle",
              titleId: proposedTitle._id,
              groupId,
              chapter: finalChapter,
              action: "create",

              createdBy: {
                userId: req.user?._id,
                role: req.user?.role,
                username: req.user?.username,
              },

              timestamp: new Date(),
            });
          });
        }
      }
    } catch (notifyErr) {
      console.error("[NOTIFY] created error:", notifyErr);
    }

    return res.status(201).json({
      status: true,
      message: "Proposed title created successfully",
      data: proposedTitle,
    });

  } catch (error) {
    console.error("════════════════════════════════════════");
    console.error("CREATE ERROR FULL DETAILS:");
    console.error("Message:", JSON.stringify(error.message));
    console.error("Code:", error.code);
    console.error(
      "HTTP Status:",
      error.http_code || error.response?.status
    );
    console.error("Request URL:", error.config?.url);

    if (error.response?.data) {
      const bodyStr =
        typeof error.response.data === "string"
          ? error.response.data.slice(0, 2000)
          : JSON.stringify(error.response.data, null, 2);

      console.error("Response Body:", bodyStr);
    }

    if (error.stack) {
      console.error(
        "Stack:",
        error.stack.split("\n").slice(0, 5).join("\n")
      );
    }

    console.error("════════════════════════════════════════");

    return res.status(500).json({
      status: "error",
      message: "Failed to create",
      error: error.message || error.code || "Unknown error",
      httpStatus: error.http_code || error.response?.status || null,
      responseBody: error.response?.data || null,
    });
  }
});

// ============================================================
// UPDATE
// ============================================================
exports.UpdateProposedTitle = AsyncErrorHandler(async (req, res) => {
  const { status } = req.body;
  const userId = req.user._id;

  console.log("Req.body___", req.body);

  const proposedTitle = await ProposedTitleModel.findById(req.params.id);
  if (!proposedTitle)
    return res.status(404).json({ status: "fail", message: "Proposed title not found" });

  const group = await Group.findById(proposedTitle.groupId);
  if (!group) return res.status(404).json({ status: "fail", message: "Group not found" });

  let userRole = "";
  const isAdviser = group.adviserId && group.adviserId.toString() === userId.toString();
  const isCoAdviser = group.coadviserId && group.coadviserId.toString() === userId.toString();

  if (isAdviser) userRole = "adviser";
  else if (isCoAdviser) userRole = "co-adviser";

  Object.keys(req.body).forEach((key) => {
    proposedTitle[key] = req.body[key];
  });

  if (userRole === "adviser") proposedTitle.adviser = true;
  if (userRole === "co-adviser") proposedTitle.coAdviser = true;

  syncChapterCompletion(proposedTitle);

  const updated = await proposedTitle.save();

  const io = req.app.get("io");

  // ============================================================
  //  DEFAULT EMIT — ProposedTitleUpdate (existing behavior)
  // ============================================================
  if (io) {
    io.emit("ProposedTitleUpdate", {
      message: `Proposed title "${updated.title}" has been ${status || updated.status}`,
      data: updated,
      updatedBy: { userId, role: userRole, groupId: group._id, groupName: group.name },
    });
  }

  if (io && status === "Ready for Defense") {
    try {
      const defensePayload = {
        data: updated,
        timestamp: new Date(),
      };

      io.emit("defense:created", defensePayload);
      console.log(`🛡️ [SOCKET] defense:created → GLOBAL (all connected users)`);
    } catch (defenseEmitErr) {
      console.error(
        "[SOCKET] defense:created emit error (UpdateProposedTitle):",
        defenseEmitErr.message
      );
    }
  }

  res.status(200).json({
    status: "success",
    message: "Proposed title updated successfully",
    data: updated,
  });
});

// ============================================================
// SUBMIT PANEL REVIEW
// ============================================================
exports.SubmitPanelReview = AsyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { decision, feedback, scores } = req.body;
  const userId = req.user._id;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ status: "fail", message: "Invalid ID format" });
  }
  if (!decision) {
    return res.status(400).json({ status: "fail", message: "decision is required" });
  }

  const proposedTitle = await ProposedTitleModel.findById(id);
  if (!proposedTitle)
    return res.status(404).json({ status: "fail", message: "Proposed title not found" });

  const isAssigned = (proposedTitle.assignedReviewers || []).some(
    (rid) => rid.toString() === userId.toString()
  );
  if (!isAssigned) {
    return res
      .status(403)
      .json({ status: "fail", message: "You are not assigned to review this proposal" });
  }

  await proposedTitle.addReview({
    reviewerId: userId,
    decision,
    feedback: feedback || "",
    scores: scores || {},
  });

  const updated = await ProposedTitleModel.findById(id);

  const io = req.app.get("io");
  if (io) {
    io.emit("PanelReviewSubmitted", {
      proposedTitleId: updated._id,
      reviewerId: userId,
      decision,
      totalReviews: updated.reviewedBy?.length || 0,
    });
  }

  res.status(200).json({
    status: "success",
    message: "Review submitted successfully",
    data: updated,
  });
});

// ============================================================
// ASSIGN REVIEWERS
// ============================================================
exports.AssignReviewers = AsyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { reviewerIds } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ status: "fail", message: "Invalid ID format" });
  }
  if (!Array.isArray(reviewerIds) || reviewerIds.length === 0) {
    return res.status(400).json({ status: "fail", message: "reviewerIds array is required" });
  }

  const proposedTitle = await ProposedTitleModel.findById(id);
  if (!proposedTitle)
    return res.status(404).json({ status: "fail", message: "Proposed title not found" });

  const newIds = reviewerIds
    .filter((rid) => mongoose.Types.ObjectId.isValid(rid))
    .map((rid) => new mongoose.Types.ObjectId(rid));

  const existingSet = new Set(
    (proposedTitle.assignedReviewers || []).map((rid) => rid.toString())
  );
  newIds.forEach((rid) => {
    if (!existingSet.has(rid.toString())) {
      proposedTitle.assignedReviewers.push(rid);
    }
  });

  const updated = await proposedTitle.save();

  res.status(200).json({
    status: "success",
    message: "Reviewers assigned successfully",
    data: updated,
  });
});

// ============================================================
// UPDATE RUBRIC SCORES
// ============================================================
exports.UpdateRubricScores = AsyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user._id;
  const {
    scientificSignificance,
    technicalNovelty,
    methodologyRigor,
    resourceFeasibility,
  } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ status: "fail", message: "Invalid ID format" });
  }

  const proposedTitle = await ProposedTitleModel.findById(id);
  if (!proposedTitle)
    return res.status(404).json({ status: "fail", message: "Proposed title not found" });

  const isAssigned = (proposedTitle.assignedReviewers || []).some(
    (rid) => rid.toString() === userId.toString()
  );
  const group = await Group.findById(proposedTitle.groupId);
  const isAdviser =
    group &&
    (group.adviserId?.toString() === userId.toString() ||
      group.coadviserId?.toString() === userId.toString());

  if (!isAssigned && !isAdviser) {
    return res
      .status(403)
      .json({ status: "fail", message: "Not authorized to update rubric scores" });
  }

  if (!proposedTitle.rubric) proposedTitle.rubric = {};

  if (typeof scientificSignificance === "number")
    proposedTitle.rubric.scientificSignificance = scientificSignificance;
  if (typeof technicalNovelty === "number")
    proposedTitle.rubric.technicalNovelty = technicalNovelty;
  if (typeof methodologyRigor === "number")
    proposedTitle.rubric.methodologyRigor = methodologyRigor;
  if (typeof resourceFeasibility === "number")
    proposedTitle.rubric.resourceFeasibility = resourceFeasibility;

  proposedTitle.rubric.scoredBy = userId;
  proposedTitle.rubric.scoredAt = new Date();

  const updated = await proposedTitle.save();

  res.status(200).json({
    status: "success",
    message: "Rubric updated successfully",
    data: updated,
  });
});

// ============================================================
// UPDATE SCOPE STATUS
// ============================================================
exports.UpdateScopeStatus = AsyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { scopeStatus } = req.body;
  const userId = req.user._id;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ status: "fail", message: "Invalid ID format" });
  }
  const allowed = ["Pending", "Unrated", "Approved", "Rejected", "Needs Revision"];
  if (!allowed.includes(scopeStatus)) {
    return res.status(400).json({ status: "fail", message: "Invalid scopeStatus" });
  }

  const proposedTitle = await ProposedTitleModel.findById(id);
  if (!proposedTitle)
    return res.status(404).json({ status: "fail", message: "Proposed title not found" });

  const group = await Group.findById(proposedTitle.groupId);
  const isAdviser =
    group &&
    (group.adviserId?.toString() === userId.toString() ||
      group.coadviserId?.toString() === userId.toString());
  const isAssigned = (proposedTitle.assignedReviewers || []).some(
    (rid) => rid.toString() === userId.toString()
  );

  if (!isAdviser && !isAssigned) {
    return res
      .status(403)
      .json({ status: "fail", message: "Not authorized to update scope status" });
  }

  proposedTitle.scopeStatus = scopeStatus;
  const updated = await proposedTitle.save();

  res.status(200).json({
    status: "success",
    message: "Scope status updated",
    data: updated,
  });
});

// ============================================================
// UPDATE PANEL DECISION
// ============================================================
exports.UpdatePanelDecision = AsyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { panelDecision, panelFeedback } = req.body;
  const userId = req.user._id;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ status: "fail", message: "Invalid ID format" });
  }
  const allowed = [
    "Endorse for Title Defense",
    "Request Major Methodology Revision",
    "Recommend Scope Downsizing",
    "Reject",
  ];
  if (!allowed.includes(panelDecision)) {
    return res.status(400).json({ status: "fail", message: "Invalid panelDecision" });
  }

  const proposedTitle = await ProposedTitleModel.findById(id);
  if (!proposedTitle)
    return res.status(404).json({ status: "fail", message: "Proposed title not found" });

  const isAssigned = (proposedTitle.assignedReviewers || []).some(
    (rid) => rid.toString() === userId.toString()
  );
  if (!isAssigned) {
    return res
      .status(403)
      .json({ status: "fail", message: "Only assigned reviewers can set panel decision" });
  }

  proposedTitle.panelDecision = panelDecision;
  if (typeof panelFeedback === "string") {
    proposedTitle.panelFeedback = panelFeedback;
  }
  const updated = await proposedTitle.save();

  res.status(200).json({
    status: "success",
    message: "Panel decision updated",
    data: updated,
  });
});

// ============================================================
// UPDATE DEFENSE SCHEDULE
// ============================================================
exports.UpdateDefenseSchedule = AsyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { scheduledAt, venue, modality, zoomLink, zoomPasscode, panelQuorum } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ status: "fail", message: "Invalid ID format" });
  }

  const proposedTitle = await ProposedTitleModel.findById(id);
  if (!proposedTitle)
    return res.status(404).json({ status: "fail", message: "Proposed title not found" });

  if (!proposedTitle.defenseSchedule) proposedTitle.defenseSchedule = {};

  if (scheduledAt) proposedTitle.defenseSchedule.scheduledAt = new Date(scheduledAt);
  if (venue !== undefined) proposedTitle.defenseSchedule.venue = venue;
  if (modality) proposedTitle.defenseSchedule.modality = modality;
  if (zoomLink !== undefined) proposedTitle.defenseSchedule.zoomLink = zoomLink;
  if (zoomPasscode !== undefined) proposedTitle.defenseSchedule.zoomPasscode = zoomPasscode;
  if (panelQuorum && typeof panelQuorum === "object") {
    proposedTitle.defenseSchedule.panelQuorum = {
      ...(proposedTitle.defenseSchedule.panelQuorum || {}),
      ...panelQuorum,
    };
  }

  const updated = await proposedTitle.save();

  res.status(200).json({
    status: "success",
    message: "Defense schedule updated",
    data: updated,
  });
});

// ============================================================
// UPDATE OBJECTIVES
// ============================================================
exports.UpdateObjectives = AsyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { objectives } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ status: "fail", message: "Invalid ID format" });
  }
  if (!Array.isArray(objectives)) {
    return res.status(400).json({ status: "fail", message: "objectives array required" });
  }

  const proposedTitle = await ProposedTitleModel.findById(id);
  if (!proposedTitle)
    return res.status(404).json({ status: "fail", message: "Proposed title not found" });

  proposedTitle.objectives = objectives.map((o) => ({
    text: o.text || "",
    isCompleted: !!o.isCompleted,
    notes: o.notes || "",
    completedAt: o.isCompleted ? o.completedAt || new Date() : null,
  }));

  const updated = await proposedTitle.save();

  res.status(200).json({
    status: "success",
    message: "Objectives updated",
    data: updated,
  });
});

// ============================================================
// MARK CHAPTER COMPLETE
// ============================================================
exports.MarkChapterComplete = AsyncErrorHandler(async (req, res) => {
  const { id, trackingId } = req.params;
  const { isCompleted = true } = req.body;
  const userId = req.user._id;

  if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(trackingId)) {
    return res.status(400).json({ status: "fail", message: "Invalid ID format" });
  }

  const proposedTitle = await ProposedTitleModel.findById(id);
  if (!proposedTitle) {
    return res.status(404).json({ status: "fail", message: "Proposed title not found" });
  }

  const group = await Group.findById(proposedTitle.groupId);
  if (!group) {
    return res.status(404).json({ status: "fail", message: "Group not found" });
  }

  const isAdviser = group.adviserId && group.adviserId.toString() === userId.toString();
  const isCoAdviser = group.coadviserId && group.coadviserId.toString() === userId.toString();

  const user = await UserLoginSchema.findById(userId);
  const isStudentMember = user && user.referredBy === group.referralCode;

  if (!isAdviser && !isCoAdviser && !isStudentMember) {
    return res.status(403).json({
      status: "fail",
      message: "You are not allowed to mark this chapter as complete",
    });
  }

  const entry = proposedTitle.titleUrlTracking.id(trackingId);
  if (!entry) {
    return res.status(404).json({ status: "fail", message: "Tracking entry not found" });
  }

  entry.isCompleted = isCompleted === true;
  entry.completedAt = isCompleted === true ? new Date() : null;
  entry.completedBy = isCompleted === true ? userId : null;

  syncChapterCompletion(proposedTitle);

  const saved = await proposedTitle.save();

  const io = req.app.get("io");
  if (io) {
    io.emit("ChapterCompletionUpdated", {
      proposedTitleId: saved._id,
      trackingId,
      chapter: entry.chapter,
      isCompleted: entry.isCompleted,
      completedChapters: saved.completedChapters,
      isAllChaptersCompleted: saved.isAllChaptersCompleted,
    });
  }

  res.status(200).json({
    status: "success",
    message: isCompleted
      ? `Chapter "${entry.chapter}" marked as completed`
      : `Chapter "${entry.chapter}" marked as incomplete`,
    data: {
      proposedTitleId: saved._id,
      trackingId,
      chapter: entry.chapter,
      isCompleted: entry.isCompleted,
      completedAt: entry.completedAt,
      completedBy: entry.completedBy,
      completedChapters: saved.completedChapters,
      isAllChaptersCompleted: saved.isAllChaptersCompleted,
    },
  });
});

// ============================================================
// GET CHAPTER COMPLETION
// ============================================================
exports.GetChapterCompletion = AsyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ status: "fail", message: "Invalid ID format" });
  }

  const proposedTitle = await ProposedTitleModel.findById(id).populate(
    "titleUrlTracking.completedBy",
    "first_name last_name role email"
  );

  if (!proposedTitle) {
    return res.status(404).json({ status: "fail", message: "Proposed title not found" });
  }

  const tracking = proposedTitle.titleUrlTracking || [];

  const chapterMap = {};
  tracking.forEach((t) => {
    if (!t.chapter) return;
    if (!chapterMap[t.chapter]) {
      chapterMap[t.chapter] = {
        chapter: t.chapter,
        isCompleted: false,
        completedAt: null,
        completedBy: null,
        latestEntry: null,
        entries: [],
      };
    }
    chapterMap[t.chapter].entries.push(t);
    if (
      !chapterMap[t.chapter].latestEntry ||
      new Date(t.date) > new Date(chapterMap[t.chapter].latestEntry.date)
    ) {
      chapterMap[t.chapter].latestEntry = t;
    }
    if (t.isCompleted === true) {
      chapterMap[t.chapter].isCompleted = true;
      chapterMap[t.chapter].completedAt = t.completedAt;
      chapterMap[t.chapter].completedBy = t.completedBy;
    }
  });

  REQUIRED_CHAPTERS.forEach((ch) => {
    if (!chapterMap[ch]) {
      chapterMap[ch] = {
        chapter: ch,
        isCompleted: false,
        completedAt: null,
        completedBy: null,
        latestEntry: null,
        entries: [],
      };
    }
  });

  const chapters = Object.values(chapterMap).sort((a, b) => {
    const idxA = REQUIRED_CHAPTERS.indexOf(a.chapter);
    const idxB = REQUIRED_CHAPTERS.indexOf(b.chapter);
    if (idxA === -1 && idxB === -1) return a.chapter.localeCompare(b.chapter);
    if (idxA === -1) return 1;
    if (idxB === -1) return -1;
    return idxA - idxB;
  });

  const completedRequired = chapters.filter(
    (c) => c.isCompleted && REQUIRED_CHAPTERS.includes(c.chapter)
  ).length;

  res.status(200).json({
    status: "success",
    data: {
      proposedTitleId: proposedTitle._id,
      title: proposedTitle.title,
      status: proposedTitle.status,
      requiredChapters: REQUIRED_CHAPTERS,
      chapters,
      completedChapters: proposedTitle.completedChapters || [],
      isAllChaptersCompleted: proposedTitle.isAllChaptersCompleted || false,
      progress: Math.round((completedRequired / REQUIRED_CHAPTERS.length) * 100),
    },
  });
});

// ============================================================
// MARK ALL CHAPTERS COMPLETE
// ============================================================
exports.MarkAllChaptersComplete = AsyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { isCompleted = true } = req.body;
  const userId = req.user._id;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ status: "fail", message: "Invalid ID format" });
  }

  const proposedTitle = await ProposedTitleModel.findById(id);
  if (!proposedTitle) {
    return res.status(404).json({ status: "fail", message: "Proposed title not found" });
  }

  const group = await Group.findById(proposedTitle.groupId);
  if (!group) {
    return res.status(404).json({ status: "fail", message: "Group not found" });
  }

  const isAdviser = group.adviserId && group.adviserId.toString() === userId.toString();
  const isCoAdviser = group.coadviserId && group.coadviserId.toString() === userId.toString();

  if (!isAdviser && !isCoAdviser) {
    return res.status(403).json({
      status: "fail",
      message: "Only adviser or co-adviser can mark all chapters as complete",
    });
  }

  (proposedTitle.titleUrlTracking || []).forEach((t) => {
    t.isCompleted = isCompleted === true;
    t.completedAt = isCompleted === true ? new Date() : null;
    t.completedBy = isCompleted === true ? userId : null;
  });

  syncChapterCompletion(proposedTitle);

  const saved = await proposedTitle.save();

  const io = req.app.get("io");
  if (io) {
    io.emit("ChapterCompletionUpdated", {
      proposedTitleId: saved._id,
      isBulk: true,
      isCompleted,
      completedChapters: saved.completedChapters,
      isAllChaptersCompleted: saved.isAllChaptersCompleted,
    });
  }

  res.status(200).json({
    status: "success",
    message: isCompleted ? "All chapters marked as completed" : "All chapters marked as incomplete",
    data: {
      proposedTitleId: saved._id,
      completedChapters: saved.completedChapters,
      isAllChaptersCompleted: saved.isAllChaptersCompleted,
    },
  });
});

// ============================================================
// CONFIRM TASK / ALL TASKS
// ============================================================
exports.ConfirmTask = AsyncErrorHandler(async (req, res) => {
  const { id, taskId } = req.params;
  const { isCompleted = true } = req.body;
  const userId = req.user._id;

  const proposedTitle = await ProposedTitleModel.findById(id);
  if (!proposedTitle) {
    return res.status(404).json({ status: "fail", message: "Proposed title not found" });
  }

  const group = await Group.findById(proposedTitle.groupId);
  const user = await UserLoginSchema.findById(userId);
  if (!group || !user || user.referredBy !== group.referralCode) {
    return res.status(403).json({ status: "fail", message: "You are not a member of this group" });
  }

  const task = proposedTitle.task.id(taskId);
  if (!task) return res.status(404).json({ status: "fail", message: "Task not found" });

  task.isCompleted = isCompleted === true;
  task.completedAt = isCompleted === true ? new Date() : null;

  const saved = await proposedTitle.save();

  const io = req.app.get("io");
  if (io) {
    io.emit("TaskConfirmed", {
      proposedTitleId: saved._id,
      taskId,
      isCompleted: task.isCompleted,
      completion: saved.getOverallCompletion ? saved.getOverallCompletion() : null,
    });
  }

  res.status(200).json({
    status: "success",
    message: "Task updated",
    data: saved,
    completion: saved.getCompletionSummary ? saved.getCompletionSummary() : null,
  });
});

exports.ConfirmAllTasks = AsyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { isCompleted = true } = req.body;
  const userId = req.user._id;

  const proposedTitle = await ProposedTitleModel.findById(id);
  if (!proposedTitle) {
    return res.status(404).json({ status: "fail", message: "Proposed title not found" });
  }

  const group = await Group.findById(proposedTitle.groupId);
  const user = await UserLoginSchema.findById(userId);
  if (!group || !user || user.referredBy !== group.referralCode) {
    return res.status(403).json({ status: "fail", message: "You are not a member of this group" });
  }

  proposedTitle.task.forEach((t) => {
    t.isCompleted = isCompleted === true;
    t.completedAt = isCompleted === true ? new Date() : null;
  });

  const saved = await proposedTitle.save();

  res.status(200).json({
    status: "success",
    message: "All tasks updated",
    data: saved,
    completion: saved.getCompletionSummary ? saved.getCompletionSummary() : null,
  });
});

// ============================================================
// GET COMPLETION SUMMARY
// ============================================================
exports.GetCompletionSummary = AsyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  const proposedTitle = await ProposedTitleModel.findById(id).populate(
    "task.requestedBy",
    "first_name last_name role email"
  );

  if (!proposedTitle) {
    return res.status(404).json({ status: "fail", message: "Proposed title not found" });
  }

  const summary = proposedTitle.getCompletionSummary
    ? proposedTitle.getCompletionSummary()
    : { total: 0, completed: 0, pending: 0, percentage: 0, perTeacher: {} };

  const perTeacherWithInfo = {};
  Object.keys(summary.perTeacher || {}).forEach((teacherId) => {
    const teacher = proposedTitle.task.find(
      (t) => t.requestedBy && t.requestedBy._id?.toString() === teacherId
    )?.requestedBy;
    perTeacherWithInfo[teacherId] = {
      ...summary.perTeacher[teacherId],
      teacher: teacher
        ? {
          _id: teacher._id,
          first_name: teacher.first_name,
          last_name: teacher.last_name,
          role: teacher.role,
          email: teacher.email,
        }
        : null,
    };
  });

  const completedChapters = proposedTitle.completedChapters || [];
  const completedRequired = completedChapters.filter((ch) =>
    REQUIRED_CHAPTERS.includes(ch)
  ).length;

  res.status(200).json({
    status: "success",
    data: {
      proposedTitleId: proposedTitle._id,
      title: proposedTitle.title,
      status: proposedTitle.status,
      completion: {
        ...summary,
        perTeacher: perTeacherWithInfo,
      },
      chapterCompletion: {
        requiredChapters: REQUIRED_CHAPTERS,
        completedChapters,
        isAllChaptersCompleted: proposedTitle.isAllChaptersCompleted || false,
        progress: Math.round((completedRequired / REQUIRED_CHAPTERS.length) * 100),
      },
      tasks: proposedTitle.task,
    },
  });
});

// ============================================================
// DELETE
// ============================================================
exports.deleteProposedTitle = AsyncErrorHandler(async (req, res) => {
  const proposedTitle = await ProposedTitleModel.findById(req.params.id);
  if (!proposedTitle)
    return res.status(404).json({ status: "fail", message: "Proposed title not found." });

  if (proposedTitle.publicId && process.env.UPLOADAGTA_DELETE_URL) {
    try {
      await axios.delete(`${process.env.UPLOADAGTA_DELETE_URL}/${proposedTitle.publicId}`);
    } catch (err) {
      console.error("Failed to delete file:", err.message);
    }
  }

  await ProposedTitleModel.findByIdAndDelete(req.params.id);
  res.status(200).json({ status: "success", message: "Proposed title deleted successfully." });
});

// ============================================================
// GET BY ID
// ============================================================
exports.getProposedTitleById = AsyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  const proposedTitle = await ProposedTitleModel.findById(id)
    .populate("groupId", "groupName")
    .populate("uploadedBy", "first_name last_name id_number")
    .populate("task.requestedBy", "first_name last_name role email")
    .populate("adviserId", "first_name last_name email role")
    .populate("coAdviserId", "first_name last_name email role")
    .populate("assignedReviewers", "first_name last_name email role")
    .populate("reviewedBy.reviewerId", "first_name last_name email role");

  if (!proposedTitle) {
    return res.status(404).json({ status: "fail", message: "Proposed title not found." });
  }

  const completedRequired = (proposedTitle.completedChapters || []).filter((ch) =>
    REQUIRED_CHAPTERS.includes(ch)
  ).length;

  res.status(200).json({
    status: "success",
    data: {
      ...proposedTitle.toObject({ virtuals: true }),
      completion: proposedTitle.getCompletionSummary
        ? proposedTitle.getCompletionSummary()
        : null,
      chapterCompletion: {
        requiredChapters: REQUIRED_CHAPTERS,
        completedChapters: proposedTitle.completedChapters || [],
        isAllChaptersCompleted: proposedTitle.isAllChaptersCompleted || false,
        progress: Math.round((completedRequired / REQUIRED_CHAPTERS.length) * 100),
      },
    },
  });
});

// ============================================================
// GET FILE CLOUD / URL
// ============================================================
exports.getFileCloud = AsyncErrorHandler(async (req, res) => {
  const file = await ProposedTitleModel.findById(req.params.id);
  if (!file) return res.status(404).json({ message: "File not found." });
  if (!file.fileUrl) return res.status(404).json({ message: "File URL not found." });

  try {
    const response = await axios({ method: "GET", url: file.fileUrl, responseType: "stream" });
    res.setHeader("Content-Type", file.fileType || "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${file.fileName || "document.pdf"}"`);
    return response.data.pipe(res);
  } catch (error) {
    return res.status(500).json({ status: "error", message: "Failed to fetch file" });
  }
});

exports.getFileUrl = AsyncErrorHandler(async (req, res) => {
  const file = await ProposedTitleModel.findById(req.params.id);
  if (!file) return res.status(404).json({ status: "fail", message: "File not found." });
  if (!file.fileUrl) return res.status(404).json({ status: "fail", message: "File URL not found." });

  res.status(200).json({
    status: "success",
    data: { fileUrl: file.fileUrl, fileName: file.fileName, fileType: file.fileType },
  });
});

// ============================================================
// GET BY GROUP / STATUS
// ============================================================
exports.getProposedTitlesByGroup = AsyncErrorHandler(async (req, res) => {
  const { groupId } = req.params;
  const proposedTitles = await ProposedTitleModel.find({ groupId })
    .populate("uploadedBy", "first_name last_name id_number")
    .populate("task.requestedBy", "first_name last_name role email")
    .populate("adviserId", "first_name last_name email role")
    .populate("coAdviserId", "first_name last_name email role")
    .populate("assignedReviewers", "first_name last_name email role")
    .sort({ createdAt: -1 });

  const data = proposedTitles.map((t) => ({
    ...t.toObject({ virtuals: true }),
    completion: t.getCompletionSummary ? t.getCompletionSummary() : null,
    chapterCompletion: {
      requiredChapters: REQUIRED_CHAPTERS,
      completedChapters: t.completedChapters || [],
      isAllChaptersCompleted: t.isAllChaptersCompleted || false,
      progress: Math.round(
        ((t.completedChapters || []).filter((ch) => REQUIRED_CHAPTERS.includes(ch)).length /
          REQUIRED_CHAPTERS.length) *
        100
      ),
    },
  }));

  res.status(200).json({ status: "success", results: data.length, data });
});

exports.getProposedTitlesByStatus = AsyncErrorHandler(async (req, res) => {
  const { status } = req.params;
  const userId = req.user.linkId;
  const matchStage = { status };

  if (req.user.role === "student" || req.user.role === "organizer") {
    matchStage.uploadedBy = new mongoose.Types.ObjectId(userId);
  }

  const proposedTitles = await ProposedTitleModel.find(matchStage)
    .populate("groupId", "groupName")
    .populate("uploadedBy", "first_name last_name id_number")
    .populate("task.requestedBy", "first_name last_name role email")
    .populate("adviserId", "first_name last_name email role")
    .populate("coAdviserId", "first_name last_name email role")
    .sort({ createdAt: -1 });

  const data = proposedTitles.map((t) => ({
    ...t.toObject({ virtuals: true }),
    completion: t.getCompletionSummary ? t.getCompletionSummary() : null,
  }));

  res.status(200).json({ status: "success", results: data.length, data });
});

// ============================================================
// BULK UPDATE STATUS
// ============================================================
exports.bulkUpdateStatus = AsyncErrorHandler(async (req, res) => {
  const { ids, status, remarks } = req.body;
  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    return res
      .status(400)
      .json({ status: "fail", message: "Please provide an array of proposal IDs" });
  }

  const updateData = { status };
  if (remarks) updateData.remarks = remarks;

  const result = await ProposedTitleModel.updateMany({ _id: { $in: ids } }, updateData, {
    new: true,
  });

  res.status(200).json({
    status: "success",
    message: `${result.modifiedCount} proposed titles updated successfully`,
    data: result,
  });
});

exports.DisplayReadytitle = AsyncErrorHandler(async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 5;
  const skip = (page - 1) * limit;
  const { search, dateFrom, dateTo, groupId } = req.query;

  const role = req.user.role;
  const userId = req.user._id;
  const userObjectId = new mongoose.Types.ObjectId(userId);
  const matchStage = { status: "Ready for Defense" };

  if (role === "student") matchStage.uploadedBy = userObjectId;
  if (groupId) matchStage.groupId = new mongoose.Types.ObjectId(groupId);
  if (search) matchStage.title = { $regex: search.trim(), $options: "i" };
  if (dateFrom || dateTo) {
    matchStage.createdAt = {};
    if (dateFrom) matchStage.createdAt.$gte = new Date(dateFrom);
    if (dateTo) {
      const endOfDay = new Date(dateTo);
      endOfDay.setHours(23, 59, 59, 999);
      matchStage.createdAt.$lte = endOfDay;
    }
  }

  let roleMatchStage = null;
  if (role === "adviser" || role === "coadviser") {
    roleMatchStage = {
      $or: [
        { "groupInfo.adviserId": userObjectId },
        { "groupInfo.coadviserId": userObjectId },
      ],
    };
  } else if (role === "panelist") {
    roleMatchStage = { "groupInfo.panelistIds": userObjectId };
  }

  const result = await ProposedTitleModel.aggregate([
    { $match: matchStage },
    { $lookup: { from: "groups", localField: "groupId", foreignField: "_id", as: "groupInfo" } },
    { $unwind: { path: "$groupInfo", preserveNullAndEmptyArrays: true } },
    ...(roleMatchStage ? [{ $match: roleMatchStage }] : []),

    ...buildAdviserLookupStages(),

    { $lookup: { from: "userloginschemas", localField: "uploadedBy", foreignField: "_id", as: "uploaderInfo" } },
    { $unwind: { path: "$uploaderInfo", preserveNullAndEmptyArrays: true } },
    { $lookup: { from: "comments", localField: "_id", foreignField: "proposedTitleId", as: "comments" } },
    { $unwind: { path: "$comments", preserveNullAndEmptyArrays: true } },
    { $lookup: { from: "userloginschemas", localField: "comments.userId", foreignField: "_id", as: "comments.authorInfo" } },
    { $unwind: { path: "$comments.authorInfo", preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: "$_id",
        title: { $first: "$title" },
        description: { $first: "$description" },
        status: { $first: "$status" },
        remarks: { $first: "$remarks" },
        createdAt: { $first: "$createdAt" },
        updatedAt: { $first: "$updatedAt" },
        fileName: { $first: "$fileName" },
        fileUrl: { $first: "$fileUrl" },
        fileType: { $first: "$fileType" },
        isPdf: { $first: "$isPdf" },
        adviser: { $first: "$adviser" },
        coAdviser: { $first: "$coAdviser" },
        titleUrlTracking: { $first: "$titleUrlTracking" },
        task: { $first: "$task" },
        completedChapters: { $first: "$completedChapters" },
        isAllChaptersCompleted: { $first: "$isAllChaptersCompleted" },
        groupInfo: { $first: "$groupInfo" },
        uploaderInfo: { $first: "$uploaderInfo" },

        topicCode: { $first: "$topicCode" },
        track: { $first: "$track" },
        revisionNumber: { $first: "$revisionNumber" },
        groupStatus: { $first: "$groupStatus" },
        adviserId: { $first: "$adviserId" },
        coAdviserId: { $first: "$coAdviserId" },
        adviserInfo: { $first: "$adviserInfo" },
        coAdviserInfo: { $first: "$coAdviserInfo" },
        rubric: { $first: "$rubric" },
        noveltyScore: { $first: "$noveltyScore" },
        feasibilityScore: { $first: "$feasibilityScore" },
        scopeStatus: { $first: "$scopeStatus" },
        panelDecision: { $first: "$panelDecision" },
        panelFeedback: { $first: "$panelFeedback" },
        reviewDeadline: { $first: "$reviewDeadline" },
        assignedReviewers: { $first: "$assignedReviewers" },
        reviewedBy: { $first: "$reviewedBy" },
        objectives: { $first: "$objectives" },
        sdgGoals: { $first: "$sdgGoals" },
        defenseSchedule: { $first: "$defenseSchedule" },
        isUrgent: { $first: "$isUrgent" },
        priority: { $first: "$priority" },

        comments: {
          $push: {
            _id: "$comments._id",
            text: "$comments.text",
            userId: "$comments.userId",
            createdAt: "$comments.createdAt",
            updatedAt: "$comments.updatedAt",
            author: {
              _id: "$comments.authorInfo._id",
              first_name: "$comments.authorInfo.first_name",
              last_name: "$comments.authorInfo.last_name",
              id_number: "$comments.authorInfo.id_number",
              email: "$comments.authorInfo.email",
              role: "$comments.authorInfo.role",
            },
          },
        },
      },
    },
    {
      $addFields: {
        comments: { $sortArray: { input: "$comments", sortBy: { createdAt: 1 } } },
      },
    },
    { $sort: { priority: -1, createdAt: -1 } },
    {
      $facet: {
        data: [
          { $skip: skip },
          { $limit: limit },
          {
            $project: {
              _id: 1, title: 1, description: 1, status: 1, remarks: 1,
              createdAt: 1, updatedAt: 1, fileName: 1, fileUrl: 1, fileType: 1,
              isPdf: 1, adviser: 1, coAdviser: 1, titleUrlTracking: 1,
              task: 1,
              completion: buildCompletionStage(),
              isFullyCompleted: buildIsFullyCompletedStage(),
              chapterCompletion: buildChapterCompletionStage(),

              topicCode: 1,
              track: 1,
              revisionNumber: 1,
              groupStatus: 1,
              adviserId: 1,
              coAdviserId: 1,
              adviserInfo: 1,
              coAdviserInfo: 1,
              rubric: buildRubricStage(),
              noveltyScore: 1,
              feasibilityScore: 1,
              scopeStatus: 1,
              panelDecision: 1,
              panelFeedback: 1,
              reviewDeadline: 1,
              assignedReviewers: 1,
              reviewedBy: 1,
              objectives: buildObjectivesStage(),
              sdgGoals: { $ifNull: ["$sdgGoals", []] },
              defenseSchedule: buildDefenseScheduleStage(),
              isUrgent: 1,
              priority: 1,

              groupName: { $ifNull: ["$groupInfo.groupName", "N/A"] },
              uploaderName: {
                $ifNull: [
                  { $concat: ["$uploaderInfo.first_name", " ", "$uploaderInfo.last_name"] },
                  "N/A",
                ],
              },
              uploaderIdNumber: { $ifNull: ["$uploaderInfo.id_number", "N/A"] },
              comments: 1,
              commentCount: { $size: "$comments" },
              groupInfo: 1,
              uploaderInfo: 1,
            },
          },
        ],
        totalCount: [{ $count: "count" }],
      },
    },
  ]);

  const proposedTitles = result[0]?.data || [];
  const totalCount = result[0]?.totalCount?.[0]?.count || 0;
  const totalPages = Math.ceil(totalCount / limit);

  // ============================================================
  // ⭐ FAST PREVIEW — cache-first, concurrency 2, timeout 8s
  // ============================================================

  //  Helper: get cached preview kung existing
  const PREVIEW_CACHE_DIR = path.join(process.cwd(), "cache", "previews");

  function readCachedPreview(cacheKey) {
    try {
      const file = path.join(PREVIEW_CACHE_DIR, `${cacheKey}.png`);
      if (fs.existsSync(file)) {
        const b64 = fs.readFileSync(file).toString("base64");
        return `data:image/png;base64,${b64}`;
      }
    } catch (_) { }
    return null;
  }

  function writeCachedPreview(cacheKey, dataUrl) {
    try {
      fs.mkdirSync(PREVIEW_CACHE_DIR, { recursive: true });
      const base64 = dataUrl.split(",")[1];
      fs.writeFileSync(
        path.join(PREVIEW_CACHE_DIR, `${cacheKey}.png`),
        Buffer.from(base64, "base64")
      );
    } catch (_) { }
  }

  //  Helper: render 1 PDF → base64 (may cache check)
  async function renderPreview(item, latest) {
    const cacheKey = `${item._id}_${latest.chapter || "ch"}_${new Date(
      latest.date || 0
    ).getTime()}`;

    // 1. Cache hit?
    const cached = readCachedPreview(cacheKey);
    if (cached) return cached;

    // 2. Render
    try {
      const pdfBuffer = await resolvePdfBuffer(latest.url);
      const doc = await pdf(pdfBuffer, { scale: 1.0 }); // ⭐ 1.0 = mas mabilis
      const firstPage = await doc.getPage(1);
      const base64 = Buffer.from(firstPage).toString("base64");
      const dataUrl = `data:image/png;base64,${base64}`;

      writeCachedPreview(cacheKey, dataUrl);
      return dataUrl;
    } catch (err) {
      console.error(`[Preview] ${item._id}:`, err.message);
      return null;
    }
  }

  //  Concurrency limiter — max 2 sabay-sabay
  async function runWithLimit(items, limitCount, workerFn) {
    const queue = [...items];
    const results = [];
    const workers = Array.from({ length: limitCount }, async () => {
      while (queue.length) {
        const item = queue.shift();
        if (!item) break;
        const res = await workerFn(item);
        results.push(res);
      }
    });
    await Promise.all(workers);
    return results;
  }

  //  Process lahat ng items
  const itemsWithLatest = proposedTitles.map((item) => {
    const tracking = item.titleUrlTracking || [];
    const latest = getLatestTracking(tracking);

    item.latestTracking = latest
      ? {
        chapter: latest.chapter || null,
        url: latest.url || null,
        date: latest.date || null,
        action: latest.action || null,
        isCompleted: latest.isCompleted || false,
        remarks: latest.remarks || "",
        preview: null,
        isPdf: isPdfUrl(latest.url),
      }
      : null;

    return item;
  });

  //  Generate previews — concurrency 2
  await runWithLimit(itemsWithLatest, 2, async (item) => {
    if (!item.latestTracking) return item;

    if (item.latestTracking.isPdf) {
      // PDF → render (with cache)
      const preview = await Promise.race([
        renderPreview(item, item.latestTracking),
        // ⭐ 8s timeout — kung stuck, null lang
        new Promise((resolve) => setTimeout(() => resolve(null), 8000)),
      ]);
      item.latestTracking.preview = preview;
    } else if (item.latestTracking.url) {
      // Image na — direct URL
      item.latestTracking.preview = item.latestTracking.url;
    }

    return item;
  });

  res.status(200).json({
    status: "success",
    currentPage: page,
    totalPages,
    totalCount,
    results: itemsWithLatest.length,
    data: itemsWithLatest,
  });
});

// ============================================================
// HELPER: Resolve URL/path → PDF Buffer
// ============================================================
async function resolvePdfBuffer(url) {
  if (!url) throw new Error("Empty URL");

  // 1) Full HTTP(S) URL → download
  if (/^https?:\/\//i.test(url)) {
    const resp = await axios.get(url, {
      responseType: "arraybuffer",
      timeout: 30000,
      maxContentLength: 50 * 1024 * 1024, // 50MB max
    });
    return Buffer.from(resp.data);
  }

  // 2) Local path — i-try iba't ibang base
  const candidates = [
    path.join(process.cwd(), url),
    path.join(process.cwd(), "uploads", path.basename(url)),
    path.join(__dirname, "..", url),
    path.join(__dirname, "..", "uploads", path.basename(url)),
    path.resolve(url),
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) return fs.readFileSync(p);
  }

  throw new Error(`PDF not found: ${url}`);
}


// ============================================================
// HELPER: Get latest tracking entry (by date)
// ============================================================
function getLatestTracking(tracking) {
  if (!Array.isArray(tracking) || !tracking.length) return null;
  return [...tracking].sort(
    (a, b) => new Date(b.date || 0) - new Date(a.date || 0)
  )[0];
}

// ============================================================
// HELPER: Check if URL is a PDF
// ============================================================
function isPdfUrl(url) {
  if (!url) return false;
  return /\.pdf($|\?)/i.test(url);
}

// ============================================================
// CONTROLLER: DisplayArcivedtitle
// ============================================================
exports.DisplayArcivedtitle = AsyncErrorHandler(async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 5;
  const skip = (page - 1) * limit;
  const { search, dateFrom, dateTo, groupId } = req.query;

  const role = req.user?.role || null;
  const userId = req.user?._id || null;
  const userObjectId = userId ? new mongoose.Types.ObjectId(userId) : null;

  const matchStage = { isArchived: true };

  if (userObjectId) {
    if (role === "student") {
      matchStage.uploadedBy = userObjectId;
    }
  }

  if (groupId) matchStage.groupId = new mongoose.Types.ObjectId(groupId);
  if (search) matchStage.title = { $regex: search.trim(), $options: "i" };
  if (dateFrom || dateTo) {
    matchStage.createdAt = {};
    if (dateFrom) matchStage.createdAt.$gte = new Date(dateFrom);
    if (dateTo) {
      const endOfDay = new Date(dateTo);
      endOfDay.setHours(23, 59, 59, 999);
      matchStage.createdAt.$lte = endOfDay;
    }
  }

  let roleMatchStage = null;
  if (userObjectId && (role === "adviser" || role === "coadviser")) {
    roleMatchStage = {
      $or: [
        { "groupInfo.adviserId": userObjectId },
        { "groupInfo.coadviserId": userObjectId },
      ],
    };
  } else if (userObjectId && role === "panelist") {
    roleMatchStage = { "groupInfo.panelistIds": userObjectId };
  }

  const result = await ProposedTitleModel.aggregate([
    { $match: matchStage },
    {
      $lookup: {
        from: "groups",
        localField: "groupId",
        foreignField: "_id",
        as: "groupInfo",
      },
    },
    { $unwind: { path: "$groupInfo", preserveNullAndEmptyArrays: true } },
    ...(roleMatchStage ? [{ $match: roleMatchStage }] : []),

    {
      $lookup: {
        from: "userloginschemas",
        localField: "groupInfo.members",
        foreignField: "_id",
        as: "membersInfo",
      },
    },
    {
      $lookup: {
        from: "userloginschemas",
        localField: "groupInfo.adviserId",
        foreignField: "_id",
        as: "adviserInfo",
      },
    },
    {
      $lookup: {
        from: "userloginschemas",
        localField: "groupInfo.coadviserId",
        foreignField: "_id",
        as: "coadviserInfo",
      },
    },
    {
      $lookup: {
        from: "userloginschemas",
        localField: "groupInfo.panelistIds",
        foreignField: "_id",
        as: "panelistsInfo",
      },
    },
    {
      $lookup: {
        from: "userloginschemas",
        localField: "groupInfo.referralCode",
        foreignField: "referredBy",
        as: "referredUsersInfo",
      },
    },
    {
      $lookup: {
        from: "userloginschemas",
        localField: "uploadedBy",
        foreignField: "_id",
        as: "uploaderInfo",
      },
    },
    { $unwind: { path: "$uploaderInfo", preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: "comments",
        localField: "_id",
        foreignField: "proposedTitleId",
        as: "comments",
      },
    },
    { $unwind: { path: "$comments", preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: "userloginschemas",
        localField: "comments.userId",
        foreignField: "_id",
        as: "comments.authorInfo",
      },
    },
    { $unwind: { path: "$comments.authorInfo", preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: "$_id",
        title: { $first: "$title" },
        description: { $first: "$description" },
        status: { $first: "$status" },
        isArchived: { $first: "$isArchived" },
        remarks: { $first: "$remarks" },
        createdAt: { $first: "$createdAt" },
        updatedAt: { $first: "$updatedAt" },
        fileName: { $first: "$fileName" },
        fileUrl: { $first: "$fileUrl" },
        fileType: { $first: "$fileType" },
        isPdf: { $first: "$isPdf" },
        adviser: { $first: "$adviser" },
        coAdviser: { $first: "$coAdviser" },
        titleUrlTracking: { $first: "$titleUrlTracking" },
        task: { $first: "$task" },
        completedChapters: { $first: "$completedChapters" },
        isAllChaptersCompleted: { $first: "$isAllChaptersCompleted" },
        groupInfo: { $first: "$groupInfo" },
        uploaderInfo: { $first: "$uploaderInfo" },
        membersInfo: { $first: "$membersInfo" },
        adviserInfo: { $first: "$adviserInfo" },
        coadviserInfo: { $first: "$coadviserInfo" },
        panelistsInfo: { $first: "$panelistsInfo" },
        referredUsersInfo: { $first: "$referredUsersInfo" },

        topicCode: { $first: "$topicCode" },
        track: { $first: "$track" },
        revisionNumber: { $first: "$revisionNumber" },
        groupStatus: { $first: "$groupStatus" },
        rubric: { $first: "$rubric" },
        noveltyScore: { $first: "$noveltyScore" },
        feasibilityScore: { $first: "$feasibilityScore" },
        scopeStatus: { $first: "$scopeStatus" },
        panelDecision: { $first: "$panelDecision" },
        panelFeedback: { $first: "$panelFeedback" },
        defenseSchedule: { $first: "$defenseSchedule" },

        comments: {
          $push: {
            _id: "$comments._id",
            text: "$comments.text",
            userId: "$comments.userId",
            createdAt: "$comments.createdAt",
            updatedAt: "$comments.updatedAt",
            author: {
              _id: "$comments.authorInfo._id",
              first_name: "$comments.authorInfo.first_name",
              last_name: "$comments.authorInfo.last_name",
              id_number: "$comments.authorInfo.id_number",
              email: "$comments.authorInfo.email",
              role: "$comments.authorInfo.role",
            },
          },
        },
      },
    },
    {
      $addFields: {
        comments: {
          $sortArray: { input: "$comments", sortBy: { createdAt: 1 } },
        },
      },
    },
    { $sort: { createdAt: -1 } },
    {
      $facet: {
        data: [
          { $skip: skip },
          { $limit: limit },
          {
            $project: {
              _id: 1, title: 1, description: 1, status: 1, isArchived: 1,
              remarks: 1, createdAt: 1, updatedAt: 1, fileName: 1,
              fileUrl: 1, fileType: 1, isPdf: 1, adviser: 1, coAdviser: 1,
              titleUrlTracking: 1,
              task: 1,
              completion: buildCompletionStage(),
              isFullyCompleted: buildIsFullyCompletedStage(),
              chapterCompletion: buildChapterCompletionStage(),

              topicCode: 1, track: 1, revisionNumber: 1, groupStatus: 1,
              rubric: buildRubricStage(),
              noveltyScore: 1, feasibilityScore: 1, scopeStatus: 1,
              panelDecision: 1, panelFeedback: 1,
              defenseSchedule: buildDefenseScheduleStage(),

              groupName: { $ifNull: ["$groupInfo.name", "N/A"] },
              referralCode: { $ifNull: ["$groupInfo.referralCode", "N/A"] },
              uploaderName: {
                $ifNull: [
                  { $concat: ["$uploaderInfo.first_name", " ", "$uploaderInfo.last_name"] },
                  "N/A",
                ],
              },
              uploaderIdNumber: { $ifNull: ["$uploaderInfo.id_number", "N/A"] },
              comments: 1,
              commentCount: { $size: "$comments" },
              members: {
                $map: {
                  input: "$membersInfo",
                  as: "m",
                  in: {
                    _id: "$$m._id",
                    first_name: "$$m.first_name",
                    last_name: "$$m.last_name",
                    full_name: {
                      $concat: [
                        { $ifNull: ["$$m.first_name", ""] },
                        " ",
                        { $ifNull: ["$$m.last_name", ""] },
                      ],
                    },
                    id_number: "$$m.id_number",
                    email: "$$m.email",
                    role: "$$m.role",
                  },
                },
              },
              adviserInfo: { $arrayElemAt: ["$adviserInfo", 0] },
              coadviserInfo: { $arrayElemAt: ["$coadviserInfo", 0] },
              panelists: {
                $map: {
                  input: "$panelistsInfo",
                  as: "p",
                  in: {
                    _id: "$$p._id",
                    first_name: "$$p.first_name",
                    last_name: "$$p.last_name",
                    full_name: {
                      $concat: [
                        { $ifNull: ["$$p.first_name", ""] },
                        " ",
                        { $ifNull: ["$$p.last_name", ""] },
                      ],
                    },
                    id_number: "$$p.id_number",
                    email: "$$p.email",
                    role: "$$p.role",
                  },
                },
              },
              referredUsers: {
                $map: {
                  input: "$referredUsersInfo",
                  as: "r",
                  in: {
                    _id: "$$r._id",
                    first_name: "$$r.first_name",
                    last_name: "$$r.last_name",
                    full_name: {
                      $concat: [
                        { $ifNull: ["$$r.first_name", ""] },
                        " ",
                        { $ifNull: ["$$r.last_name", ""] },
                      ],
                    },
                    username: "$$r.username",
                    id_number: "$$r.id_number",
                    email: "$$r.email",
                    role: "$$r.role",
                    referredBy: "$$r.referredBy",
                    status: "$$r.status",
                  },
                },
              },
              referredCount: { $size: "$referredUsersInfo" },
              groupInfo: 1,
              uploaderInfo: 1,
            },
          },
        ],
        totalCount: [{ $count: "count" }],
      },
    },
  ]);

  const proposedTitles = result[0]?.data || [];
  const totalCount = result[0]?.totalCount?.[0]?.count || 0;
  const totalPages = Math.ceil(totalCount / limit);

  // ============================================================
  // ⭐ FAST PREVIEW — cache-first, concurrency 2, timeout 8s
  // ============================================================

  //  Helper: get cached preview kung existing
  const PREVIEW_CACHE_DIR = path.join(process.cwd(), "cache", "previews");

  function readCachedPreview(cacheKey) {
    try {
      const file = path.join(PREVIEW_CACHE_DIR, `${cacheKey}.png`);
      if (fs.existsSync(file)) {
        const b64 = fs.readFileSync(file).toString("base64");
        return `data:image/png;base64,${b64}`;
      }
    } catch (_) { }
    return null;
  }

  function writeCachedPreview(cacheKey, dataUrl) {
    try {
      fs.mkdirSync(PREVIEW_CACHE_DIR, { recursive: true });
      const base64 = dataUrl.split(",")[1];
      fs.writeFileSync(
        path.join(PREVIEW_CACHE_DIR, `${cacheKey}.png`),
        Buffer.from(base64, "base64")
      );
    } catch (_) { }
  }

  //  Helper: render 1 PDF → base64 (may cache check)
  async function renderPreview(item, latest) {
    const cacheKey = `${item._id}_${latest.chapter || "ch"}_${new Date(
      latest.date || 0
    ).getTime()}`;

    // 1. Cache hit?
    const cached = readCachedPreview(cacheKey);
    if (cached) return cached;

    // 2. Render
    try {
      const pdfBuffer = await resolvePdfBuffer(latest.url);
      const doc = await pdf(pdfBuffer, { scale: 1.0 }); // ⭐ 1.0 = mas mabilis
      const firstPage = await doc.getPage(1);
      const base64 = Buffer.from(firstPage).toString("base64");
      const dataUrl = `data:image/png;base64,${base64}`;

      writeCachedPreview(cacheKey, dataUrl);
      return dataUrl;
    } catch (err) {
      console.error(`[Preview] ${item._id}:`, err.message);
      return null;
    }
  }

  //  Concurrency limiter — max 2 sabay-sabay
  async function runWithLimit(items, limitCount, workerFn) {
    const queue = [...items];
    const results = [];
    const workers = Array.from({ length: limitCount }, async () => {
      while (queue.length) {
        const item = queue.shift();
        if (!item) break;
        const res = await workerFn(item);
        results.push(res);
      }
    });
    await Promise.all(workers);
    return results;
  }

  //  Process lahat ng items
  const itemsWithLatest = proposedTitles.map((item) => {
    const tracking = item.titleUrlTracking || [];
    const latest = getLatestTracking(tracking);

    item.latestTracking = latest
      ? {
        chapter: latest.chapter || null,
        url: latest.url || null,
        date: latest.date || null,
        action: latest.action || null,
        isCompleted: latest.isCompleted || false,
        remarks: latest.remarks || "",
        preview: null,
        isPdf: isPdfUrl(latest.url),
      }
      : null;

    return item;
  });

  //  Generate previews — concurrency 2
  await runWithLimit(itemsWithLatest, 2, async (item) => {
    if (!item.latestTracking) return item;

    if (item.latestTracking.isPdf) {
      // PDF → render (with cache)
      const preview = await Promise.race([
        renderPreview(item, item.latestTracking),
        // ⭐ 8s timeout — kung stuck, null lang
        new Promise((resolve) => setTimeout(() => resolve(null), 8000)),
      ]);
      item.latestTracking.preview = preview;
    } else if (item.latestTracking.url) {
      // Image na — direct URL
      item.latestTracking.preview = item.latestTracking.url;
    }

    return item;
  });

  res.status(200).json({
    status: "success",
    currentPage: page,
    totalPages,
    totalCount,
    results: itemsWithLatest.length,
    data: itemsWithLatest,
  });
});

function buildCompletionStage() {
  return {
    total: { $size: { $ifNull: ["$titleUrlTracking", []] } },
    completed: {
      $size: {
        $filter: {
          input: { $ifNull: ["$titleUrlTracking", []] },
          as: "t",
          cond: { $eq: ["$$t.isCompleted", true] },
        },
      },
    },
    pending: {
      $size: {
        $filter: {
          input: { $ifNull: ["$titleUrlTracking", []] },
          as: "t",
          cond: { $ne: ["$$t.isCompleted", true] },
        },
      },
    },
    //  ITO ANG FIX — computed, hindi `0` exclusion
    percentage: {
      $cond: [
        { $eq: [{ $size: { $ifNull: ["$titleUrlTracking", []] } }, 0] },
        0,
        {
          $round: [
            {
              $multiply: [
                {
                  $divide: [
                    {
                      $size: {
                        $filter: {
                          input: { $ifNull: ["$titleUrlTracking", []] },
                          as: "t",
                          cond: { $eq: ["$$t.isCompleted", true] },
                        },
                      },
                    },
                    { $size: { $ifNull: ["$titleUrlTracking", []] } },
                  ],
                },
                100,
              ],
            },
            0,
          ],
        },
      ],
    },
  };
}

function buildIsFullyCompletedStage() {
  return { $eq: ["$isAllChaptersCompleted", true] };
}

function buildChapterCompletionStage() {
  return {
    completedChapters: { $ifNull: ["$completedChapters", []] },
    chapters: {
      $map: {
        input: { $ifNull: ["$titleUrlTracking", []] },
        as: "t",
        in: {
          chapter: "$$t.chapter",
          isCompleted: "$$t.isCompleted",
          latestEntry: "$$t",
        },
      },
    },
    isAllChaptersCompleted: { $ifNull: ["$isAllChaptersCompleted", false] },
    //  FIX — computed, hindi `0`
    chapterProgress: {
      $cond: [
        { $eq: [{ $size: { $ifNull: ["$completedChapters", []] } }, 0] },
        0,
        {
          $round: [
            {
              $multiply: [
                {
                  $divide: [
                    { $size: { $ifNull: ["$completedChapters", []] } },
                    { $size: { $ifNull: ["$titleUrlTracking", []] } },
                  ],
                },
                100,
              ],
            },
            0,
          ],
        },
      ],
    },
  };
}

function buildRubricStage() {
  return "$rubric";
}

function buildDefenseScheduleStage() {
  return "$defenseSchedule";
}



// ============================================================
//  PROCEED CHAPTER (Subject Instructor / Admin / Organizer only)
// PATCH /api/v1/proposed-titles/:id/chapters/:chapter/proceed
// ============================================================
exports.proceedChapter = async (req, res) => {
  try {
    const { id, chapter } = req.params;
    const decodedChapter = decodeURIComponent(chapter);
    const { feedback = '' } = req.body;

    const SEQUENTIAL_CHAPTERS = ProposedTitleModel.SEQUENTIAL_CHAPTERS || [
      'Preliminary Pages', 'Chapter 1', 'Chapter 2', 'Chapter 3',
      'Chapter 4', 'Chapter 5', 'Appendices', 'Full Manuscript',
    ];

    if (!SEQUENTIAL_CHAPTERS.includes(decodedChapter)) {
      return res.status(400).json({
        status: 'fail',
        message: `Invalid chapter: "${decodedChapter}". Must be one of: ${SEQUENTIAL_CHAPTERS.join(', ')}`,
      });
    }

    const role = (req.user?.role || '').toLowerCase().trim();
    const allowedRoles = ['subject_instructor', 'admin', 'organizer'];
    if (!allowedRoles.includes(role)) {
      return res.status(403).json({
        status: 'fail',
        message: 'Only Subject Instructors can proceed chapters',
      });
    }

    //  FIXED: ProposedTitleModel instead of Proposal
    const doc = await ProposedTitleModel.findById(id);
    if (!doc) {
      return res.status(404).json({
        status: 'fail',
        message: 'Proposed title not found',
      });
    }

    await doc.proceedChapter(decodedChapter, req.user._id, feedback);

    const idx = SEQUENTIAL_CHAPTERS.indexOf(decodedChapter);
    const nextChapter =
      idx + 1 < SEQUENTIAL_CHAPTERS.length ? SEQUENTIAL_CHAPTERS[idx + 1] : null;

    //  FIXED
    const updated = await ProposedTitleModel.findById(id);

    res.status(200).json({
      status: 'success',
      data: updated,
      nextChapter,
    });
  } catch (err) {
    console.error('proceedChapter error:', err);
    res.status(400).json({ status: 'fail', message: err.message });
  }
};

// ============================================================
//  REJECT CHAPTER (Subject Instructor / Admin / Organizer only)
// PATCH /api/v1/proposed-titles/:id/chapters/:chapter/reject
// ============================================================
exports.rejectChapter = async (req, res) => {
  try {
    const { id, chapter } = req.params;
    const decodedChapter = decodeURIComponent(chapter);
    const { feedback } = req.body;

    if (!feedback || !feedback.trim()) {
      return res.status(400).json({
        status: 'fail',
        message: 'Feedback is required to reject a chapter',
      });
    }

    //  FIXED
    const SEQUENTIAL_CHAPTERS = ProposedTitleModel.SEQUENTIAL_CHAPTERS || [
      'Preliminary Pages', 'Chapter 1', 'Chapter 2', 'Chapter 3',
      'Chapter 4', 'Chapter 5', 'Appendices', 'Full Manuscript',
    ];

    if (!SEQUENTIAL_CHAPTERS.includes(decodedChapter)) {
      return res.status(400).json({
        status: 'fail',
        message: `Invalid chapter: "${decodedChapter}"`,
      });
    }

    const role = (req.user?.role || '').toLowerCase().trim();
    const allowedRoles = ['subject_instructor', 'admin', 'organizer'];
    if (!allowedRoles.includes(role)) {
      return res.status(403).json({
        status: 'fail',
        message: 'Only Subject Instructors can reject chapters',
      });
    }

    const doc = await ProposedTitleModel.findById(id);
    if (!doc) {
      return res.status(404).json({
        status: 'fail',
        message: 'Proposed title not found',
      });
    }

    if (!(doc.chapterProgressionApprovals instanceof Map)) {
      doc.chapterProgressionApprovals = new Map(
        Object.entries(doc.chapterProgressionApprovals || {})
      );
    }
    doc.chapterProgressionApprovals.set(decodedChapter, false);

    (doc.titleUrlTracking || []).forEach((t) => {
      if (t.chapter === decodedChapter) t.isCompleted = false;
    });

    doc.completedChapters = (doc.completedChapters || []).filter(
      (c) => c !== decodedChapter
    );

    const approvalsObj = {};
    for (const [k, v] of doc.chapterProgressionApprovals.entries()) {
      approvalsObj[k] = v;
    }

    //  FIXED
    const lockResult = ProposedTitleModel.computeChapterLock(
      doc.completedChapters,
      approvalsObj
    );
    doc.nextAllowedChapter = lockResult.nextAllowedChapter;
    doc.lockedChapters = lockResult.lockedChapters;

    await doc.save();

    res.status(200).json({ status: 'success', data: doc });
  } catch (err) {
    console.error('rejectChapter error:', err);
    res.status(400).json({ status: 'fail', message: err.message });
  }
};

// ============================================================
//  GET CHAPTER PROGRESSION (any authenticated user)
// GET /api/v1/proposed-titles/:id/chapters/progression
// ============================================================
exports.getChapterProgression = async (req, res) => {
  try {
    const { id } = req.params;

    const doc = await ProposedTitleModel.findById(id);
    if (!doc) {
      return res.status(404).json({
        status: 'fail',
        message: 'Proposed title not found',
      });
    }

    const approvals =
      doc.chapterProgressionApprovals instanceof Map
        ? Object.fromEntries(doc.chapterProgressionApprovals)
        : doc.chapterProgressionApprovals || {};

    const approvedBy =
      doc.chapterProgressionApprovedBy instanceof Map
        ? Object.fromEntries(doc.chapterProgressionApprovedBy)
        : doc.chapterProgressionApprovedBy || {};

    const approvedAt =
      doc.chapterProgressionApprovedAt instanceof Map
        ? Object.fromEntries(doc.chapterProgressionApprovedAt)
        : doc.chapterProgressionApprovedAt || {};

    res.status(200).json({
      status: 'success',
      data: {
        chapterProgressionApprovals: approvals,
        chapterProgressionApprovedBy: approvedBy,
        chapterProgressionApprovedAt: approvedAt,
        completedChapters: doc.completedChapters || [],
        nextAllowedChapter: doc.nextAllowedChapter,
        lockedChapters: doc.lockedChapters || [],
        titleUrlTracking: doc.titleUrlTracking || [],
      },
    });
  } catch (err) {
    console.error('getChapterProgression error:', err);
    res.status(400).json({ status: 'fail', message: err.message });
  }
};