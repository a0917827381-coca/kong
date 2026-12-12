// 《論語象棋・墨韻》v5.0 — 核心資料表（15 名將棋種、八純卦鐵律、天道十重試煉、兵法手冊）

const SAVE_KEY = 'lunyu_xiangqi_v50_save';
let COLS = 9;
let ROWS = 10;
const TILE_PX = 128;
let WORLD_W = COLS * TILE_PX;     // 1152 (象棋) / 512 (暗棋)
let WORLD_H = ROWS * TILE_PX;     // 1280 (象棋) / 1024 (暗棋)

const DARK_PIECE_RANK = {
  king: 7, advisor: 6, elephant: 5, chariot: 4, horse: 3, cannon: 2, pawn: 1
};
const HEX_ROTATE_PLIES = 4;       // 每 4 手（雙方各走 2 步）自動輪轉下一卦

const ANIM_DEFS = {
  idle:   { start: 0,  count: 4, loop: true,  fps: 6 },
  walk:   { start: 4,  count: 6, loop: true,  fps: 12 },
  attack: { start: 10, count: 6, loop: false, fps: 12, hitOffset: 2 },
  cast:   { start: 16, count: 8, loop: false, fps: 11, hitOffset: 4 },
  hurt:   { start: 24, count: 2, loop: false, fps: 10 },
  die:    { start: 26, count: 2, loop: false, fps: 8 }
};

const PIECE_TYPES = {
  king:     { stamp: '帥', name: '主帥', moveRule: '九宮格內直走 1 格（被吃即落敗）', isMajor: true,  isRanged: false, aiVal: 10000 },
  advisor:  { stamp: '仕', name: '近仕', moveRule: '九宮格內斜走 1 格',             isMajor: false, isRanged: false, aiVal: 260 },
  elephant: { stamp: '相', name: '大相', moveRule: '走田字 2 格不過河（塞象眼受阻）', isMajor: false, isRanged: false, aiVal: 300 },
  chariot:  { stamp: '車', name: '戰車', moveRule: '直線任意格（不可越子）',         isMajor: true,  isRanged: false, aiVal: 900 },
  horse:    { stamp: '馬', name: '鐵騎', moveRule: '走日字（蹩馬腿受阻；震卦不拐腳）', isMajor: true,  isRanged: false, aiVal: 460 },
  cannon:   { stamp: '炮', name: '神炮', moveRule: '直走隔 1 子吃（離卦 3 格內免架）', isMajor: true,  isRanged: true,  aiVal: 520 },
  pawn:     { stamp: '兵', name: '先鋒', moveRule: '過河前直走 1 格，過河可橫走（巽卦未過河亦可橫走）', isMajor: false, isRanged: false, aiVal: 180 }
};

const TRIGRAM_LABELS = {
  qian: '乾', kun: '坤', kan: '坎', li: '離',
  zhen: '震', xun: '巽', gen: '艮', dui: '兌'
};

const ALL_PLAYER_IDS = [
  'p_kong', 'p_hui', 'p_yanzhengzai', 'p_zhonggong', 'p_min',
  'p_lu', 'p_ranyou', 'p_agu', 'p_nanzi',
  'p_zixia', 'p_gong', 'p_wo', 'p_boniu', 'p_ziyou', 'p_taishan'
];

