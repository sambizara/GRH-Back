const Attestation = require("../models/attestation_model");
const { User } = require("../models/user_model");
const Notification = require("../models/notification_model");
const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

// 🧾 1️⃣ Demande manuelle d'un salarié
exports.demandeSalarie = async (req, res) => {
  try {
    const { typeAttestation, contenu } = req.body;
    const enumType = ['Travail', 'Salaire', 'Autre'];
    
    if (!enumType.includes(typeAttestation)) {
      return res.status(400).json({ message: "Type d'attestation invalide pour un salarié" });
    }

    const nouvelleDemande = await Attestation.create({
      user: req.user.id,
      typeAttestation,
      contenu,
      statut: 'En Attente'
    });

    res.status(201).json({
      message: "Demande d'attestation créée avec succès",
      attestation: nouvelleDemande
    });
  } catch (error) {
    res.status(500).json({ message: "Erreur serveur", error });
  }
};

// 🧩 2️⃣ Prévisualisation pour salarié
exports.previewSalarie = async (req, res) => {
  try {
    const { typeAttestation } = req.body;
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable" });

    const preview = {
      nom: user.nom,
      prenom: user.prenom,
      typeAttestation,
      date: new Date().toLocaleDateString(),
      contenu: `Ceci est une attestation de type ${typeAttestation} pour ${user.nom} ${user.prenom}.`
    };
    res.status(200).json(preview);
  } catch (error) {
    res.status(500).json({ message: "Erreur lors de la prévisualisation", error });
  }
};

// 🚫 3️⃣ Suppression de la demande stagiaire (plus de demande manuelle)
exports.demandeStagiaire = async (req, res) => {
  res.status(403).json({
    message: "Les stagiaires ne peuvent pas demander d'attestation manuellement. Elle est générée automatiquement à la fin du stage après validation du rapport."
  });
};

// 🧠 4️⃣ Génération automatique quand stage terminé
exports.genererAutomatiqueStage = async (stagiaireId, adminId = null) => {
  try {
    const stagiaire = await User.findById(stagiaireId).populate('service');
    if (!stagiaire) throw new Error("Stagiaire introuvable");

    // Vérifier si une attestation existe déjà
    const attestationExistante = await Attestation.findOne({
      user: stagiaireId,
      typeAttestation: 'Stage',
      statut: { $in: ['Approuvé', 'Automatique'] }
    });

    if (attestationExistante) {
      console.log(`ℹ️ Attestation déjà existante pour ${stagiaire.nom} ${stagiaire.prenom}`);
      return attestationExistante;
    }

    const contenu = `
ATTESTATION DE STAGE

Nous soussignés, [Nom de l'entreprise], certifions que ${stagiaire.nom} ${stagiaire.prenom} 
a effectué un stage au sein du service ${stagiaire.service?.nomService || '—'} 
du ${stagiaire.dateDebutStage?.toLocaleDateString('fr-FR') || '—'} 
au ${stagiaire.dateFinStage?.toLocaleDateString('fr-FR') || '—'}.

Le stage s'est déroulé avec assiduité et professionnalisme.

Fait à Toamasina, le ${new Date().toLocaleDateString('fr-FR')}.
`;

    const attestation = new Attestation({
      user: stagiaire._id,
      typeAttestation: 'Stage',
      contenu,
      statut: 'Automatique',
      generePar: adminId
    });

    await attestation.save();

    // 🔔 NOTIFICATION
    await Notification.creerNotification(
      stagiaire._id,
      'ATTESTATION_PRETE',
      'Attestation de stage disponible 🎓',
      'Votre attestation de stage a été générée automatiquement',
      '/attestations/mes-attestations',
      { 
        attestationId: attestation._id,
        type: 'Stage',
        automatique: true
      }
    );

    console.log(`✅ Attestation automatique générée pour ${stagiaire.nom} ${stagiaire.prenom}`);
    return attestation;
  } catch (error) {
    console.error('❌ Erreur génération attestation automatique:', error);
    throw error;
  }
};

// 📋 5️⃣ Récupérer mes attestations
exports.getMesAttestations = async (req, res) => {
  try {
    const attestations = await Attestation.find({ user: req.user.id })
      .populate('user', 'nom prenom role')
      .sort({ createdAt: -1 });
    res.status(200).json(attestations);
  } catch (error) {
    res.status(500).json({ message: "Erreur lors de la récupération des attestations", error });
  }
};

