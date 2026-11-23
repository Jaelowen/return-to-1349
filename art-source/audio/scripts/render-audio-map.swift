import Foundation
import AppKit
import CoreGraphics

let repoRoot = URL(fileURLWithPath: "/Users/jaelowen/Downloads/code/return-to-1349")
let collisionURL = repoRoot.appendingPathComponent("character-miniprogram/src/sub-pack-2/roam/assets/backlund-collision.json")
let manifestURL = repoRoot.appendingPathComponent("art-source/audio/manifest.json")
let outputURL = URL(fileURLWithPath: "/Users/jaelowen/Downloads/return-to-1349-audio-map.png")

struct Solid: Decodable {
    let name: String
    let top: Double
    let points: [[Double]]
    let toggleable: Bool?
}

struct CollisionData: Decodable {
    let solids: [Solid]
    let floors: [[Double]]
}

struct PlaybackInfo: Decodable {
    let mode: String?
    let triggerDistance: Double?
    let maxDistance: Double?
}

struct AudioItem: Decodable {
    let id: String
    let category: String
    let title: String
    let position: [Double]
    let playback: PlaybackInfo?
}

struct Manifest: Decodable {
    let items: [AudioItem]
}

let collision = try JSONDecoder().decode(CollisionData.self, from: Data(contentsOf: collisionURL))
let manifest = try JSONDecoder().decode(Manifest.self, from: Data(contentsOf: manifestURL))

// Canvas dimensions: left map panel + right directory/legend panel
let canvasW = 2600
let canvasH = 2000
let mapRect = CGRect(x: 60, y: 110, width: 1760, height: 1810)
let panelX: CGFloat = 1855
let panelW: CGFloat = 685

// World bounds in Three.js XZ: X east [-56, +54], Z south [-84, +64] (North = -Z = top of map)
let minX = -56.0, maxX = 54.0   // span 110 m
let minZ = -84.0, maxZ = 64.0   // span 148 m

let scaleX = Double(mapRect.width) / (maxX - minX)
let scaleZ = Double(mapRect.height) / (maxZ - minZ)
let scale = min(scaleX, scaleZ)
let drawW = (maxX - minX) * scale
let drawH = (maxZ - minZ) * scale
let mapOriginX = Double(mapRect.minX) + (Double(mapRect.width) - drawW) * 0.5
let mapOriginY = Double(mapRect.minY) + (Double(mapRect.height) - drawH) * 0.5

// Note: CoreGraphics y=0 is bottom, y=canvasH is top.
// North is -Z -> top of map (larger CG y); South is +Z -> bottom of map (smaller CG y).
func worldToCG(_ x: Double, _ z: Double) -> CGPoint {
    let px = mapOriginX + (x - minX) * scale
    let py = mapOriginY + (maxZ - z) * scale
    return CGPoint(x: px, y: py)
}

func rgba(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat, _ a: CGFloat = 1.0) -> CGColor {
    CGColor(srgbRed: r / 255.0, green: g / 255.0, blue: b / 255.0, alpha: a)
}

let colorSpace = CGColorSpace(name: CGColorSpace.sRGB)!
let ctx = CGContext(
    data: nil,
    width: canvasW,
    height: canvasH,
    bitsPerComponent: 8,
    bytesPerRow: 0,
    space: colorSpace,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
)!

ctx.setAllowsAntialiasing(true)
ctx.setShouldAntialias(true)

