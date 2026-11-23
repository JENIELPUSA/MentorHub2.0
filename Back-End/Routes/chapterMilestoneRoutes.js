const express = require("express");
const router = express.Router();
const ChapterMilestoneController = require("../Controller/ChapterMilestoneController");
const authController = require("../Controller/authController");

router.route("/")
    .get(authController.protect, ChapterMilestoneController.DisplayChapterMilestones)
    .post(authController.protect, ChapterMilestoneController.createChapterMilestone);

router.route("/publish")
    .post(authController.protect, ChapterMilestoneController.publishMilestone);


router.route("/simple")
    .get(authController.protect, ChapterMilestoneController.getAllChapterMilestonesSimple);

router.route("/title/:titleId/:chapter")
    .get(authController.protect, ChapterMilestoneController.getChapterMilestoneByTitleAndChapter);

router.route("/:id")
    .get(authController.protect, ChapterMilestoneController.getSingleChapterMilestone)
    .patch(authController.protect, ChapterMilestoneController.updateChapterMilestone)
    .delete(authController.protect, ChapterMilestoneController.deleteChapterMilestone);

router.route("/:id/reset")
    .patch(authController.protect, ChapterMilestoneController.resetMilestones);

// ==========================================
// MILESTONE ITEM ROUTES
// ==========================================
router.route("/:id/milestones")
    .post(authController.protect, ChapterMilestoneController.addMilestoneItem);

router.route("/:id/milestones/:itemId")
    .patch(authController.protect, ChapterMilestoneController.updateMilestoneItem)
    .delete(authController.protect, ChapterMilestoneController.deleteMilestoneItem);

router.route("/:id/milestones/:itemId/complete")
    .patch(authController.protect, ChapterMilestoneController.completeMilestoneItem);

router.route("/:id/milestones/:itemId/uncomplete")
    .patch(authController.protect, ChapterMilestoneController.uncompleteMilestoneItem);

// ==========================================
// CHECKLIST ITEM ROUTES
// ==========================================
router.route("/:id/milestones/:itemId/checklist")
    .post(authController.protect, ChapterMilestoneController.addChecklistItem);

router.route("/:id/milestones/:itemId/checklist/:checklistId")
    .patch(authController.protect, ChapterMilestoneController.updateChecklistItem)
    .delete(authController.protect, ChapterMilestoneController.deleteChecklistItem);

router.route("/:id/milestones/:itemId/checklist/:checklistId/complete")
    .patch(authController.protect, ChapterMilestoneController.completeChecklistItem);

router.route("/:id/milestones/:itemId/checklist/:checklistId/uncomplete")
    .patch(authController.protect, ChapterMilestoneController.uncompleteChecklistItem);

module.exports = router;