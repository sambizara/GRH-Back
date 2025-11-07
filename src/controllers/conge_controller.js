const Conge = require("../models/conge_model");
const SoldeConge = require("../models/soldeConge_model");
const Service = require("../models/service_model");
const { User } = require("../models/user_model");
const Contrat = require("../models/contrat_model");
const Notification = require("../models/notification_model");

// --- Créer une demande de congé ---
exports.createConge = async (req, res) => {
    try {
        console.log("📥 Données reçues:", req.body);
        console.log("👤 Utilisateur connecté:", req.user);

        const { typeConge, dateDebut, dateFin, motif = "" } = req.body;

        // Validation basique
        if (!typeConge || !dateDebut || !dateFin) {
            return res.status(400).json({ 
                message: "Type de congé, date de début et date de fin sont obligatoires" 
            });
        }

        if (new Date(dateDebut) >= new Date(dateFin)) {
            return res.status(400).json({ message: "La date de fin doit être après la date de début" });
        }

        // Vérification des conflits de dates
        try {
            const conflitExiste = await Conge.verifierConflitDates(req.user.id, dateDebut, dateFin);
            if (conflitExiste) {
                const congesExistants = await Conge.getCongesUser(req.user.id);
                return res.status(400).json({ 
                    message: "Conflit de dates : Vous avez déjà un congé sur cette période",
                    congesExistants: congesExistants.map(c => ({
                        dateDebut: c.dateDebut,
                        dateFin: c.dateFin,
                        type: c.typeConge,
                        statut: c.statut
                    }))
                });
            }
        } catch (error) {
            console.error("❌ Erreur vérification conflits:", error);
            // On continue malgré l'erreur
        }

        // Initialisation du solde
        let soldeConge = await SoldeConge.findOne({ user: req.user.id });
        if (!soldeConge) {
            console.log("📝 Initialisation du solde pour l'utilisateur:", req.user.id);
            soldeConge = await SoldeConge.initialiserSolde(req.user.id);
        }

        // Renouvellement du solde annuel
        try {
            await soldeConge.renouvelerSoldeAnnuel();
        } catch (error) {
            console.error("❌ Erreur renouvellement solde:", error);
        }

        // Vérification du solde (sauf pour Sans Solde)
        if (typeConge !== "Sans Solde") {
            try {
                const joursDemandes = Math.ceil((new Date(dateFin) - new Date(dateDebut)) / (1000*60*60*24)) + 1;
                const soldeRestant = soldeConge.getSoldeRestant(typeConge);
                
                if (joursDemandes > soldeRestant) {
                    return res.status(400).json({ 
                        message: `Solde insuffisant pour le type ${typeConge}. Restant: ${soldeRestant} jours, Demandé: ${joursDemandes} jours` 
                    });
                }
            } catch (error) {
                console.error("❌ Erreur vérification solde:", error);
                // On continue malgré l'erreur
            }
        }

        // Recherche du validateur (responsable du service)
        let validateur = null;
        try {
            const user = await User.findById(req.user.id).populate('service');
            console.log("👤 Utilisateur avec service:", user);

            if (user && user.service && user.service._id) {
                const serviceComplet = await Service.findById(user.service._id).populate('responsable');
                console.log("🏢 Service complet:", serviceComplet);
                
                if (serviceComplet && serviceComplet.responsable) {
                    validateur = serviceComplet.responsable._id;
                    console.log("👑 Validateur trouvé:", validateur);
                }
            }

            // Fallback : ADMIN_RH
            if (!validateur) {
                const adminRH = await User.findOne({ role: 'ADMIN_RH' });
                validateur = adminRH ? adminRH._id : null;
                console.log("🔄 Validateur fallback (ADMIN_RH):", validateur);
            }
        } catch (error) {
            console.error("❌ Erreur recherche validateur:", error);
            // On continue sans validateur
        }

        // Création du congé
        console.log("📝 Création du congé avec validateur:", validateur);
        
        const nouveauConge = new Conge({ 
            user: req.user.id, 
            typeConge, 
            dateDebut, 
            dateFin, 
            motif, 
            validateur 
        });
        
        const congeSauvegarde = await nouveauConge.save();
        console.log("✅ Congé créé:", congeSauvegarde._id);

        // Population pour la réponse
        const congePopule = await Conge.findById(congeSauvegarde._id)
            .populate('user', 'nom prenom email')
            .populate('validateur', 'nom prenom email role');

        res.status(201).json({ 
            success: true,
            message: "Demande de congé créée avec succès", 
            conge: congePopule 
        });

    } catch (error) {
        console.error("❌ Erreur création congé - Détails:", {
            message: error.message,
            stack: error.stack,
            name: error.name
        });
        
        res.status(500).json({ 
            success: false,
            message: "Erreur serveur lors de la création du congé",
            error: process.env.NODE_ENV === 'development' ? error.message : 'Erreur interne'
        });
    }
};

