'use strict';

// BambuStudio color-name data, adapted into a bilingual lookup on 2026-12-07 (AGPL-3.0).
// Source: https://github.com/bambulab/BambuStudio/blob/19843bf27197d55fb571e419aa58a29b60bab535/resources/profiles/BBL/filament/filaments_color_codes.json
// Official product cross-check: https://bambulab.cn/zh-cn/filament/pla
// Pair zh/en inside the SAME fila_type + fila_color_code record; do not translate or match by HEX.
// All 342 records in 48 material series are retained below; comments give the original color codes.
// Checked at generation: no same-series Chinese name maps to two different English names.
// Consult the series table only for Bambu/拓竹 materials. Keep existing generic translations first.
const BAMBU_FILAMENT_SERIES_COLORS = {
  "PLA Basic": {
    "橙色": "Orange", // 10300
    "南瓜橙": "Pumpkin Orange", // 10301
    "蓝灰": "Blue Gray", // 10602
    "钴蓝色": "Cobalt Blue", // 10604
    "松石绿": "Turquoise", // 10605
    "青色": "Cyan", // 10603
    "蓝色": "Blue", // 10601
    "灰色": "Gray", // 10103
    "银色": "Silver", // 10102
    "浅灰": "Light Gray", // 10104
    "深灰": "Dark Gray", // 10105
    "圣诞绿": "Mistletoe Green", // 10502
    "苹果绿": "Bright Green", // 10503
    "拓竹绿": "Bambu Green", // 10501
    "黑色": "Black", // 10101
    "蓝白渐变": "Arctic Whisper", // 10900
    "红白渐变": "Solar Breeze", // 10901
    "蓝绿渐变": "Ocean to Meadow", // 10902
    "霞光粉": "Pink Citrus", // 10903
    "青柠绿": "Mint Lime", // 10904
    "泡泡紫": "Blueberry Bubblegum", // 10905
    "日落橙": "Dusk Glare", // 10906
    "多巴胺（粉蓝渐变）": "Cotton Candy Cloud", // 10907
    "棕色": "Brown", // 10800
    "可可棕": "Cocoa Brown", // 10802
    "杏色": "Beige", // 10201
    "粉色": "Pink", // 10203
    "绀紫色": "Indigo Purple", // 10701
    "紫色": "Purple", // 10700
    "品红": "Magenta", // 10202
    "红色": "Red", // 10200
    "胭脂红": "Maroon Red", // 10205
    "桃红色": "Hot Pink", // 10204
    "玉石白": "Jade White", // 10100
    "黄色": "Yellow", // 10400
    "暖黄色": "Sunflower Yellow", // 10402
    "青铜": "Bronze", // 10801
    "金色": "Gold", // 10401
  },
  "PLA Matte": {
    "橘橙": "Mandarin Orange", // 11300
    "天蓝色": "Sky Blue", // 11603
    "海蓝": "Marine Blue", // 11600
    "冰蓝": "Ice Blue", // 11601
    "暗夜蓝": "Dark Blue", // 11602
    "枪灰色": "Nardo Gray", // 11104
    "岩石灰": "Ash Gray", // 11102
    "果绿色": "Apple Green", // 11502
    "草绿": "Grass Green", // 11500
    "暗夜绿": "Dark Green", // 11501
    "炭黑": "Charcoal", // 11101
    "深棕色": "Dark Chocolate", // 11802
    "拿铁褐": "Latte Brown", // 11800
    "暗夜棕": "Dark Brown", // 11801
    "沙棕色": "Caramel", // 11803
    "樱花粉": "Sakura Pink", // 11201
    "丁香紫": "Lilac Purple", // 11700
    "猩红": "Scarlet Red", // 11200
    "砖红色": "Terracotta", // 11203
    "莓果紫": "Plum", // 11204
    "暗夜红": "Dark Red", // 11202
    "象牙白": "Ivory White", // 11100
    "骨白": "Bone White", // 11103
    "柠檬黄": "Lemon Yellow", // 11400
    "沙漠黄": "Desert Tan", // 11401
  },
  "PLA Silk": {
    "蓝色": "Blue", // 13601
    "银色": "Silver", // 13104
    "绿色": "Green", // 13502
    "铜色": "Copper", // 13300
    "粉色": "Pink", // 13202
    "紫色": "Purple", // 13701
    "金粉双色": "Gilded Rose", // 13901
    "蓝红双色": "Midnight Blaze", // 13902
    "蓝粉双色": "Neon City", // 13903
    "蓝绿双色": "Blue Hawaii", // 13904
    "灰烬红": "Velvet Eclipse (Black-Red)", // 13905
    "白色": "White", // 13105
    "金色": "Gold", // 13401
    "马卡龙": "South Beach", // 13906
    "星云紫": "Aurora Purple", // 13909
    "浅彩虹": "Dawn Radiance", // 13912
    "北极光": "Mystic Magenta", // 13913
    "幻影蓝": "Phantom Blue", // 13916
  },
  "PLA Silk+": {
    "天空蓝": "Baby Blue", // 13603
    "丝绸蓝": "Blue", // 13604
    "钛灰色": "Titan Gray", // 13108
    "丝绸银": "Silver", // 13109
    "糖果绿": "Candy Green", // 13506
    "薄荷绿": "Mint", // 13507
    "丝绸紫": "Purple", // 13702
    "糖果红": "Candy Red", // 13205
    "烟粉色": "Rose Gold", // 13206
    "丝绸粉": "Pink", // 13207
    "丝绸白": "White", // 13110
    "香槟色": "Champagne", // 13404
    "丝绸金": "Gold", // 13405
  },
  "PLA Marble": {
    "大理石": "White Marble", // 13103
    "砖红": "Red Granite", // 13201
  },
  "PLA Sparkle": {
    "深蓝": "Royal Purple Sparkle", // 13700
    "灰色": "Slate Gray Sparkle", // 13102
    "绿色": "Alpine Green Sparkle", // 13501
    "黑色": "Onyx Black Sparkle", // 13101
    "红色": "Crimson Red Sparkle", // 13200
    "金色": "Classic Gold Sparkle", // 13402
  },
  "PLA Tough": {
    "橙色": "Orange", // 12300
    "浅蓝": "Light Blue", // 12600
    "薰衣草紫": "Lavender Blue", // 12700
    "灰色": "Gray", // 12102
    "银色": "Silver", // 12103
    "松绿": "Pine Green", // 12500
    "黑色": "Black", // 12101
    "朱砂红": "Vermilion Red", // 12200
    "白色": "White", // 12100
    "黄色": "Yellow", // 12400
  },
  "PLA Aero": {
    "灰色": "Gray", // 14104
    "黑色": "Black", // 14103
    "白色": "White", // 14102
  },
  "PLA Glow": {
    "夜光橙": "Glow Orange", // 15300
    "夜光蓝": "Glow Blue", // 15600
    "夜光绿": "Glow Green", // 15500
    "夜光粉": "Glow Pink", // 15200
    "夜光黄": "Glow Yellow", // 15400
  },
  "PLA Dynamic": {
    "光变-白变粉": "UV Color Changing - White to Coral", // 15100
  },
  "PLA Galaxy": {
    "星河紫": "Purple", // 13602
    "星河绿": "Green", // 13503
    "星云色": "Nebulae", // 13504
    "星河棕": "Brown", // 13203
  },
  "PLA Wood": {
    "经典桦木": "Classic Birch", // 13505
    "黑胡桃": "Black Walnut", // 13107
    "陶土褐": "Clay Brown", // 13801
    "红木": "Rosewood", // 13204
    "白橡木": "White Oak", // 13106
    "赭石黄": "Ochre Yellow", // 13403
  },
  "PLA-CF": {
    "皇家蓝": "Royal Blue", // 14601
    "牛仔蓝": "Jeans Blue", // 14600
    "熔岩灰": "Lava Gray", // 14101
    "抹茶绿": "Matcha Green", // 14500
    "黑色": "Black", // 14100
    "鸢尾花紫": "Iris Purple", // 14700
    "勃艮第红": "Burgundy Red", // 14200
  },
  "ABS": {
    "橙色": "Orange", // 40300
    "蓝色": "Blue", // 40600
    "天蓝色": "Azure", // 40601
    "藏青色": "Navy Blue", // 40602
    "青色": "Mint", // 40501
    "银色": "Silver", // 40102
    "拓竹绿": "Bambu Green", // 40500
    "橄榄绿": "Olive", // 40502
    "黑色": "Black", // 40101
    "薰衣草紫": "Lavender", // 40701
    "紫色": "Purple", // 40700
    "红色": "Red", // 40200
    "白色": "White", // 40100
    "黄色": "Yellow", // 40400
    "橘黄": "Tangerine Yellow", // 40402
    "卡其色": "Beige", // 40401
  },
  "ASA": {
    "蓝色": "Blue", // 45600
    "灰色": "Gray", // 45102
    "绿色": "Green", // 45500
    "黑色": "Black", // 45101
    "红色": "Red", // 45200
    "白色": "White", // 45100
  },
  "ASA Aero": {
    "白色": "White", // 46100
  },
  "ABS-GF": {
    "橙色": "Orange", // 41300
    "蓝色": "Blue", // 41600
    "灰色": "Gray", // 41102
    "绿色": "Green", // 41500
    "黑色": "Black", // 41101
    "红色": "Red", // 41200
    "白色": "White", // 41100
    "黄色": "Yellow", // 41400
  },
  "ASA-CF": {
    "黑色": "Black", // 46101
  },
  "PC": {
    "透明黑": "Clear Black", // 60102
    "透明": "Transparent", // 60103
    "黑色": "Black", // 60101
    "白色": "White", // 60100
  },
  "PC FR": {
    "灰色": "Gray", // 63102
    "黑色": "Black", // 63100
    "白色": "White", // 63101
  },
  "PETG Translucent": {
    "透明橘": "Translucent Orange", // 32300
    "透明浅蓝": "Translucent Light Blue", // 32600
    "透明": "Clear", // 32101
    "透明灰": "Translucent Gray", // 32100
    "透明橄榄绿": "Translucent Olive", // 32500
    "透明浅绿": "Translucent Teal", // 32501
    "透明茶色": "Translucent Brown", // 32800
    "透明紫": "Translucent Purple", // 32700
    "透明粉": "Translucent Pink", // 32200
  },
  "PETG HF": {
    "橙色": "Orange", // 33300
    "蓝色": "Blue", // 33600
    "湖蓝": "Lake Blue", // 33601
    "灰色": "Gray", // 33101
    "深灰": "Dark Gray", // 33103
    "绿色": "Green", // 33500
    "柠檬绿": "Lime Green", // 33501
    "丛林绿": "Forest Green", // 33502
    "黑色": "Black", // 33102
    "花生棕": "Peanut Brown", // 33801
    "红色": "Red", // 33200
    "白色": "White", // 33100
    "黄色": "Yellow", // 33400
    "奶油白": "Cream", // 33401
  },
  "PETG-CF": {
    "靛蓝色": "Indigo Blue", // 31600
    "钛灰色": "Titan Gray", // 31101
    "孔雀绿": "Malachite Green", // 31500
    "黑色": "Black", // 31100
    "紫罗兰色": "Violet Purple", // 31700
    "砖红色": "Brick Red", // 31200
  },
  "PAHT-CF": {
    "黑色": "Black", // 70100
  },
  "PA6-CF": {
    "黑色": "Black", // 72100
  },
  "PPA-CF": {
    "黑色": "Black", // 73100
  },
  "PA6-GF": {
    "蓝色": "Blue", // 72600
    "白色": "White", // 72102
    "灰色": "Gray", // 72103
    "柠檬绿": "Lime", // 72500
    "黑色": "Black", // 72104
    "棕色": "Brown", // 72800
    "橙色": "Orange", // 72200
    "黄色": "Yellow", // 72400
  },
  "Support for PA/PET": {
    "绿色": "Green", // 65500
  },
  "PVA": {
    "透明浅黄色": "Clear", // 66400
  },
  "Support for PLA/PETG": {
    "半透明": "Nature", // 65102
    "黑色": "Black", // 65103
  },
  "Support for ABS": {
    "白色": "White", // 66100
  },
  "PET-CF": {
    "黑色": "Black", // 71100
  },
  "PPS-CF": {
    "黑色": "Black", // 76100
  },
  "TPU 95A HF": {
    "蓝色": "Blue", // 51600
    "灰色": "Gray", // 51101
    "黑色": "Black", // 51100
    "红色": "Red", // 51200
    "白色": "White", // 51102
    "黄色": "Yellow", // 51400
  },
  "TPU 95A": {
    "黑色": "Black", // 50101
    "白色": "White", // 50100
  },
  "TPU for AMS": {
    "蓝色": "Blue", // 53600
    "灰色": "Gray", // 53102
    "荧光绿": "Neon Green", // 53500
    "黑色": "Black", // 53101
    "红色": "Red", // 53200
    "白色": "White", // 53100
    "黄色": "Yellow", // 53400
  },
  "PLA Lite": {
    "黑色": "Black", // 16100
    "黄色": "Yellow", // 16400
    "白色": "White", // 16103
    "天蓝色": "Cyan", // 16600
    "深红色": "Red", // 16200
    "灰色": "Gray", // 16101
    "蓝色": "Blue", // 16601
    "橙黄色": "Sunflower Yellow", // 16401
    "绿色": "Green", // 16501
    "橙色": "Orange", // 16301
    "浅肤色": "Matte Beige", // 16700
    "棕色": "Cocoa Brown", // 16800
    "深灰": "Dark Gray", // 16102
  },
  "PLA Translucent": {
    "透明红": "Red", // 13210
    "果冻粉": "Cherry Pink", // 13211
    "透明橙": "Orange", // 13301
    "黄水晶": "Mellow Yellow", // 13410
    "浅青玉": "Light Jade", // 13510
    "冰蓝": "Ice Blue", // 13610
    "透明蓝": "Blue", // 13611
    "蓝绿色": "Teal", // 13612
    "透明紫": "Purple", // 13710
    "紫罗兰": "Lavender", // 13711
  },
  "TPU 90A": {
    "黑色": "Black", // 51103
    "白色": "White", // 51105
    "冰封蓝": "Frozen", // 51900
    "西瓜红": "Blaze", // 51901
    "水晶蓝": "Crystal Blue", // 51601
    "水银色": "Quicksilver", // 51106
    "果冻紫": "Grape Jelly", // 51700
    "皮革棕": "Cocoa Brown", // 51800
  },
  "TPU 85A": {
    "暖橙色": "Neon Orange", // 51305
    "苍青色": "Light Cyan", // 51500
    "肤色": "Rose Beige/Flesh", // 51201
    "黑色": "Black", // 51107
    "苹果绿": "Lime Green", // 51501
  },
  "Support for PLA": {
    "白色": "White", // 65104
  },
  "PLA Tough+": {
    "黑色": "Black", // 12104
    "浅灰色": "Gray", // 12105
    "银色": "Silver", // 12106
    "白色": "White", // 12107
    "橙色": "Orange", // 12301
    "亮黄色": "Yellow", // 12401
    "天蓝色": "Cyan", // 12601
  },
  "PLA Metal": {
    "深空灰": "Iron Gray Metallic", // 13100
    "香槟金": "Iridium Gold Metallic", // 13400
    "极光绿": "Oxide Green Metallic", // 13500
    "典雅蓝": "Cobalt Blue Metallic", // 13600
    "咖啡金": "Copper Brown Metallic", // 13800
  },
  "PETG Basic": {
    "黑色": "Black", // 30105
    "白色": "White", // 30106
    "灰色": "Gray", // 30107
    "黄色": "Yellow", // 30402
    "红色": "Red", // 30201
    "深蓝色": "Reflex Blue", // 30603
    "深棕色": "Dark Brown", // 30800
    "绿色": "Green", // 30502
    "橙色": "Orange", // 30301
    "墨绿色": "Pine Green", // 30503
    "湖蓝色": "Navy Blue", // 30604
    "蓝灰色": "Misty Blue", // 30108
    "深米色": "Dark Beige", // 30403
    "紫色": "Purple", // 30701
    "芒果橙": "Sunflower Yellow", // 30404
    "苹果绿": "Bright Green", // 30504
    "粉紫色": "Hot Pink", // 30702
  },
  "PLA Pure": {
    "纯净白": "Pure White", // 17100
    "纯净黑": "Absolute Black", // 17101
    "水玉粉": "Milky Pink", // 17200
    "雪山蓝": "Baby Blue", // 17600
    "杏子黄": "Apricot", // 17300
  },
  "TPU 75A (2.85mm)": {
    "黑色": "Black", // 56100
    "柠檬黄": "Lemon Yellow", // 56400
    "奶油黄": "Dark Ivory", // 56401
    "橄榄绿": "Dark Green", // 56500
    "草绿色": "Grass Green", // 56501
    "橙色": "Mandarin Orange", // 56300
    "紫色": "Purple", // 56700
    "粉色": "Pink", // 56701
    "红色": "Red", // 56200
    "晴空蓝": "Cyan", // 56600
  },
  "PETG Matte": {
    "白色": "White", // 35100
    "黑色": "Black", // 35101
    "黄绿色": "Lime", // 35500
    "灰色": "Gray", // 35102
    "粉色": "Pink", // 35700
    "浅蓝色": "Baby Blue", // 35600
    "米玫瑰": "Rose Beige", // 35701
    "紫罗兰": "Violet", // 35702
    "牛油果绿": "Avocado Green", // 35501
    "黄色": "Yellow", // 35400
    "深蓝色": "Dark Blue", // 35602
    "蓝色": "Cyan", // 35601
    "红色": "Red", // 35200
    "橙色": "Orange", // 35300
    "翠绿": "Turquoise", // 35603
    "玫粉色": "Hot Pink", // 35703
    "奶茶色": "Caramel", // 35801
  },
  "PLA Palette": {
    "青色": "Cyan", // 18600
    "品红": "Magenta", // 18200
    "黄色": "Yellow", // 18400
    "白色": "White", // 18100
    "黑色": "Key", // 18101
  },
};

