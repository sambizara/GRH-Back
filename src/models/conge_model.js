const mongoose = require('mongoose');

const congeSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    typeConge: {
        type: String,
        enum: ['Annuel', 'Maladie', 'Sans Solde', 'Maternité', 'Paternité'],
        required: true
    },
    dateDebut: {
        type: Date,
        required: true
    },
    dateFin: {
        type: Date,
        required: true
    },
    statut: {
        type: String,
        enum: ['En Attente', 'Approuvé', 'Rejeté'],
        default: 'En Attente'
    },
    motif: {
        type: String,
        default: ''
    },
    validateur: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User',
        default: null
    }
}, { 
    timestamps: true,
    strict: true
});

// 🔥 Vérification des conflits de dates
congeSchema.statics.verifierConflitDates = async function(userId, dateDebut, dateFin, congeIdExclu = null) {
    try {
        const query = {
            user: userId,
            statut: { $in: ['En Attente', 'Approuvé'] },
            $or: [
                { dateDebut: { $lte: new Date(dateFin) }, dateFin: { $gte: new Date(dateDebut) } },
                { dateDebut: { $gte: new Date(dateDebut) }, dateFin: { $lte: new Date(dateFin) } }
            ]
        };

        if (congeIdExclu) {
            query._id = { $ne: congeIdExclu };
        }

        const conflits = await this.find(query);
        return conflits.length > 0;
    } catch (error) {
        console.error("❌ Erreur vérification conflits:", error);
        throw error;
    }
};

// Obtenir les congés d'un utilisateur
congeSchema.statics.getCongesUser = async function(userId) {
    try {
        return await this.find({
            user: userId,
            statut: { $in: ['En Attente', 'Approuvé'] }
        }).select('dateDebut dateFin typeConge statut');
    } catch (error) {
        console.error("❌ Erreur récupération congés user:", error);
        throw error;
    }
};

module.exports = mongoose.model('Conge', congeSchema);