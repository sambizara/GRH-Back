// controllers/user_controller.js
const { User, Salarie, Stagiaire } = require("../models/user_model");
const Contrat = require("../models/contrat_model");
const Stage = require("../models/stage_model");
const bcrypt = require("bcryptjs");

// 🔹 Vérifier si un salarié peut être encadreur (a un contrat actif)
const verifierEncadreur = async (encadreurId) => {
  if (!encadreurId) return true; // Encadreur optionnel

  const encadreur = await User.findById(encadreurId);
  if (!encadreur || encadreur.role !== "SALARIE") {
    throw new Error("L'encadreur doit être un salarié existant");
  }

  // Vérifier si le salarié a un contrat actif
  const contratActif = await Contrat.findOne({ 
    user: encadreurId, 
    statut: 'Actif'
  });

  if (!contratActif) {
    throw new Error("Le salarié sélectionné n'a pas de contrat actif");
  }

  return true;
};

// 🔹 Ajouter un nouvel utilisateur
exports.createUser = async (req, res) => {
  try {
    const { nom, prenom, email, password, sexe, dateNaissance, telephone, adresse, role } = req.body;

    // Vérifier si email existe déjà
    const existingUser = await User.findOne({ email });
    if (existingUser) return res.status(400).json({ message: "Email déjà utilisé" });

    // Validation du rôle
    if (!["ADMIN_RH", "SALARIE", "STAGIAIRE"].includes(role)) {
      return res.status(400).json({ message: "Rôle invalide." });
    }

    let newUser;

    if (role === "SALARIE") {
      const { dateEmbauche, situationFamiliale, nombreEnfants } = req.body;
      if (!dateEmbauche) return res.status(400).json({ message: "dateEmbauche est obligatoire." });

      newUser = new Salarie({
        nom, prenom, email, password, sexe, dateNaissance, telephone, adresse,
        dateEmbauche, situationFamiliale, nombreEnfants
        // matricule sera généré automatiquement par le middleware
      });
    } else if (role === "STAGIAIRE") {
      const { ecole, filiere, niveau, dureeStage, encadreur, poste } = req.body;
      if (!ecole || !filiere || !niveau || !dureeStage || !encadreur) {
        return res.status(400).json({ 
          message: "ecole, filiere, niveau, dureeStage et encadreur sont obligatoires." 
        });
      }

      await verifierEncadreur(encadreur);

      newUser = new Stagiaire({
        nom, prenom, email, password, sexe, dateNaissance, telephone, adresse,
        ecole, filiere, niveau, dureeStage, encadreur,
        statutConfirmation: 'en_attente'
        // matricule sera généré automatiquement par le middleware
      });

      await newUser.save();

      // Création automatique du stage
      const stage = new Stage({
        stagiaire: newUser._id,
        encadreur: encadreur,
        sujet: `Stage en ${poste || 'développement'} - ${filiere}`,
        dateDebut: new Date(),
        dateFin: new Date(new Date().setMonth(new Date().getMonth() + parseInt(dureeStage))),
        statut: 'En attente',
        confirmationEncadreur: { statut: 'en_attente' },
        objectifs: [
          `Acquérir des compétences en ${poste || 'développement'}`,
          `Mettre en pratique les connaissances acquises en ${filiere}`,
          `Contribuer aux projets de l'entreprise`
        ],
        descriptifs: [
          `Stage de ${dureeStage} mois en ${poste || 'développement'}`,
          `Étudiant en ${niveau} - ${filiere}`
        ]
      });

      await stage.save();

      return res.status(201).json({ 
        message: "Stagiaire créé avec succès", 
        user: newUser,
        stage: stage 
      });
    } else {
      // ADMIN_RH
      newUser = new User({ 
        nom, prenom, email, password, sexe, dateNaissance, telephone, adresse, role 
        // matricule sera généré automatiquement par le middleware
      });
    }

    await newUser.save();

    res.status(201).json({ message: "Utilisateur créé avec succès", user: newUser });
  } catch (error) {
    console.error("❌ Erreur création utilisateur:", error);
    if (error.code === 11000) {
      if (error.keyPattern?.matricule) {
        // Si erreur de matricule dupliqué, régénérer et réessayer
        try {
          // Supprimer le matricule pour que le middleware en génère un nouveau
          delete req.body.matricule;
          // Rappeler la fonction createUser
          return exports.createUser(req, res);
        } catch (retryError) {
          return res.status(400).json({ message: "Erreur lors de la génération du matricule" });
        }
      }
      if (error.keyPattern?.email) return res.status(400).json({ message: "Cet email est déjà utilisé" });
    }
    res.status(500).json({ message: "Erreur serveur", error: error.message });
  }
};