// --- Voir mes congés (SALARIE) ---
exports.getMesConges = async (req, res) => {
    try {
        let soldeConge = await SoldeConge.findOne({ user: req.user.id });
        if (!soldeConge) {
            soldeConge = await SoldeConge.initialiserSolde(req.user.id);
        }

        await soldeConge.renouvelerSoldeAnnuel();

        const conges = await Conge.find({ user: req.user.id })
            .populate('user', 'nom prenom email')
            .populate('validateur', 'nom prenom email role')
            .sort({ createdAt: -1 });

        const soldes = {
            annuel: soldeConge.getSoldeRestant('Annuel'),
            maladie: soldeConge.getSoldeRestant('Maladie'),
            maternite: soldeConge.getSoldeRestant('Maternité'),
            paternite: soldeConge.getSoldeRestant('Paternité'),
            exceptionnel: soldeConge.getSoldeRestant('Exceptionnel')
        };

        res.status(200).json({ 
            success: true, 
            conges, 
            soldes 
        });
    } catch (error) {
        console.error("❌ Erreur getMesConges:", error);
        res.status(500).json({ 
            success: false, 
            message: "Erreur lors du chargement des congés", 
            error: error.message 
        });
    }
};

// --- Voir toutes les demandes de congé (ADMIN_RH) ---
exports.getAllConges = async (req, res) => {
    try {
        const conges = await Conge.find()
            .populate({
                path: 'user',
                select: 'nom prenom email role service poste',
                populate: { 
                    path: 'service', 
                    select: 'nomService responsable',
                    populate: {
                        path: 'responsable',
                        select: 'nom prenom email role'
                    }
                }
            })
            .populate('validateur', 'nom prenom email role')
            .sort({ createdAt: -1 });

        res.status(200).json({ 
            success: true, 
            conges 
        });
    } catch (error) {
        console.error("❌ Erreur getAllConges:", error);
        res.status(500).json({ 
            success: false, 
            message: "Erreur lors du chargement de tous les congés", 
            error: error.message 
        });
    }
};

