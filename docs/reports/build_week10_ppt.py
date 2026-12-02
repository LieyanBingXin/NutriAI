# -*- coding: utf-8 -*-
"""Build NutriAI 第十周汇报 PPT — 功能全景展示（手机端 + 电脑端）.

Style: carries over Week 9's "Editorial Wellness" system
(paper #F7F4EC / forest #173D2E / clay #B86B4B, Georgia + YaHei, corner-mark slots).

Placeholders are sized to the real capture ratios:
  desktop 2560x1440 -> 16:9   (w/h = 1.7778)
  phone   1260x2800 -> 9:20   (w/h = 0.45)
"""
import os

from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR, MSO_AUTO_SIZE
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.oxml.ns import qn
from lxml.etree import SubElement

# ------------------------------------------------------------------ palette
PAPER   = RGBColor(0xF7, 0xF4, 0xEC)
INK     = RGBColor(0x18, 0x21, 0x1B)
FOREST  = RGBColor(0x17, 0x3D, 0x2E)
MOSS    = RGBColor(0x2F, 0x65, 0x4E)
BODY    = RGBColor(0x6D, 0x7A, 0x70)
MUTED   = RGBColor(0x93, 0x9C, 0x93)
CLAY    = RGBColor(0xB8, 0x6B, 0x4B)
PALE    = RGBColor(0xA9, 0xC0, 0xAD)
WASH    = RGBColor(0xE8, 0xEF, 0xE6)
RULE    = RGBColor(0xDE, 0xD8, 0xCA)
FRAME   = RGBColor(0xCF, 0xC7, 0xB5)
TICK    = RGBColor(0xC0, 0xB6, 0xA0)
FAINT   = RGBColor(0xB5, 0xAE, 0x9F)
DARK    = RGBColor(0x12, 0x16, 0x0F)
WHITE   = RGBColor(0xFF, 0xFF, 0xFF)

YH  = "Microsoft YaHei"
GE  = "Georgia"

SW, SH = 13.333, 7.5
L, R = 0.75, 12.58
CW = R - L
TOTAL = 14

ICON = r"D:\Web_JavaWork\NutriAI\backend\src\main\resources\static\icons\icon-512.png"

prs = Presentation()
prs.slide_width = Inches(SW)
prs.slide_height = Inches(SH)
BLANK = prs.slide_layouts[6]


# ------------------------------------------------------------------ helpers
def new_slide(bg=PAPER):
    s = prs.slides.add_slide(BLANK)
    s.background.fill.solid()
    s.background.fill.fore_color.rgb = bg
    return s


def _strip_style(shp):
    """Drop theme style refs + effects so nothing inherits a drop shadow."""
    el = shp._element
    style = el.find(qn("p:style"))
    if style is not None:
        el.remove(style)
    try:
        shp.shadow.inherit = False
    except Exception:
        pass


def _style_run(r, size, bold, color, font, italic=False):
    f = r.font
    f.size = Pt(size)
    f.bold = bold
    f.italic = italic
    f.color.rgb = color
    f.name = font
    rPr = r._r.get_or_add_rPr()
    ea = rPr.find(qn("a:ea"))
    if ea is None:
        ea = SubElement(rPr, qn("a:ea"))
    ea.set("typeface", font)


def tbox(slide, x, y, w, h, anchor=MSO_ANCHOR.TOP):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.auto_size = MSO_AUTO_SIZE.NONE
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    tf.vertical_anchor = anchor
    return tf


def text(slide, x, y, w, h, s, size=9, bold=False, color=BODY, font=YH,
         align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, spacing=1.25):
    tf = tbox(slide, x, y, w, h, anchor)
    for i, line in enumerate(s.split("\n")):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = spacing
        r = p.add_run()
        r.text = line
        _style_run(r, size, bold, color, font)
    return tf


def rich(slide, x, y, w, h, paras, anchor=MSO_ANCHOR.TOP):
    tf = tbox(slide, x, y, w, h, anchor)
    for i, spec in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = spec.get("align", PP_ALIGN.LEFT)
        p.line_spacing = spec.get("spacing", 1.25)
        if spec.get("after") is not None:
            p.space_after = Pt(spec["after"])
        for t, kw in spec["runs"]:
            r = p.add_run()
            r.text = t
            _style_run(r, kw.get("size", 9), kw.get("bold", False),
                       kw.get("color", BODY), kw.get("font", YH))
    return tf