// Official series-only names that change the ordinary hue/shade or drop a Chinese finish qualifier.
// Examples: 深蓝 -> Royal Purple Sparkle (PLA Sparkle); 深红色 -> Red (PLA Lite);
// 天空蓝 -> Baby Blue (PLA Silk+); 蓝灰色 -> Misty Blue (PETG Basic).
// Their exact official values remain available in BAMBU_FILAMENT_SERIES_COLORS above.
const BAMBU_FILAMENT_COLOR_EXCLUSIONS = new Set(["深蓝","深红色","天空蓝","蓝灰色","浅灰色","亮黄色","丝绸蓝","丝绸银","丝绸紫","丝绸粉","丝绸白","丝绸金","星河紫","星河绿","星河棕","暖橙色","芒果橙","奶油黄","晴空蓝","翠绿","粉紫色","半透明","透明浅黄色","浅蓝色","烟粉色"]);
const BAMBU_FILAMENT_COLOR_CONFLICTS = new Set();
const BAMBU_FILAMENT_COLORS = {};
for (const colors of Object.values(BAMBU_FILAMENT_SERIES_COLORS)) {
  for (const [chinese, english] of Object.entries(colors)) {
    if (BAMBU_FILAMENT_COLOR_EXCLUSIONS.has(chinese) || BAMBU_FILAMENT_COLOR_CONFLICTS.has(chinese)) continue;
    if (!Object.hasOwn(BAMBU_FILAMENT_COLORS, chinese)) BAMBU_FILAMENT_COLORS[chinese] = english;
    else if (BAMBU_FILAMENT_COLORS[chinese] !== english) {
      delete BAMBU_FILAMENT_COLORS[chinese];
      BAMBU_FILAMENT_COLOR_CONFLICTS.add(chinese);
    }
  }
}
