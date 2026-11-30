const express = require("express");
const router = express.Router();
const studentUserController = require("../Controller/UserStudent");
const authController = require("../Controller/authController");

router.route("/")
    .get(authController.protect, studentUserController.DisplayAllData);

router.route("/userdropdown")
    .get(authController.protect, studentUserController.GetAdviserDropdownOptions);

router.route("/user")
    .get(authController.protect, studentUserController.DisplayUsersWithLogin);

// Display Students
router.route("/students")
    .get(authController.protect, studentUserController.DisplayAllStudent);

// Bulk Upload Students
router.route("/students")
    .post(authController.protect, studentUserController.CreateStudent);

// Bulk Upload Students
router.route("/students/:id")
    .patch(authController.protect, studentUserController.UpdateStudent);

// Bulk Upload Students
router.route("/students/bulk-upload")
    .post(authController.protect, studentUserController.Uploadbulk);

module.exports = router;