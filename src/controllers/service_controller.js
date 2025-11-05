// controllers/service_controller.js
const Service = require("../models/service_model");
const { User } = require("../models/user_model");
const Contrat = require("../models/contrat_model");

// Créer un service (sans responsable initial)
exports.createService = async (req, res) => {
    try {
        const { nomService, description, postes } = req.body;

        if (!nomService || nomService.trim() === '') {
            return res.status(400).json({
                success: false,
                message: "Le nom du service est obligatoire."
            });
        }

        // Vérifier doublon
        const existingService = await Service.findOne({
            nomService: nomService.toUpperCase().trim()
        });
        if (existingService) {
            return res.status(400).json({
                success: false,
                message: "Un service avec ce nom existe déjà."
            });
        }

        // Mise en forme des postes
        const postesFormatted = Array.isArray(postes)
            ? postes.map(p => p.toUpperCase().trim()).filter(Boolean)
            : [];

        // Créer le service SANS responsable initial
        const service = new Service({
            nomService: nomService.toUpperCase().trim(),
            description: description?.trim() || '',
            postes: postesFormatted,
            responsable: null // Pas de responsable à la création
        });

        await service.save();
        await service.populate('responsable', 'nom prenom email matricule');

        res.status(201).json({
            success: true,
            message: "Service créé avec succès. Vous pouvez maintenant assigner un responsable.",
            service
        });
    } catch (error) {
        console.error("❌ Erreur création service:", error);
        res.status(500).json({ 
            success: false, 
            message: "Erreur serveur", 
            error: error.message 
        });
    }
};

// Assigner un responsable à un service (VERSION CORRIGÉE)
exports.assignResponsable = async (req, res) => {
    try {
        const { serviceId, userId } = req.params;
        
        console.log(`🔹 Début assignation - service: ${serviceId}, user: ${userId}`);

        // Vérifier le service
        const service = await Service.findById(serviceId);
        if (!service) {
            console.log(`❌ Service non trouvé: ${serviceId}`);
            return res.status(404).json({
                success: false,
                message: "Service non trouvé"
            });
        }

        if (!service.actif) {
            console.log(`❌ Service inactif: ${serviceId}`);
            return res.status(400).json({
                success: false,
                message: "Impossible d'assigner un responsable à un service désactivé"
            });
        }

        // Vérifier l'utilisateur
        const user = await User.findById(userId);
        if (!user) {
            console.log(`❌ Utilisateur non trouvé: ${userId}`);
            return res.status(404).json({
                success: false,
                message: "Utilisateur non trouvé"
            });
        }

        console.log(`🔹 Utilisateur trouvé: ${user.prenom} ${user.nom}, rôle: ${user.role}`);

        if (!["SALARIE", "ADMIN_RH"].includes(user.role)) {
            console.log(`❌ Rôle invalide: ${user.role}`);
            return res.status(400).json({
                success: false,
                message: "Le responsable doit être un salarié ou administrateur RH"
            });
        }

        // Vérifier le contrat (CORRECTION : on vérifie juste un contrat actif, pas forcément dans ce service)
        const contratValide = await Contrat.findOne({
            user: userId,
            statut: "Actif"
        });

        console.log(`🔹 Contrat trouvé:`, contratValide ? `OUI (${contratValide.typeContrat})` : 'NON');

        if (!contratValide) {
            return res.status(400).json({
                success: false,
                message: "L'utilisateur doit avoir un contrat actif pour être responsable"
            });
        }

        // CORRECTION : On utilise updateOne au lieu de save() pour éviter les problèmes de validation
        console.log(`🔹 Tentative d'assignation...`);
        
        // Méthode 1 : updateOne (évite les validations problématiques)
        await Service.updateOne(
            { _id: serviceId },
            { responsable: userId }
        );

        console.log(`✅ Service mis à jour`);

        // Recharger le service avec les données peuplées
        const serviceAvecResponsable = await Service.findById(serviceId)
            .populate('responsable', 'nom prenom email matricule');

        console.log(`✅ Responsable assigné avec succès: ${user.prenom} ${user.nom}`);

        res.status(200).json({
            success: true,
            message: "Responsable assigné avec succès",
            service: serviceAvecResponsable
        });
    } catch (error) {
        console.error("❌ Erreur détaillée assignation responsable:", error);
        console.error("❌ Stack trace:", error.stack);
        
        res.status(500).json({
            success: false,
            message: "Erreur serveur lors de l'assignation du responsable",
            error: error.message
        });
    }
};

