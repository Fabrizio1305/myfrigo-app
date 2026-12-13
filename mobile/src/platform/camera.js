// Capture photo native sur Android (@capacitor/camera) : ouvre directement le choix
// Appareil photo / Galerie (sans obliger à sortir de l'app). Sur le web (dev / tests),
// l'appelant utilise le sélecteur <input type="file">.
import { Capacitor } from "@capacitor/core";

let cameraModule = null;
async function loadCamera() {
  cameraModule ??= await import("@capacitor/camera");
  return cameraModule;
}

export function isNativeCamera() {
  return Capacitor.isNativePlatform();
}

// Retourne { mimeType, data } (base64 prêt pour Gemini) ou null si annulé.
export async function pickNativePhoto({ header, takePhoto, chooseGallery, cancel } = {}) {
  const { Camera, CameraResultType, CameraSource } = await loadCamera();
  try {
    const photo = await Camera.getPhoto({
      source: CameraSource.Prompt,
      resultType: CameraResultType.Base64,
      quality: 82,
      width: 1600,
      height: 1600,
      correctOrientation: true,
      promptLabelHeader: header || "Photo",
      promptLabelPicture: takePhoto || "Appareil photo",
      promptLabelPhoto: chooseGallery || "Galerie",
      promptLabelCancel: cancel || "Annuler",
    });
    if (!photo?.base64String) return null;
    const fmt = (photo.format || "jpeg").toLowerCase();
    const mimeType = fmt === "png" ? "image/png" : fmt === "webp" ? "image/webp" : "image/jpeg";
    return { mimeType, data: photo.base64String };
  } catch (err) {
    const msg = String(err?.message || "").toLowerCase();
    if (msg.includes("cancel")) return null;
    throw err;
  }
}