// Helper for drawing text with NSAttributedString in CoreGraphics context
func drawText(_ text: String, at pt: CGPoint, size: CGFloat, weight: NSFont.Weight = .medium, color: NSColor, align: NSTextAlignment = .left, maxWidth: CGFloat = 600) {
    let nsCtx = NSGraphicsContext(cgContext: ctx, flipped: false)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = nsCtx
    let font = NSFont(name: weight == .bold ? "PingFangSC-Semibold" : "PingFangSC-Regular", size: size)
        ?? NSFont.systemFont(ofSize: size, weight: weight)
    let para = NSMutableParagraphStyle()
    para.alignment = align
    let attrs: [NSAttributedString.Key: Any] = [
        .font: font,
        .foregroundColor: color,
        .paragraphStyle: para,
    ]
    let str = NSAttributedString(string: text, attributes: attrs)
    let bounds = str.boundingRect(with: CGSize(width: maxWidth, height: 200), options: [.usesLineFragmentOrigin])
    var drawX = pt.x
    if align == .center { drawX -= bounds.width * 0.5 }
    else if align == .right { drawX -= bounds.width }
    str.draw(in: CGRect(x: drawX, y: pt.y - bounds.height * 0.5, width: ceil(bounds.width) + 4, height: ceil(bounds.height) + 4))
    NSGraphicsContext.restoreGraphicsState()
}

func fillRoundedRect(_ rect: CGRect, radius: CGFloat, fill: CGColor, stroke: CGColor? = nil, lineWidth: CGFloat = 1.5) {
    let path = CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil)
    ctx.addPath(path)
    ctx.setFillColor(fill)
    ctx.fillPath()
    if let s = stroke {
        ctx.addPath(path)
        ctx.setStrokeColor(s)
        ctx.setLineWidth(lineWidth)
        ctx.strokePath()
    }
}

// 1. Background
ctx.setFillColor(rgba(16, 22, 30))
ctx.fill(CGRect(x: 0, y: 0, width: canvasW, height: canvasH))

// Map viewport frame
let activeMapFrame = CGRect(x: mapOriginX, y: mapOriginY, width: drawW, height: drawH)
fillRoundedRect(activeMapFrame.insetBy(dx: -8, dy: -8), radius: 14, fill: rgba(21, 29, 39), stroke: rgba(65, 84, 108), lineWidth: 2)

// Clip to map area
ctx.saveGState()
ctx.clip(to: activeMapFrame)

// Subtle 10m world grid
ctx.setStrokeColor(rgba(42, 54, 70, 0.45))
ctx.setLineWidth(1.0)
for gx in stride(from: -50.0, through: 50.0, by: 10.0) {
    let p0 = worldToCG(gx, minZ), p1 = worldToCG(gx, maxZ)
    ctx.move(to: p0); ctx.addLine(to: p1); ctx.strokePath()
}
for gz in stride(from: -80.0, through: 60.0, by: 10.0) {
    let p0 = worldToCG(minX, gz), p1 = worldToCG(maxX, gz)
    ctx.move(to: p0); ctx.addLine(to: p1); ctx.strokePath()
}

// 2. Render real walkable floor triangles from backlund-collision.json
// Elevation layers: road ~0.0, pavement ~0.16, cathedral steps/nave ~0.80, sanctuary dais ~1.12
for tri in collision.floors {
    let y = tri[1]
    let p0 = worldToCG(tri[0], tri[2])
    let p1 = worldToCG(tri[3], tri[5])
    let p2 = worldToCG(tri[6], tri[8])
    if y >= 1.05 {
        ctx.setFillColor(rgba(72, 62, 92, 0.92))       // Sanctuary dais (1.12m)
    } else if y >= 0.45 {
        ctx.setFillColor(rgba(52, 56, 78, 0.90))       // Cathedral nave/steps (0.80m)
    } else if y >= 0.10 {
        ctx.setFillColor(rgba(55, 67, 81, 0.78))       // Stone pavement & plaza (0.16m)
    } else {
        ctx.setFillColor(rgba(39, 49, 61, 0.95))       // Cobblestone road (0.00m)
    }
    ctx.move(to: p0); ctx.addLine(to: p1); ctx.addLine(to: p2); ctx.closePath()
    ctx.fillPath()
}