def box(slide, x, y, w, h, fill=None, line=None, lw=0.75, dash=None,
        radius=None, shape=MSO_SHAPE.RECTANGLE):
    shp = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    _strip_style(shp)
    if fill is None:
        shp.fill.background()
    else:
        shp.fill.solid()
        shp.fill.fore_color.rgb = fill
    if line is None:
        shp.line.fill.background()
    else:
        shp.line.color.rgb = line
        shp.line.width = Pt(lw)
        if dash is not None:
            shp.line.dash_style = dash
    if radius is not None and shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        shp.adjustments[0] = radius
    shp.text_frame.word_wrap = True
    return shp


def hline(slide, x1, x2, y, color=RULE, lw=0.75):
    c = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y),
                                   Inches(x2), Inches(y))
    _strip_style(c)
    c.line.color.rgb = color
    c.line.width = Pt(lw)
    return c


def vline(slide, x, y1, y2, color=RULE, lw=0.75):
    c = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x), Inches(y1),
                                   Inches(x), Inches(y2))
    _strip_style(c)
    c.line.color.rgb = color
    c.line.width = Pt(lw)
    return c


def header(slide, num, section, title, page, lead=None, title_size=27):
    text(slide, L, 0.48, 7.40, 0.25, f"{num:02d} / {section}", 8.5, True, MOSS,
         font=GE, spacing=1.0)
    text(slide, L, 0.78, 11.85, 0.62, title, title_size, True, INK, spacing=1.05)
    hline(slide, L, R, 1.52, RULE)
    if lead:
        text(slide, L, 1.60, 11.0, 0.26, lead, 9.0, False, BODY, spacing=1.15)
    footer(slide, page)


def footer(slide, page):
    text(slide, L, 7.13, 5.00, 0.20, "NUTRIAI  /  WEEK 10", 7.2, False, MUTED,
         font=GE, spacing=1.0)
    text(slide, 11.90, 7.13, 0.68, 0.20, f"{page:02d}", 7.2, False, MUTED,
         font=GE, align=PP_ALIGN.RIGHT, spacing=1.0)


def ticks(slide, x, y, w, h, color=TICK, t=0.20, lw=1.0):
    for cx, cy, dx, dy in ((x, y, 1, 1), (x + w, y, -1, 1),
                           (x, y + h, 1, -1), (x + w, y + h, -1, -1)):
        hline(slide, cx, cx + dx * t, cy, color, lw)
        vline(slide, cx, cy, cy + dy * t, color, lw)


def shot_slot(slide, x, y, w, h, spec, fname, label="＋  截图位"):
    """Desktop 16:9 area: corner marks + centred caption, no fill."""
    ticks(slide, x, y, w, h)
    cy = y + h / 2
    text(slide, x, cy - 0.34, w, 0.24, label, 9.6, True, BODY,
         align=PP_ALIGN.CENTER, spacing=1.0)
    text(slide, x, cy - 0.04, w, 0.20, spec, 7.4, False, MUTED, font=GE,
         align=PP_ALIGN.CENTER, spacing=1.0)
    text(slide, x, cy + 0.18, w, 0.18, fname, 7.0, False, FAINT, font=GE,
         align=PP_ALIGN.CENTER, spacing=1.0)


def phone_slot(slide, x, y, w, h, spec, fname, label="＋  截图位"):
    """Phone 9:20 area: rounded device outline + centred caption."""
    box(slide, x, y, w, h, fill=None, line=FRAME, lw=1.0,
        shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.055)
    cy = y + h / 2
    text(slide, x, cy - 0.34, w, 0.22, label, 9.0, True, BODY,
         align=PP_ALIGN.CENTER, spacing=1.0)
    text(slide, x, cy - 0.06, w, 0.20, spec, 7.2, False, MUTED, font=GE,
         align=PP_ALIGN.CENTER, spacing=1.0)
    text(slide, x, cy + 0.14, w, 0.18, fname, 6.8, False, FAINT, font=GE,
         align=PP_ALIGN.CENTER, spacing=1.0)