// 🧾 6️⃣ Générer (valider) une attestation par admin RH
exports.generateAttestation = async (req, res) => {
  try {
    const { id } = req.params;
    const attestation = await Attestation.findByIdAndUpdate(
      id,
      { statut: 'Approuvé', generePar: req.user.id },
      { new: true }
    ).populate('user', 'nom prenom email role service poste');
    if (!attestation) return res.status(404).json({ message: "Attestation non trouvée" });

    // 🔔 NOTIFICATION
    try {
      await Notification.creerNotification(
        attestation.user._id,
        'ATTESTATION_PRETE',
        'Attestation disponible 📄',
        'Votre attestation est prête à être téléchargée',
        '/attestations/mes-attestations',
        { 
          attestationId: attestation._id, 
          type: attestation.typeAttestation 
        }
      );
    } catch (notifError) {
      console.error("❌ Erreur création notification:", notifError);
    }

    res.status(200).json({ message: "Attestation approuvée", attestation });
  } catch (error) {
    res.status(500).json({ message: "Erreur serveur", error });
  }
};

// 🧾 7️⃣ Télécharger une attestation en PDF (NOUVEAU)
exports.downloadAttestationPDF = async (req, res) => {
  try {
    const { id } = req.params;
    const attestation = await Attestation.findById(id)
      .populate('user', 'nom prenom email role service poste dateDebutStage dateFinStage')
      .populate('generePar', 'nom prenom role');

    if (!attestation) {
      return res.status(404).json({ message: "Attestation introuvable" });
    }

    // Vérifier les permissions
    const userId = req.user.id;
    const isProprietaire = attestation.user._id.toString() === userId;
    const isAdmin = req.user.role === 'ADMIN_RH';
    const isGenerePar = attestation.generePar && attestation.generePar._id.toString() === userId;

    if (!isProprietaire && !isAdmin && !isGenerePar) {
      return res.status(403).json({ message: "Accès non autorisé" });
    }

    // Créer le document PDF
    const doc = new PDFDocument({ margin: 50 });
    
    // Configurer les headers de réponse
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=attestation_${attestation.typeAttestation}_${attestation.user.nom}_${attestation.user.prenom}.pdf`);
    
    // Pipe le PDF dans la réponse
    doc.pipe(res);

    // En-tête avec logo
    doc.fontSize(20)
       .font('Helvetica-Bold')
       .fillColor('#2c5aa0')
       .text('SPAT', 50, 50, { align: 'center' });
    
    doc.fontSize(12)
       .font('Helvetica')
       .fillColor('#666666')
       .text('123 Avenue de l\'Entreprise', 50, 80, { align: 'center' })
       .text('501 Toamasina - Madagascar', 50, 95, { align: 'center' })
       .text('Tél: +261 34 00 000 00 - Email: contact@entreprise.mg', 50, 110, { align: 'center' });

    // Ligne séparatrice
    doc.moveTo(50, 130)
       .lineTo(550, 130)
       .strokeColor('#2c5aa0')
       .lineWidth(2)
       .stroke();

    // Titre principal
    doc.fontSize(24)
       .font('Helvetica-Bold')
       .fillColor('#000000')
       .text(`ATTESTATION ${attestation.typeAttestation.toUpperCase()}`, 50, 160, { align: 'center' });

    // Référence
    doc.fontSize(10)
       .font('Helvetica-Oblique')
       .fillColor('#666666')
       .text(`Réf: ${attestation._id.toString().slice(-8)}`, 50, 200, { align: 'right' });

    // Date
    const today = new Date();
    doc.fontSize(12)
       .font('Helvetica')
       .fillColor('#000000')
       .text(`Fait à Toamasina, le ${today.toLocaleDateString('fr-FR')}`, 50, 230);

    // Contenu principal
    doc.fontSize(12)
       .font('Helvetica')
       .fillColor('#000000')
       .text('Nous soussignés, ENTREPRISE, certifions que :', 50, 270);

    // Informations personnelles
    const infoY = 300;
    doc.fontSize(12)
       .font('Helvetica-Bold')
       .text('Nom : ', 80, infoY)
       .font('Helvetica')
       .text(attestation.user.nom, 120, infoY);
    
    doc.font('Helvetica-Bold')
       .text('Prénom : ', 80, infoY + 20)
       .font('Helvetica')
       .text(attestation.user.prenom, 130, infoY + 20);
    
    doc.font('Helvetica-Bold')
       .text('Rôle : ', 80, infoY + 40)
       .font('Helvetica')
       .text(attestation.user.role, 120, infoY + 40);

    if (attestation.user.service) {
      doc.font('Helvetica-Bold')
         .text('Service : ', 80, infoY + 60)
         .font('Helvetica')
         .text(attestation.user.service.nomService, 130, infoY + 60);
    }

    if (attestation.user.poste) {
      doc.font('Helvetica-Bold')
         .text('Poste : ', 80, infoY + 80)
         .font('Helvetica')
         .text(attestation.user.poste, 120, infoY + 80);
    }

    // Période de stage (si stage)
    if (attestation.typeAttestation === 'Stage' && attestation.user.dateDebutStage && attestation.user.dateFinStage) {
      doc.font('Helvetica-Bold')
         .text('Période de stage : ', 80, infoY + 100)
         .font('Helvetica')
         .text(`Du ${new Date(attestation.user.dateDebutStage).toLocaleDateString('fr-FR')} au ${new Date(attestation.user.dateFinStage).toLocaleDateString('fr-FR')}`, 180, infoY + 100);
    }

    // Contenu personnalisé
    const contenuY = infoY + 130;
    doc.fontSize(12)
       .font('Helvetica')
       .text('Attestons que :', 50, contenuY);

    // Contenu de l'attestation avec gestion du wrapping
    const contenuLines = doc.font('Helvetica')
                           .fontSize(11)
                           .text(attestation.contenu || `Le/La ${attestation.user.role.toLowerCase()} a accompli ses missions avec professionnalisme et diligence.`, {
                             width: 500,
                             align: 'justify',
                             lineGap: 5
                           })
                           .y;

    // Signature
    const signatureY = Math.max(contenuLines + 80, 600);
    
    doc.fontSize(12)
       .font('Helvetica-Bold')
       .text('Pour faire foi,', 400, signatureY);
    
    doc.text('Le Responsable RH', 400, signatureY + 40);
    
    // Ligne de signature
    doc.moveTo(400, signatureY + 70)
       .lineTo(550, signatureY + 70)
       .strokeColor('#000000')
       .lineWidth(1)
       .stroke();

    // Pied de page
    const footerY = doc.page.height - 50;
    doc.fontSize(8)
       .font('Helvetica-Oblique')
       .fillColor('#666666')
       .text('Document généré automatiquement - ' + today.toLocaleDateString('fr-FR'), 50, footerY, { align: 'center' });

    // Finaliser le PDF
    doc.end();

  } catch (error) {
    console.error('❌ Erreur génération PDF:', error);
    res.status(500).json({ message: "Erreur lors de la génération du PDF", error: error.message });
  }
};

// 🧾 8️⃣ Télécharger une attestation en texte (fallback)
exports.downloadAttestation = async (req, res) => {
  try {
    const { id } = req.params;
    const attestation = await Attestation.findById(id).populate('user', 'nom prenom role service');
    if (!attestation) return res.status(404).json({ message: "Attestation introuvable" });

    const contenu = `
ATTESTATION ${attestation.typeAttestation.toUpperCase()}

Je soussigné(e), responsable RH, atteste que :

Nom : ${attestation.user.nom}
Prénom : ${attestation.user.prenom}
Rôle : ${attestation.user.role}
Service : ${attestation.user.service?.nomService || '-'}

${attestation.contenu}

Fait à Toamasina, le ${new Date().toLocaleDateString('fr-FR')}
_________________________
Responsable RH
`;
    res.setHeader('Content-Type', 'text/plain');
    res.setHeader('Content-Disposition', `attachment; filename=attestation_${attestation.typeAttestation}_${attestation.user.nom}.txt`);
    res.send(contenu);
  } catch (error) {
    res.status(500).json({ message: "Erreur lors du téléchargement", error });
  }
};

// 🧮 9️⃣ Historique (admin)
exports.getHistorique = async (req, res) => {
  try {
    const historique = await Attestation.find()
      .populate('user', 'nom prenom role service poste')
      .populate('generePar', 'nom prenom role');
    res.status(200).json(historique);
  } catch (error) {
    res.status(500).json({ message: "Erreur serveur", error });
  }
};