// 15 位孔門名將：象棋走法 ＋ 1 句招牌絕技 ＋ 專屬大絕處刑演出
const DATA_UNITS = {
  p_kong: {
    id: 'p_kong', char: '孔', name: '孔子', pieceType: 'king',
    yinYang: '陽/陰', trigram: 'qian', color: '#9a7b3c',
    spriteSheetKey: 'assets/sprites/kong.png',
    startPos: [9, 4],
    skillName: '韋編三絕',
    skillDesc: '每局 2 次，可放棄走子直接切換天時卦象（重置倒數 4 手）。天生【陽/陰雙全】可與任意相鄰友軍湊成太極護體！',
    activeSkill: { type: 'hex_flip', maxUses: 2, btnLabel: '☯ 韋編三絕（切卦）' },
    ultTitle: '朝聞道，夕死可矣', ultGlyph: '道', ultColor: '#ecd29b', vfxStyle: 'kong_beam'
  },
  p_hui: {
    id: 'p_hui', char: '回', name: '顏回', pieceType: 'advisor',
    yinYang: '陰', trigram: 'kan', color: '#2b7a69',
    spriteSheetKey: 'assets/sprites/hui.png',
    startPos: [9, 3],
    skillName: '一簞食',
    skillDesc: '每局 1 次，可放棄走子復活 1 名陣亡的非帥友軍回到己方九宮空位。',
    activeSkill: { type: 'revive', maxUses: 1, btnLabel: '✨ 一簞食（復活）' },
    ultTitle: '簞瓢陋巷・心齋復甦', ultGlyph: '仁', ultColor: '#79c997', vfxStyle: 'domain_pillar'
  },
  p_yanzhengzai: {
    id: 'p_yanzhengzai', char: '徵', name: '顏徵在', pieceType: 'advisor',
    yinYang: '陰', trigram: 'kun', color: '#8f6b47',
    spriteSheetKey: 'assets/sprites/yanzhengzai.png',
    startPos: [9, 5],
    skillName: '聖母慈光',
    skillDesc: '與她上下左右相鄰的友軍，免疫「炮」的隔山狙殺（子夏除外）。',
    activeSkill: null,
    ultTitle: '聖母慈光・禮容鎮邪', ultGlyph: '慈', ultColor: '#ecd29b', vfxStyle: 'domain_pillar'
  },
  p_zhonggong: {
    id: 'p_zhonggong', char: '弓', name: '仲弓', pieceType: 'elephant',
    yinYang: '陽', trigram: 'gen', color: '#8a6b2d',
    spriteSheetKey: 'assets/sprites/zhonggong.png',
    startPos: [9, 2],
    skillName: '泰山石敢當',
    skillDesc: '被近戰棋子（車／馬／兵／帥／仕／相）硬吃時，直接觸發【驚天反殺】轟飛對手！',
    activeSkill: null,
    ultTitle: '泰山石敢當・南面鎮嶽', ultGlyph: '敬', ultColor: '#d4af6a', vfxStyle: 'zhong_slam'
  },
  p_min: {
    id: 'p_min', char: '騫', name: '閔子騫', pieceType: 'elephant',
    yinYang: '陰', trigram: 'gen', color: '#0284c7',
    spriteSheetKey: 'assets/sprites/min.png',
    startPos: [9, 6],
    skillName: '共患難',
    skillDesc: '上下左右相鄰友軍被吃時自動替死，並凍結兇手 1 回合無法移動（子夏與泰山婦人無視替死）。',
    activeSkill: null,
    ultTitle: '蘆衣順母・極寒封凍', ultGlyph: '孝', ultColor: '#8ec9c2', vfxStyle: 'frost_domain'
  },
  p_lu: {
    id: 'p_lu', char: '路', name: '子路', pieceType: 'chariot',
    yinYang: '陽', trigram: 'zhen', color: '#b83b34',
    spriteSheetKey: 'assets/sprites/lu.png',
    startPos: [9, 0],
    skillName: '暴虎馮河',
    skillDesc: '吃子後可選擇再往前貫穿 1 格空位；【震卦】期間被近戰吃時直接觸發【驚天反殺】！',
    activeSkill: null,
    ultTitle: '暴虎馮河・結纓不屈', ultGlyph: '勇', ultColor: '#f0a45d', vfxStyle: 'lu_pierce'
  },
  p_ranyou: {
    id: 'p_ranyou', char: '有', name: '冉有', pieceType: 'chariot',
    yinYang: '陽', trigram: 'zhen', color: '#9c5a2c',
    spriteSheetKey: 'assets/sprites/ranyou.png',
    startPos: [9, 8],
    skillName: '打帶跑',
    skillDesc: '吃子後可選擇沿原路後退 1～2 格空位撤回安全位置。',
    activeSkill: null,
    ultTitle: '足兵足食・萬箭齊發', ultGlyph: '伐', ultColor: '#f0a45d', vfxStyle: 'ranyou_rain'
  },
  p_agu: {
    id: 'p_agu', char: '谷', name: '阿谷處女', pieceType: 'horse',
    yinYang: '陰', trigram: 'xun', color: '#3b8a82',
    spriteSheetKey: 'assets/sprites/agu.png',
    startPos: [9, 1],
    skillName: '贈佩試心',
    skillDesc: '每局 1 次，被近戰吃時若正後方 1 格有空位，後跳閃避並直接【驚天反殺】對手！',
    activeSkill: null,
    ultTitle: '清流身法・五連機鋒', ultGlyph: '清', ultColor: '#8ec9c2', vfxStyle: 'agu_dash'
  },
  p_nanzi: {
    id: 'p_nanzi', char: '南', name: '南子', pieceType: 'horse',
    yinYang: '陰', trigram: 'dui', color: '#a84a5c',
    spriteSheetKey: 'assets/sprites/nanzi.png',
    startPos: [9, 7],
    skillName: '魅影傾澤',
    skillDesc: '移動或吃子後，落點上下左右相鄰的敵子下一回合【無法吃子】（只能移動）。',
    activeSkill: null,
    ultTitle: '帷幕籌謀・傾國落花', ultGlyph: '魅', ultColor: '#e0827c', vfxStyle: 'nanzi_petal'
  },
  p_zixia: {
    id: 'p_zixia', char: '夏', name: '子夏', pieceType: 'cannon',
    yinYang: '陽', trigram: 'li', color: '#2e6f73',
    spriteSheetKey: 'assets/sprites/zixia.png',
    startPos: [7, 1],
    skillName: '穿楊雅射',
    skillDesc: '吃子時【無視一切反殺、替死、格擋與免疫】（可強穿艮卦九宮、坤卦彈回與顏徵在免炮）！',
    activeSkill: null,
    ultTitle: '博學而篤志・貫心一箭', ultGlyph: '貫', ultColor: '#8ec9c2', vfxStyle: 'zixia_beam'
  },
  p_gong: {
    id: 'p_gong', char: '貢', name: '子貢', pieceType: 'cannon',
    yinYang: '陽', trigram: 'kun', color: '#b58931',
    spriteSheetKey: 'assets/sprites/gong.png',
    startPos: [7, 7],
    skillName: '以財易卦',
    skillDesc: '每局 1 次，可放棄走子與場上任一【非帥】友軍互換位置（仕不可離九宮、相不可過河；專用於奇襲偷渡或撤離大子）！',
    activeSkill: { type: 'swap_ally', maxUses: 1, btnLabel: '💰 以財易卦（換位）' },
    ultTitle: '貨殖通神・連騎壓陣', ultGlyph: '義', ultColor: '#ecd29b', vfxStyle: 'gong_gold'
  },
  p_wo: {
    id: 'p_wo', char: '我', name: '宰我', pieceType: 'pawn',
    yinYang: '陰', trigram: 'xun', color: '#4d7a72',
    spriteSheetKey: 'assets/sprites/wo.png',
    startPos: [6, 0],
    skillName: '反唇相譏',
    skillDesc: '被吃時直接【永久封印】兇手的招牌絕技！',
    activeSkill: null,
    ultTitle: '利口捷辯・反唇封喉', ultGlyph: '舌', ultColor: '#6ea8a1', vfxStyle: 'ripple_seal'
  },
  p_boniu: {
    id: 'p_boniu', char: '牛', name: '冉伯牛', pieceType: 'pawn',
    yinYang: '陰', trigram: 'kan', color: '#5c4b7d',
    spriteSheetKey: 'assets/sprites/boniu.png',
    startPos: [6, 2],
    skillName: '斯疾我承',
    skillDesc: '被吃時觸發【同歸於盡】，直接帶走兇手一起出局（專換對方車馬炮；乾卦陽棋與子夏可破）！',
    activeSkill: null,
    ultTitle: '天喪予・厄運同歸', ultGlyph: '命', ultColor: '#b87ce6', vfxStyle: 'boniu_curse'
  },
  p_ziyou: {
    id: 'p_ziyou', char: '游', name: '子游', pieceType: 'pawn',
    yinYang: '陰', trigram: 'dui', color: '#3e7a8c',
    spriteSheetKey: 'assets/sprites/ziyou.png',
    startPos: [6, 6],
    skillName: '武城弦歌',
    skillDesc: '過河後可【斜走 1 格】，且吃子時無視對方的太極護體反殺！',
    activeSkill: null,
    ultTitle: '武城弦歌・雅樂破陣', ultGlyph: '樂', ultColor: '#8ec9c2', vfxStyle: 'ziyou_music'
  },
  p_taishan: {
    id: 'p_taishan', char: '婦', name: '泰山婦人', pieceType: 'pawn',
    yinYang: '陰', trigram: 'li', color: '#9e3535',
    spriteSheetKey: 'assets/sprites/taishan.png',
    startPos: [6, 8],
    skillName: '苛政猛於虎',
    skillDesc: '過河後向前直線可走 【1～2 格】，吃子時無視任何替死、格擋與免疫！',
    activeSkill: null,
    ultTitle: '苛政猛於虎・三虎撕裂', ultGlyph: '怨', ultColor: '#c83e37', vfxStyle: 'taishan_claw'
  }
};

