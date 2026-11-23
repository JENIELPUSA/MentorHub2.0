
const mongoose = require("mongoose");
const { Schema } = mongoose;

const CHAPTERS = [
    "Chapter 1",
    "Chapter 2",
    "Chapter 3",
    "Chapter 4",
    "Chapter 5",
    "Full Manuscript"
];

// ============================================================
// MILESTONE ITEM
// ============================================================
const MilestoneItemSchema = new Schema(
    {
        label: {
            type: String,
            required: true,
            trim: true,
        },
        description: {
            type: String,
            default: "",
        },
        isRequired: {
            type: Boolean,
            default: true,
        },
        status: {
            type: String,
            trim: true,
            default: "Pending",
        },

        // Individual publish status
        isPublished: {
            type: Boolean,
            default: false,
        },

        completedAt: {
            type: Date,
            default: null,
        },
        completedBy: {
            type: Schema.Types.ObjectId,
            ref: "UserLogin",
            default: null,
        },
        notes: {
            type: String,
            default: "",
        },
        order: {
            type: Number,
            default: 0,
        },
    },
    { _id: true }
);

// ============================================================
// MAIN SCHEMA
// ============================================================
const ChapterMilestoneSchema = new Schema(
    {
        proposedTitleId: {
            type: Schema.Types.ObjectId,
            ref: "ProposedTitle",
            default: null,
        },

        groupId: {
            type: Schema.Types.ObjectId,
            ref: "Group",
            default: null,
        },

        createdBy: {
            type: Schema.Types.ObjectId,
            ref: "UserLogin",
            required: true,
            index: true,
        },

        chapter: {
            type: String,
            enum: CHAPTERS,
            required: true,
            index: true,
        },

        milestones: {
            type: [MilestoneItemSchema],
            default: [],
        },

        // Aggregate flags
        isAllRequiredCompleted: {
            type: Boolean,
            default: false,
        },

        completedCount: {
            type: Number,
            default: 0,
            min: 0,
        },

        totalCount: {
            type: Number,
            default: 0,
            min: 0,
        },

        progressPercentage: {
            type: Number,
            default: 0,
            min: 0,
            max: 100,
        },
    },
    {
        timestamps: true,
        toJSON: { virtuals: true },
        toObject: { virtuals: true },
    }
);

// ============================================================
// INDEXES
// ============================================================

ChapterMilestoneSchema.index({
    groupId: 1,
    chapter: 1,
});

ChapterMilestoneSchema.index({
    createdBy: 1,
});

// ============================================================
// PRE-SAVE: RECOMPUTE AGGREGATE COUNTERS
// ============================================================
ChapterMilestoneSchema.pre("save", function (next) {
    const list = this.milestones || [];

    const required = list.filter((m) => m.isRequired);

    const completed = list.filter(
        (m) => m.status === "Completed"
    );

    const completedRequired = required.filter(
        (m) => m.status === "Completed"
    );

    this.totalCount = list.length;
    this.completedCount = completed.length;

    this.progressPercentage = list.length
        ? Math.round((completed.length / list.length) * 100)
        : 0;

    this.isAllRequiredCompleted =
        required.length > 0 &&
        completedRequired.length === required.length;

    next();
});

// ============================================================
// INSTANCE METHODS
// ============================================================

// Add a new milestone
ChapterMilestoneSchema.methods.addMilestone = function ({
    label,
    description = "",
    isRequired = true,
    notes = "",
    order = null,
}) {
    const nextOrder =
        order !== null
            ? order
            : this.milestones.length + 1;

    this.milestones.push({
        label,
        description,
        isRequired,
        status: "Pending",
        isPublished: false,
        notes,
        order: nextOrder,
    });

    return this.save();
};

// Remove milestone
ChapterMilestoneSchema.methods.removeMilestone = function (
    milestoneId
) {
    const item = this.milestones.id(milestoneId);

    if (!item) {
        throw new Error("Milestone not found");
    }

    item.deleteOne();

    return this.save();
};

// Complete milestone
ChapterMilestoneSchema.methods.completeMilestone = function (
    milestoneId,
    userId,
    notes = ""
) {
    const item = this.milestones.id(milestoneId);

    if (!item) {
        throw new Error("Milestone not found");
    }

    item.status = "Completed";
    item.completedAt = new Date();
    item.completedBy = userId;

    if (notes) {
        item.notes = notes;
    }

    return this.save();
};

// Uncomplete milestone
ChapterMilestoneSchema.methods.uncompleteMilestone = function (
    milestoneId
) {
    const item = this.milestones.id(milestoneId);

    if (!item) {
        throw new Error("Milestone not found");
    }

    item.status = "Pending";
    item.completedAt = null;
    item.completedBy = null;

    return this.save();
};

// ============================================================
// PUBLISH MILESTONE
// ============================================================
ChapterMilestoneSchema.methods.publishMilestone = function (
    milestoneId
) {
    const item = this.milestones.id(milestoneId);

    if (!item) {
        throw new Error("Milestone not found");
    }

    item.isPublished = true;

    return this.save();
};

// ============================================================
// UNPUBLISH MILESTONE
// ============================================================
ChapterMilestoneSchema.methods.unpublishMilestone = function (
    milestoneId
) {
    const item = this.milestones.id(milestoneId);

    if (!item) {
        throw new Error("Milestone not found");
    }

    item.isPublished = false;

    return this.save();
};

// Reset all milestones
ChapterMilestoneSchema.methods.resetMilestones = function () {
    this.milestones.forEach((m) => {
        m.status = "Pending";
        m.completedAt = null;
        m.completedBy = null;
    });

    return this.save();
};

// ============================================================
// STATICS
// ============================================================
ChapterMilestoneSchema.statics.CHAPTERS = CHAPTERS;

// Get milestone summary per chapter
ChapterMilestoneSchema.statics.getTitleMilestoneSummary =
    async function (proposedTitleId) {
        const docs = await this.find({
            proposedTitleId,
        }).lean();

        const summary = {};

        docs.forEach((d) => {
            summary[d.chapter] = {
                _id: d._id,
                milestones: d.milestones,
                completedCount: d.completedCount,
                totalCount: d.totalCount,
                progressPercentage: d.progressPercentage,
                isAllRequiredCompleted:
                    d.isAllRequiredCompleted,
                createdBy: d.createdBy,
            };
        });

        return summary;
    };

module.exports =
    mongoose.models.ChapterMilestone ||
    mongoose.model("ChapterMilestone", ChapterMilestoneSchema);
