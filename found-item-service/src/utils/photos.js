const FoundItemMedia = require('../models/FoundItemMedia');

/** Description d'une photo (sans son contenu) : l'image elle-même est à l'adresse url */
const mediaInfo = (itemId, media) => ({
  _id: media._id,
  mimeType: media.mimeType,
  size: media.size,
  originalName: media.originalName,
  createdAt: media.createdAt,
  url: `/api/found-items/${itemId}/media/${media._id}`,
});

/** Une annonce + la liste de ses photos */
async function withPhotos(item) {
  const photos = await FoundItemMedia.find({ itemId: item._id }).sort({ createdAt: 1 });
  return { ...item.toJSON(), photos: photos.map((m) => mediaInfo(item._id, m)) };
}

/** Plusieurs annonces + leurs photos, en UNE seule requête pour toutes les photos */
async function withPhotosList(items) {
  const medias = await FoundItemMedia.find({ itemId: { $in: items.map((i) => i._id) } }).sort({ createdAt: 1 });
  return items.map((item) => ({
    ...item.toJSON(),
    photos: medias.filter((m) => String(m.itemId) === String(item._id)).map((m) => mediaInfo(item._id, m)),
  }));
}

module.exports = { mediaInfo, withPhotos, withPhotosList };