def video_slot(slide, x, y, w, h, spec, fname, label="演示视频位", play=0.64,
               radius=0.012):
    """Dark screen + play glyph + caption. Drop the MP4 exactly on top."""
    box(slide, x, y, w, h, fill=DARK, radius=radius,
        shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    d = play
    cx, cy = x + w / 2, y + h / 2 - 0.16
    box(slide, cx - d / 2, cy - d / 2, d, d, fill=None, line=PAPER, lw=1.0,
        shape=MSO_SHAPE.OVAL)
    tri = slide.shapes.add_shape(MSO_SHAPE.ISOSCELES_TRIANGLE,
                                 Inches(cx - d * 0.16), Inches(cy - d * 0.20),
                                 Inches(d * 0.34), Inches(d * 0.38))
    _strip_style(tri)
    tri.rotation = 90
    tri.fill.solid()
    tri.fill.fore_color.rgb = PAPER
    tri.line.fill.background()

    text(slide, x, cy + d / 2 + 0.16, w, 0.24, label, 9.4, True, PAPER,
         align=PP_ALIGN.CENTER, spacing=1.0)
    text(slide, x, cy + d / 2 + 0.42, w, 0.20, spec, 7.4, False, PALE, font=GE,
         align=PP_ALIGN.CENTER, spacing=1.0)
    text(slide, x, cy + d / 2 + 0.62, w, 0.18, fname, 7.0, False,
         RGBColor(0x7C, 0x86, 0x76), font=GE, align=PP_ALIGN.CENTER, spacing=1.0)


def bullets2(slide, x, y, items, size=8.2, colw=3.93, rowh=0.30):
    for i, t in enumerate(items):
        col, row = i // 2, i % 2
        bx, by = x + col * colw, y + row * rowh
        text(slide, bx, by - 0.02, 0.16, 0.22, "·", size + 1.2, True, CLAY,
             spacing=1.0)
        text(slide, bx + 0.17, by, 3.55, 0.22, t, size, False, BODY, spacing=1.0)


# ================================================================ 1 · cover
s = new_slide(PAPER)
s.shapes.add_picture(ICON, Inches(L), Inches(0.55), Inches(0.55), Inches(0.55))
text(s, 1.45, 0.60, 4.00, 0.30, "NutriAI", 17, True, FOREST, font=GE, spacing=1.0)
text(s, 1.45, 0.88, 4.00, 0.20, "NUTRITION  STUDIO", 6.8, False, MUTED, font=GE,
     spacing=1.0)

text(s, L, 1.62, 7.40, 0.24, "PRODUCT  WALKTHROUGH   /   WEEK 10", 8.8, True,
     MOSS, font=GE, spacing=1.0)
text(s, L, 1.94, 7.40, 1.00, "智能营养管家", 46, True, INK, spacing=1.0)
text(s, L, 3.02, 7.20, 0.40, "功能全景展示   ·   手机端 + 电脑端", 17, False, MOSS,
     spacing=1.0)
text(s, L, 3.62, 6.90, 0.60,
     "同一套功能、同一套数据：手机随手记，电脑慢慢看。", 11.5, False, BODY,
     spacing=1.45)
hline(s, L, 7.70, 5.95, RULE)
text(s, L, 6.10, 4.60, 0.24, "2026-11-25   |   第十周汇报", 9.2, False, INK,
     font=GE, spacing=1.0)
text(s, L, 6.42, 5.20, 0.22,
     "FOUR SECTIONS   ·   TWELVE SCREENS   ·   FIVE CLIPS", 7.8, False, MUTED,
     font=GE, spacing=1.0)

# right motif: the two real aspect ratios, drawn as outlines
box(s, 8.05, 0.95, 4.05, 2.278, fill=None, line=FRAME, lw=1.0,
    shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.025)
text(s, 8.05, 3.31, 3.20, 0.20, "2560 × 1440   ·   DESKTOP", 6.6, False, MUTED,
     font=GE, spacing=1.0)
box(s, 8.05, 3.62, 1.34, 2.978, fill=None, line=FOREST, lw=1.0,
    shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.16)
text(s, 8.05, 6.68, 3.20, 0.20, "1260 × 2800   ·   MOBILE", 6.6, False, MUTED,
     font=GE, spacing=1.0)

text(s, 9.78, 3.72, 2.80, 0.22, "TWO  DEVICES   /   ONE  DATASET", 7.2, False,
     MUTED, font=GE, spacing=1.0)
text(s, 9.78, 3.98, 2.85, 0.40, "两个屏幕，", 20, True, FOREST, spacing=1.0)
text(s, 9.78, 4.36, 2.85, 0.40, "一套数据。", 20, True, FOREST, spacing=1.0)
text(s, 9.78, 4.92, 2.60, 0.60, "手机随手记，电脑慢慢看。", 8.6, False, BODY,
     spacing=1.4)

# ================================================================ 2 · overview
s = new_slide(PAPER)
header(s, 1, "OVERVIEW", "功能全景：四大分区", 2,
       lead="同一套功能，手机随手记，电脑慢慢看 —— 先看全景，再逐个走一遍。")

parts = [
    ("01", "智能对话", "AI 助手：对话推荐 / 食物识别 / 待确认动作卡"),
    ("02", "健康记录", "食物日记 + AI 教练 / 饮水记录 / 体重追踪"),
    ("03", "数据洞察", "我的看板（今日营养）/ AI 健康周报"),
    ("04", "个人中心", "画像 & 推荐 / 收藏食谱 / 食谱本 / 推荐历史"),
]
for i, (num, name, sub) in enumerate(parts):
    y = 1.98 + i * 1.08
    text(s, L, y + 0.02, 0.45, 0.24, num, 9.5, True, CLAY, font=GE, spacing=1.0)
    text(s, 1.32, y - 0.05, 4.20, 0.32, name, 14, True, INK, spacing=1.0)
    text(s, 1.32, y + 0.32, 4.45, 0.40, sub, 8.6, False, BODY, spacing=1.35)
    hline(s, L, 5.80, y + 0.96, RULE)

shot_slot(s, 6.30, 1.98, 6.28, 3.533, "2560 × 1440   ·   16:9",
          "overview-desktop.png")

box(s, 6.30, 5.72, 6.28, 1.12, fill=WASH)
text(s, 6.55, 5.86, 5.80, 0.20, "演示方式", 7.2, True, MOSS, font=GE, spacing=1.0)
text(s, 6.55, 6.08, 5.75, 0.64,
     "每个功能一页：左边电脑、右边手机，同页对照；每个分区再留一页放演示视频。",
     8.6, False, FOREST, spacing=1.45)

# ================================================================ 3 · install
s = new_slide(PAPER)
header(s, 2, "INSTALL", "扫码装 App，不用应用商店", 3,
       lead="安卓直装：下载 APK → 安装 → 打开即用，不用过应用商店审核。")

steps = [
    ("01", "下载 APK", "扫码，或用手机浏览器打开下载页"),
    ("02", "允许安装", "首次安装需在系统设置里允许「未知来源」"),
    ("03", "安装并打开", "桌面出现 NutriAI 图标，点开即用"),
    ("04", "登录", "与网页 / PWA 同一套账号与数据"),
    ("05", "进入首页", "底部导航 5 个入口，点哪进哪"),
]
for i, (num, name, desc) in enumerate(steps):
    y = 1.96 + i * 0.66
    text(s, L, y + 0.02, 0.42, 0.22, num, 8.6, True, CLAY, font=GE, spacing=1.0)
    text(s, 1.28, y - 0.02, 1.60, 0.26, name, 10.2, True, INK, spacing=1.0)
    text(s, 2.92, y, 5.10, 0.24, desc, 8.4, False, BODY, spacing=1.0)
    hline(s, L, 8.10, y + 0.56, RULE)

box(s, L, 5.42, 7.35, 1.06, fill=WASH)
s.shapes.add_picture(ICON, Inches(0.98), Inches(5.63), Inches(0.62), Inches(0.62))
text(s, 1.78, 5.54, 6.10, 0.40,
     "同一个后端、同一套数据：手机上记的，电脑刷新就能看到。", 8.6, False, FOREST,
     spacing=1.2)
text(s, 1.78, 5.94, 6.10, 0.36,
     "也可以先用 PWA「添加到主屏幕」，再决定装不装 APK。", 8.2, False, BODY,
     spacing=1.2)

video_slot(s, 9.30, 1.70, 2.34, 5.20, "1260 × 2800   ·   9:20",
           "install-phone.mp4", label="手机录屏位", play=0.52, radius=0.05)

# ================================================================ 4 · assistant
s = new_slide(PAPER)
header(s, 3, "ASSISTANT", "说人话，就能记、能问、能推荐", 4)
shot_slot(s, L, 1.72, 7.95, 4.472, "2560 × 1440   ·   16:9",
          "assistant-desktop.png")
phone_slot(s, 9.30, 1.72, 2.34, 5.20, "1260 × 2800   ·   9:20",
           "assistant-phone.png")
bullets2(s, L, 6.34, [
    "一句话记体重、记饮食、问推荐",
    "流式输出，回复逐字出现",
    "待确认动作卡：确认后才落库",
    "描述食材 → 结构化营养数据",
])

# ================================================================ 5 · demo 1
s = new_slide(PAPER)
header(s, 4, "DEMO", "演示 · 智能对话", 5)
text(s, L, 1.60, 11.80, 0.22,
     "① 说「体重 68.2kg」→ 待确认 → 确认落库　　② 问「今晚吃什么」→ 流式推荐　　"
     "③ 拖看板标签到输入框 → 发给 AI", 8.0, False, BODY, spacing=1.0)
video_slot(s, L, 1.88, 8.95, 5.034, "2560 × 1440   ·   16:9",
           "demo-assistant-desktop.mp4")
video_slot(s, 10.08, 1.88, 2.30, 5.111, "1260 × 2800   ·   9:20",
           "demo-assistant-phone.mp4", label="手机录屏位", radius=0.05)

# ================================================================ 6 · diary
s = new_slide(PAPER)
header(s, 5, "DIARY", "每一餐都记下来，教练实时点评", 6)
shot_slot(s, L, 1.72, 7.95, 4.472, "2560 × 1440   ·   16:9", "diary-desktop.png")
phone_slot(s, 9.30, 1.72, 2.34, 5.20, "1260 × 2800   ·   9:20",
           "diary-phone.png")
bullets2(s, L, 6.34, [
    "早 / 午 / 晚 / 加餐，带份量记录",
    "描述「鸡蛋 + 牛奶」自动解析",
    "AI 教练：热量与建议，随问随答",
    "当日汇总：四大营养素达标进度",
])

# ================================================================ 7 · water
s = new_slide(PAPER)
header(s, 6, "WATER", "同一天多次喝水，自动累加", 7)
shot_slot(s, L, 1.72, 7.95, 4.472, "2560 × 1440   ·   16:9", "water-desktop.png")
phone_slot(s, 9.30, 1.72, 2.34, 5.20, "1260 × 2800   ·   9:20",
           "water-phone.png")
bullets2(s, L, 6.34, [
    "输入饮水量，同一天自动累加不覆盖",
    "今日量 / 目标 2000ml / 达成百分比",
    "近 N 天饮水曲线，一眼看趋势",
    "说「喝了 300ml 水」直接落库",
])

# ================================================================ 8 · weight
s = new_slide(PAPER)
header(s, 7, "WEIGHT", "记一次体重，看 180 天趋势", 8)
shot_slot(s, L, 1.72, 7.95, 4.472, "2560 × 1440   ·   16:9", "weight-desktop.png")
phone_slot(s, 9.30, 1.72, 2.34, 5.20, "1260 × 2800   ·   9:20",
           "weight-phone.png")
bullets2(s, L, 6.34, [
    "日期 + 体重，历史列表可增删改",
    "近 180 天曲线；空数据有占位提示",
    "当前体重 / 起始体重 / 变化量",
    "说「体重 68.2kg」也能记",
])

# ================================================================ 9 · demo 2
s = new_slide(PAPER)
header(s, 8, "DEMO", "演示 · 健康记录", 9)
text(s, L, 1.60, 11.80, 0.22,
     "① 记一顿早餐 → 达标进度更新　　② 记 300ml 水 → 统计自动累加　　"
     "③ 记一次体重 → 曲线随之更新", 8.0, False, BODY, spacing=1.0)
video_slot(s, L, 1.88, 8.95, 5.034, "2560 × 1440   ·   16:9",
           "demo-diary-desktop.mp4")
video_slot(s, 10.08, 1.88, 2.30, 5.111, "1260 × 2800   ·   9:20",
           "demo-diary-phone.mp4", label="手机录屏位", radius=0.05)

# ================================================================ 10 · insights
s = new_slide(PAPER)
header(s, 9, "INSIGHTS", "把零散记录，聚成「今天」和「这一周」", 10)
shot_slot(s, L, 1.72, 7.95, 4.472, "2560 × 1440   ·   16:9",
          "insights-desktop.png")
phone_slot(s, 9.30, 1.72, 2.34, 5.20, "1260 × 2800   ·   9:20",
           "insights-phone.png")
bullets2(s, L, 6.34, [
    "玻璃卡：今日热量与四大营养素",
    "AI Note：当日一句话营养点评",
    "周报：饮食 / 体重 / 饮水聚合成一封",
    "AI 未配置时，本地规则兜底",
])

# ================================================================ 11 · demo 3
s = new_slide(PAPER)
header(s, 10, "DEMO", "演示 · 数据洞察", 11)
text(s, L, 1.60, 11.80, 0.22,
     "① 看板玻璃卡：今日四项数据与目标对比　　② 点「生成本周报告」→ 一封可读的周报　　"
     "③ 没配 AI 时走本地兜底", 8.0, False, BODY, spacing=1.0)
video_slot(s, L, 1.88, 8.95, 5.034, "2560 × 1440   ·   16:9",
           "demo-insights-desktop.mp4")
video_slot(s, 10.08, 1.88, 2.30, 5.111, "1260 × 2800   ·   9:20",
           "demo-insights-phone.mp4", label="手机录屏位", radius=0.05)

# ================================================================ 12 · profile
s = new_slide(PAPER)
header(s, 11, "PROFILE", "画像、收藏、食谱本：一个人的健康档案", 12)
shot_slot(s, L, 1.72, 7.95, 4.472, "2560 × 1440   ·   16:9",
          "profile-desktop.png")
phone_slot(s, 9.30, 1.72, 2.34, 5.20, "1260 × 2800   ·   9:20",
           "profile-phone.png")
bullets2(s, L, 6.34, [
    "画像 & 推荐：AI 推荐的依据",
    "收藏食谱：喜欢的随手存下来",
    "食谱本：分组归档，可展开查看",
    "推荐历史：过往推荐可回溯",
])

# ================================================================ 13 · demo 4
s = new_slide(PAPER)
header(s, 12, "DEMO", "演示 · 个人中心", 13)
text(s, L, 1.60, 11.80, 0.22,
     "①「更多」→ 画像 → 编辑保存　　② 收藏一道食谱 → 食谱本里查看　　"
     "③ 推荐历史回溯任意一条", 8.0, False, BODY, spacing=1.0)
video_slot(s, L, 1.88, 8.95, 5.034, "2560 × 1440   ·   16:9",
           "demo-profile-desktop.mp4")
video_slot(s, 10.08, 1.88, 2.30, 5.111, "1260 × 2800   ·   9:20",
           "demo-profile-phone.mp4", label="手机录屏位", radius=0.05)

# ================================================================ 14 · mobile
s = new_slide(PAPER)
header(s, 13, "MOBILE", "手机上，它是一个 App", 14)

rows = [
    ("01", "底部导航", "AI 助手 · 看板 · 体重 · 饮水 · 日记，五个主入口 +「更多」抽屉"),
    ("02", "「更多」抽屉", "画像 · 历史 · 收藏 · 食谱本 · 周报 · 切换主题 · 退出"),
    ("03", "PWA", "添加到主屏幕，离线外壳 + 图标，弱网也能打开"),
    ("04", "深色模式", "全局一套，切换不闪白"),
]
for i, (num, name, desc) in enumerate(rows):
    y = 1.92 + i * 0.78
    text(s, L, y + 0.04, 0.42, 0.22, num, 8.6, True, CLAY, font=GE, spacing=1.0)
    text(s, 1.28, y, 2.30, 0.26, name, 10.6, True, INK, spacing=1.0)
    text(s, 1.28, y + 0.28, 5.70, 0.40, desc, 8.4, False, BODY, spacing=1.3)
    hline(s, L, 7.10, y + 0.70, RULE)

text(s, L, 5.40, 6.40, 0.40, "手机随手记 + 电脑慢慢看 + AI 帮你算。", 19, True,
     FOREST, spacing=1.1)
text(s, L, 5.94, 6.30, 0.26, "同一套数据，两种设备。", 9.0, False, BODY,
     spacing=1.0)
text(s, L, 6.36, 6.30, 0.22, "NutriAI  ·  Week 10  ·  2026-11-25", 7.6, False,
     MUTED, font=GE, spacing=1.0)

phone_slot(s, 7.75, 1.70, 2.28, 5.067, "1260 × 2800", "mobile-light.png",
           label="＋  浅色截图")
phone_slot(s, 10.22, 1.70, 2.28, 5.067, "1260 × 2800", "mobile-dark.png",
           label="＋  深色截图")
text(s, 7.75, 6.84, 2.28, 0.20, "底部导航 + 安全区", 7.4, False, MUTED,
     align=PP_ALIGN.CENTER, spacing=1.0)
text(s, 10.22, 6.84, 2.28, 0.20, "同一套版式，不闪白", 7.4, False, MUTED,
     align=PP_ALIGN.CENTER, spacing=1.0)

# ------------------------------------------------------------------ notes
NOTES = [
    "封面。右侧两个线框就是本次素材的两个真实比例：桌面 16:9（2560×1440）、手机 9:20（1260×2800）。",
    "素材：overview-desktop.png —— 桌面端首页 Hero（含四大分区入口），2560×1440。\n"
    "插入后拖到四角标记内，16:9 会自动贴合。",
    "素材：install-phone.mp4 —— 手机录屏，1260×2800 竖屏（9:20）。\n"
    "内容：APK 下载 → 允许安装 → 安装 → 登录 → 首页。\n"
    "插入：选中右侧深色框 → 插入 → 视频 → 此设备，拖动四角对准框边。",
    "素材：assistant-desktop.png（2560×1440，16:9）+ assistant-phone.png（1260×2800，9:20）。\n"
    "左电脑、右手机，同页对照。",
    "素材：demo-assistant-desktop.mp4（16:9）与 demo-assistant-phone.mp4（9:20）。\n"
    "两个位只需用其中一个；另一个可留空或删掉。",
    "素材：diary-desktop.png + diary-phone.png。",
    "素材：water-desktop.png + water-phone.png。",
    "素材：weight-desktop.png + weight-phone.png。",
    "素材：demo-diary-desktop.mp4（16:9）/ demo-diary-phone.mp4（9:20），二选一。",
    "素材：insights-desktop.png + insights-phone.png（看板玻璃卡 / 周报）。",
    "素材：demo-insights-desktop.mp4 / demo-insights-phone.mp4，二选一。",
    "素材：profile-desktop.png + profile-phone.png（画像 / 收藏 / 食谱本）。",
    "素材：demo-profile-desktop.mp4 / demo-profile-phone.mp4，二选一。\n"
    "收尾：手机随手记 + 电脑慢慢看 + AI 帮你算。",
    "素材：mobile-light.png（浅色 · 底部导航）与 mobile-dark.png（深色），均为 1260×2800 竖屏。",
]
for slide, note in zip(prs.slides, NOTES):
    slide.notes_slide.notes_text_frame.text = note

# ------------------------------------------------------------------ save
out = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                   "NutriAI_Week10_Report.pptx")
prs.save(out)
print("saved:", out)
print("slides:", len(prs.slides))