// Highlight Cathedral interior zone (H01) subtly
let hallTL = worldToCG(-10.6, -78.8)
let hallBR = worldToCG(10.6, -47.0)
let hallRect = CGRect(x: hallTL.x, y: hallBR.y, width: hallBR.x - hallTL.x, height: hallTL.y - hallBR.y)
ctx.setFillColor(rgba(130, 108, 210, 0.14))
ctx.fill(hallRect)
ctx.setStrokeColor(rgba(168, 145, 245, 0.55))
ctx.setLineWidth(2.0)
ctx.setLineDash(phase: 0, lengths: [8, 6])
ctx.stroke(hallRect)
ctx.setLineDash(phase: 0, lengths: [])

// 3. Render real building & cathedral solids from backlund-collision.json
for solid in collision.solids {
    guard solid.points.count >= 3 else { continue }
    let isDoor = solid.toggleable == true
    let isRailing = solid.name.lowercased().contains("railing") || solid.top < 1.8
    let isCathedral = solid.name.contains("Cathedral") || solid.name.contains("Nave") || solid.name.contains("Sanctuary") || solid.name.contains("Portico") || solid.name.contains("Pew") || solid.name.contains("Altar") || solid.name.contains("Pulpit") || solid.name.contains("Confessional")

    if isDoor {
        ctx.setFillColor(rgba(235, 95, 95, 0.75))
        ctx.setStrokeColor(rgba(255, 160, 160, 0.95))
        ctx.setLineWidth(2.0)
    } else if isCathedral {
        ctx.setFillColor(isRailing ? rgba(36, 38, 54, 0.88) : rgba(20, 23, 34, 0.95))
        ctx.setStrokeColor(rgba(116, 128, 168, 0.65))
        ctx.setLineWidth(1.2)
    } else if isRailing {
        ctx.setFillColor(rgba(48, 56, 66, 0.72))
        ctx.setStrokeColor(rgba(96, 112, 130, 0.45))
        ctx.setLineWidth(0.8)
    } else {
        ctx.setFillColor(rgba(26, 33, 44, 0.96))
        ctx.setStrokeColor(rgba(88, 106, 128, 0.7))
        ctx.setLineWidth(1.2)
    }

    let first = worldToCG(solid.points[0][0], solid.points[0][1])
    ctx.move(to: first)
    for pt in solid.points.dropFirst() {
        ctx.addLine(to: worldToCG(pt[0], pt[1]))
    }
    ctx.closePath()
    ctx.drawPath(using: .fillStroke)
}

// 4. Landmark subtitles on map
let landmarks: [(String, Double, Double, CGFloat)] = [
    ("圣赛缪尔大教堂 · 大祈祷厅", 0.0, -64.5, 22),
    ("圣赛缪尔广场（无 C 线索）", -11.5, -42.5, 18),
    ("北巷", 0.0, -14.5, 18),
    ("拐角茶店", -8.0, 11.2, 17),
    ("22号 · 慈善基金会", -13.0, -15.5, 17),
    ("西主街", -36.5, 0.0, 20),
    ("东主街", 34.5, 0.0, 20),
    ("南巷", 0.0, 61.5, 19),
]
for (label, lx, lz, sz) in landmarks {
    drawText(label, at: worldToCG(lx, lz), size: sz, weight: .bold, color: NSColor(srgbRed: 0.74, green: 0.82, blue: 0.92, alpha: 0.78), align: .center)
}

// Highlight Saint Samuel Plaza C-clue quiet threshold (Z = -34.0 m)
do {
    let qL = worldToCG(-24.0, -34.0)
    let qR = worldToCG(24.0, -34.0)
    ctx.setStrokeColor(rgba(186, 156, 250, 0.65))
    ctx.setLineWidth(1.8)
    ctx.setLineDash(phase: 0, lengths: [7, 5])
    ctx.move(to: qL); ctx.addLine(to: qR); ctx.strokePath()
    ctx.setLineDash(phase: 0, lengths: [])
    drawText("广场 C 线索静默界 (Z=-34m)", at: CGPoint(x: qL.x - 10, y: qL.y + 12), size: 12.5, weight: .bold, color: NSColor(srgbRed: 0.80, green: 0.72, blue: 0.98, alpha: 0.85), align: .left)
}