// 八純卦：每 4 手自動輪轉，每卦只改寫「一條象棋鐵律」
const DATA_HEXAGRAMS = [
  {
    id: 'qian', symbol: '☰', name: '乾卦・天行健', shortName: '乾卦',
    ruleTitle: '陽棋破反殺',
    desc: '所有【陽】棋吃子時，無視對方一切反殺與同歸於盡！',
    color: '#ecd29b'
  },
  {
    id: 'kun', symbol: '☷', name: '坤卦・厚德載物', shortName: '坤卦',
    ruleTitle: '陰棋半場彈回',
    desc: '所有【陰】棋在己方半場被吃時，格擋彈回（攻擊方退回原位；子夏與泰山婦人除外）！',
    color: '#c9a66b'
  },
  {
    id: 'zhen', symbol: '☳', name: '震卦・驚雷破陣', shortName: '震卦',
    ruleTitle: '馬不拐腳・子路反殺',
    desc: '全場【馬不拐腳】無視蹩馬腿；且子路被近戰吃時觸發【驚天反殺】！',
    color: '#f0a45d'
  },
  {
    id: 'xun', symbol: '☴', name: '巽卦・清風無礙', shortName: '巽卦',
    ruleTitle: '未過河兵可橫走',
    desc: '全場【兵卒未過河即可左右橫走 1 格】！',
    color: '#79c997'
  },
  {
    id: 'li', symbol: '☲', name: '離卦・天火明夷', shortName: '離卦',
    ruleTitle: '炮免炮架',
    desc: '全場【炮免炮架】，可直接吃直線 1～3 格內無遮擋的敵子！',
    color: '#f07167'
  },
  {
    id: 'kan', symbol: '☵', name: '坎卦・楚河漲水', shortName: '坎卦',
    ruleTitle: '近戰禁渡楚河',
    desc: '【楚河漲水】雙方近戰棋子暫時無法跨越楚河漢界（炮隔河照打）！',
    color: '#6ea8c9'
  },
  {
    id: 'gen', symbol: '☶', name: '艮卦・九宮堅壁', shortName: '艮卦',
    ruleTitle: '九宮免疫被吃',
    desc: '雙方【九宮格內所有棋子免疫被吃】（子夏與泰山婦人除外）！',
    color: '#b8b0a2'
  },
  {
    id: 'dui', symbol: '☱', name: '兌卦・陰陽互濟', shortName: '兌卦',
    ruleTitle: '單鄰即成太極',
    desc: '相鄰只要有 【1 名異性陰陽友軍】即觸發太極護體反殺（原本需 2 名）！',
    color: '#8ec9c2'
  }
];

