// controllers/contrat_controller.js
const Contrat = require("../models/contrat_model");
const User = require("../models/user_model");
const Service = require("../models/service_model");

// 🔹 Créer un nouveau contrat
exports.createContrat = async (req, res) => {
  try {
    const { user, typeContrat, categorie, dateDebut, dateFin, statut, service, poste } = req.body;

    if (!user || !typeContrat || !categorie || !dateDebut || !service) {
      return res.status(400).json({
        success: false,
        message: "Utilisateur, type de contrat, catégorie, date de début et service sont obligatoires"
      });
    }

    const userExist = await User.findById(user);
    if (!userExist) return res.status(404).json({ success: false, message: "Utilisateur non trouvé" });

    const serviceExist = await Service.findById(service);
    if (!serviceExist) return res.status(404).json({ success: false, message: "Service non trouvé" });

    if (typeContrat === "CDD" && !dateFin) {
      return res.status(400).json({ success: false, message: "La date de fin est obligatoire pour un CDD" });
    }

    const nouveauContrat = new Contrat({
      user,
      typeContrat,
      categorie,
      dateDebut,
      dateFin: typeContrat === "CDI" ? null : dateFin,
      statut: statut || "Actif",
      service,
      poste: typeContrat !== "Stage" ? poste : undefined
    });

    await nouveauContrat.save();

    const contratPopule = await Contrat.findById(nouveauContrat._id)
      .populate("user", "nom prenom email role matricule")
      .populate("service", "nomService");

    res.status(201).json({
      success: true,
      message: "Contrat créé avec succès",
      contrat: contratPopule
    });
  } catch (error) {
    console.error("Erreur création contrat:", error);
    res.status(500).json({ success: false, message: "Erreur serveur", error: error.message });
  }
};

// 🔹 Récupérer tous les contrats
exports.getContrats = async (req, res) => {
  try {
    const { statut, typeContrat, service } = req.query;
    const filter = {};
    if (statut) filter.statut = statut;
    if (typeContrat) filter.typeContrat = typeContrat;
    if (service) filter.service = service;

    const contrats = await Contrat.find(filter)
      .populate("user", "nom prenom email role matricule")
      .populate("service", "nomService")
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: contrats.length, contrats });
  } catch (error) {
    console.error("Erreur récupération contrats:", error);
    res.status(500).json({ success: false, message: "Erreur serveur", error: error.message });
  }
};

// 🔹 Récupérer un contrat par ID
exports.getContratById = async (req, res) => {
  try {
    const contrat = await Contrat.findById(req.params.id)
      .populate("user", "nom prenom email role matricule")
      .populate("service", "nomService description");

    if (!contrat) return res.status(404).json({ success: false, message: "Contrat introuvable" });

    res.status(200).json({ success: true, contrat });
  } catch (error) {
    console.error("Erreur récupération contrat:", error);
    res.status(500).json({ success: false, message: "Erreur serveur", error: error.message });
  }
};

// 🔹 Mettre à jour un contrat
exports.updateContrat = async (req, res) => {
  try {
    const { dateDebut, dateFin, typeContrat, categorie, statut, service, poste } = req.body;

    const contrat = await Contrat.findById(req.params.id);
    if (!contrat) return res.status(404).json({ success: false, message: "Contrat introuvable" });

    if (dateDebut) contrat.dateDebut = dateDebut;
    if (dateFin) contrat.dateFin = typeContrat === "CDI" ? null : dateFin;
    if (typeContrat) contrat.typeContrat = typeContrat;
    if (categorie) contrat.categorie = categorie;
    if (statut) contrat.statut = statut;
    if (service) contrat.service = service;
    if (poste) contrat.poste = poste;

    await contrat.save({ validateBeforeSave: false });

    const contratMisAJour = await Contrat.findById(req.params.id)
      .populate("user", "nom prenom email role matricule")
      .populate("service", "nomService");

    res.status(200).json({ success: true, message: "Contrat mis à jour avec succès", contrat: contratMisAJour });
  } catch (error) {
    console.error("Erreur mise à jour contrat:", error);
    res.status(500).json({ success: false, message: "Erreur serveur", error: error.message });
  }
};

// 🔹 Supprimer un contrat
exports.deleteContrat = async (req, res) => {
  try {
    const contrat = await Contrat.findByIdAndDelete(req.params.id);
    if (!contrat) return res.status(404).json({ success: false, message: "Contrat introuvable" });

    res.status(200).json({ success: true, message: "Contrat supprimé avec succès" });
  } catch (error) {
    console.error("Erreur suppression contrat:", error);
    res.status(500).json({ success: false, message: "Erreur serveur", error: error.message });
  }
};

// 🔹 Récupérer les contrats de l'utilisateur connecté
exports.getMesContrats = async (req, res) => {
  try {
    const userId = req.user.id;
    const contrats = await Contrat.find({ user: userId })
      .populate("user", "nom prenom email role")
      .populate("service", "nomService")
      .sort({ dateDebut: -1 });

    res.status(200).json({ success: true, count: contrats.length, contrats });
  } catch (error) {
    console.error("Erreur récupération mes contrats:", error);
    res.status(500).json({ success: false, message: "Erreur serveur", error: error.message });
  }
};