// 5. Audible & trigger range rings (drawn behind pins so pins stay crisp)
for item in manifest.items {
    let cx = item.position[0], cz = item.position[2]
    let center = worldToCG(cx, cz)
    if item.category == "clue" {
        let r = CGFloat((item.playback?.triggerDistance ?? 6.5) * scale)
        ctx.setFillColor(rgba(245, 180, 65, 0.095))
        ctx.fillEllipse(in: CGRect(x: center.x - r, y: center.y - r, width: r * 2, height: r * 2))
        ctx.setStrokeColor(rgba(245, 180, 65, 0.50))
        ctx.setLineWidth(1.5)
        ctx.setLineDash(phase: 0, lengths: [6, 5])
        ctx.strokeEllipse(in: CGRect(x: center.x - r, y: center.y - r, width: r * 2, height: r * 2))
        ctx.setLineDash(phase: 0, lengths: [])
    } else if item.id == "A09" {
        let r = CGFloat((item.playback?.triggerDistance ?? 7.5) * scale)
        ctx.setFillColor(rgba(245, 180, 65, 0.085))
        ctx.fillEllipse(in: CGRect(x: center.x - r, y: center.y - r, width: r * 2, height: r * 2))
        ctx.setStrokeColor(rgba(245, 180, 65, 0.45))
        ctx.setLineWidth(1.4)
        ctx.setLineDash(phase: 0, lengths: [6, 5])
        ctx.strokeEllipse(in: CGRect(x: center.x - r, y: center.y - r, width: r * 2, height: r * 2))
        ctx.setLineDash(phase: 0, lengths: [])
    } else if item.id == "A09" {
        let r = CGFloat(16.0 * scale)
        ctx.setFillColor(rgba(78, 205, 196, 0.07))
        ctx.fillEllipse(in: CGRect(x: center.x - r, y: center.y - r, width: r * 2, height: r * 2))
        ctx.setStrokeColor(rgba(78, 205, 196, 0.45))
        ctx.setLineWidth(1.5)
        ctx.setLineDash(phase: 0, lengths: [6, 5])
        ctx.strokeEllipse(in: CGRect(x: center.x - r, y: center.y - r, width: r * 2, height: r * 2))
        ctx.setLineDash(phase: 0, lengths: [])
    }
}

// 6. Spawn point marker (-2.9, 14.0) + north arrow
let spawnPt = worldToCG(-2.9, 14.0)
ctx.setFillColor(rgba(82, 232, 145, 0.22))
ctx.fillEllipse(in: CGRect(x: spawnPt.x - 19, y: spawnPt.y - 19, width: 38, height: 38))
ctx.setFillColor(rgba(74, 222, 128))
ctx.setStrokeColor(rgba(15, 23, 32))
ctx.setLineWidth(2.5)
ctx.fillEllipse(in: CGRect(x: spawnPt.x - 9, y: spawnPt.y - 9, width: 18, height: 18))
ctx.strokeEllipse(in: CGRect(x: spawnPt.x - 9, y: spawnPt.y - 9, width: 18, height: 18))
// Small north direction arrow above spawn
ctx.setStrokeColor(rgba(74, 222, 128))
ctx.setLineWidth(2.5)
ctx.move(to: CGPoint(x: spawnPt.x, y: spawnPt.y + 11))
ctx.addLine(to: CGPoint(x: spawnPt.x, y: spawnPt.y + 30))
ctx.move(to: CGPoint(x: spawnPt.x - 6, y: spawnPt.y + 23))
ctx.addLine(to: CGPoint(x: spawnPt.x, y: spawnPt.y + 30))
ctx.addLine(to: CGPoint(x: spawnPt.x + 6, y: spawnPt.y + 23))
ctx.strokePath()

