// 厂商公开耗材色卡，核对于 2026-12-07。
const SPECIAL_FILAMENT_PALETTES = {};
SPECIAL_FILAMENT_PALETTES.polymaker = {
  // Polymaker 官方中英色卡，第 28–31 页。保留色名，省略材料名。
  // https://polymaker.com.cn/wp-content/uploads/BROCHURE-2024-CN-V1-20240507-2.pdf#page=28
  '碳墨黑': 'Charcoal Black', '棉花白': 'Cotton White', '岩石灰': 'Fossil Grey',
  '熔岩红': 'Lava Red', '粉佳人': 'Rose', '宝石蓝': 'Sapphire Blue', '萨凡纳黄': 'Savannah Yellow',
  '樱花粉': 'Sakura Pink', '青柠绿': 'Lime Green', '森林绿': 'Forest Green', '薰衣草紫': 'Lavender Purple',
  '暖木棕': 'Wood Brown', '土壤棕': 'Earth Brown', '海魂蓝': 'Army Blue', '北极青': 'Arctic Teal',
  '迷彩深绿': 'Army Dark Green', '迷彩浅绿': 'Army Light Green', '军红色': 'Army Red',
  '军紫色': 'Army Purple', '烟灰色': 'Ash Grey', '电靛蓝色': 'Electric Indigo', '粉莲花色': 'Lotus Pink',
  // 糖果系用当前英文包装的 Pastel 前缀，中文也标明了系列。
  '柔彩西瓜红': 'Pastel Watermelon', '柔彩蜜桃橙': 'Pastel Peach', '柔彩薄荷绿': 'Pastel Mint',
  '柔彩花生褐': 'Pastel Peanut', '柔彩长春花': 'Pastel Periwinkle', '柔彩冰蓝': 'Pastel Ice',
  '柔彩香蕉黄': 'Pastel Banana', '柔彩糖果粉': 'Pastel Candy',

  // Panchroma 色卡。中文是本工具配译；英文保留色名中实际出现的修饰词。
  // https://shop.polymaker.com/products/matte-pla
  '哑光军米色': 'Matte Army Beige', '哑光军棕色': 'Matte Army Brown', '哑光日出橙': 'Matte Sunrise Orange',
  '哑光烟白': 'Matte Muted White', '哑光烟绿': 'Matte Muted Green', '哑光烟蓝': 'Matte Muted Blue',
  '哑光烟紫': 'Matte Muted Purple', '哑光烟红': 'Matte Muted Red', '哑光暗苔绿': 'Matte Muted Moss',
  '哑光烟青': 'Matte Muted Teal', '哑光灰藕紫': 'Matte Muted Mauve', '哑光柔陶土色': 'Matte Muted Terracotta',
  '哑光柔珊瑚': 'Matte Pastel Coral', '哑光柔米色': 'Matte Pastel Beige', '哑光电光品红': 'Matte Electric Magenta',
  '海沫绿': 'Seafoam Green', '树莓蓝': 'Raspberry Blue', '勃艮第酒红': 'Wine Burgundy',
  // https://shop.polymaker.com/products/gradient-matte-pla
  '哑光柔彩渐变彩虹': 'Gradient Matte Pastel Rainbow', '哑光卡布奇诺渐变': 'Gradient Matte Cappuccino',
  '哑光春日渐变': 'Gradient Matte Spring', '哑光夏日渐变': 'Gradient Matte Summer',
  '哑光秋日渐变': 'Gradient Matte Fall', '哑光冬日渐变': 'Gradient Matte Winter',
  '哑光木色渐变': 'Gradient Matte Wood', '哑光热带果汁渐变': 'Gradient Matte Tropical Squeeze',
  '哑光薰衣草汽水渐变': 'Gradient Matte Lavender Fizz', '哑光薄荷飞溅渐变': 'Gradient Matte Mint Splash',
  '哑光天空渐变': 'Gradient Matte Sky', '哑光沙暴渐变': 'Gradient Matte Sandstorm',
  '哑光龙卷风渐变': 'Gradient Matte Tornado',
  // https://shop.polymaker.com/products/gradient-silk-pla
  '丝绸渐变彩虹': 'Gradient Silk Rainbow', '丝绸火焰渐变': 'Gradient Silk Fire',
  '丝绸水波渐变': 'Gradient Silk Water', '丝绸风之渐变': 'Gradient Silk Air', '丝绸大地渐变': 'Gradient Silk Earth',
  // https://shop.polymaker.com/products/gradient-celestial-pla
  '天体渐变彩虹': 'Gradient Celestial Rainbow', '天体蓝紫渐变': 'Gradient Celestial Blue-Purple',
  '天体紫粉渐变': 'Gradient Celestial Purple-Pink', '天体蓝白渐变': 'Gradient Celestial Blue-White',
  // https://shop.polymaker.com/products/dual-silk-pla
  '双拼丝绸茄紫': 'Dual Silk Aubergine', '双拼丝绸盛宴': 'Dual Silk Banquet',
  '双拼丝绸冰山': 'Dual Silk Beluga', '双拼丝绸加勒比海': 'Dual Silk Caribbean Sea',
  '双拼丝绸变色龙': 'Dual Silk Chameleon', '双拼丝绸皇冠': 'Dual Silk Crown',
  '双拼丝绸翡翠': 'Dual Silk Jadeite', '双拼丝绸君王': 'Dual Silk Sovereign', '双拼丝绸红枫叶': 'Dual Silk Sunset',
  // https://shop.polymaker.com/products/dual-matte-pla
  '哑光双色暗影橙': 'Dual Matte Shadow Orange', '哑光双色火烈鸟': 'Dual Matte Flamingo',
  '哑光双色日出': 'Dual Matte Sunrise', '哑光双色混合莓果': 'Dual Matte Mixed Berries',
  // https://shop.polymaker.com/products/starlight-pla
  '星光海王星': 'Starlight Neptune', '星光水星': 'Starlight Mercury', '星光木星': 'Starlight Jupiter',
  '星光彗星': 'Starlight Comet', '星光流星': 'Starlight Meteor', '星光极光': 'Starlight Aurora',
  '星光星云': 'Starlight Nebula', '星光暮色': 'Starlight Twilight', '星光火星': 'Starlight Mars',
  '星光午夜': 'Starlight Midnight', '星光脉冲星': 'Starlight Pulsar',

};

