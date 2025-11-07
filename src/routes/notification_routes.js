// routes/notification_routes.js
const express = require("express");
const {
  getMesNotifications,
  marquerCommeLue,
  marquerToutesCommeLues
} = require("../controllers/notification_controller");
const auth = require("../middlewares/auth_middleware");

const router = express.Router();

router.get("/mes-notifications", auth(["ADMIN_RH", "SALARIE", "STAGIAIRE"]), getMesNotifications);
router.patch("/:id/marquer-lu", auth(["ADMIN_RH", "SALARIE", "STAGIAIRE"]), marquerCommeLue);
router.patch("/marquer-toutes-lues", auth(["ADMIN_RH", "SALARIE", "STAGIAIRE"]), marquerToutesCommeLues);

module.exports = router;