// 7. Hand-tuned non-overlapping label callout offsets (dx, dy in CG points) for all 24 items + Spawn
let shortTitles: [String: String] = [
    "A01": "拧湿衣",
    "A02": "抖湿衣",
    "A03": "翻单词册",
    "A04": "瓷杯落碟",
    "A05": "茶壶倒茶",
    "A06": "马匹踏石",
    "A07": "木窗闩",
    "A08": "木椅轻挪",
    "A09": "北巷风声(循环)",
    "A10": "广场鸽群",
    "C01": "黛西寻亲",
    "C02": "老科勒盼新年",
    "C03": "老科勒察觉雾",
    "C04": "火腿纸袋落地",
    "C05": "丽芙盘算生计",
    "C06": "丽芙嘱咐弗莱娅",
    "C07": "丽芙倒下",
    "C08": "丽芙交代藏钱",
    "C09": "学校疏散",
    "C10": "梦境人群",
    "D01": "双扇大门开启",
    "H01": "祈祷厅底声(循环)",
    "H02": "星辰点亮(未绑)",
    "H03": "圣坛余响(未绑)",
]

// Carefully placed callout anchor offsets so ZERO badges collide!
let labelOffsets: [String: (CGFloat, CGFloat)] = [
    // South Alley (west & east staggered cleanly)
    "A04": (-145, -34),
    "C05": (125, -8),
    "A01": (-145, 2),
    "A02": (125, -8),
    "C06": (-155, 6),
    "A03": (-145, -24),
    // Tea shop & Crossroads & East Main Street
    "A05": (-130, -34),
    "A06": (0, 58),
    "A07": (10, 62),
    "C02": (20, -60),
    "C03": (0, 62),
    "C04": (-30, -60),
    // West Main Street
    "C09": (-12, 54),
    "A08": (0, -62),
    "C07": (-10, 64),
    "C08": (18, -60),
    // North Lane -> Plaza -> Cathedral
    "C01": (-175, -12),
    "A09": (150, 8),
    "C10": (145, 0),
    "A10": (145, 0),
    "D01": (168, -6),
    "H01": (180, 0),
    "H02": (-175, 22),
    "H03": (175, -14),
]

// Spawn callout badge
do {
    let bx = spawnPt.x + 125
    let by = spawnPt.y + 38
    ctx.setStrokeColor(rgba(74, 222, 128, 0.85))
    ctx.setLineWidth(1.6)
    ctx.move(to: spawnPt); ctx.addLine(to: CGPoint(x: bx - 55, y: by)); ctx.strokePath()
    let rect = CGRect(x: bx - 68, y: by - 16, width: 172, height: 32)
    fillRoundedRect(rect, radius: 7, fill: rgba(16, 46, 30, 0.94), stroke: rgba(74, 222, 128), lineWidth: 1.6)
    drawText("★ 出生点 (-2.9, 14)", at: CGPoint(x: rect.midX, y: rect.midY), size: 14.5, weight: .bold, color: NSColor(srgbRed: 0.65, green: 0.98, blue: 0.76, alpha: 1), align: .center)
}