// --- Valider ou refuser une demande de congé (VERSION CORRIGÉE) ---
exports.updateCongeStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { statut } = req.body;
        const userConnecte = req.user;

        console.log(`🔄 Mise à jour statut congé ${id} -> ${statut} par ${userConnecte.id}`);

        if (!['Approuvé', 'Rejeté'].includes(statut)) {
            return res.status(400).json({ 
                success: false, 
                message: "Statut invalide. Valeurs acceptées: Approuvé, Rejeté" 
            });
        }

        // Récupérer le congé avec toutes les infos
        const congeAvant = await Conge.findById(id)
            .populate('user')
            .populate('validateur');
            
        if (!congeAvant) {
            return res.status(404).json({ 
                success: false, 
                message: "Demande de congé non trouvée" 
            });
        }

        console.log(`👤 Congé trouvé - User: ${congeAvant.user._id}`);

        // Vérification des autorisations
        const estAdminRH = userConnecte.role === 'ADMIN_RH';
        
        // ✅ CORRECTION : Vérifier si l'utilisateur est responsable du service du demandeur
        let estResponsableDuService = false;
        try {
            // Récupérer le service du demandeur de congé
            const contratDemandeur = await Contrat.findOne({
                user: congeAvant.user._id,
                statut: "Actif"
            }).populate('service');
            
            if (contratDemandeur && contratDemandeur.service) {
                const service = await Service.findById(contratDemandeur.service._id);
                if (service && service.responsable) {
                    estResponsableDuService = service.responsable.toString() === userConnecte.id;
                    console.log(`🔍 Vérification responsable - Service: ${service.nomService}, Responsable: ${service.responsable}, Match: ${estResponsableDuService}`);
                }
            }
        } catch (error) {
            console.error("❌ Erreur vérification responsable service:", error);
        }

        console.log(`🔐 Vérification permissions - Admin: ${estAdminRH}, Responsable: ${estResponsableDuService}`);

        if (!estAdminRH && !estResponsableDuService) {
            return res.status(403).json({ 
                success: false,
                message: "Vous n'êtes pas autorisé à valider ce congé. Seul le responsable du service ou l'ADMIN_RH peut valider." 
            });
        }

        // Vérifier les conflits avant approbation
        if (statut === 'Approuvé' && congeAvant.statut !== 'Approuvé') {
            const conflitExiste = await Conge.verifierConflitDates(
                congeAvant.user._id, 
                congeAvant.dateDebut, 
                congeAvant.dateFin, 
                congeAvant._id
            );
            
            if (conflitExiste) {
                return res.status(400).json({ 
                    success: false,
                    message: "Impossible d'approuver : conflit avec un autre congé approuvé" 
                });
            }
        }

        // Mise à jour du congé
        const conge = await Conge.findByIdAndUpdate(
            id, 
            { 
                statut,
                dateValidation: new Date()
            }, 
            { new: true }
        )
        .populate({ 
            path: 'user', 
            select: 'nom prenom email role'
        })
        .populate('validateur', 'nom prenom email role');

        //  NOTIFICATIONS - AJOUT
        if (statut === 'Approuvé' && congeAvant.statut !== 'Approuvé') {
        await Notification.creerNotification(
            congeAvant.user._id,
            'CONGE_APPROUVE',
            'Congé approuvé ✅',
            `Votre congé du ${new Date(congeAvant.dateDebut).toLocaleDateString('fr-FR')} au ${new Date(congeAvant.dateFin).toLocaleDateString('fr-FR')} a été approuvé`,
            '/conges/mes-conges',
            { 
            congeId: congeAvant._id,
            type: congeAvant.typeConge
            }
        );
        } else if (statut === 'Rejeté') {
        await Notification.creerNotification(
            congeAvant.user._id,
            'CONGE_REFUSE',
            'Congé refusé ❌',
            `Votre congé a été refusé. Motif: ${req.body.motif || 'Non spécifié'}`,
            '/conges/mes-conges',
            { congeId: congeAvant._id }
        );
        }

        // Gestion du solde
        let soldeConge = await SoldeConge.findOne({ user: conge.user._id });
        if (!soldeConge) {
            soldeConge = await SoldeConge.initialiserSolde(conge.user._id);
        }
        
        await soldeConge.renouvelerSoldeAnnuel();

        const joursPris = Math.ceil((new Date(conge.dateFin) - new Date(conge.dateDebut)) / (1000*60*60*24)) + 1;

        if (statut === 'Approuvé' && congeAvant.statut !== 'Approuvé') {
            // Vérification du solde avant approbation
            if (conge.typeConge !== "Sans Solde" && joursPris > soldeConge.getSoldeRestant(conge.typeConge)) {
                return res.status(400).json({ 
                    success: false,
                    message: `Solde insuffisant pour le type ${conge.typeConge}` 
                });
            }
            await soldeConge.ajouterCongePris(conge);
        } else if (statut === 'Rejeté' && congeAvant.statut === 'Approuvé') {
            await soldeConge.retirerCongePris(conge._id);
        }

        res.status(200).json({ 
            success: true,
            message: `Demande de congé ${statut.toLowerCase()}`, 
            conge,
            validePar: {
                id: userConnecte.id,
                nom: userConnecte.nom,
                prenom: userConnecte.prenom,
                role: userConnecte.role
            }
        });

    } catch (error) {
        console.error("❌ Erreur mise à jour statut congé:", error);
        res.status(500).json({ 
            success: false,
            message: "Erreur serveur", 
            error: error.message 
        });
    }
};
// --- Récupérer les soldes ---
exports.getMesSoldes = async (req, res) => {
    try {
        let soldeConge = await SoldeConge.findOne({ user: req.user.id });
        if (!soldeConge) {
            soldeConge = await SoldeConge.initialiserSolde(req.user.id);
        }

        await soldeConge.renouvelerSoldeAnnuel();

        const soldes = {
            annuel: soldeConge.getSoldeRestant('Annuel'),
            maladie: soldeConge.getSoldeRestant('Maladie'),
            maternite: soldeConge.getSoldeRestant('Maternité'),
            paternite: soldeConge.getSoldeRestant('Paternité'),
            exceptionnel: soldeConge.getSoldeRestant('Exceptionnel')
        };

        res.status(200).json(soldes);
    } catch (error) {
        console.error("❌ Erreur récupération soldes:", error);
        res.status(500).json({ 
            message: "Erreur serveur", 
            error: error.message 
        });
    }
};

