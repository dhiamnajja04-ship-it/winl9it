const mongoose = require('mongoose');
const FoundItemMedia = require('../models/FoundItemMedia');
const { mediaInfo } = require('../utils/photos');

const MAX_PHOTOS = 5;

/**
 * Type RÉEL du fichier, lu dans ses premiers octets (« signature ») : un fichier texte renommé en .jpg
 * est refusé, quel que soit son nom ou le Content-Type annoncé par le client.
 */
const SIGNATURES = [
  { mimeType: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  { mimeType: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
];
function detectType(buffer) {
  const found = SIGNATURES.find((s) => s.bytes.every((b, i) => buffer[i] === b));
  return found ? found.mimeType : null;
}

/** POST /api/found-items/:id/media — champ « photo » (multipart/form-data) */
exports.addMedia = async (req, res, next) => {
  try {
    const { item } = req; // chargée et droits vérifiés par loadOwnItem
    if (item.status === 'FERMÉE') {
      return res.status(409).json({ success: false, message: 'Annonce fermée : plus de nouvelle photo' });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Photo manquante : champ « photo » (multipart/form-data)' });
    }
    const mimeType = detectType(req.file.buffer);
    if (!mimeType) {
      return res.status(415).json({ success: false, message: 'Seules les photos JPEG et PNG sont acceptées' });
    }
    if ((await FoundItemMedia.countDocuments({ itemId: item._id })) >= MAX_PHOTOS) {
      return res.status(409).json({ success: false, message: `${MAX_PHOTOS} photos maximum par annonce` });
    }

    const media = await FoundItemMedia.create({
      itemId: item._id,
      mimeType,
      size: req.file.size,
      originalName: req.file.originalname.slice(0, 100),
      data: req.file.buffer,
      userId: req.user.id,
    });
    res.status(201).json({ success: true, message: 'Photo ajoutée', data: mediaInfo(item._id, media) });
  } catch (err) {
    next(err);
  }
};

/** GET /api/found-items/:id/media/:mediaId — l'image elle-même (public) */
exports.getMediaFile = async (req, res, next) => {
  try {
    const { id, mediaId } = req.params;
    if (!mongoose.isValidObjectId(mediaId)) return res.status(400).json({ success: false, message: `Id invalide : ${mediaId}` });
    const media = await FoundItemMedia.findOne({ _id: mediaId, itemId: id }).select('+data');
    if (!media) return res.status(404).json({ success: false, message: 'Photo introuvable' });
    res.set({
      'Content-Type': media.mimeType,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff', // le navigateur ne « devine » pas un autre type
    });
    res.send(media.data);
  } catch (err) {
    next(err);
  }
};

/** DELETE /api/found-items/:id/media/:mediaId — auteur, MODERATOR, ADMIN */
exports.deleteMedia = async (req, res, next) => {
  try {
    const { mediaId } = req.params;
    if (!mongoose.isValidObjectId(mediaId)) return res.status(400).json({ success: false, message: `Id invalide : ${mediaId}` });
    const media = await FoundItemMedia.findOneAndDelete({ _id: mediaId, itemId: req.item._id });
    if (!media) return res.status(404).json({ success: false, message: 'Photo introuvable' });
    res.json({ success: true, message: 'Photo supprimée', data: mediaInfo(req.item._id, media) });
  } catch (err) {
    next(err);
  }
};