// Draw all 24 audio pins and badges
for item in manifest.items {
    let pt = worldToCG(item.position[0], item.position[2])
    let isClue = item.category == "clue"
    let isCath = item.category == "cathedral"
    let isUnbound = item.id == "H02" || item.id == "H03"

    let pinFill: CGColor
    let badgeBg: CGColor
    let textNS: NSColor
    if isClue {
        pinFill = item.id == "C01" ? rgba(255, 218, 88) : rgba(245, 166, 35)
        badgeBg = rgba(46, 31, 10, 0.93)
        textNS = NSColor(srgbRed: 1.0, green: 0.89, blue: 0.62, alpha: 1)
    } else if isCath {
        pinFill = isUnbound ? rgba(196, 181, 253) : (item.id == "D01" ? rgba(244, 114, 182) : rgba(167, 139, 250))
        badgeBg = rgba(37, 22, 54, 0.93)
        textNS = NSColor(srgbRed: 0.93, green: 0.86, blue: 1.0, alpha: 1)
    } else {
        pinFill = rgba(56, 189, 248)
        badgeBg = rgba(12, 36, 52, 0.93)
        textNS = NSColor(srgbRed: 0.76, green: 0.94, blue: 1.0, alpha: 1)
    }

    let off = labelOffsets[item.id] ?? (0, 44)
    let badgeCenter = CGPoint(x: pt.x + off.0, y: pt.y + off.1)

    // Leader line
    ctx.setStrokeColor(pinFill.copy(alpha: 0.75)!)
    ctx.setLineWidth(1.5)
    ctx.move(to: pt)
    ctx.addLine(to: badgeCenter)
    ctx.strokePath()

    // Pin dot (diamond for cathedral, circle for clue/ambient)
    let r: CGFloat = item.id == "C01" ? 10.5 : (isClue ? 8.5 : 7.5)
    ctx.setFillColor(pinFill)
    ctx.setStrokeColor(rgba(15, 20, 28))
    ctx.setLineWidth(2.2)
    if isCath {
        ctx.move(to: CGPoint(x: pt.x, y: pt.y + r + 2))
        ctx.addLine(to: CGPoint(x: pt.x + r + 2, y: pt.y))
        ctx.addLine(to: CGPoint(x: pt.x, y: pt.y - r - 2))
        ctx.addLine(to: CGPoint(x: pt.x - r - 2, y: pt.y))
        ctx.closePath()
        ctx.drawPath(using: .fillStroke)
    } else {
        ctx.fillEllipse(in: CGRect(x: pt.x - r, y: pt.y - r, width: r * 2, height: r * 2))
        ctx.strokeEllipse(in: CGRect(x: pt.x - r, y: pt.y - r, width: r * 2, height: r * 2))
    }

    // Badge pill
    let short = shortTitles[item.id] ?? item.title
    let badgeText = "\(item.id) \(short)"
    let estW = max(116.0, CGFloat(badgeText.count) * 14.5 + 24.0)
    let badgeRect = CGRect(x: badgeCenter.x - estW * 0.5, y: badgeCenter.y - 16, width: estW, height: 32)
    fillRoundedRect(badgeRect, radius: 7, fill: badgeBg, stroke: pinFill, lineWidth: isUnbound ? 1.2 : 1.7)
    drawText(badgeText, at: CGPoint(x: badgeRect.midX, y: badgeRect.midY), size: 14.5, weight: .bold, color: textNS, align: .center)
}

// Coordinate axis ticks along map borders
for gx in stride(from: -50.0, through: 50.0, by: 10.0) {
    let p = worldToCG(gx, maxZ)
    drawText(String(format: "X=%.0f", gx), at: CGPoint(x: p.x, y: activeMapFrame.minY + 14), size: 12, color: NSColor(white: 0.72, alpha: 0.8), align: .center)
}
for gz in stride(from: -80.0, through: 60.0, by: 10.0) {
    let p = worldToCG(minX, gz)
    drawText(String(format: "Z=%.0f", gz), at: CGPoint(x: activeMapFrame.minX + 34, y: p.y), size: 12, color: NSColor(white: 0.72, alpha: 0.8), align: .center)
}

// Compass (top-left inside map, clear of Z ticks)
let compPt = CGPoint(x: activeMapFrame.minX + 124, y: activeMapFrame.maxY - 82)
fillRoundedRect(CGRect(x: compPt.x - 42, y: compPt.y - 46, width: 84, height: 92), radius: 10, fill: rgba(16, 22, 30, 0.85), stroke: rgba(90, 110, 136), lineWidth: 1.5)
ctx.setStrokeColor(rgba(235, 242, 255))
ctx.setLineWidth(2.6)
ctx.move(to: CGPoint(x: compPt.x, y: compPt.y - 24))
ctx.addLine(to: CGPoint(x: compPt.x, y: compPt.y + 18))
ctx.move(to: CGPoint(x: compPt.x - 9, y: compPt.y + 8))
ctx.addLine(to: CGPoint(x: compPt.x, y: compPt.y + 18))
ctx.addLine(to: CGPoint(x: compPt.x + 9, y: compPt.y + 8))
ctx.strokePath()
drawText("北 (-Z)", at: CGPoint(x: compPt.x, y: compPt.y + 30), size: 14, weight: .bold, color: .white, align: .center)
drawText("教堂方向", at: CGPoint(x: compPt.x, y: compPt.y - 34), size: 11.5, color: NSColor(white: 0.75, alpha: 1), align: .center)

