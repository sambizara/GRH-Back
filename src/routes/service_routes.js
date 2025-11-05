// routes/service_routes.js
const express = require("express");
const {
    createService,
    getAllServices,
    getServiceById,
    updateService,
    deactivateService,
    activateService,
    getServiceUsers,
    getServiceStats,
    searchServices,
    assignResponsable,
    removeResponsable,
    getEligibleResponsables,
    checkResponsablesConsistency
} = require("../controllers/service_controller");

const auth = require("../middlewares/auth_middleware");

const router = express.Router();

// Routes pour ADMIN_RH
router.post("/", auth(["ADMIN_RH"]), createService);
router.get("/", auth(["ADMIN_RH", "SALARIE", "STAGIAIRE"]), getAllServices);
router.get("/stats", auth(["ADMIN_RH"]), getServiceStats);
router.get("/search", auth(["ADMIN_RH", "SALARIE"]), searchServices);
router.get("/:id", auth(["ADMIN_RH", "SALARIE"]), getServiceById);
router.put("/:id", auth(["ADMIN_RH"]), updateService);
router.patch("/:id/deactivate", auth(["ADMIN_RH"]), deactivateService);
router.patch("/:id/activate", auth(["ADMIN_RH"]), activateService);

// Gestion des responsables
router.patch("/:serviceId/responsable/:userId", auth(["ADMIN_RH"]), assignResponsable);
router.delete("/:serviceId/responsable", auth(["ADMIN_RH"]), removeResponsable);
router.get("/:serviceId/eligible-responsables", auth(["ADMIN_RH"]), getEligibleResponsables);

// Gestion des utilisateurs dans les services
router.get("/:serviceId/users", auth(["ADMIN_RH", "SALARIE"]), getServiceUsers);
router.get("/:serviceId/check-consistency", auth(["ADMIN_RH"]), checkResponsablesConsistency);

module.exports = router;