// --- Supprimer une demande de congé ---
exports.deleteConge = async (req, res) => {
    try {
        const conge = await Conge.findById(req.params.id);
        if (!conge) {
            return res.status(404).json({ 
                success: false,
                message: "Demande de congé non trouvée" 
            });
        }

        if (conge.user.toString() !== req.user.id && req.user.role !== 'ADMIN_RH') {
            return res.status(403).json({ 
                success: false,
                message: "Accès refusé" 
            });
        }

        if (conge.statut === 'Approuvé') {
            const soldeConge = await SoldeConge.findOne({ user: conge.user });
            if (soldeConge) {
                await soldeConge.retirerCongePris(conge._id);
            }
        }

        await Conge.findByIdAndDelete(req.params.id);
        res.status(200).json({ 
            success: true,
            message: "Demande de congé supprimée avec succès" 
        });
    } catch (error) {
        console.error("❌ Erreur suppression congé:", error);
        res.status(500).json({ 
            success: false,
            message: "Erreur serveur", 
            error: error.message 
        });
    }
};

// --- Diagnostic solde (ADMIN_RH) ---
exports.getDiagnosticSolde = async (req, res) => {
    try {
        const soldeConge = await SoldeConge.findOne({ user: req.params.userId })
            .populate('user', 'nom prenom email');
            
        if (!soldeConge) {
            return res.status(404).json({ 
                success: false,
                message: "Aucun solde trouvé pour cet utilisateur" 
            });
        }

        const diagnostics = {
            utilisateur: { 
                nom: soldeConge.user.nom, 
                prenom: soldeConge.user.prenom, 
                email: soldeConge.user.email 
            },
            soldeInitial: {
                annuel: soldeConge.soldeAnnuel,
                maladie: soldeConge.soldeMaladie,
                maternite: soldeConge.soldeMaternite,
                paternite: soldeConge.soldePaternite
            },
            soldesRestants: {
                annuel: soldeConge.getSoldeRestant('Annuel'),
                maladie: soldeConge.getSoldeRestant('Maladie'),
                maternite: soldeConge.getSoldeRestant('Maternité'),
                paternite: soldeConge.getSoldeRestant('Paternité'),
                exceptionnel: soldeConge.getSoldeRestant('Exceptionnel')
            },
            congesPris: soldeConge.congesPris.map(c => ({
                type: c.typeConge,
                jours: c.joursPris,
                periode: `${new Date(c.dateDebut).toLocaleDateString()} à ${new Date(c.dateFin).toLocaleDateString()}`,
                congeId: c.congeId
            })),
            totalJoursPris: soldeConge.congesPris.reduce((total, c) => total + c.joursPris, 0),
            statistiques: {
                totalCongesPris: soldeConge.congesPris.length,
                parType: {
                    annuel: soldeConge.congesPris.filter(c => c.typeConge === 'Annuel').reduce((total, c) => total + c.joursPris, 0),
                    maladie: soldeConge.congesPris.filter(c => c.typeConge === 'Maladie').reduce((total, c) => total + c.joursPris, 0),
                    maternite: soldeConge.congesPris.filter(c => c.typeConge === 'Maternité').reduce((total, c) => total + c.joursPris, 0),
                    paternite: soldeConge.congesPris.filter(c => c.typeConge === 'Paternité').reduce((total, c) => total + c.joursPris, 0),
                    exceptionnel: soldeConge.congesPris.filter(c => c.typeConge === 'Exceptionnel').reduce((total, c) => total + c.joursPris, 0)
                }
            }
        };

        res.json({ 
            success: true, 
            diagnostics 
        });
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            error: error.message 
        });
    }
};