// 🔹 Récupérer tous les utilisateurs actifs
exports.getUsers = async (req, res) => {
  try {
    const users = await User.find({ actif: true })
      .select("-password")
      .sort({ createdAt: -1 });
    res.status(200).json(users);
  } catch (error) {
    res.status(500).json({ message: "Erreur serveur", error: error.message });
  }
};

// 🔹 Récupérer un utilisateur par ID
exports.getUserById = async (req, res) => {
  try {
    const user = await User.findOne({ _id: req.params.id, actif: true }).select("-password");
    if (!user) return res.status(404).json({ message: "Utilisateur non trouvé" });
    res.status(200).json(user);
  } catch (error) {
    res.status(500).json({ message: "Erreur serveur", error: error.message });
  }
};

// 🔹 Mettre à jour un utilisateur
exports.updateUser = async (req, res) => {
  try {
    const { password, ...updateData } = req.body;
    const userId = req.params.id;
    
    // Empêcher la modification du rôle et de l'email
    delete updateData.role;
    delete updateData.email;
    delete updateData.matricule; // Empêcher la modification manuelle du matricule

    const existingUser = await User.findById(userId);
    if (!existingUser) return res.status(404).json({ message: "Utilisateur non trouvé" });

    if (password) {
      updateData.password = await bcrypt.hash(password, 10);
    }

    let updatedUser;
    if (existingUser.role === "SALARIE") {
      updatedUser = await Salarie.findByIdAndUpdate(
        userId, 
        updateData, 
        { new: true, runValidators: true }
      ).select("-password");
    } else if (existingUser.role === "STAGIAIRE") {
      // Vérifier l'encadreur si fourni
      if (updateData.encadreur) {
        await verifierEncadreur(updateData.encadreur);
      }
      updatedUser = await Stagiaire.findByIdAndUpdate(
        userId, 
        updateData, 
        { new: true, runValidators: true }
      ).select("-password");
    } else {
      updatedUser = await User.findByIdAndUpdate(
        userId, 
        updateData, 
        { new: true, runValidators: true }
      ).select("-password");
    }

    if (!updatedUser) return res.status(404).json({ message: "Utilisateur non trouvé" });

    res.status(200).json({ message: "Utilisateur mis à jour avec succès", user: updatedUser });
  } catch (error) {
    if (error.code === 11000) {
      if (error.keyPattern?.matricule) return res.status(400).json({ message: "Ce matricule est déjà utilisé" });
      if (error.keyPattern?.email) return res.status(400).json({ message: "Cet email est déjà utilisé" });
    }
    res.status(500).json({ message: "Erreur serveur", error: error.message });
  }
};

// 🔹 Supprimer un utilisateur (soft delete)
exports.deleteUser = async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.params.id, 
      { actif: false }, 
      { new: true }
    ).select("-password");
    
    if (!user) return res.status(404).json({ message: "Utilisateur non trouvé" });
    
    res.status(200).json({ 
      success: true, 
      message: "Utilisateur désactivé avec succès", 
      user 
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      message: "Erreur serveur", 
      error: error.message 
    });
  }
};

// 🔹 Réactiver un utilisateur
exports.activateUser = async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.params.id, 
      { actif: true }, 
      { new: true }
    ).select("-password");
    
    if (!user) return res.status(404).json({ message: "Utilisateur non trouvé" });
    
    res.status(200).json({ 
      message: "Utilisateur réactivé avec succès", 
      user 
    });
  } catch (error) {
    res.status(500).json({ 
      message: "Erreur serveur", 
      error: error.message 
    });
  }
};

// 🔹 Profil connecté
exports.getCurrentUser = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("-password");
    if (!user) return res.status(404).json({ message: "Utilisateur non trouvé" });
    res.status(200).json(user);
  } catch (error) {
    res.status(500).json({ message: "Erreur serveur", error: error.message });
  }
};

