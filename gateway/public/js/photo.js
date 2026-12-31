/**
 * Prépare une photo avant l'envoi : redessinée dans un canvas, 1200 px au plus, en JPEG.
 *  - elle passe sous les 2 Mo acceptés par les services, même prise avec un téléphone ;
 *  - la position GPS que le téléphone cache dans le fichier (EXIF) disparaît : seule l'image est recopiée.
 */
const MAX_SIDE = 1200;

export async function preparePhoto(file) {
  try {
    const image = await createImageBitmap(file);
    const ratio = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * ratio);
    canvas.height = Math.round(image.height * ratio);
    const draw = canvas.getContext('2d');
    draw.fillStyle = '#ffffff'; // un PNG transparent devient blanc, pas noir
    draw.fillRect(0, 0, canvas.width, canvas.height);
    draw.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.82); });
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
  } catch (e) {
    return file; // fichier illisible ici : le service le vérifie et répond par une erreur claire
  }
}

/** Formulaire à envoyer au service : une photo par requête (champ « photo ») */
export async function photoForm(file) {
  const form = new FormData();
  form.append('photo', await preparePhoto(file));
  return form;
}
