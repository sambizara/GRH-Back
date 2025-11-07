// controllers/notification_controller.js
const Notification = require('../models/notification_model');

exports.getMesNotifications = async (req, res) => {
  try {
    const notifications = await Notification.find({ user: req.user.id })
      .sort({ createdAt: -1 })
      .limit(20);
    
    res.status(200).json({
      success: true,
      notifications,
      total: notifications.length,
      nonLues: notifications.filter(n => !n.estLu).length
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Erreur lors de la récupération des notifications",
      error: error.message
    });
  }
};

exports.marquerCommeLue = async (req, res) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, user: req.user.id },
      { estLu: true },
      { new: true }
    );

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: "Notification non trouvée"
      });
    }

    res.status(200).json({
      success: true,
      message: "Notification marquée comme lue",
      notification
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Erreur lors du marquage de la notification",
      error: error.message
    });
  }
};

exports.marquerToutesCommeLues = async (req, res) => {
  try {
    await Notification.updateMany(
      { user: req.user.id, estLu: false },
      { estLu: true }
    );

    res.status(200).json({
      success: true,
      message: "Toutes les notifications marquées comme lues"
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Erreur lors du marquage des notifications",
      error: error.message
    });
  }
};

exports.creerNotification = async (userId, type, titre, message, lien = null, donnees = {}) => {
  try {
    const notification = new Notification({
      user: userId,
      type,
      titre,
      message,
      lien,
      donnees,
      estLu: false
    });

    await notification.save();
    return notification;
  } catch (error) {
    console.error("❌ Erreur création notification:", error);
    return null;
  }
};