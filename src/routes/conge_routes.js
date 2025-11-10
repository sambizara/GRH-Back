const express = require('express');
const { 
    createConge, 
    getMesConges, 
    getAllConges, 
    updateCongeStatus, 
    deleteConge,
    getMesSoldes,
    getDiagnosticSolde,
    verifierDisponibiliteDates,
    getCongesAValider
} = require('../controllers/conge_controller');
const auth = require('../middlewares/auth_middleware');

const router = express.Router();

// Routes SALARIE
router.post('/', auth(['SALARIE']), createConge);
router.get('/mes-conges', auth(['SALARIE']), getMesConges);
router.get('/mes-soldes', auth(['SALARIE']), getMesSoldes);
router.post('/verifier-disponibilite', auth(['SALARIE', 'ADMIN_RH', 'RESPONSABLE']), verifierDisponibiliteDates);

// Route pour les responsables
router.get('/a-valider', auth(['SALARIE', 'ADMIN_RH', 'RESPONSABLE']), getCongesAValider);

// Routes ADMIN_RH et RESPONSABLE pour valider les congés
router.put('/:id/statut', auth(['SALARIE', 'ADMIN_RH', 'RESPONSABLE']), updateCongeStatus);

// Routes ADMIN_RH 
router.get('/admin/tous', auth(['ADMIN_RH']), getAllConges);

// Route diagnostic (ADMIN_RH seulement)
router.get('/diagnostic-solde/:userId', auth(['ADMIN_RH']), getDiagnosticSolde);

// Route mixte (SALARIE peut supprimer ses congés, ADMIN peut tous supprimer)
router.delete('/:id', auth(['SALARIE', 'ADMIN_RH']), deleteConge);

module.exports = router;