// 暗棋專屬八純卦：每 4 手自動輪轉，緊扣翻牌、階級、隔山打牛與單格走位
const DATA_DARK_HEXAGRAMS = [
  {
    id: 'qian', symbol: '☰', name: '乾卦・陽棋越階', shortName: '乾卦',
    ruleTitle: '陽棋階級+1・破反殺',
    desc: '所有【陽】棋吃子時階級視為 +1（車吃相、馬吃車），且無視一切反殺與同歸！',
    color: '#ecd29b'
  },
  {
    id: 'kun', symbol: '☷', name: '坤卦・厚德免秒', shortName: '坤卦',
    ruleTitle: '陰棋免高2階秒殺',
    desc: '所有【陰】棋免疫被「高 2 階以上」的敵子近戰吃掉（子夏、泰山婦人與炮除外）！',
    color: '#c9a66b'
  },
  {
    id: 'zhen', symbol: '☳', name: '震卦・驚雷斜切', shortName: '震卦',
    ruleTitle: '車馬可斜走吃子',
    desc: '全場【車、馬】可走「斜角 1 格」移動或吃子，瞬間打破十字僵局！',
    color: '#f0a45d'
  },
  {
    id: 'xun', symbol: '☴', name: '巽卦・清風疾走', shortName: '巽卦',
    ruleTitle: '明棋純移動走2格',
    desc: '全場明棋【純移動】時可直線走 1～2 格（不可越子，吃子仍限 1 格）！',
    color: '#79c997'
  },
  {
    id: 'li', symbol: '☲', name: '離卦・神炮貼臉', shortName: '離卦',
    ruleTitle: '炮免架直吃相鄰',
    desc: '全場【炮】免炮架，可直接吃掉上下左右相鄰的任意階級敵子！',
    color: '#f07167'
  },
  {
    id: 'kan', symbol: '☵', name: '坎卦・迷霧禁翻', shortName: '坎卦',
    ruleTitle: '禁止翻開新暗棋',
    desc: '雙方暫時【無法翻開新的暗棋】，只能移動或吃明棋（無明棋可動則自動解禁）！',
    color: '#6ea8c9'
  },
  {
    id: 'gen', symbol: '☶', name: '艮卦・新翻無敵', shortName: '艮卦',
    ruleTitle: '剛翻出免疫1回合',
    desc: '本回合剛被翻開的棋子獲得【免疫被吃】保護 1 回合（子夏與泰山婦人可破）！',
    color: '#b8b0a2'
  },
  {
    id: 'dui', symbol: '☱', name: '兌卦・單鄰太極', shortName: '兌卦',
    ruleTitle: '1名異性友軍即反殺',
    desc: '相鄰只要有 【1 名異性陰陽明棋友軍】即觸發太極護體反殺！',
    color: '#8ec9c2'
  }
];

// 暗棋專屬 15 名將效果說明
const DATA_DARK_HERO_SKILLS = {
  p_kong:        { name: '韋編三絕', desc: '每局 1 次，放棄行動直接切換任一暗棋八純卦；天生陽/陰雙全易湊太極護體！' },
  p_hui:         { name: '一簞食',   desc: '每局 1 次，放棄行動復活 1 名陣亡的非帥友軍至場上空格！' },
  p_yanzhengzai: { name: '聖母慈光', desc: '相鄰明棋友軍免疫「炮」的隔山狙殺（子夏除外）。' },
  p_zhonggong:   { name: '泰山石敢當', desc: '被比自己大階（帥／仕）近戰硬吃時，直接觸發【驚天反殺】轟飛對手！' },
  p_min:         { name: '共患難',   desc: '相鄰明棋友軍被吃時自動替死，並凍結兇手 1 回合（子夏與泰山婦人無視）。' },
  p_lu:          { name: '暴虎馮河', desc: '可越階吃掉【相】！吃子後若該方向下一格為空，可選擇再推進 1 格。' },
  p_ranyou:      { name: '打帶跑',   desc: '吃子後可選擇退回原格，實現暗棋無傷偷吃！' },
  p_agu:         { name: '贈佩試心', desc: '被翻開瞬間，自動【透視】上下左右相鄰暗棋的真實身分（僅己方可見）！' },
  p_nanzi:       { name: '魅影傾澤', desc: '移動或吃子後，落點相鄰敵子下回合【無法吃子】（只能移動）。' },
  p_zixia:       { name: '穿楊雅射', desc: '隔山打牛無視一切反殺、替死與免疫，且可【直接盲狙轟飛未翻開的暗棋】！' },
  p_gong:        { name: '以財易卦', desc: '每局 1 次，放棄行動與場上任一【明棋友軍】或【未翻暗棋】互換位置！' },
  p_wo:          { name: '反唇相譏', desc: '被吃時直接【永久封印】兇手的招牌絕技！' },
  p_boniu:       { name: '斯疾我承', desc: '被吃時觸發【同歸於盡】，直接帶走兇手一起出局（暗棋最強大子地雷）！' },
  p_ziyou:       { name: '武城弦歌', desc: '不只能吃【帥】，連【仕】也能越階斬殺，且吃子無視太極反殺！' },
  p_taishan:     { name: '苛政猛於虎', desc: '可走【斜角 1 格】吃子，且吃子無視一切替死、艮卦無敵與坤卦免秒！' }
};