// Scale bar (bottom-right inside map, 10 m)
let barLen = CGFloat(10.0 * scale)
let barX = activeMapFrame.maxX - barLen - 34
let barY = activeMapFrame.minY + 46
fillRoundedRect(CGRect(x: barX - 18, y: barY - 16, width: barLen + 36, height: 48), radius: 8, fill: rgba(16, 22, 30, 0.85), stroke: rgba(90, 110, 136), lineWidth: 1.2)
ctx.setStrokeColor(rgba(240, 246, 255))
ctx.setLineWidth(3.0)
ctx.move(to: CGPoint(x: barX, y: barY)); ctx.addLine(to: CGPoint(x: barX + barLen, y: barY))
ctx.move(to: CGPoint(x: barX, y: barY - 6)); ctx.addLine(to: CGPoint(x: barX, y: barY + 6))
ctx.move(to: CGPoint(x: barX + barLen, y: barY - 6)); ctx.addLine(to: CGPoint(x: barX + barLen, y: barY + 6))
ctx.strokePath()
drawText("比例尺 10 米", at: CGPoint(x: barX + barLen * 0.5, y: barY + 17), size: 13.5, weight: .bold, color: .white, align: .center)

ctx.restoreGState()

// 8. Title banner (top)
drawText("《重返 1349》贝克兰德街区与圣赛缪尔教堂 · 24 项音频点位俯瞰图", at: CGPoint(x: 60, y: CGFloat(canvasH) - 38), size: 29, weight: .bold, color: .white, maxWidth: 2400)
drawText("依据实际碰撞几何 backlund-collision.json 与 art-source/audio/manifest.json 等比例绘制（单位：米 · Three.js XZ 平面）", at: CGPoint(x: 60, y: CGFloat(canvasH) - 78), size: 16, color: NSColor(srgbRed: 0.72, green: 0.80, blue: 0.90, alpha: 1), maxWidth: 2400)

// 9. Right Sidebar: Legend + Complete 24-item coordinate table
let panelRect = CGRect(x: panelX, y: 110, width: panelW, height: 1810)
fillRoundedRect(panelRect, radius: 14, fill: rgba(21, 29, 39), stroke: rgba(65, 84, 108), lineWidth: 2)

var curY = panelRect.maxY - 34
drawText("图例说明", at: CGPoint(x: panelX + 24, y: curY), size: 22, weight: .bold, color: .white)
curY -= 36

let legendRows: [(CGColor, String, Bool)] = [
    (rgba(245, 166, 35), "C01–C10 叙事线索（统一普通线索：触发 6.5m / ref 6.0m / 离开重播）", false),
    (rgba(186, 156, 250), "广场与教堂静默区（Z ≤ -34m，零 C 系列线索音）", false),
    (rgba(56, 189, 248), "A01–A10 街区氛围（A09 北巷风声无缝循环，其余间歇播）", false),
    (rgba(244, 114, 182), "D01 圣赛缪尔双扇大门（响度增强，ref 8.5m，贴合 Door_Open 1.875s）", true),
    (rgba(167, 139, 250), "H01 祈祷厅室内底声（入厅无缝循环，街雨降 0.28×、伞静音）", true),
    (rgba(196, 181, 253), "H02 / H03 星辰点亮与圣坛余响（本轮交付素材，暂未绑剧情）", true),
    (rgba(74, 222, 128), "★ 奥黛丽出生点 (-2.9, 0.16, 14.0)，朝向正北（-Z）", false),
]