SPECIAL_FILAMENT_PALETTES.prusament = {
  // Prusament PLA / PETG。英文取自商品目录；中文为通用译名或本工具配译。
  // https://prusament.com/materials/pla/
  // https://prusament.com/materials/prusament-petg/
  '普鲁萨橙': 'Prusa Orange', '透明普鲁萨橙': 'Prusa Orange Transparent', '普鲁萨专业绿': 'Prusa Pro Green',
  '普鲁萨银河黑': 'Prusa Galaxy Black', '香草白': 'Vanilla White', '无瑕白': 'Pristine White',
  '信号白': 'Signal White', '菠萝黄': 'Pineapple Yellow', '芒果黄': 'Mango Yellow', '口红红': 'Lipstick Red',
  '蛋白石绿': 'Opal Green', '银河绿': 'Galaxy Green', '绅士灰': "Gentleman's Grey", '引力灰': 'Gravity Grey',
  '珍珠鼠灰': 'Pearl Mouse', '银河银': 'Galaxy Silver', '银河紫': 'Galaxy Purple',
  '神秘绿': 'Mystic Green', '神秘棕': 'Mystic Brown', '乌黑色': 'Jet Black', '都市灰': 'Urban Grey',
  '浅陶土色': 'Terracotta Light', '透明胭脂红': 'Carmine Red Transparent', '闪耀紫罗兰': 'Shimmering Violet',
  '透明群青蓝': 'Ultramarine Blue Transparent', '粉笔蓝': 'Chalky Blue', '海洋蓝': 'Ocean Blue',
  '丛林绿': 'Jungle Green', '开心果绿': 'Pistachio Green', '无烟煤灰': 'Anthracite Grey',
  '透明霓虹绿': 'Neon Green Transparent', '军绿色': 'Army Green',
  '猫头鹰米色': 'Noctua Beige', '猫头鹰棕': 'Noctua Brown', '银河红': 'Galaxy Red', '纯粹绿': 'Simply Green',
  '大理石灰': 'Marble Grey', '皇家蓝': 'Royal Blue', '珍珠白': 'Pearl White', '天青蓝': 'Azure Blue',
  '我的银色': 'My Silverness', '青铜万岁': 'Viva La Bronze', '黄金惊喜': 'Oh My Gold', '粉红小姐': 'Ms. Pink',
};