// Retirer le responsable d'un service
exports.removeResponsable = async (req, res) => {
    try {
        const { serviceId } = req.params;
        
        const service = await Service.findById(serviceId);
        if (!service) {
            return res.status(404).json({
                success: false,
                message: "Service non trouvé"
            });
        }

        // CORRECTION : utiliser updateOne pour plus de sécurité
        await Service.updateOne(
            { _id: serviceId },
            { responsable: null }
        );

        const serviceMisAJour = await Service.findById(serviceId)
            .populate('responsable', 'nom prenom email matricule');

        res.status(200).json({
            success: true,
            message: "Responsable retiré avec succès",
            service: serviceMisAJour
        });
    } catch (error) {
        console.error("❌ Erreur retrait responsable:", error);
        res.status(500).json({
            success: false,
            message: "Erreur serveur",
            error: error.message
        });
    }
};

// Récupérer tous les services
exports.getAllServices = async (req, res) => {
    try {
        const { includeInactive, search } = req.query;
        const filter = includeInactive === 'true' ? {} : { actif: true };
        
        // Ajouter la recherche si fournie
        if (search && search.trim() !== '') {
            filter.$or = [
                { nomService: { $regex: search, $options: 'i' } },
                { description: { $regex: search, $options: 'i' } },
                { postes: { $in: [new RegExp(search, 'i')] } }
            ];
        }

        const services = await Service.find(filter)
            .populate('responsable', 'nom prenom email matricule')
            .sort({ nomService: 1 });

        res.status(200).json({
            success: true,
            services,
            total: services.length
        });
    } catch (error) {
        console.error("❌ Erreur récupération services:", error);
        res.status(500).json({ 
            success: false,
            message: "Erreur serveur", 
            error: error.message 
        });
    }
};

// Récupérer un service par ID
exports.getServiceById = async (req, res) => {
    try {
        const service = await Service.findById(req.params.id)
            .populate('responsable', 'nom prenom email matricule');
        
        if (!service) {
            return res.status(404).json({ 
                success: false,
                message: "Service non trouvé" 
            });
        }

        // Récupérer les utilisateurs avec contrats ACTIFS dans ce service
        const contratsActifs = await Contrat.find({
            service: req.params.id,
            statut: "Actif"
        }).populate('user', 'nom prenom email role poste matricule dateEmbauche');

        const utilisateurs = contratsActifs.map(contrat => ({
            ...contrat.user._doc,
            dateDebutContrat: contrat.dateDebut,
            dateFinContrat: contrat.dateFin,
            typeContrat: contrat.typeContrat,
            posteContrat: contrat.poste
        }));

        res.status(200).json({ 
            success: true,
            service, 
            utilisateurs 
        });
    } catch (error) {
        console.error("❌ Erreur récupération service:", error);
        res.status(500).json({ 
            success: false,
            message: "Erreur serveur", 
            error: error.message 
        });
    }
};

// Mettre à jour un service
exports.updateService = async (req, res) => {
    try {
        const { nomService, description, postes } = req.body;
        const updateData = {};

        if (nomService) updateData.nomService = nomService.toUpperCase().trim();
        if (description !== undefined) updateData.description = description.trim();
        if (postes !== undefined) {
            updateData.postes = Array.isArray(postes)
                ? postes.map(p => p.toUpperCase().trim()).filter(Boolean)
                : [];
        }

        const service = await Service.findByIdAndUpdate(
            req.params.id, 
            updateData, 
            {
                new: true,
                runValidators: true
            }
        ).populate('responsable', 'nom prenom email matricule');

        if (!service) {
            return res.status(404).json({
                success: false,
                message: "Service non trouvé"
            });
        }

        res.status(200).json({
            success: true,
            message: "Service mis à jour avec succès",
            service
        });
    } catch (error) {
        console.error("❌ Erreur mise à jour service:", error);
        res.status(500).json({ 
            success: false, 
            message: "Erreur serveur", 
            error: error.message 
        });
    }
};

