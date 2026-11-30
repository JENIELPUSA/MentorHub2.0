
const mongoose = require("mongoose");

// =========================================================
// STUDENT SCHEMA
// Fields: No, Code, Name, Sex, Course, Year, CP Nos, Email
// =========================================================

const StudentSchema = new mongoose.Schema(
    {
        no: {
            type: Number,
            default: null,
        },

        code: {
            type: String,
            required: [true, "Code is required"],
            unique: true,
            trim: true,
            uppercase: true,
        },

        name: {
            type: String,
            required: [true, "Name is required"],
            trim: true,
        },

        sex: {
            type: String,
            trim: true,
            default: null,
        },

        course: {
            type: String,
            trim: true,
            default: null,
        },

        year: {
            type: String,
            trim: true,
            default: null,
        },

        cpNos: {
            type: String,
            trim: true,
            default: null,
        },

        email: {
            type: String,
            trim: true,
            lowercase: true,
            default: null,
            validate: {
                validator: (v) =>
                    !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
                message: "Please provide a valid email address",
            },
        },
    },
    {
        timestamps: true,
        toJSON: { virtuals: true },
        toObject: { virtuals: true },
    }
);

// =========================================================
// AUTO-GENERATE NO FIELD - PRE SAVE
// =========================================================

StudentSchema.pre("save", async function () {
    if (this.no !== null && this.no !== undefined) {
        return;
    }

    const lastDoc = await this.constructor
        .findOne({ no: { $ne: null } })
        .sort({ no: -1 })
        .select("no");

    this.no = lastDoc?.no ? lastDoc.no + 1 : 1;
});

// =========================================================
// VIRTUAL POPULATE FIELDS
// =========================================================

StudentSchema.virtual("userDetails", {
    ref: "User",
    localField: "userId",
    foreignField: "_id",
    justOne: true,
});

// =========================================================
// STATIC METHODS
// =========================================================

// Find student by Code
StudentSchema.statics.findByCode = function (code) {
    return this.findOne({
        code: String(code).trim().toUpperCase(),
    });
};

// Find students by Year
StudentSchema.statics.findByYear = function (year) {
    return this.find({ year });
};

// Search students
StudentSchema.statics.search = function (query) {
    const escaped = String(query || "")
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    if (!escaped) {
        return this.find({});
    }

    return this.find({
        $or: [
            { code: { $regex: escaped, $options: "i" } },
            { name: { $regex: escaped, $options: "i" } },
            { course: { $regex: escaped, $options: "i" } },
            { email: { $regex: escaped, $options: "i" } },
            { cpNos: { $regex: escaped, $options: "i" } },
        ],
    });
};

// =========================================================
// INDEXES
// =========================================================

StudentSchema.index({ year: 1 });
StudentSchema.index({ name: 1 });
StudentSchema.index({ createdAt: -1 });
StudentSchema.index({ no: 1 });

// =========================================================
// MODEL EXPORT
// =========================================================

const StudentModel = mongoose.model("Student", StudentSchema);

module.exports = StudentModel;