// 天道之塔 11 層：1F～8F 高階八卦排局（零開場秒殺・實戰攻防連段）＋ 9F～10F 完整 15v15 對弈
const DATA_TOWER_10 = [
  {
    floor: 1, mode: 'puzzle', lockHex: 'qian', startHex: 'qian', aiTier: 'puzzle',
    icon: '☀️', title: '一重・乾天破壁', sub: '八卦排局・陽車破反殺防線',
    bossHero: 'p_zhonggong', color: '#ecd29b',
    tip: '敵營由仲弓（近戰反殺）與冉伯牛（同歸於盡）鎖死中路！乾卦下【陽棋無視反殺與同歸】：善用子路、冉有兩台陽車撕開防線，切忌讓陰馬阿谷撞上反殺！',
    playerSetup: [
      { id: 'p_kong', r: 9, c: 4 },
      { id: 'p_yanzhengzai', r: 9, c: 5 },
      { id: 'p_zhonggong', r: 7, c: 4 },
      { id: 'p_lu', r: 5, c: 2 },
      { id: 'p_ranyou', r: 6, c: 5 },
      { id: 'p_agu', r: 6, c: 3 }
    ],
    enemySetup: [
      { id: 'p_kong', r: 0, c: 4 },
      { id: 'p_hui', r: 0, c: 3 },
      { id: 'p_yanzhengzai', r: 0, c: 5 },
      { id: 'p_zhonggong', r: 2, c: 4 },
      { id: 'p_boniu', r: 3, c: 5 },
      { id: 'p_ranyou', r: 4, c: 1 },
      { id: 'p_nanzi', r: 4, c: 7 }
    ]
  },
  {
    floor: 2, mode: 'puzzle', lockHex: 'kun', startHex: 'kun', aiTier: 'puzzle',
    icon: '🌍', title: '二重・坤地反噬', sub: '八卦排局・南岸陰盾×苛政破坤',
    bossHero: 'p_yanzhengzai', color: '#c9a66b',
    tip: '坤卦下己方半場的陰棋被吃會彈回！南岸善用阿谷、閔子騫與顏徵在當「彈回鐵壁」穩守，北岸唯有【泰山婦人】與【子夏】能無視敵方的坤卦彈回破宮！',
    playerSetup: [
      { id: 'p_kong', r: 9, c: 4 },
      { id: 'p_yanzhengzai', r: 8, c: 4 },
      { id: 'p_min', r: 7, c: 2 },
      { id: 'p_agu', r: 6, c: 4 },
      { id: 'p_taishan', r: 4, c: 3 },
      { id: 'p_zixia', r: 7, c: 6 }
    ],
    enemySetup: [
      { id: 'p_kong', r: 0, c: 4 },
      { id: 'p_hui', r: 1, c: 4 },
      { id: 'p_yanzhengzai', r: 0, c: 5 },
      { id: 'p_min', r: 2, c: 6 },
      { id: 'p_lu', r: 5, c: 1 },
      { id: 'p_ranyou', r: 5, c: 7 },
      { id: 'p_wo', r: 3, c: 3 }
    ]
  },
  {
    floor: 3, mode: 'puzzle', lockHex: 'zhen', startHex: 'zhen', aiTier: 'puzzle',
    icon: '⚡', title: '三重・震雷臥槽', sub: '八卦排局・雙馬越腳×避子路反殺',
    bossHero: 'p_lu', color: '#f0a45d',
    tip: '敵子路在震卦期間被近戰吃必反殺，切勿硬撞！善用震卦【全場馬不拐腳】，讓阿谷與南子直接越過重重馬腳突襲兩翼，配合南子魅影禁吃拿下九宮！',
    playerSetup: [
      { id: 'p_kong', r: 9, c: 4 },
      { id: 'p_hui', r: 9, c: 3 },
      { id: 'p_lu', r: 6, c: 4 },
      { id: 'p_agu', r: 4, c: 2 },
      { id: 'p_nanzi', r: 4, c: 6 },
      { id: 'p_gong', r: 7, c: 2 }
    ],
    enemySetup: [
      { id: 'p_kong', r: 0, c: 4 },
      { id: 'p_hui', r: 0, c: 3 },
      { id: 'p_yanzhengzai', r: 0, c: 5 },
      { id: 'p_wo', r: 3, c: 2 },
      { id: 'p_boniu', r: 3, c: 6 },
      { id: 'p_zhonggong', r: 2, c: 2 },
      { id: 'p_lu', r: 3, c: 4 },
      { id: 'p_ranyou', r: 5, c: 8 }
    ]
  },
  {
    floor: 4, mode: 'puzzle', lockHex: 'xun', startHex: 'xun', aiTier: 'puzzle',
    icon: '🌬️', title: '四重・巽風奇兵', sub: '八卦排局・未過河橫兵換車破陣',
    bossHero: 'p_agu', color: '#79c997',
    tip: '敵雙車殺入我方兵線！利用巽卦【兵卒未過河即可橫走】：左路冉伯牛橫走與敵車同歸、右路宰我橫走逼封敵車，化解危機後再由子游與子貢反打北岸！',
    playerSetup: [
      { id: 'p_kong', r: 9, c: 4 },
      { id: 'p_yanzhengzai', r: 9, c: 5 },
      { id: 'p_boniu', r: 6, c: 2 },
      { id: 'p_wo', r: 6, c: 6 },
      { id: 'p_ziyou', r: 3, c: 3 },
      { id: 'p_gong', r: 7, c: 5 }
    ],
    enemySetup: [
      { id: 'p_kong', r: 0, c: 4 },
      { id: 'p_hui', r: 0, c: 3 },
      { id: 'p_zhonggong', r: 2, c: 4 },
      { id: 'p_lu', r: 6, c: 1 },
      { id: 'p_ranyou', r: 6, c: 7 },
      { id: 'p_agu', r: 2, c: 6 }
    ]
  },
  {
    floor: 5, mode: 'puzzle', lockHex: 'li', startHex: 'li', aiTier: 'puzzle',
    icon: '🔥', title: '五重・離火砲陣', sub: '八卦排局・調炮進距×免架穿宮',
    bossHero: 'p_zixia', color: '#f07167',
    tip: '離卦【炮免炮架，可直吃 1～3 格無遮擋敵子】！先調動子夏與子貢進駐 3 格射程，用子夏無視替死與免炮的特性點破閔子騫防線，同時提防敵炮反狙！',
    playerSetup: [
      { id: 'p_kong', r: 9, c: 4 },
      { id: 'p_yanzhengzai', r: 9, c: 3 },
      { id: 'p_zhonggong', r: 7, c: 4 },
      { id: 'p_zixia', r: 5, c: 2 },
      { id: 'p_gong', r: 5, c: 6 },
      { id: 'p_nanzi', r: 6, c: 3 }
    ],
    enemySetup: [
      { id: 'p_kong', r: 0, c: 4 },
      { id: 'p_hui', r: 0, c: 3 },
      { id: 'p_yanzhengzai', r: 1, c: 5 },
      { id: 'p_min', r: 2, c: 4 },
      { id: 'p_zixia', r: 4, c: 6 },
      { id: 'p_ranyou', r: 6, c: 0 }
    ]
  },
  {
    floor: 6, mode: 'puzzle', lockHex: 'kan', startHex: 'kan', aiTier: 'puzzle',
    icon: '💧', title: '六重・坎水偷渡', sub: '八卦排局・以財易卦空投戰車',
    bossHero: 'p_boniu', color: '#6ea8c9',
    tip: '坎卦楚河漲水，南岸雙車無法渡河！觀察北岸孤軍【子貢】，發動【以財易卦】將南岸戰車直接空投渡河，在北岸展開近戰破宮！',
    playerSetup: [
      { id: 'p_kong', r: 9, c: 4 },
      { id: 'p_yanzhengzai', r: 9, c: 5 },
      { id: 'p_lu', r: 6, c: 1 },
      { id: 'p_ranyou', r: 6, c: 7 },
      { id: 'p_gong', r: 3, c: 2 },
      { id: 'p_zixia', r: 7, c: 4 }
    ],
    enemySetup: [
      { id: 'p_kong', r: 0, c: 4 },
      { id: 'p_hui', r: 0, c: 3 },
      { id: 'p_yanzhengzai', r: 0, c: 5 },
      { id: 'p_zhonggong', r: 2, c: 2 },
      { id: 'p_boniu', r: 2, c: 6 },
      { id: 'p_zixia', r: 3, c: 6 },
      { id: 'p_lu', r: 4, c: 1 }
    ]
  },
  {
    floor: 7, mode: 'puzzle', lockHex: 'gen', startHex: 'gen', aiTier: 'puzzle',
    icon: '⛰️', title: '七重・艮山復甦', sub: '八卦排局・一簞食復活×雙手破宮',
    bossHero: 'p_min', color: '#b8b0a2',
    tip: '艮卦九宮免疫被吃，僅子夏與泰山婦人能破！我方子夏已陣亡，快點選【顏回】發動【一簞食】將他復活，並護送北岸【泰山婦人】切入中路破宮！',
    playerGraveyard: ['p_zixia'],
    playerSetup: [
      { id: 'p_kong', r: 9, c: 4 },
      { id: 'p_hui', r: 9, c: 3 },
      { id: 'p_yanzhengzai', r: 8, c: 4 },
      { id: 'p_zhonggong', r: 7, c: 2 },
      { id: 'p_taishan', r: 4, c: 2 },
      { id: 'p_lu', r: 6, c: 6 }
    ],
    enemySetup: [
      { id: 'p_kong', r: 0, c: 4 },
      { id: 'p_hui', r: 1, c: 4 },
      { id: 'p_yanzhengzai', r: 0, c: 5 },
      { id: 'p_min', r: 2, c: 6 },
      { id: 'p_lu', r: 4, c: 0 },
      { id: 'p_ranyou', r: 4, c: 8 }
    ]
  },
  {
    floor: 8, mode: 'puzzle', lockHex: 'dui', startHex: 'dui', aiTier: 'puzzle',
    icon: '🌊', title: '八重・兌澤破太極', sub: '八卦排局・武城弦歌拆解連環太極',
    bossHero: 'p_nanzi', color: '#8ec9c2',
    tip: '兌卦下相鄰 1 名異性陰陽友軍即成太極反殺！敵中路全員掛太極光環，硬撞必被反轟！善用【子游】過河斜走且無視太極反殺的特性，逐步拆解連環陣！',
    playerSetup: [
      { id: 'p_kong', r: 9, c: 4 },
      { id: 'p_hui', r: 9, c: 3 },
      { id: 'p_zhonggong', r: 8, c: 4 },
      { id: 'p_ziyou', r: 3, c: 3 },
      { id: 'p_lu', r: 6, c: 2 },
      { id: 'p_agu', r: 6, c: 6 }
    ],
    enemySetup: [
      { id: 'p_kong', r: 0, c: 4 },
      { id: 'p_hui', r: 1, c: 4 },
      { id: 'p_yanzhengzai', r: 0, c: 5 },
      { id: 'p_zhonggong', r: 2, c: 4 },
      { id: 'p_nanzi', r: 3, c: 6 },
      { id: 'p_lu', r: 5, c: 1 },
      { id: 'p_ranyou', r: 5, c: 7 }
    ]
  },
  {
    floor: 9, mode: 'full', lockHex: null, startHex: null, aiTier: 'medium',
    icon: '☯️', title: '九重・陰陽演武', sub: '完整 15v15・每 4 手輪轉八純卦',
    bossHero: 'p_hui', color: '#79c997',
    tip: '完整 15v15 論語象棋實戰！開局親手卜卦定先後手與天時，每 4 手輪轉八純卦，運用反殺預警與主動絕技斬首孔子！'
  },
  {
    floor: 10, mode: 'full', lockHex: null, startHex: null, aiTier: 'master',
    icon: '👑', title: '十重・天道宗師', sub: '完整 15v15・宗師 AI 終極對弈',
    bossHero: 'p_kong', color: '#ecd29b',
    tip: '宗師級 AI 會精算反殺、主動切卦、復活與換位！吃掉對方的【帥・孔子】即登頂天道之塔！'
  },
  {
    floor: 11, mode: 'dark', lockHex: null, startHex: null, aiTier: 'master',
    icon: '🌑', title: '十一重・暗棋迷陣', sub: '4×8 半盤暗棋・30名將＋2空格・八卦魔改',
    bossHero: 'p_agu', color: '#a87cc7',
    tip: '4×8 半盤暗棋！30 位名將全蓋＋2 個空格。先翻出者定陣營，大吃小、兵吃帥、炮隔山打牛！每 4 手輪轉暗棋八純卦，善用阿谷透視、子夏盲狙暗棋與冉伯牛地雷！'
  }
];