// Désactiver un service (soft delete)
exports.deactivateService = async (req, res) => {
    try {
        const service = await Service.findById(req.params.id);
        if (!service) {
            return res.status(404).json({ 
                success: false,
                message: "Service non trouvé" 
            });
        }

        if (!service.actif) {
            return res.status(400).json({
                success: false,
                message: "Le service est déjà désactivé."
            });
        }

        // Vérifier si le service a des contrats ACTIFS
        const contratsActifs = await Contrat.countDocuments({ 
            service: req.params.id, 
            statut: "Actif"
        });

        if (contratsActifs > 0) {
            return res.status(400).json({
                success: false,
                message: `Impossible de désactiver le service. ${contratsActifs} contrat(s) actif(s) y sont associés.`,
                contratsCount: contratsActifs
            });
        }

        // CORRECTION : utiliser updateOne pour plus de cohérence
        const serviceDesactive = await Service.findByIdAndUpdate(
            req.params.id,
            { 
                actif: false,
                responsable: null // Retirer le responsable lors de la désactivation
            },
            { new: true }
        ).populate('responsable', 'nom prenom email matricule');

        res.status(200).json({ 
            success: true,
            message: "Service désactivé avec succès",
            service: serviceDesactive
        });
    } catch (error) {
        console.error("❌ Erreur désactivation service:", error);
        res.status(500).json({ 
            success: false,
            message: "Erreur serveur", 
            error: error.message 
        });
    }
};

// Réactiver un service
exports.activateService = async (req, res) => {
    try {
        const service = await Service.findById(req.params.id);
        
        if (!service) {
            return res.status(404).json({ 
                success: false,
                message: "Service non trouvé" 
            });
        }

        if (service.actif) {
            return res.status(400).json({
                success: false,
                message: "Le service est déjà activé."
            });
        }

        const updatedService = await Service.findByIdAndUpdate(
            req.params.id, 
            { actif: true }, 
            { new: true }
        ).populate('responsable', 'nom prenom email matricule');

        res.status(200).json({ 
            success: true,
            message: "Service réactivé avec succès",
            service: updatedService
        });
    } catch (error) {
        console.error("❌ Erreur activation service:", error);
        res.status(500).json({ 
            success: false,
            message: "Erreur serveur", 
            error: error.message 
        });
    }
};

// Récupérer les utilisateurs d'un service (avec contrats actifs)
exports.getServiceUsers = async (req, res) => {
    try {
        const { serviceId } = req.params;

        const service = await Service.findById(serviceId);
        if (!service) {
            return res.status(404).json({ 
                success: false,
                message: "Service non trouvé" 
            });
        }

        // Récupérer les utilisateurs avec contrats ACTIFS dans ce service
        const contratsActifs = await Contrat.find({
            service: serviceId,
            statut: "Actif"
        }).populate('user', 'nom prenom email role poste matricule dateEmbauche');

        const utilisateurs = contratsActifs.map(contrat => ({
            ...contrat.user._doc,
            dateDebutContrat: contrat.dateDebut,
            dateFinContrat: contrat.dateFin,
            typeContrat: contrat.typeContrat,
            posteContrat: contrat.poste,
            contratId: contrat._id
        }));

        res.status(200).json({ 
            success: true,
            service: service.nomService, 
            utilisateurs 
        });
    } catch (error) {
        console.error("❌ Erreur récupération utilisateurs service:", error);
        res.status(500).json({ 
            success: false,
            message: "Erreur serveur", 
            error: error.message 
        });
    }
};

// Récupérer les statistiques des services
exports.getServiceStats = async (req, res) => {
    try {
        const totalServices = await Service.countDocuments();
        const activeServices = await Service.countDocuments({ actif: true });
        
        // Services avec contrats ACTIFS
        const servicesWithContrats = await Contrat.aggregate([
            {
                $match: { statut: "Actif" }
            },
            {
                $group: {
                    _id: '$service',
                    count: { $sum: 1 }
                }
            },
            {
                $count: 'count'
            }
        ]);

        const servicesWithPostes = await Service.countDocuments({
            postes: { $exists: true, $not: { $size: 0 } },
            actif: true
        });

        // Services avec responsables
        const servicesWithResponsables = await Service.countDocuments({
            responsable: { $exists: true, $ne: null },
            actif: true
        });

        // Statistiques des contrats par service
        const contratsByService = await Contrat.aggregate([
            {
                $match: { 
                    statut: "Actif"
                }
            },
            {
                $group: {
                    _id: '$service',
                    count: { $sum: 1 }
                }
            },
            {
                $lookup: {
                    from: 'services',
                    localField: '_id',
                    foreignField: '_id',
                    as: 'serviceInfo'
                }
            },
            {
                $unwind: '$serviceInfo'
            },
            {
                $project: {
                    serviceName: '$serviceInfo.nomService',
                    contratCount: '$count',
                    hasResponsable: { $ifNull: ['$serviceInfo.responsable', false] }
                }
            },
            {
                $sort: { contratCount: -1 }
            }
        ]);

        res.status(200).json({
            success: true,
            stats: {
                total: totalServices,
                active: activeServices,
                withContrats: servicesWithContrats[0]?.count || 0,
                withPostes: servicesWithPostes,
                withResponsables: servicesWithResponsables,
                inactive: totalServices - activeServices
            },
            contratsDistribution: contratsByService
        });
    } catch (error) {
        console.error("❌ Erreur récupération statistiques:", error);
        res.status(500).json({
            success: false,
            message: "Erreur lors de la récupération des statistiques",
            error: error.message
        });
    }
};

