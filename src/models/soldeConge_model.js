const mongoose = require('mongoose');

const soldeCongeSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        unique: true
    },
    soldeAnnuel: { type: Number, default: 30 },
    soldeMaladie: { type: Number, default: 15 },
    soldeMaternite: { type: Number, default: 112 },
    soldePaternite: { type: Number, default: 14 },
    soldeExceptionnel: { type: Number, default: 5 },
    dateDernierRenouvellement: { type: Date, default: Date.now },
    congesPris: [{
        typeConge: {
            type: String,
            enum: ['Annuel', 'Maladie', 'Sans Solde', 'Maternité', 'Paternité', 'Exceptionnel'],
            required: true
        },
        dateDebut: { type: Date, required: true },
        dateFin: { type: Date, required: true },
        joursPris: { type: Number, required: true, min: 1 },
        congeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Conge', required: true },
        datePrise: { type: Date, default: Date.now }
    }]
}, { 
    timestamps: true,
    strict: true 
});

// Renouvellement automatique du congé annuel
soldeCongeSchema.methods.renouvelerSoldeAnnuel = async function () {
    try {
        const maintenant = new Date();
        const dernier = new Date(this.dateDernierRenouvellement);
        const moisDiff = (maintenant.getFullYear() - dernier.getFullYear()) * 12 + (maintenant.getMonth() - dernier.getMonth());

        if (moisDiff > 0) {
            this.soldeAnnuel += 2.5 * moisDiff;
            this.dateDernierRenouvellement = maintenant;
            console.log(`📅 Solde annuel mis à jour : +${2.5 * moisDiff} jours`);
            await this.save();
        }
        return this;
    } catch (error) {
        console.error("❌ Erreur renouvellement solde:", error);
        throw error;
    }
};

// Méthode pour calculer le solde restant
soldeCongeSchema.methods.getSoldeRestant = function(typeConge) {
    try {
        const soldes = {
            'Annuel': this.soldeAnnuel,
            'Maladie': this.soldeMaladie,
            'Maternité': this.soldeMaternite,
            'Paternité': this.soldePaternite,
            'Exceptionnel': this.soldeExceptionnel
        };

        const soldeInitial = soldes[typeConge] || 0;
        
        const joursPris = this.congesPris
            .filter(c => c.typeConge === typeConge)
            .reduce((total, conge) => total + conge.joursPris, 0);

        const soldeRestant = Math.max(0, soldeInitial - joursPris);
        console.log(`📊 Solde ${typeConge}: ${soldeInitial} - ${joursPris} = ${soldeRestant}`);
        return soldeRestant;
    } catch (error) {
        console.error("❌ Erreur calcul solde restant:", error);
        return 0;
    }
};

// Méthode pour ajouter un congé pris
soldeCongeSchema.methods.ajouterCongePris = async function(conge) {
    try {
        const joursPris = Math.ceil((new Date(conge.dateFin) - new Date(conge.dateDebut)) / (1000*60*60*24)) + 1;

        // Vérifier si déjà existant
        const existeDeja = this.congesPris.some(c => c.congeId.toString() === conge._id.toString());
        if (!existeDeja) {
            this.congesPris.push({
                typeConge: conge.typeConge,
                dateDebut: conge.dateDebut,
                dateFin: conge.dateFin,
                joursPris,
                congeId: conge._id
            });
            console.log(`➕ Congé ajouté: ${joursPris} jours de ${conge.typeConge}`);
            await this.save();
        }
        return this;
    } catch (error) {
        console.error("❌ Erreur ajout congé pris:", error);
        throw error;
    }
};

// Méthode pour retirer un congé pris
soldeCongeSchema.methods.retirerCongePris = async function(congeId) {
    try {
        const index = this.congesPris.findIndex(c => c.congeId.toString() === congeId.toString());
        if (index !== -1) {
            const congeRetire = this.congesPris[index];
            this.congesPris.splice(index, 1);
            console.log(`➖ Congé retiré: ${congeRetire.joursPris} jours de ${congeRetire.typeConge}`);
            await this.save();
        }
        return this;
    } catch (error) {
        console.error("❌ Erreur retrait congé pris:", error);
        throw error;
    }
};

// Méthode statique pour initialiser un solde
soldeCongeSchema.statics.initialiserSolde = function(userId) {
    return this.findOneAndUpdate(
        { user: userId },
        { 
            user: userId,
            soldeAnnuel: 30,
            soldeMaladie: 15,
            soldeMaternite: 112,
            soldePaternite: 14,
            soldeExceptionnel: 5,
            congesPris: [],
            dateDernierRenouvellement: new Date()
        },
        { upsert: true, new: true }
    );
};

module.exports = mongoose.model('SoldeConge', soldeCongeSchema);