SPECIAL_FILAMENT_PALETTES.fillamentum = {
  // Fillamentum PLA Extrafill 与 Timberfill。中文为通用译名或本工具配译。
  // https://shop.fillamentum.com/collections/samples-swatches/products/swatch-pla
  '紫水晶紫': 'Amethyst Purple', '冰岛蓝': 'Iceland Blue', '猕猴桃绿': 'Kiwi Green',
  '橘子橙': 'Tangerine Orange', '婴儿蓝': 'Baby Blue', '巧克力棕': 'Chocolate Brown', '钴蓝': 'Cobalt Blue',
  '混凝土灰': 'Concrete Grey', '电光灰': 'Electric Grey', '铁灰色': 'Iron Grey', '浅象牙色': 'Light Ivory',
  '甜瓜黄': 'Melon Yellow', '贵族蓝': 'Noble Blue', '珠光夜蓝': 'Pearl Night Blue',
  '珠光宝石红': 'Pearl Ruby Red', '胡椒芥末黄': 'Peppered Mustard', '长发公主银': 'Rapunzel Silver',
  '信号红': 'Signal Red', '交通黑': 'Traffic Black', '交通紫': 'Traffic Purple',
  '交通红': 'Traffic Red', '交通白': 'Traffic White', '交通黄': 'Traffic Yellow',
  '绿松石蓝': 'Turquoise Blue', '绿松石绿': 'Turquoise Green', '火鸡蛋色': 'Turkey Egg',
  '幻彩樱桃色': 'Vertigo Cherry', '幻彩巧克力色': 'Vertigo Chocolate', '幻彩银河色': 'Vertigo Galaxy',
  '幻彩眩晕灰': 'Vertigo Grey', '幻彩翡翠色': 'Vertigo Jade', '幻彩秘境色': 'Vertigo Mystique',
  '幻彩星光色': 'Vertigo Starlight', '火山尘灰': 'Volcanic Dust', '巫师魔咒': "Wizard's Voodoo",
  // https://shop.fillamentum.com/collections/timberfill-filament
  '红心木色': 'Redheart', '南方松木色': 'Southern Pine', '浅原木色': 'Light Wood Tone',
  '木炭色': 'Charcoal', '陶土色': 'Terracotta', '香槟色': 'Champagne', '肉桂色': 'Cinnamon', '玫瑰木色': 'Rosewood',
};