for (col, desc, isDiamond) in legendRows {
    let iconPt = CGPoint(x: panelX + 34, y: curY)
    ctx.setFillColor(col)
    if isDiamond {
        ctx.move(to: CGPoint(x: iconPt.x, y: iconPt.y + 7))
        ctx.addLine(to: CGPoint(x: iconPt.x + 7, y: iconPt.y))
        ctx.addLine(to: CGPoint(x: iconPt.x, y: iconPt.y - 7))
        ctx.addLine(to: CGPoint(x: iconPt.x - 7, y: iconPt.y))
        ctx.closePath(); ctx.fillPath()
    } else {
        ctx.fillEllipse(in: CGRect(x: iconPt.x - 6.5, y: iconPt.y - 6.5, width: 13, height: 13))
    }
    drawText(desc, at: CGPoint(x: panelX + 52, y: curY), size: 14.5, color: NSColor(white: 0.90, alpha: 1), maxWidth: panelW - 72)
    curY -= 32
}

// Divider
curY -= 8
ctx.setStrokeColor(rgba(65, 84, 108, 0.7))
ctx.setLineWidth(1.2)
ctx.move(to: CGPoint(x: panelX + 20, y: curY)); ctx.addLine(to: CGPoint(x: panelX + panelW - 20, y: curY)); ctx.strokePath()
curY -= 28

func drawSection(_ title: String, _ items: [AudioItem], color: NSColor, badgeFill: CGColor) {
    drawText(title, at: CGPoint(x: panelX + 24, y: curY), size: 18, weight: .bold, color: color)
    curY -= 30
    for it in items {
        let pill = CGRect(x: panelX + 24, y: curY - 12, width: 46, height: 24)
        fillRoundedRect(pill, radius: 5, fill: badgeFill)
        drawText(it.id, at: CGPoint(x: pill.midX, y: pill.midY), size: 13.5, weight: .bold, color: NSColor(white: 0.08, alpha: 1), align: .center)
        let posStr = String(format: "(%5.1f, %5.1f)", it.position[0], it.position[2])
        drawText(shortTitles[it.id] ?? it.title, at: CGPoint(x: panelX + 80, y: curY), size: 15, weight: .medium, color: NSColor(white: 0.94, alpha: 1))
        drawText("XZ " + posStr, at: CGPoint(x: panelX + panelW - 24, y: curY), size: 13.5, color: NSColor(srgbRed: 0.65, green: 0.76, blue: 0.88, alpha: 1), align: .right)
        curY -= 33
    }
    curY -= 12
}

let clues = manifest.items.filter { $0.category == "clue" }
let ambients = manifest.items.filter { $0.category == "ambient" }
let cathedral = manifest.items.filter { $0.category == "cathedral" }

drawSection("线索音频（10 项 · COS 缓存）", clues, color: NSColor(srgbRed: 1.0, green: 0.84, blue: 0.45, alpha: 1), badgeFill: rgba(245, 176, 45))
drawSection("街区氛围（10 项 · COS 缓存）", ambients, color: NSColor(srgbRed: 0.50, green: 0.86, blue: 1.0, alpha: 1), badgeFill: rgba(56, 189, 248))
drawSection("教堂音效（4 项 · D01/H01 已接入）", cathedral, color: NSColor(srgbRed: 0.85, green: 0.72, blue: 1.0, alpha: 1), badgeFill: rgba(186, 156, 250))

// Footer note
drawText("注：街雨、伞雨与 4 个湿石脚步随包保留在 sub-pack-2；以上 22 项活跃场景音频由腾讯云 COS 分发并 MD5 缓存。", at: CGPoint(x: 60, y: 54), size: 15, color: NSColor(srgbRed: 0.66, green: 0.75, blue: 0.85, alpha: 1), maxWidth: 1800)

guard let cgImg = ctx.makeImage() else { fatalError("Failed to create CGImage") }
let rep = NSBitmapImageRep(cgImage: cgImg)
guard let pngData = rep.representation(using: .png, properties: [:]) else { fatalError("Failed to encode PNG") }
try pngData.write(to: outputURL)
print("Saved map to \(outputURL.path) (\(pngData.count) bytes, \(canvasW)x\(canvasH))")