// 🔹 Mettre à jour le profil connecté
exports.updateCurrentUser = async (req, res) => {
  try {
    const { password, ...updateData } = req.body;
    
    // Empêcher la modification des champs sensibles
    const forbiddenFields = [
      "role", 
      "dateEmbauche", 
      "dateNaissance", 
      "sexe", 
      "email", 
      "matricule",
      "ecole",
      "filiere",
      "niveau",
      "dureeStage",
      "encadreur"
    ];
    
    forbiddenFields.forEach(f => delete updateData[f]);
    
    if (password) {
      updateData.password = await bcrypt.hash(password, 10);
    }
    
    const user = await User.findByIdAndUpdate(
      req.user.id, 
      updateData, 
      { new: true, runValidators: true }
    ).select("-password");
    
    if (!user) return res.status(404).json({ message: "Utilisateur non trouvé" });
    
    res.status(200).json({ 
      message: "Profil mis à jour avec succès", 
      user 
    });
  } catch (error) {
    res.status(500).json({ 
      message: "Erreur serveur", 
      error: error.message 
    });
  }
};

// 🔹 Récupérer les salariés disponibles (avec contrats actifs)
exports.getSalariesDisponibles = async (req, res) => {
  try {
    const tousLesSalaries = await Salarie.find({ actif: true })
      .select('nom prenom matricule email telephone dateEmbauche')
      .sort({ nom: 1 });

    const contratsActifs = await Contrat.find({ 
      statut: 'Actif', 
      user: { $in: tousLesSalaries.map(s => s._id) } 
    })
    .populate('user', 'nom prenom')
    .populate('service', 'nomService');

    const salarieAvecContrat = new Map();
    contratsActifs.forEach(c => { 
      if (c.user) salarieAvecContrat.set(c.user._id.toString(), c); 
    });

    const salariesDisponibles = tousLesSalaries
      .filter(s => salarieAvecContrat.has(s._id.toString()))
      .map(s => {
        const infoContrat = salarieAvecContrat.get(s._id.toString());
        return {
          ...s._doc,
          contrat: infoContrat,
          posteActuel: infoContrat.poste || 'Non défini',
          service: infoContrat.service || null
        };
      });

    res.status(200).json({ 
      success: true, 
      salaries: salariesDisponibles, 
      total: salariesDisponibles.length 
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      message: "Erreur serveur", 
      error: error.message 
    });
  }
};

// 🔹 Récupérer les utilisateurs désactivés
exports.getUsersDesactives = async (req, res) => {
  try {
    const users = await User.find({ actif: false })
      .select("-password")
      .sort({ updatedAt: -1 });
    res.status(200).json(users);
  } catch (error) {
    res.status(500).json({ 
      message: "Erreur serveur", 
      error: error.message 
    });
  }
};

// 🔹 Récupérer les statistiques des utilisateurs
exports.getUserStats = async (req, res) => {
  try {
    const totalUsers = await User.countDocuments({ actif: true });
    const adminCount = await User.countDocuments({ role: "ADMIN_RH", actif: true });
    const salarieCount = await User.countDocuments({ role: "SALARIE", actif: true });
    const stagiaireCount = await User.countDocuments({ role: "STAGIAIRE", actif: true });
    const inactiveCount = await User.countDocuments({ actif: false });

    // Statistiques par mois pour le graphique
    const monthlyStats = await User.aggregate([
      {
        $match: {
          actif: true,
          createdAt: { $gte: new Date(new Date().getFullYear(), 0, 1) }
        }
      },
      {
        $group: {
          _id: { $month: "$createdAt" },
          count: { $sum: 1 }
        }
      },
      {
        $sort: { "_id": 1 }
      }
    ]);

    res.status(200).json({
      success: true,
      stats: {
        total: totalUsers,
        admins: adminCount,
        salaries: salarieCount,
        stagiaires: stagiaireCount,
        inactifs: inactiveCount
      },
      monthlyStats: monthlyStats
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Erreur lors de la récupération des statistiques",
      error: error.message
    });
  }
};

// 🔹 Rechercher des utilisateurs
exports.searchUsers = async (req, res) => {
  try {
    const { query } = req.query;
    
    if (!query || query.length < 2) {
      return res.status(400).json({ 
        message: "La requête de recherche doit contenir au moins 2 caractères" 
      });
    }

    const users = await User.find({
      actif: true,
      $or: [
        { nom: { $regex: query, $options: 'i' } },
        { prenom: { $regex: query, $options: 'i' } },
        { email: { $regex: query, $options: 'i' } },
        { matricule: { $regex: query, $options: 'i' } }
      ]
    })
    .select("-password")
    .limit(50)
    .sort({ nom: 1 });

    res.status(200).json({
      success: true,
      users: users,
      total: users.length
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Erreur lors de la recherche",
      error: error.message
    });
  }
};