// --- Vérifier disponibilité des dates ---
exports.verifierDisponibiliteDates = async (req, res) => {
    try {
        const { dateDebut, dateFin } = req.body;

        if (!dateDebut || !dateFin) {
            return res.status(400).json({ 
                success: false,
                message: "Les dates de début et fin sont requises" 
            });
        }

        if (new Date(dateDebut) >= new Date(dateFin)) {
            return res.status(400).json({ 
                success: false,
                message: "La date de fin doit être après la date de début" 
            });
        }

        const conflitExiste = await Conge.verifierConflitDates(req.user.id, dateDebut, dateFin);
        
        if (conflitExiste) {
            const congesExistants = await Conge.getCongesUser(req.user.id);
            return res.status(200).json({
                success: true,
                disponible: false,
                message: "Conflit de dates détecté",
                congesExistants: congesExistants.map(c => ({
                    dateDebut: c.dateDebut,
                    dateFin: c.dateFin,
                    type: c.typeConge,
                    statut: c.statut
                }))
            });
        }

        res.status(200).json({
            success: true,
            disponible: true,
            message: "Période disponible pour congé"
        });

    } catch (error) {
        console.error("❌ Erreur vérification disponibilité:", error);
        res.status(500).json({ 
            success: false,
            message: "Erreur serveur", 
            error: error.message 
        });
    }
};

// --- Récupérer les congés à valider (pour les responsables) ---
// --- Récupérer les congés à valider (VERSION AVEC CONTRATS) ---
exports.getCongesAValider = async (req, res) => {
    try {
        const userConnecte = req.user;
        console.log(`🔍 Recherche congés à valider pour responsable: ${userConnecte.id}`);
        
        // 1. Récupérer les services où l'utilisateur est responsable
        const servicesResponsable = await Service.find({ 
            responsable: userConnecte.id,
            actif: true
        }).select('_id nomService');

        console.log(`🏢 Services où je suis responsable:`, servicesResponsable);

        if (servicesResponsable.length === 0) {
            return res.status(200).json({ 
                success: true, 
                conges: [],
                total: 0
            });
        }

        const servicesIds = servicesResponsable.map(service => service._id);
        console.log(`🔑 IDs des services:`, servicesIds);

        // 2. Récupérer les contrats actifs dans ces services
        const Contrat = require("../models/contrat_model"); // ← Import le modèle Contrat
        const contratsActifs = await Contrat.find({
            service: { $in: servicesIds },
            statut: "Actif"
        }).populate('user', 'nom prenom email role poste');

        console.log(`📄 Contrats actifs dans mes services:`, contratsActifs.length);

        const userIds = contratsActifs.map(contrat => contrat.user._id);
        console.log(`👤 IDs utilisateurs de mes services:`, userIds);

        // 3. Récupérer les congés en attente de ces utilisateurs
        const conges = await Conge.find({
            user: { $in: userIds },
            statut: 'En Attente'
        })
        .populate({
            path: 'user',
            select: 'nom prenom email role poste'
        })
        .populate('validateur', 'nom prenom email role')
        .sort({ createdAt: -1 });

        console.log(`📋 Congés à valider trouvés:`, conges.length);

        // Ajouter les infos service depuis les contrats
        const congesAvecService = conges.map(conge => {
            const contrat = contratsActifs.find(c => c.user._id.toString() === conge.user._id.toString());
            return {
                ...conge.toObject(),
                user: {
                    ...conge.user.toObject(),
                    service: contrat ? contrat.service : null
                }
            };
        });

        res.status(200).json({ 
            success: true, 
            conges: congesAvecService,
            total: congesAvecService.length
        });
    } catch (error) {
        console.error("❌ Erreur récupération congés à valider:", error);
        res.status(500).json({ 
            success: false, 
            message: "Erreur serveur", 
            error: error.message 
        });
    }
};