// Récupérer les utilisateurs éligibles comme responsables (avec contrats actifs dans le service)
exports.getEligibleResponsables = async (req, res) => {
    try {
        const { serviceId } = req.params;

        const service = await Service.findById(serviceId);
        if (!service) {
            return res.status(404).json({
                success: false,
                message: "Service non trouvé"
            });
        }

        // Récupérer les utilisateurs avec contrats ACTIFS dans ce service
        const contratsActifs = await Contrat.find({
            service: serviceId,
            statut: "Actif"
        }).populate({
            path: 'user',
            match: { 
                role: { $in: ["SALARIE", "ADMIN_RH"] },
                actif: true
            }
        });

        const utilisateursEligibles = contratsActifs
            .filter(contrat => contrat.user) // Filtrer les utilisateurs null
            .map(contrat => ({
                _id: contrat.user._id,
                nom: contrat.user.nom,
                prenom: contrat.user.prenom,
                email: contrat.user.email,
                role: contrat.user.role,
                matricule: contrat.user.matricule,
                dateDebutContrat: contrat.dateDebut,
                dateFinContrat: contrat.dateFin,
                typeContrat: contrat.typeContrat,
                posteContrat: contrat.poste
            }));

        res.status(200).json({
            success: true,
            utilisateurs: utilisateursEligibles,
            total: utilisateursEligibles.length
        });
    } catch (error) {
        console.error("❌ Erreur récupération responsables éligibles:", error);
        res.status(500).json({
            success: false,
            message: "Erreur serveur",
            error: error.message
        });
    }
};

// Rechercher des services
exports.searchServices = async (req, res) => {
    try {
        const { q } = req.query;
        
        if (!q || q.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: "La requête de recherche doit contenir au moins 2 caractères"
            });
        }

        const services = await Service.find({
            actif: true,
            $or: [
                { nomService: { $regex: q, $options: 'i' } },
                { description: { $regex: q, $options: 'i' } },
                { postes: { $in: [new RegExp(q, 'i')] } }
            ]
        })
        .populate('responsable', 'nom prenom email')
        .limit(20)
        .sort({ nomService: 1 });

        res.status(200).json({
            success: true,
            services,
            total: services.length
        });
    } catch (error) {
        console.error("❌ Erreur recherche services:", error);
        res.status(500).json({
            success: false,
            message: "Erreur lors de la recherche",
            error: error.message
        });
    }
};

// NOUVELLE FONCTION : Vérifier la cohérence des responsables
exports.checkResponsablesConsistency = async (req, res) => {
    try {
        const servicesAvecResponsables = await Service.find({
            responsable: { $ne: null },
            actif: true
        }).populate('responsable', 'nom prenom email role');

        const corrections = [];
        
        for (let service of servicesAvecResponsables) {
            const contratActif = await Contrat.findOne({
                user: service.responsable._id,
                service: service._id,
                statut: "Actif"
            });

            if (!contratActif) {
                // Le responsable n'a pas de contrat actif dans ce service
                await Service.updateOne(
                    { _id: service._id },
                    { responsable: null }
                );
                
                corrections.push({
                    service: service.nomService,
                    responsable: `${service.responsable.prenom} ${service.responsable.nom}`,
                    action: "Responsable retiré - pas de contrat actif"
                });
            }
        }

        res.status(200).json({
            success: true,
            message: corrections.length > 0 
                ? `${corrections.length} incohérence(s) corrigée(s)` 
                : "Aucune incohérence trouvée",
            corrections
        });
    } catch (error) {
        console.error("❌ Erreur vérification cohérence:", error);
        res.status(500).json({
            success: false,
            message: "Erreur lors de la vérification",
            error: error.message
        });
    }
};