SPECIAL_FILAMENT_PALETTES.kexcelled = {
  // Kexcelled K5 官方中英商品选项按同系列配对。不同系列同名的差异加系列前缀。
  // https://kexcelled3d.com/zh/products/the-k5-pla-matte 及对应 /products/ 英文页
  // https://kexcelled3d.com/products/the-k5-pla
  // https://kexcelled3d.com/products/the-k5-pla-silk
  // https://kexcelled3d.com/products/the-k5-pla-metal
  // https://kexcelled3d.com/products/the-k5-pla-colorchange
  // 常规
  '凯蒂粉': 'Kitty Pink', '暗玫瑰粉': 'Dark Rose Pink', '白色': 'White',
  '草绿': 'Grass Green', '橙色': 'Orange', '粉蓝色': 'Pinkish Blue',
  '粉色': 'Pink', '肤色': 'Skin', '古铜': 'Copper',
  '骨白': 'Bone White', '黑色': 'Black', '红色': 'Red',
  '湖蓝': 'Lake Blue', '黄色': 'Yellow', '灰蓝': 'Gray Blue',
  '灰色': 'Gray', '金色': 'Gold', '酒红': 'Wine Red',
  '孔雀蓝': 'Peacock Blue', '蓝色': 'Blue', '蓝紫色': 'Blue Purple',
  '浅紫色': 'Light Purple', '绿色': 'Green', '美式肤色': 'American Skin',
  '嫩绿': 'Peak Green', '七分白': 'Seven White', '浅橙色': 'Light Orange',
  '浅蓝色': 'Light Blue', '浅棕色': 'Light Brown', '巧克力': 'Chocolate',
  '青碧色': 'Bluish Green', '青色': 'Cyan', '青铜': 'Bronze',
  '三原色品红': 'Process Magenta', '三原色青': 'Process Cyan', '森林绿': 'Forest Green',
  '深黄色': 'Dark Yellow', '墨绿': 'Dark Green', '桃粉色': 'Peach Pink',
  '天空蓝': 'Sky Blue', '杏仁黄': 'Almond Yellow', '血红': 'Blood Red',
  '薰衣草紫': 'Lavender purple', '银色': 'Silver', '荧光橙': 'Fluorescent Orange',
  '荧光红': 'Fluorescent Red', '荧光黄': 'Fluorescent Yellow', '荧光绿': 'Fluorescent Green',
  '紫色': 'Purple', '自然色': 'Natural', '棕色': 'Brown',
  // 哑光
  '牛皮纸': 'Matte Kraft', '薄粉色': 'Slender Pink', '薄荷绿': 'Mint Green',
  '薄绿': 'Slender Green', '薄紫': 'Slender Purple', '宝蓝色': 'Royal blue',
  '冰蓝': 'Ice blue', '车厘子红': 'Chelsea Red', '橙红': 'Orange Red',
  '赤陶土': 'Matte Terracotta', '淡橘色': 'Pastel orange', '淡紫': 'Lavender',
  '丁香紫': 'Lilac Purple', '浅黄': 'Light Yellow', '枫炽红': 'Maple Red',
  '橄榄绿': 'Matte Olive Green', '高贵紫': 'Noble Purple', '海军蓝': 'Matte Navy',
  '消光黑': 'Matte Black', '哑光黄': 'Matte Yellow', '灰白': 'Offwhite',
  '焦糖橙': 'Burnt Orange', '芥末黄': 'Matte Mustard Yellow', '芥末绿': 'Mustard Green',
  '军绿': 'Army Green', '科技灰': 'Matte Tech Gray', '哑光青碧色': 'Bluish Gray',
  '栗色': 'Maroon', '麦芽色': 'Matte Malt Clay', '明黄': 'Hot yellow',
  '奶黄': 'Creamy yellow', '奶绿': 'Milk Green', '嫩青': 'Vivid Cyan',
  '暖灰': 'Matte Warm Gray', '浅赤陶土': 'Light Matte Terracotta', '浅肤色': 'Light Skin',
  '浅米白': 'Light Beige', '浅木色': 'Light Wood', '青绿': 'Green Aurora',
  '晴蓝': 'Sunny Blue', '珊瑚粉': 'Coral Pink', '深棕': 'Dark Brown',
  '水蓝': 'Aqua Blue', '松绿': 'Pine Green', '松石绿': 'Matte Turquoise',
  '藤紫': 'Rattan Purple', '烟灰': 'Ash Gray', '烟熏紫': 'Ash Purple',
  '夜岩黑': 'Nightstone black',
  // 丝绸
  '钢铁侠红': 'Iron Man Red', '琉璃金': 'Glazed Gold', '玫瑰红': 'Rose Red',
  '深蓝': 'Deep Blue', '深绿': 'Deep Green', '丝绸荧光绿': 'Neon Green',
  // 金属
  '午夜绿': 'Midnight Green', '咖啡金': 'Coffee Gold', '金属蓝': 'Metal Blue',
  '玫瑰金': 'Rose gold', '浅灰绿': 'Light gray green', '深灰绿': 'Dark Gray Green',
  '太空灰': 'Space Gray', '霞光橙': 'Sunglow Orange', '香槟金': 'Champagne Gold',
  // 变色
  'UV蓝': 'UV Blue', 'UV紫': 'UV Purple', '紫红橙渐变': 'Purple-Red-Orange',
  '夜光绿': 'Glow In The Dark Green', '夜光青': 'Glow In The Dark Cyan', '夜光蓝': 'Glow In The Dark Blue',
  '黑紫红渐变': 'Black-Purple-Red',
};

