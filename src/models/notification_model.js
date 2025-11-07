// models/notification_model.js
const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  type: {
    type: String,
    required: true,
    enum: [
      'CONGE_APPROUVE',
      'CONGE_REFUSE', 
      'CONGE_EN_ATTENTE',
      'CONTRAT_RENOUVELE',
      'CONTRAT_EXPIRATION',
      'CONTRAT_CREE',
      'ATTESTATION_PRETE',
      'ATTESTATION_DEMANDE',
      'ATTESTATION_REFUSEE',
      'RAPPORT_VALIDE',
      'RAPPORT_CORRECTION',
      'RAPPORT_RECU',
      'RAPPORT_REMARQUE',
      'STAGE_CONFIRME',
      'STAGE_REJETE',
      'STAGE_TERMINE',
      'NOUVEAU_STAGIAIRE',
      'SYSTEME',
      'ALERTE',
      'INFO',
      'SUCCES',
      'WARNING'
    ]
  },
  titre: {
    type: String,
    required: true,
    trim: true
  },
  message: {
    type: String,
    required: true,
    trim: true
  },
  lien: {
    type: String,
    default: null
  },
  estLu: {
    type: Boolean,
    default: false
  },
  donnees: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  expireLe: {
    type: Date,
    default: function() {
      const date = new Date();
      date.setDate(date.getDate() + 30);
      return date;
    }
  }
}, {
  timestamps: true
});

notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, estLu: 1 });
notificationSchema.index({ expireLe: 1 }, { expireAfterSeconds: 0 });

notificationSchema.methods.marquerCommeLue = function() {
  this.estLu = true;
  return this.save();
};

notificationSchema.statics.creerNotification = function(userId, type, titre, message, lien = null, donnees = {}) {
  return this.create({
    user: userId,
    type,
    titre,
    message,
    lien,
    donnees
  });
};

notificationSchema.statics.getNonLues = function(userId, limit = 20) {
  return this.find({
    user: userId,
    estLu: false,
    expireLe: { $gt: new Date() }
  })
  .sort({ createdAt: -1 })
  .limit(limit);
};

notificationSchema.statics.marquerToutesCommeLues = function(userId) {
  return this.updateMany(
    { user: userId, estLu: false },
    { estLu: true }
  );
};

module.exports = mongoose.model('Notification', notificationSchema);