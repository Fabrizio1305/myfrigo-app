// Lecture de code-barres : sur le téléphone, le lecteur de Google (ML Kit, sans permission
// caméra : l'appareil photo est ouvert par les services Google) ; en mode web, un code fourni
// par les tests (window.__myfrigoNextBarcode) ou saisi à la main (développement).
import { Capacitor } from "@capacitor/core";

const fail = (code) => Object.assign(new Error(code), { code });

let barcodeModule = null;
async function load() {
  barcodeModule ??= await import("@capacitor-mlkit/barcode-scanning");
  return barcodeModule;
}

// → code lu, ou null si l'utilisateur a annulé. Erreurs : module_installing, unavailable.
export async function scanBarcode() {
  if (!Capacitor.isNativePlatform()) {
    if (globalThis.__myfrigoNextBarcode !== undefined) {
      const code = globalThis.__myfrigoNextBarcode;
      globalThis.__myfrigoNextBarcode = undefined;
      return code;
    }
    return globalThis.prompt?.("EAN") || null;
  }
  const { BarcodeScanner, BarcodeFormat } = await load();
  const { supported } = await BarcodeScanner.isSupported();
  if (!supported) throw fail("unavailable");
  const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
  if (!available) {
    // Premier usage : Google télécharge le lecteur (quelques secondes, en Wi-Fi de préférence).
    await BarcodeScanner.installGoogleBarcodeScannerModule().catch(() => {});
    throw fail("module_installing");
  }
  try {
    const { barcodes } = await BarcodeScanner.scan({ formats: [BarcodeFormat.Ean13, BarcodeFormat.Ean8, BarcodeFormat.UpcA, BarcodeFormat.UpcE] });
    return barcodes?.[0]?.rawValue || null;
  } catch (err) {
    if (/cancel/i.test(err?.message || "")) return null;
    throw err;
  }
}
