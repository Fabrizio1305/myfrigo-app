// Barre d'onglets en bas d'écran : hauteur hors zone gestuelle Android, et positions « au-dessus ».
export const NAV_HEIGHT = 64;
export const aboveNav = (gap) => `calc(${NAV_HEIGHT + gap}px + env(safe-area-inset-bottom, 0px))`;
