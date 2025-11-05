// models/service_model.js
const mongoose = require('mongoose');

const serviceSchema = new mongoose.Schema({
    nomService: {
        type: String,
        required: [true, "Le nom du service est obligatoire"],
        unique: true, 
        trim: true,
        uppercase: true,
        minLength: [2, "Le nom du service doit contenir au moins 2 caractères"],
        maxLength: [100, "Le nom du service ne peut pas dépasser 100 caractères"]
    },
    description: {
        type: String,
        trim: true,
        maxLength: [500, "La description ne peut pas dépasser 500 caractères"]
    },
    postes: [{ 
        type: String,
        trim: true,
        uppercase: true,
        minLength: [2, "Le nom du poste doit contenir au moins 2 caractères"],
        maxLength: [50, "Le nom du poste ne peut pas dépasser 50 caractères"]
    }],
    responsable: { 
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        validate: {
            validator: async function(value) {
                if (!value) return true; // Responsable optionnel
                
                try {
                    // Vérifier que l'utilisateur existe
                    const user = await mongoose.model('User').findById(value);
                    if (!user) return false;
                    
                    // ✅ CORRECTION : Autoriser SALARIE comme responsable
                    if (!["SALARIE", "ADMIN_RH"].includes(user.role)) {
                        return false;
                    }
                    
                    // Vérifier que l'utilisateur a un contrat ACTIF
                    const contrat = await mongoose.model('Contrat').findOne({
                        user: value,
                        statut: "Actif"
                    });
                    
                    return !!contrat;
                } catch (error) {
                    console.error("❌ Erreur validation responsable:", error);
                    return false;
                }
            },
            message: "Le responsable doit être un salarié ou admin RH avec un contrat actif"
        }
    },
    actif: {
        type: Boolean,
        default: true
    }
}, { 
    timestamps: true 
});

// Index pour améliorer les performances
serviceSchema.index({ nomService: 1 });
serviceSchema.index({ actif: 1 });

// Méthode pour vérifier si le service peut être désactivé
serviceSchema.methods.canDeactivate = async function() {
    const Contrat = mongoose.model('Contrat');
    const contratsCount = await Contrat.countDocuments({ 
        service: this._id, 
        statut: "Actif"
    });
    return contratsCount === 0;
};

// Middleware pour empêcher la désactivation de services avec des contrats actifs
serviceSchema.pre('save', async function(next) {
    // Vérifier seulement si on modifie actif à false
    if (this.isModified('actif') && this.actif === false) {
        try {
            const Contrat = mongoose.model('Contrat');
            const contratsCount = await Contrat.countDocuments({ 
                service: this._id, 
                statut: "Actif"
            });
            
            if (contratsCount > 0) {
                const error = new Error(`Impossible de désactiver le service. ${contratsCount} contrat(s) actif(s) y sont associés.`);
                return next(error);
            }
            next();
        } catch (error) {
            next(error);
        }
    } else {
        next();
    }
});

module.exports = mongoose.model('Service', serviceSchema);