#!/usr/bin/env python3
"""Render assets/brand/social-preview.png (1280 x 640) for GitHub's social
preview and the site's og:image: Midnight Grape dark background, the logo in
the accent colour, "Bedside" and the tagline in Plus Jakarta Sans.

    pip install cairosvg pillow
    pnpm install                                  # for the font files
    python3 assets/brand/social_preview.py        # from anywhere

Same rendering as generate.py (cairosvg for the logo, Pillow to compose), kept
separate so it doesn't need potrace or OpenCV.
"""
import glob
import io
import os

import cairosvg
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
BRAND = os.path.join(ROOT, 'assets', 'brand')

W, H = 1280, 640
BG = '#0F0B1E'
ACCENT = '#7C5CFF'
TEXT = '#F2EEFF'
MUTED = '#9C97B0'  # mix(text 60%, bg 40%), as in the app


def font(weight_dir, size):
    pattern = os.path.join(ROOT, 'node_modules', '.pnpm', '@expo-google-fonts+plus-jakarta-sans@*', 'node_modules',
                           '@expo-google-fonts', 'plus-jakarta-sans', weight_dir, '*.ttf')
    found = sorted(glob.glob(pattern))
    if not found:
        raise SystemExit('Plus Jakarta Sans not found: run `pnpm install` first')
    return ImageFont.truetype(found[-1], size)


def logo_rgba(svg, color, px):
    coloured = svg.replace('currentColor', color)
    png = cairosvg.svg2png(bytestring=coloured.encode(), output_width=px, output_height=px)
    return Image.open(io.BytesIO(png)).convert('RGBA')


def main():
    svg = open(os.path.join(BRAND, 'logo.svg')).read()
    img = Image.new('RGBA', (W, H), BG)

    # Soft accent glow behind the logo.
    glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((60, 120, 460, 520), fill=(124, 92, 255, 70))
    img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(90)))

    logo_px = 260
    img.alpha_composite(logo_rgba(svg, ACCENT, logo_px), (130, (H - logo_px) // 2))

    d = ImageDraw.Draw(img)
    x = 460
    d.text((x, 196), 'Bedside', font=font('800ExtraBold', 124), fill=TEXT)
    d.text((x, 352), "Your computer's remote, from bed", font=font('600SemiBold', 40), fill=MUTED)
    d.text((x, 432), 'Netflix · YouTube · Prime Video · Mac and Windows', font=font('500Medium', 26), fill=ACCENT)

    out = os.path.join(BRAND, 'social-preview.png')
    img.convert('RGB').save(out, optimize=True)
    print('wrote', os.path.relpath(out, ROOT))


if __name__ == '__main__':
    main()
