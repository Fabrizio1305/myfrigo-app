#!/usr/bin/env python3
"""Icône de lanceur de l'app Android MyFrigo, générée depuis le logo du site
(public/icon-512.png : fourchette et couteau blancs sur bleu nuit, coins arrondis).
Ne dépend que de Pillow ; à relancer si le logo change :
    python3 android/scripts/gen-icons.py
Produit, pour chaque densité : ic_launcher (48 dp), ic_launcher_round (48 dp, disque)
et ic_launcher_foreground (108 dp, icône adaptative : le logo entier, dont la zone sûre
de 72 dp montre les couverts ; le fond adaptatif est le même bleu nuit, donc sans
couture). L'écran de lancement est un XML (drawable/splash.xml). Repris de FermPal.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "public" / "icon-512.png"
RES = ROOT / "android" / "app" / "src" / "main" / "res"
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}

src = Image.open(SRC).convert("RGBA")

def resized(px):
    return src.resize((px, px), Image.LANCZOS)

def rounded(px):
    """Disque antialiasé (icône « ronde » des lanceurs < API 26)."""
    scale = 4
    mask = Image.new("L", (px * scale, px * scale), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, px * scale - 1, px * scale - 1), fill=255)
    mask = mask.resize((px, px), Image.LANCZOS)
    out = resized(px)
    out.putalpha(mask)
    return out

for name, factor in DENSITIES.items():
    d = RES / f"mipmap-{name}"
    d.mkdir(exist_ok=True)
    launcher = round(48 * factor)
    foreground = round(108 * factor)
    resized(launcher).save(d / "ic_launcher.png", optimize=True)
    rounded(launcher).save(d / "ic_launcher_round.png", optimize=True)
    resized(foreground).save(d / "ic_launcher_foreground.png", optimize=True)
    print(f"{name}: launcher {launcher}px, foreground {foreground}px")
