#!/usr/bin/env python3
"""
Compose Stage 2 presentation preview sheets in art-source/audery-remake/previews/:
  1. before-after-comparison.jpg   (2x4 grid: Old walk.blend vs Remade Audrey)
  2. remake-turnaround-closeup.jpg (5-panel showcase: Front, 3/4, Side, Back, Face Close-up)
  3. animation-check-4actions.jpg  (5-panel check: Idle, Walk_Swing, Walk_Lift, Walk_Outward, Walk Back 3/4)
  4. rain-street-under-umbrella-3q.png (direct copy of mobile landscape 16:9 hero render)

Usage:
  tmp/sky-fog/venv/bin/python art-source/audery-remake/scripts/compose_previews.py <work_dir> <previews_dir>
"""
import os
import shutil
import sys
from PIL import Image, ImageDraw, ImageFont

WORK = sys.argv[1] if len(sys.argv) > 1 else "tmp/audery-work"
OUT  = sys.argv[2] if len(sys.argv) > 2 else "art-source/audery-remake/previews"
os.makedirs(OUT, exist_ok=True)


def load_font(size):
    candidates = [
        "/System/Library/Fonts/PingFang.ttc",
        "/System/Library/Fonts/STHeiti Medium.ttc",
        "/System/Library/Fonts/Hiragino Sans GB.ttc",
        "/Library/Fonts/Arial Unicode.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ]
    for fp in candidates:
        if os.path.exists(fp):
            try:
                return ImageFont.truetype(fp, size)
            except Exception:
                pass
    return ImageFont.load_default()


FONT_TITLE = load_font(26)
FONT_LABEL = load_font(20)
FONT_SUB   = load_font(16)

BG_COLOR   = (24, 27, 32)
CARD_BG    = (36, 40, 48)
TEXT_MAIN  = (242, 240, 234)
TEXT_GOLD  = (238, 200, 122)
TEXT_MUTED = (176, 184, 196)


def draw_label_pill(draw, x, y, text, color=TEXT_MAIN):
    bbox = draw.textbbox((0, 0), text, font=FONT_LABEL)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    pad_x, pad_y = 12, 6
    draw.rounded_rectangle(
        (x, y, x + tw + 2 * pad_x, y + th + 2 * pad_y),
        radius=8,
        fill=(18, 21, 26, 215),
    )
    draw.text((x + pad_x, y + pad_y - 2), text, font=FONT_LABEL, fill=color)


def compose_before_after():
    tile = 520
    pad = 16
    header_h = 74
    row_lbl_h = 34
    cols = 4
    W = pad + cols * (tile + pad)
    H = header_h + 2 * (row_lbl_h + tile + pad) + pad

    canvas = Image.new("RGBA", (W, H), BG_COLOR + (255,))
    draw = ImageDraw.Draw(canvas)
    draw.text((pad, 14), "奥黛丽·霍尔头部与金发重制 · 同机位前后对照", font=FONT_TITLE, fill=TEXT_GOLD)
    draw.text((pad, 48), "上行：旧版持伞行走底版 (audrey-walk-variants.blend)    下行：重制版 (audrey-remake.glb)", font=FONT_SUB, fill=TEXT_MUTED)

    rows = [
        ("旧版底版（Before）", TEXT_MUTED, [
            ("old_front.png", "正脸 Front"),
            ("old_3q.png",    "四分之三 3/4"),
            ("old_side.png",  "纯侧脸 Side"),
            ("old_back.png",  "正背面 Back"),
        ]),
        ("重制版（After · 淡笑平静注视 + 碧绿虹膜 + 半挽金发编发）", TEXT_GOLD, [
            ("final_front.png", "正脸 Front"),
            ("final_3q.png",    "四分之三 3/4"),
            ("final_side.png",  "纯侧脸 Side"),
            ("final_back.png",  "正背面 Back"),
        ]),
    ]

    y_cur = header_h
    for row_title, row_col, items in rows:
        draw.text((pad, y_cur + 4), row_title, font=FONT_LABEL, fill=row_col)
        y_img = y_cur + row_lbl_h
        for i, (fname, lbl) in enumerate(items):
            im = Image.open(os.path.join(WORK, fname)).convert("RGBA").resize((tile, tile), Image.Resampling.LANCZOS)
            x = pad + i * (tile + pad)
            canvas.paste(im, (x, y_img))
            draw_label_pill(draw, x + 10, y_img + tile - 42, lbl)
        y_cur = y_img + tile + pad

    out_path = os.path.join(OUT, "before-after-comparison.jpg")
    canvas.convert("RGB").save(out_path, quality=92)
    print("Saved:", out_path, canvas.size)


def compose_turnaround_closeup():
    tile = 560
    pad = 16
    header_h = 74
    # Layout: Left large 2x2-height close-up (or 1x5 / 2-row); use clean 2-row:
    # Left big hero closeup (760x760) + Right 2x2 grid (372x372 each) -> balanced 16:10 showcase!
    big = 760
    sm = (big - pad) // 2
    W = pad + big + pad + 2 * sm + pad + pad
    H = header_h + big + pad

    canvas = Image.new("RGBA", (W, H), BG_COLOR + (255,))
    draw = ImageDraw.Draw(canvas)
    draw.text((pad, 14), "奥黛丽·霍尔重制版 · 近景神态与四视图验证", font=FONT_TITLE, fill=TEXT_GOLD)
    draw.text((pad, 48), "3D Scan Store 头扫塑形 + MakeHuman 碧绿虹膜 + 半挽长卷金发三股编发（139,270 三角面 · 200 骨骼）", font=FONT_SUB, fill=TEXT_MUTED)

    im_cu = Image.open(os.path.join(WORK, "final_closeup.png")).convert("RGBA").resize((big, big), Image.Resampling.LANCZOS)
    canvas.paste(im_cu, (pad, header_h))
    draw_label_pill(draw, pad + 14, header_h + big - 46, "近景特写 · 平静淡笑与碧绿虹膜", TEXT_GOLD)

    grid_items = [
        ("final_front.png", "正脸 Front",       0, 0),
        ("final_3q.png",    "四分之三 3/4",     1, 0),
        ("final_side.png",  "纯侧脸 Side",      0, 1),
        ("final_back.png",  "背面半挽编发 Back", 1, 1),
    ]
    gx0 = pad + big + pad
    for fname, lbl, cx, cy in grid_items:
        im = Image.open(os.path.join(WORK, fname)).convert("RGBA").resize((sm, sm), Image.Resampling.LANCZOS)
        x = gx0 + cx * (sm + pad)
        y = header_h + cy * (sm + pad)
        canvas.paste(im, (x, y))
        draw_label_pill(draw, x + 10, y + sm - 42, lbl)

    out_path = os.path.join(OUT, "remake-turnaround-closeup.jpg")
    canvas.convert("RGB").save(out_path, quality=92)
    print("Saved:", out_path, canvas.size)


def compose_anim_check():
    tile = 440
    pad = 14
    header_h = 74
    items = [
        ("anim_idle.png",         "Idle（帧 0）"),
        ("anim_walk_swing.png",   "Walk_Swing（帧 24）"),
        ("anim_walk_lift.png",    "Walk_Lift（帧 24）"),
        ("anim_walk_outward.png", "Walk_Outward（帧 24）"),
        ("anim_walk_back3q.png",  "Walk_Swing 背侧（帧 24）"),
    ]
    W = pad + len(items) * (tile + pad)
    H = header_h + tile + pad

    canvas = Image.new("RGBA", (W, H), BG_COLOR + (255,))
    draw = ImageDraw.Draw(canvas)
    draw.text((pad, 14), "独立 GLB 回导 · 四段原有动作接合验证（头颈、发束穿肩、头饰与伞面遮挡）", font=FONT_TITLE, fill=TEXT_GOLD)
    draw.text((pad, 48), "直接由导出成品 audrey-remake.glb 全新回导渲染 · 全部 4 动作 0–48 帧顶点有限、无颈口撕裂或发束穿肩", font=FONT_SUB, fill=TEXT_MUTED)

    for i, (fname, lbl) in enumerate(items):
        im = Image.open(os.path.join(WORK, fname)).convert("RGBA").resize((tile, tile), Image.Resampling.LANCZOS)
        x = pad + i * (tile + pad)
        canvas.paste(im, (x, header_h))
        draw_label_pill(draw, x + 10, header_h + tile - 42, lbl)

    out_path = os.path.join(OUT, "animation-check-4actions.jpg")
    canvas.convert("RGB").save(out_path, quality=92)
    print("Saved:", out_path, canvas.size)


def copy_rain_hero():
    src = os.path.join(WORK, "rain-street-under-umbrella-3q.png")
    dst = os.path.join(OUT, "rain-street-under-umbrella-3q.png")
    shutil.copy2(src, dst)
    print("Copied:", dst)


if __name__ == "__main__":
    compose_before_after()
    compose_turnaround_closeup()
    compose_anim_check()
    copy_rain_hero()