const DATA_GUIDE_BOOK = {
  basics: [
    {
      seal: '棋', tone: 'gold', title: '30 秒上手論語象棋', sub: '9×10 棋盤・一人一步・斬首孔子勝',
      bullets: [
        '沿用標準象棋 <strong>9 路 × 10 路</strong> 棋盤、楚河漢界與九宮格，<strong>15 位孔門名將</strong>不重複對稱布陣（少 1 中兵，中路開局即交火，無王見王秒殺）。',
        '取消血條與戰意條！回歸最純粹的<strong>一人走一步</strong>，預設<strong>一擊必吃</strong>。',
        '<strong>唯一勝利條件</strong>：吃掉對方的【帥・孔子】即刻獲勝！'
      ]
    },
    {
      seal: '走', tone: 'cyan', title: '七大棋種走法速查', sub: '帥・仕・相・車・馬・炮・兵',
      bullets: [
        '<strong>帥（孔子）</strong>：九宮內直走 1 格｜<strong>仕（顏回／顏徵在）</strong>：九宮內斜走 1 格。',
        '<strong>相（仲弓／閔子騫）</strong>：走田字 2 格不過河（塞象眼受阻）。',
        '<strong>車（子路／冉有）</strong>：直線任意格｜<strong>馬（阿谷／南子）</strong>：走日字（蹩馬腿受阻）。',
        '<strong>炮（子夏／子貢）</strong>：直走，隔 1 子打牛吃子｜<strong>兵（宰我／伯牛／子游／泰山）</strong>：過河前直走，過河可橫走。'
      ]
    },
    {
      seal: '技', tone: 'purple', title: '三大限次主動絕技', sub: '點擊自己棋子下方按鈕發動（佔 1 手）',
      bullets: [
        '<strong>☯ 孔子【韋編三絕】</strong>（每局 2 次）：放棄走子，直接切換為任一八純卦並重置倒數 4 手。',
        '<strong>✨ 顏回【一簞食】</strong>（每局 1 次）：放棄走子，從陣亡列復活 1 名非帥友軍至己方九宮空位。',
        '<strong>💰 子貢【以財易卦】</strong>（每局 1 次）：放棄走子，與場上任一非帥友軍互換位置（仕不可離九宮、相不可過河）。'
      ]
    }
  ],
  counter: [
    {
      seal: '反', tone: 'crimson', title: '三種「驚天反殺」條件', sub: '硬吃觸發反殺，進攻方反被轟飛！',
      bullets: [
        '<strong>專屬反殺</strong>：仲弓【泰山石敢當】被近戰吃必反殺；震卦期間子路被近戰吃必反殺；阿谷處女每局 1 次後跳閃避反殺。',
        '<strong>陰陽太極護體</strong>：目標上下左右同時貼身站著「<strong>1 陽＋1 陰</strong>」友軍（孔子雙全算兩者；兌卦僅需 1 名異性陰陽友軍），硬吃直接觸發【太極反殺】！',
        '<strong>同歸於盡</strong>：冉伯牛【斯疾我承】被吃時直接帶走兇手一起出局。'
      ]
    },
    {
      seal: '破', tone: 'gold', title: '如何破解反殺與免疫？', sub: '破除優先序・絕不盲撞',
      bullets: [
        '<strong>盤面誠實預告</strong>：點選我方棋子時，所有可攻擊目標頭上會直接亮出 <strong>⚔吃 / ⚠反殺 / 💥同歸 / ❄替死 / 🛡彈回 / 🛡免疫</strong>，一目了然！',
        '<strong>絕對破除</strong>：<strong>子夏【穿楊雅射】</strong>無視一切反殺、替死與免疫；<strong>乾卦陽棋</strong>無視一切反殺與同歸；<strong>泰山婦人</strong>無視替死、彈回與九宮免疫；<strong>子游</strong>無視太極反殺。',
        '<strong>遠程免反殺</strong>：<strong>炮</strong>隔山吃子屬於遠程，不會觸發仲弓、震卦子路、阿谷或太極的近戰反殺（但受顏徵在【聖母慈光】保護）。'
      ]
    },
    {
      seal: '替', tone: 'cyan', title: '替死・封技・禁吃', sub: '功能型名將干擾機制',
      bullets: [
        '<strong>閔子騫【共患難】</strong>：相鄰友軍被吃時自動替死，並凍結兇手 1 回合無法移動。',
        '<strong>宰我【反唇相譏】</strong>：被吃時永久封印兇手的招牌絕技（頭上顯示「封」）。',
        '<strong>南子【魅影傾澤】</strong>：落點相鄰敵子下回合只能移動、無法吃子。'
      ]
    }
  ],
  hex: [
    {
      seal: '卦', tone: 'gold', title: '八純卦改寫象棋鐵律', sub: '每 4 手自動輪轉・孔子可隨時切卦',
      customHtml: `<div class="guide-hex-grid">
        <div class="guide-hex-item"><strong>☰ 乾卦</strong>：陽棋吃子無視一切反殺與同歸</div>
        <div class="guide-hex-item"><strong>☷ 坤卦</strong>：己方半場陰棋被吃時格擋彈回</div>
        <div class="guide-hex-item"><strong>☳ 震卦</strong>：全場馬不拐腳；子路被吃反殺</div>
        <div class="guide-hex-item"><strong>☴ 巽卦</strong>：兵卒未過河即可左右橫走</div>
        <div class="guide-hex-item"><strong>☲ 離卦</strong>：炮免炮架，直吃 3 格內無遮擋敵子</div>
        <div class="guide-hex-item"><strong>☵ 坎卦</strong>：楚河漲水，近戰禁渡河（炮除外）</div>
        <div class="guide-hex-item"><strong>☶ 艮卦</strong>：九宮格內免疫被吃（子夏/泰山除外）</div>
        <div class="guide-hex-item"><strong>☱ 兌卦</strong>：相鄰 1 名異性陰陽友軍即成太極反殺</div>
      </div>`
    }
  ],
  heroes: [
    {
      seal: '將', tone: 'gold', title: '帥・仕・相（守護中樞）', sub: '孔子・顏回・顏徵在・仲弓・閔子騫',
      bullets: [
        '<strong>帥・孔子（雙全）</strong>：韋編三絕切卦（2 次）。',
        '<strong>仕・顏回（陰）</strong>：一簞食復活陣亡友軍回九宮（1 次）。',
        '<strong>仕・顏徵在（陰）</strong>：相鄰友軍免疫炮的隔山狙殺。',
        '<strong>相・仲弓（陽）</strong>：被近戰硬吃直接反殺對手。',
        '<strong>相・閔子騫（陰）</strong>：相鄰友軍被吃時自動替死並凍結兇手 1 回合。'
      ]
    },
    {
      seal: '鋒', tone: 'crimson', title: '車・馬・炮（主力攻堅）', sub: '子路・冉有・阿谷・南子・子夏・子貢',
      bullets: [
        '<strong>車・子路（陽）</strong>：吃子後可往前貫穿 1 格；震卦被吃反殺。',
        '<strong>車・冉有（陽）</strong>：吃子後可沿原路後退 1～2 格打帶跑。',
        '<strong>馬・阿谷（陰）</strong>：每局 1 次被近戰吃時後跳閃避反殺。',
        '<strong>馬・南子（陰）</strong>：落點相鄰敵子下回合無法吃子。',
        '<strong>炮・子夏（陽）</strong>：無視一切反殺、替死、格擋與免疫。',
        '<strong>炮・子貢（陽）</strong>：每局 1 次與場上任一非帥友軍互換位置（仕不離宮、相不過河）。'
      ]
    },
    {
      seal: '卒', tone: 'cyan', title: '四大奇兵（前線奇變）', sub: '宰我・冉伯牛・子游・泰山婦人',
      bullets: [
        '<strong>兵・宰我（陰）</strong>：被吃時永久封印兇手招牌絕技。',
        '<strong>兵・冉伯牛（陰）</strong>：被吃時同歸於盡帶走兇手。',
        '<strong>兵・子游（陰）</strong>：過河後可斜走 1 格，無視太極反殺。',
        '<strong>兵・泰山婦人（陰）</strong>：過河後向前可走 2 格，無視替死與免疫。'
      ]
    }
  ],
  dark: [
    {
      seal: '暗', tone: 'purple', title: '半盤暗棋基本規則', sub: '4×8 棋盤・30 名將＋2 空格・全滅敵軍勝',
      bullets: [
        '使用 <strong>4×8（32 格）</strong>半盤，30 位孔門名將全數蓋牌洗勻，開局隨機留 <strong>2 個空格</strong>，第 2 手就能靈活走位。',
        '先手翻開第一顆棋決定雙方陣營；每回合可<strong>翻開暗棋</strong>、<strong>明棋走 1 格</strong>、<strong>吃相鄰敵明棋</strong>或<strong>發動主動技</strong>。',
        '<strong>階級大吃小</strong>：帥(7) > 仕(6) > 相(5) > 車(4) > 馬(3) > 炮(2) > 兵(1)，但<strong>兵可吃帥（帥不能吃兵）</strong>；<strong>炮</strong>隔 1 顆任意棋可遠程吃任意階級！'
      ]
    },
    {
      seal: '卦', tone: 'gold', title: '暗棋專屬八純卦', sub: '每 4 手自動輪轉・孔子可切卦',
      customHtml: `<div class="guide-hex-grid">
        <div class="guide-hex-item"><strong>☰ 乾卦</strong>：陽棋吃子階級+1，無視反殺與同歸</div>
        <div class="guide-hex-item"><strong>☷ 坤卦</strong>：陰棋免疫被高2階以上敵子近戰秒殺</div>
        <div class="guide-hex-item"><strong>☳ 震卦</strong>：車、馬可斜角 1 格移動或吃子</div>
        <div class="guide-hex-item"><strong>☴ 巽卦</strong>：明棋純移動可直線走 1～2 格</div>
        <div class="guide-hex-item"><strong>☲ 離卦</strong>：炮免炮架，可直接吃相鄰任意敵子</div>
        <div class="guide-hex-item"><strong>☵ 坎卦</strong>：暫時禁止翻開新暗棋（無明棋可動自動解禁）</div>
        <div class="guide-hex-item"><strong>☶ 艮卦</strong>：剛翻出的棋子免疫被吃 1 回合</div>
        <div class="guide-hex-item"><strong>☱ 兌卦</strong>：相鄰 1 名異性陰陽明棋友軍即成太極反殺</div>
      </div>`
    },
    {
      seal: '奇', tone: 'crimson', title: '暗棋專屬名將神技', sub: '透視・盲狙・越階・地雷',
      bullets: [
        '<strong>阿谷處女（馬）</strong>：被翻開瞬間，自動<strong>透視</strong>上下左右暗棋身分（僅己方可見）！',
        '<strong>子夏（炮）</strong>：隔山打牛無視一切防禦，且可<strong>直接盲狙轟飛未翻開的暗棋</strong>！',
        '<strong>子路（車）</strong>可越階吃相＋貫穿；<strong>子游（兵）</strong>可吃帥與仕；<strong>泰山婦人（兵）</strong>可斜角吃子破免疫；<strong>冉伯牛（兵）</strong>被吃同歸於盡！'
      ]
    }
  ]
};