// 🔹 Récupérer les contrats actifs d'un service
exports.getContratsByService = async (req, res) => {
  try {
    const { serviceId } = req.params;
    const contrats = await Contrat.find({ service: serviceId, statut: "Actif" })
      .populate("user", "nom prenom email role poste matricule")
      .populate("service", "nomService")
      .sort({ "user.nom": 1, "user.prenom": 1 });

    res.status(200).json({ success: true, count: contrats.length, contrats });
  } catch (error) {
    console.error("Erreur récupération contrats par service:", error);
    res.status(500).json({ success: false, message: "Erreur serveur", error: error.message });
  }
};

// 🔹 Renouveler un contrat
exports.renouvelerContrat = async (req, res) => {
  try {
    const { contratId } = req.params;
    const { dateDebut, dateFin, typeContrat, categorie, poste, service, raisonRenouvellement } = req.body;

    const contratOriginal = await Contrat.findById(contratId);
    if (!contratOriginal) return res.status(404).json({ success: false, message: "Contrat original introuvable" });

    if (contratOriginal.typeContrat === "CDI") return res.status(400).json({ success: false, message: "Impossible de renouveler un CDI" });

    // Créer nouveau contrat
    const nouveauContrat = new Contrat({
      user: contratOriginal.user._id,
      typeContrat: typeContrat || contratOriginal.typeContrat,
      categorie: categorie || contratOriginal.categorie,
      dateDebut,
      dateFin: typeContrat === "CDI" ? null : dateFin,
      statut: "Actif",
      service: service || contratOriginal.service,
      poste: poste || contratOriginal.poste,
      estRenouvelement: true,
      contratOriginal: contratId,
      raisonRenouvellement: raisonRenouvellement || "Renouvellement standard"
    });

    await nouveauContrat.save();

    // Mettre à jour l'ancien contrat
    contratOriginal.statut = "Terminé";
    contratOriginal.historiqueRenouvellements.push({
      dateRenouvellement: new Date(),
      ancienContratId: contratOriginal._id,
      nouveauContratId: nouveauContrat._id,
      raison: raisonRenouvellement || "Renouvellement standard"
    });
    await contratOriginal.save();

    // 🔔 NOTIFICATION - AJOUT
    await Notification.creerNotification(
      contratOriginal.user._id,
      'CONTRAT_RENOUVELE',
      'Contrat renouvelé 📝',
      `Votre contrat a été renouvelé jusqu'au ${new Date(dateFin).toLocaleDateString('fr-FR')}`,
      '/contrats/mes/contrats',
      { 
        contratId: nouveauContrat._id,
        type: nouveauContrat.typeContrat 
      }
    );

    res.status(200).json({ success: true, message: "Contrat renouvelé avec succès", ancienContrat: contratOriginal, nouveauContrat });
  } catch (error) {
    console.error("Erreur renouvellement contrat:", error);
    res.status(500).json({ success: false, message: "Erreur serveur", error: error.message });
  }
};

// 🔹 Vérifier si un contrat peut être renouvelé
exports.verifierRenouvellement = async (req, res) => {
  try {
    const { contratId } = req.params;
    const contrat = await Contrat.findById(contratId);
    if (!contrat) return res.status(404).json({ success: false, peutRenouveler: false, raison: "Contrat non trouvé" });

    if (contrat.typeContrat === "CDI") return res.status(200).json({ success: true, peutRenouveler: false, raison: "CDI ne peut pas être renouvelé" });
    if (contrat.statut !== "Actif") return res.status(200).json({ success: true, peutRenouveler: false, raison: "Seuls les contrats actifs peuvent être renouvelés" });
    if (contrat.dateFin && new Date(contrat.dateFin) < new Date()) return res.status(200).json({ success: true, peutRenouveler: false, raison: "Le contrat est déjà expiré" });

    res.status(200).json({ success: true, peutRenouveler: true, raison: "Peut être renouvelé" });
  } catch (error) {
    console.error("Erreur vérification renouvellement:", error);
    res.status(500).json({ success: false, message: "Erreur serveur", error: error.message });
  }
};

// 🔹 Obtenir l'historique des renouvellements
exports.getHistoriqueRenouvellements = async (req, res) => {
  try {
    const { contratId } = req.params;
    const contrat = await Contrat.findById(contratId)
      .populate("historiqueRenouvellements.ancienContratId", "typeContrat dateDebut dateFin statut")
      .populate("historiqueRenouvellements.nouveauContratId", "typeContrat dateDebut dateFin statut");

    if (!contrat) return res.status(404).json({ success: false, message: "Contrat introuvable" });

    res.status(200).json({ success: true, historique: contrat.historiqueRenouvellements || [] });
  } catch (error) {
    console.error("Erreur récupération historique:", error);
    res.status(500).json({ success: false, message: "Erreur serveur", error: error.message });
  }
};

// 🔹 Obtenir les contrats éligibles au renouvellement
exports.getContratsEligiblesRenouvellement = async (req, res) => {
  try {
    const aujourdhui = new Date();
    const dans30Jours = new Date();
    dans30Jours.setDate(aujourdhui.getDate() + 30);

    const contratsEligibles = await Contrat.find({
      typeContrat: { $in: ["CDD", "Alternance"] },
      statut: "Actif",
      dateFin: { $gte: aujourdhui, $lte: dans30Jours },
      estRenouvelement: false
    })
    .populate("user", "nom prenom email matricule")
    .populate("service", "nomService")
    .sort({ dateFin: 1 });

    res.status(200).json({ success: true, contratsEligibles, count: contratsEligibles.length });
  } catch (error) {
    console.error("Erreur récupération contrats éligibles:", error);
    res.status(500).json({ success: false, message: "Erreur serveur", error: error.message });
  }
};