SPECIAL_FILAMENT_PALETTES.qidi = {
  // QIDI 官方英文选项，中文由本工具配译。
  // https://us.qidi3d.com/products/pla-matte-basic
  // https://us.qidi3d.com/products/qidi-tech-pla-matte-filament
  // https://us.qidi3d.com/products/pla-wood-filament
  '拿铁棕': 'Latte Brown', '芝麻黑': 'Sesame Black', '椰子白': 'Coconut White', '薄荷蓝': 'Mint Blue',
  '麦芽绿': 'Malt Green', '蜜桃粉': 'Peach Pink', '西瓜红': 'Watermelon Red', '奶绿': 'Milky Green',
  '科技灰': 'Tech Gray', '烟灰': 'Ash Gray', '暖灰': 'Warm Gray', '麦芽陶土色': 'Malt Clay',
  '牛皮纸色': 'Kraft', '雪松棕': 'Cedar Brown',
};

SPECIAL_FILAMENT_PALETTES.fiberlogy = {
  // Fiberlogy 官方英文选项，中文由本工具配译。数字区分厂家的三款肤色。
  // https://fiberlogy.com/en/filaments/pla-en/easy-pla-en/
  // https://fiberlogy.com/en/product/fibersilk-pla-filament-s2/
  '缟玛瑙色': 'Onyx', '糖果色': 'Candy', '不锈钢色': 'Inox', '肤色1号': 'Skin Tone 1',
  '肤色2号': 'Skin Tone 2', '肤色3号': 'SkinTone 3', '宝石红': 'Ruby Red', '爱尔兰绿': 'Irish Green',
  '石墨色': 'Graphite', '透光浮雕白': 'Lithophane White', '柔彩丁香紫': 'Pastel Lilac', '外星绿': 'Alien Green',
  '真金色': 'True Gold', '极光色': 'Aurora', '纯正蓝': 'True Blue', '光谱蓝': 'Spectra Blue',
  '砂岩色': 'Sandstone', '缟玛瑙金': 'Onyx Gold', '花岗岩色': 'Granite', '眩晕色': 'Vertigo',
  '午夜天空': 'Midnight Sky', '撒哈拉米色': 'Sahara Beige', '黄铜色': 'Brass', '青铜色': 'Bronze',
};

SPECIAL_FILAMENT_PALETTES.colorfabb = {
  // colorFabb 官方 PLA/PHA 商品名，中文为本工具配译。Mint Turquoise 规范了商店拼写。
  // https://colorfabb.com/filaments/materials/pla-filaments/pla-pha
  // https://colorfabb.com/broom-yellow-ral-1032
  // https://colorfabb.com/pla-600015-reseda-green-ral-6011-2-85-750
  '荷兰橙': 'Dutch Orange', '蓝调白': 'Blueish White', '亮银色': 'Shining Silver',
  '标准白': 'Standard White', '标准黑': 'Standard Black', '浅金色': 'Pale Gold',
  '薄荷松石绿': 'Mint Turquoise', '信号黄': 'Signal Yellow', '叶绿色': 'Leaf Green',
  '金雀花黄': 'Broom Yellow', '木犀草绿': 'Reseda Green',
};

SPECIAL_FILAMENT_PALETTES.formfutura = {
  // FormFutura 官方 Galaxy PLA 与 ColorMorph 选项，中文为本工具配译。
  // https://www.formfutura.com/galaxy-pla
  // https://www.formfutura.com/high-gloss-pla-colormorph
  '仙女座紫': 'Andromeda Purple', '木卫四黄': 'Callisto Yellow', '香槟金': 'Champagne Gold',
  '翡翠绿': 'Emerald Green', '双子座蓝': 'Gemini Blue', '木星棕': 'Jupiter Brown',
  '水星棕': 'Mercury Brown', '蛋白石绿': 'Opal Green', '猎户座蓝': 'Orion Blue',
  '宝石红': 'Ruby Red', '太空灰': 'Space Grey', '钛银色': 'Titanium Silver',
  '蓝绿双色': 'Blue & Green', '金银双色': 'Gold & Silver', '绿品红双色': 'Green & Magenta',
  '品红银双色': 'Magenta & Silver', '粉紫双色': 'Pink & Purple', '红黑双色': 'Red & Black',
  '银紫双色': 'Silver & Purple', '白绿双色': 'White & Green', '黄粉双色': 'Yellow & Pink',
};
