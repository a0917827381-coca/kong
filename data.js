// 《論語戰棋・墨韻》v3.2 — 天人合一六十四重卦・浩然戰意・單一本命天賦・專武二階開鋒
const MAX_MORALE = 5;
// ============================================================================
// 一、 資料定義（裝備資料庫、技能射程標籤、關卡首通掉落）
// ============================================================================
const SAVE_KEY = 'confucius_tactics_v05_mobile_save';
const GRID_SIZE = 9;
const TILE_PX = 128;
const WORLD_PX = GRID_SIZE * TILE_PX;

const ANIM_DEFS = {
  idle:   { start: 0,  count: 4, loop: true,  fps: 6 },
  walk:   { start: 4,  count: 6, loop: true,  fps: 11 },
  attack: { start: 10, count: 6, loop: false, fps: 12, hitOffset: 2 },
  cast:   { start: 16, count: 8, loop: false, fps: 11, hitOffset: 4 },
  hurt:   { start: 24, count: 2, loop: false, fps: 10 },
  die:    { start: 26, count: 2, loop: false, fps: 8 }
};

const SLOT_LABELS = { weapon: '兵器', ritual: '禮器', book: '典籍' };
const DATA_MATERIALS = {
  mat_kuang:    { id: 'mat_kuang',    name: '匡城金契',   stageId: 'lu_kuang',      stageName: '魯・匡城' },
  mat_wei:      { id: 'mat_wei',      name: '晝寢沉香木', stageId: 'wei_nanzi',     stageName: '衛・帝丘' },
  mat_song:     { id: 'mat_song',     name: '伐樹玄鐵',   stageId: 'song_huan',     stageName: '宋・商丘' },
  mat_wucheng:  { id: 'mat_wucheng',  name: '武城焦尾弦', stageId: 'lu_wucheng',    stageName: '魯・武城' },
  mat_xihe:     { id: 'mat_xihe',     name: '西河竹箋',   stageId: 'wei_xihe',      stageName: '衛西・西河' },
  mat_chencai:  { id: 'mat_chencai',  name: '陳蔡焦木簞', stageId: 'chencai',       stageName: '陳蔡荒野' },
  mat_chu:      { id: 'mat_chu',      name: '南牖寒玉',   stageId: 'chu_boss',      stageName: '楚・葉邑' },
  mat_jiagu:    { id: 'mat_jiagu',    name: '萊夷玄銅',   stageId: 'qi_jiagu',      stageName: '齊魯・夾谷' },
  mat_sandu:    { id: 'mat_sandu',    name: '三都古玉',   stageId: 'lu_sandu',      stageName: '魯・墮三都' },
  mat_huolin:   { id: 'mat_huolin',   name: '西狩麟角',   stageId: 'taishan_huolin',stageName: '泰山・獲麟' },
  mat_xingtan:  { id: 'mat_xingtan',  name: '蘆花寒絮',   stageId: 'ex_xingtan',    stageName: '曲阜・杏壇' },
  mat_weimu:    { id: 'mat_weimu',    name: '衛宮明珠',   stageId: 'ex_weimu',      stageName: '衛宮・帷幕' },
  mat_taishan:  { id: 'mat_taishan',  name: '白額虎骨',   stageId: 'ex_taishan',    stageName: '泰山之側' },
  mat_feiyi:    { id: 'mat_feiyi',    name: '顓臾攻城木', stageId: 'ex_feiyi',      stageName: '魯・費邑' },
  mat_agu:      { id: 'mat_agu',      name: '清流玉佩',   stageId: 'ex_agu',        stageName: '魯南・阿谷' }
};

const DATA_EQUIPS = {
  // ---- 一階・基礎兵器胚體 (4件，市集 180 兩無限購，鍛造專武用) ----
  base_sword: {
    id: 'base_sword', slot: 'weapon', tier: 'base', name: '青銅長劍', atkBonus: 5,
    shortDesc: '【基礎胚體】攻擊 +5（可鍛造統帥／近戰專屬兵器）',
    fullDesc: '【一階・基礎兵器胚體】攻擊力 +5。可於【孔門營地 → 器作鍛造】搭配關卡專屬素材合成二階專屬神兵。',
    sourceType: 'shop', price: 180, sourceLabel: '列國市集 180 兩購買'
  },
  base_halberd: {
    id: 'base_halberd', slot: 'weapon', tier: 'base', name: '玄鐵長戟', atkBonus: 6,
    shortDesc: '【基礎胚體】攻擊 +6（可鍛造先鋒／重裝專屬兵器）',
    fullDesc: '【一階・基礎兵器胚體】攻擊力 +6。可於【孔門營地 → 器作鍛造】搭配關卡專屬素材合成二階專屬神兵。',
    sourceType: 'shop', price: 180, sourceLabel: '列國市集 180 兩購買'
  },
  base_slip: {
    id: 'base_slip', slot: 'weapon', tier: 'base', name: '素面竹簡', atkBonus: 4, startQiBonus: 10,
    shortDesc: '【基礎胚體】攻擊 +4、開局氣 +10（法師／輔助胚體）',
    fullDesc: '【一階・基礎兵器胚體】攻擊力 +4。可於【孔門營地 → 器作鍛造】搭配關卡素材合成二階專屬神兵。',
    sourceType: 'shop', price: 180, sourceLabel: '列國市集 180 兩購買'
  },
  base_bow: {
    id: 'base_bow', slot: 'weapon', tier: 'base', name: '柘木長弓', atkBonus: 4, critBonus: 0.08,
    shortDesc: '【基礎胚體】攻擊 +4、暴擊 +8%（遠程／暗殺胚體）',
    fullDesc: '【一階・基礎兵器胚體】攻擊力 +4、暴擊率 +8%。可於【孔門營地 → 器作鍛造】搭配關卡素材合成二階專屬神兵。',
    sourceType: 'shop', price: 180, sourceLabel: '列國市集 180 兩購買'
  },

  // ---- 通用戰術神兵與禮器／典籍 ----
  rooster_halberd: {
    id: 'rooster_halberd', slot: 'weapon', tier: 'base', name: '雄雞冠戟', atkBonus: 8,
    shortDesc: '攻+8｜子路普攻貫穿後對周圍1格敵軍橫掃(55%攻)',
    fullDesc: '【通用戰術兵器】攻擊 +8。裝備者施展貫穿型普攻穿過敵人後，對落點周圍 1 格所有敵軍造成 55% 攻擊力的橫掃傷害。',
    sourceType: 'shop', price: 450, sourceLabel: '列國市集 450 兩購買'
  },
  bamboo_slip: {
    id: 'bamboo_slip', slot: 'weapon', tier: 'base', name: '陋巷竹簡', atkBonus: 7,
    shortDesc: '攻+7｜普攻命中時擴散破防(-30%防,2回合)至周圍1格',
    fullDesc: '【通用戰術兵器】攻擊 +7。普攻命中目標時，對目標及周圍 1 格內所有敵軍附加「破防」狀態（防禦 -30%，持續 2 回合）。',
    sourceType: 'shop', price: 400, sourceLabel: '列國市集 400 兩購買'
  },
  zhou_jade: {
    id: 'zhou_jade', slot: 'ritual', tier: 'base', name: '周公玉圭',
    shortDesc: '與孔子相鄰時全屬性+15%且免疫控制',
    fullDesc: '【規則改寫・禮器】當裝備者與【孔子】相鄰（距離 1 格）時，攻擊與防禦即時 +15%，並免疫暈眩與睡眠控制效果。',
    sourceType: 'shop', price: 500, sourceLabel: '列國市集 500 兩購買'
  },
  qian_zaodu: {
    id: 'qian_zaodu', slot: 'book', tier: 'base', name: '《周易·乾鑿度》',
    shortDesc: '豁免坤卦移動-1與坎卦積水額外消耗',
    fullDesc: '【規則改寫・典籍】無視「坤卦」全場移動力 -1 的減速懲罰，且行經「坎卦」積水地形時移動消耗仍維持 1 點。',
    sourceType: 'stage', stageId: 'wei_nanzi', sourceLabel: '首通城池【衛・帝丘】獲得'
  },
  lianshan: {
    id: 'lianshan', slot: 'book', tier: 'base', name: '《連山易》',
    shortDesc: '陰陽轉為「陽/陰雙全」，任意湊太極合擊',
    fullDesc: '【規則改寫・典籍】改寫裝備者的陰陽屬性為「陽/陰雙全」，讓純陰輔助（如顏回）也能與任意隊友互相觸發【太極合擊】。',
    sourceType: 'stage', stageId: 'song_huan', sourceLabel: '首通城池【宋・商丘】獲得'
  },

  // ---- 二階・15 位武將專屬兵器（基礎胚體 + 關卡素材 + 300兩鍛造） ----
  ex_kong: {
    id: 'ex_kong', slot: 'weapon', tier: 'exclusive', exclusiveFor: 'p_kong', name: '承影儒劍', atkBonus: 15, critBonus: 0.08,
    forgeRecipe: { baseId: 'base_sword', matId: 'mat_huolin', gold: 300 },
    shortDesc: '【孔子專屬・二階開鋒】攻+15 暴+8%｜戰意≥2普攻同時破防+沉默',
    fullDesc: '【孔子專屬神兵（戰意 ≥2 階開鋒）】攻擊 +15、暴擊 +8%。開鋒後普攻【六藝兼通】對任意敵軍同時附加破防與沉默！',
    sourceType: 'forge', sourceLabel: '器作鍛造（青銅長劍＋西狩麟角）'
  },
  ex_lu: {
    id: 'ex_lu', slot: 'weapon', tier: 'exclusive', exclusiveFor: 'p_lu', name: '正冠長纓戟', atkBonus: 16,
    forgeRecipe: { baseId: 'base_halberd', matId: 'mat_jiagu', gold: 300 },
    shortDesc: '【子路專屬・二階開鋒】攻+16｜戰意≥2貫穿普攻必暴；大絕不限血量',
    fullDesc: '【子路專屬神兵（戰意 ≥2 階開鋒）】攻擊 +16。開鋒後普攻【長纓突刺】必定暴擊；大絕【結纓而死】不限血量即可發動！',
    sourceType: 'forge', sourceLabel: '器作鍛造（玄鐵長戟＋萊夷玄銅）'
  },
  ex_hui: {
    id: 'ex_hui', slot: 'weapon', tier: 'exclusive', exclusiveFor: 'p_hui', name: '簞瓢靈杖', atkBonus: 12, startQiBonus: 15,
    forgeRecipe: { baseId: 'base_slip', matId: 'mat_chencai', gold: 300 },
    shortDesc: '【顏回專屬・二階開鋒】攻+12｜一簞食補量+35%且淨化；開鋒獲抵死盾',
    fullDesc: '【顏回專屬神兵（戰意 ≥2 階開鋒）】攻擊 +12。絕招【一簞食，一瓢飲】治療量 +35% 並清除目標負面狀態；戰意首次達 2 階開鋒時獲得 1 次「抵擋致命傷」護盾。',
    sourceType: 'forge', sourceLabel: '器作鍛造（素面竹簡＋陳蔡焦木簞）'
  },
  ex_gong: {
    id: 'ex_gong', slot: 'weapon', tier: 'exclusive', exclusiveFor: 'p_gong', name: '端木金算盤', atkBonus: 13, critBonus: 0.10,
    forgeRecipe: { baseId: 'base_slip', matId: 'mat_kuang', gold: 300 },
    shortDesc: '【子貢專屬・二階開鋒】攻+13 暴+10%｜開鋒普攻必得+150兩',
    fullDesc: '【子貢專屬神兵（戰意 ≥2 階開鋒）】攻擊 +13、暴擊 +10%。開鋒後普攻【億則屢中】每次必得 +150 兩軍資金（未開鋒為 +120 兩）！',
    sourceType: 'forge', sourceLabel: '器作鍛造（素面竹簡＋匡城金契）'
  },
  ex_wo: {
    id: 'ex_wo', slot: 'weapon', tier: 'exclusive', exclusiveFor: 'p_wo', name: '朽木驚堂扇', atkBonus: 13, startQiBonus: 10,
    forgeRecipe: { baseId: 'base_slip', matId: 'mat_wei', gold: 300 },
    shortDesc: '【宰我專屬・二階開鋒】攻+13｜開鋒普攻70%混亂；朽木十字睡眠+破防',
    fullDesc: '【宰我專屬神兵（戰意 ≥2 階開鋒）】攻擊 +13。開鋒後普攻混亂機率提升至 70%；絕招【朽木不可雕也】改為範圍睡眠目標及周圍 1 格敵軍並附加破防！',
    sourceType: 'forge', sourceLabel: '器作鍛造（素面竹簡＋晝寢沉香木）'
  },
  ex_min: {
    id: 'ex_min', slot: 'weapon', tier: 'exclusive', exclusiveFor: 'p_min', name: '順母玄鐵盾', atkBonus: 12,
    forgeRecipe: { baseId: 'base_halberd', matId: 'mat_xingtan', gold: 300 },
    shortDesc: '【閔子騫專屬・二階開鋒】攻+12｜共患難首傷+1戰意；蘆衣順母免破甲',
    fullDesc: '【閔子騫專屬神兵（戰意 ≥2 階開鋒）】攻擊 +12。共患難分傷每大回合首次觸發 +1 階戰意；大絕【蘆衣順母】凍結周圍 3 格敵軍時，自身防禦不再歸零！',
    sourceType: 'forge', sourceLabel: '器作鍛造（玄鐵長戟＋蘆花寒絮）'
  },
  ex_boniu: {
    id: 'ex_boniu', slot: 'weapon', tier: 'exclusive', exclusiveFor: 'p_boniu', name: '問疾玄銀針', atkBonus: 14,
    forgeRecipe: { baseId: 'base_sword', matId: 'mat_chu', gold: 300 },
    shortDesc: '【冉伯牛專屬・二階開鋒】攻+14｜吸狀態+1戰意；天喪予範圍擴至4格',
    fullDesc: '【冉伯牛專屬神兵（戰意 ≥2 階開鋒）】攻擊 +14。絕招吸收友軍負面狀態時自身 +1 階戰意；大絕【天喪予】厄運引爆反彈範圍擴大至 4 格！',
    sourceType: 'forge', sourceLabel: '器作鍛造（青銅長劍＋南牖寒玉）'
  },
  ex_zhonggong: {
    id: 'ex_zhonggong', slot: 'weapon', tier: 'exclusive', exclusiveFor: 'p_zhonggong', name: '南面玄鐵重劍', atkBonus: 15,
    forgeRecipe: { baseId: 'base_halberd', matId: 'mat_song', gold: 300 },
    shortDesc: '【仲弓專屬・二階開鋒】攻+15｜開鋒未移普攻+50%傷；宗廟每回合回血15%',
    fullDesc: '【仲弓專屬神兵（戰意 ≥2 階開鋒）】攻擊 +15。開鋒後普攻【南面而立】未移動增傷提升至 +50%；處於【宗廟之器】狀態時每回合自動回復 15% HP。',
    sourceType: 'forge', sourceLabel: '器作鍛造（玄鐵長戟＋伐樹玄鐵）'
  },
  ex_ranyou: {
    id: 'ex_ranyou', slot: 'weapon', tier: 'exclusive', exclusiveFor: 'p_ranyou', name: '足民連弩戟', atkBonus: 14,
    forgeRecipe: { baseId: 'base_halberd', matId: 'mat_feiyi', gold: 300 },
    shortDesc: '【冉有專屬・二階開鋒】攻+14｜箭塔射程4且傷+30%；打帶跑得25盾',
    fullDesc: '【冉有專屬神兵（戰意 ≥2 階開鋒）】攻擊 +14。所建【瞭望箭塔】射程提升至 4 格且攻擊 +30%；普攻【策馬奔襲】觸發打帶跑時自身立即獲得 25 點護盾。',
    sourceType: 'forge', sourceLabel: '器作鍛造（玄鐵長戟＋顓臾攻城木）'
  },
  ex_ziyou: {
    id: 'ex_ziyou', slot: 'weapon', tier: 'exclusive', exclusiveFor: 'p_ziyou', name: '牛刀雅樂琴', atkBonus: 13, startQiBonus: 10,
    forgeRecipe: { baseId: 'base_bow', matId: 'mat_wucheng', gold: 300 },
    shortDesc: '【子游專屬・二階開鋒】攻+13｜普攻2格全體補血；武城清控減傷20%',
    fullDesc: '【子游專屬神兵（戰意 ≥2 階開鋒）】攻擊 +13。普攻【弦歌之聲】改為替目標周圍 2 格內「全體友軍」補血 12%；【武城弦歌】解除所有控場並賦予 1 回合減傷 20%。',
    sourceType: 'forge', sourceLabel: '器作鍛造（柘木長弓＋武城焦尾弦）'
  },
  ex_zixia: {
    id: 'ex_zixia', slot: 'weapon', tier: 'exclusive', exclusiveFor: 'p_zixia', name: '穿楊考據弓', atkBonus: 16, critBonus: 0.10,
    forgeRecipe: { baseId: 'base_bow', matId: 'mat_xihe', gold: 300 },
    shortDesc: '【子夏專屬・二階開鋒】攻+16 暴+10%｜開鋒未移射程+1(達5格)；打易傷必暴',
    fullDesc: '【子夏專屬神兵（戰意 ≥2 階開鋒）】攻擊 +16、暴擊 +10%。開鋒後未移動時普攻射程 +1（達 5 格）；攻擊帶有【易傷】狀態的敵軍必定暴擊！',
    sourceType: 'forge', sourceLabel: '器作鍛造（柘木長弓＋西河竹箋）'
  },
  ex_nanzi: {
    id: 'ex_nanzi', slot: 'weapon', tier: 'exclusive', exclusiveFor: 'p_nanzi', name: '環佩飛刃', atkBonus: 15, critBonus: 0.10,
    forgeRecipe: { baseId: 'base_bow', matId: 'mat_weimu', gold: 300 },
    shortDesc: '【南子專屬・二階開鋒】攻+15 暴+10%｜帷幕隱身2回合；隱身出手傷+35%',
    fullDesc: '【南子專屬神兵（戰意 ≥2 階開鋒）】攻擊 +15、暴擊 +10%。絕招【帷幕之眼】隱身時間延長至 2 回合；隱身狀態下發動攻擊傷害提升 +35%！',
    sourceType: 'forge', sourceLabel: '器作鍛造（柘木長弓＋衛宮明珠）'
  },
  ex_taishan: {
    id: 'ex_taishan', slot: 'weapon', tier: 'exclusive', exclusiveFor: 'p_taishan', name: '泣血咒杖', atkBonus: 14,
    forgeRecipe: { baseId: 'base_slip', matId: 'mat_taishan', gold: 300 },
    shortDesc: '【泰山婦人專屬・二階開鋒】攻+14｜苛政45真傷；咒殺敵軍+1戰意並刷CD',
    fullDesc: '【泰山婦人專屬神兵（戰意 ≥2 階開鋒）】攻擊 +14。絕招【苛政猛於虎】真傷提升至 45 點，擊殺敵軍立即刷新 CD 並額外 +1 階戰意。',
    sourceType: 'forge', sourceLabel: '器作鍛造（素面竹簡＋白額虎骨）'
  },
  ex_agu: {
    id: 'ex_agu', slot: 'weapon', tier: 'exclusive', exclusiveFor: 'p_agu', name: '浣紗青鋒', atkBonus: 15,
    forgeRecipe: { baseId: 'base_sword', matId: 'mat_agu', gold: 300 },
    shortDesc: '【阿谷處女專屬・二階開鋒】攻+15｜開鋒常駐閃避+20%；機鋒反擊160%',
    fullDesc: '【阿谷處女專屬神兵（戰意 ≥2 階開鋒）】攻擊 +15。開鋒後常駐獲得 +20% 閃避率；【贈佩試心】閃避觸發的機鋒反擊倍率強化至 160%！',
    sourceType: 'forge', sourceLabel: '器作鍛造（青銅長劍＋清流玉佩）'
  },
  ex_yanzhengzai: {
    id: 'ex_yanzhengzai', slot: 'weapon', tier: 'exclusive', exclusiveFor: 'p_yanzhengzai', name: '俎豆靈燈', atkBonus: 12, startQiBonus: 15,
    forgeRecipe: { baseId: 'base_slip', matId: 'mat_sandu', gold: 300 },
    shortDesc: '【顏徵在專屬・二階開鋒】攻+12｜慈母十字群盾90免控；復活65%血+2戰意',
    fullDesc: '【顏徵在專屬神兵（戰意 ≥2 階開鋒）】攻擊 +12。絕招【慈母教誨】十字群盾 90 點且有盾免控；大絕【聖母庇佑】復活友軍帶 65% 血、2 階戰意與 1 回合 50% 減傷！',
    sourceType: 'forge', sourceLabel: '器作鍛造（素面竹簡＋三都古玉）'
  },

  // ---- 三階・天道之塔超越神兵（全員通用・全面凌駕專屬兵器） ----
  chunqiu_pen: {
    id: 'chunqiu_pen', slot: 'weapon', tier: 'transcend', name: '春秋筆・真', atkBonus: 24, critBonus: 0.12,
    shortDesc: '【天道超越】攻+24 暴+12%｜絕招/大絕穿防50%+負面；擊殺+1戰意並再動',
    fullDesc: '【三階・天道超越兵器】全員通用。攻擊 +24、暴擊 +12%。絕招與大絕無視 50% 防禦並追加隨機負面狀態；每回合首次擊殺敵軍時立刻 +1 階戰意並獲得 1 次再動！',
    sourceType: 'tower', sourceLabel: '首通【天道之塔・第 10 層】獲得'
  },
  xingtan_guqin: {
    id: 'xingtan_guqin', slot: 'ritual', tier: 'transcend', name: '杏壇古琴・真',
    shortDesc: '【天道超越】每回合開始周圍2格友軍+1戰意並回血10%',
    fullDesc: '【三階・天道超越禮器】全員通用，不佔兵器槽。每逢我方回合開始，自動為裝備者及周圍 2 格內所有友軍 +1 階戰意並回復 10% 最大生命！',
    sourceType: 'tower', sourceLabel: '首通【天道之塔・第 15 層】獲得'
  },
  tai_chu_sword: {
    id: 'tai_chu_sword', slot: 'weapon', tier: 'transcend', name: '太初・獲麟神劍', atkBonus: 32, critBonus: 0.25,
    shortDesc: '【天道終極】攻+32 暴+25%｜追擊35%真傷＋陽陰雙全＋1次免死滿戰意',
    fullDesc: '【三階・天道終極兵器】全員通用。攻擊 +32、暴擊 +25%、轉化為「陽/陰雙全」；所有攻擊額外追加 35% 無視防禦真傷；每場戰鬥自帶 1 次「免疫致命傷並瞬間滿戰意（5 階）」！',
    sourceType: 'tower', sourceLabel: '首通【天道之塔・第 20 層】獲得'
  }
};

const DATA_HEXAGRAMS = [
  { id: 'qian', name: '乾卦', opposite: 'kun',  desc: '天行健：攻擊+25%、暴擊+30%',       warcryDesc: '戰吼：全軍戰意 +1 階並攻防+20%(1回合)', atkMult: 1.25, defMult: 1.0, moveMod: 0,  critRate: 0.30, waterMap: false, yangBoost: 1.0,  yinBoost: 1.0,  rangeMod: 0, healMult: 1.0, taijiBonus: 0 },
  { id: 'kun',  name: '坤卦', opposite: 'qian', desc: '厚德載物：防禦+50%、移動-1',       warcryDesc: '戰吼：全軍獲得 +45 護盾並淨化負面狀態',    atkMult: 1.0,  defMult: 1.5, moveMod: -1, critRate: 0.05, waterMap: false, yangBoost: 1.0,  yinBoost: 1.0,  rangeMod: 0, healMult: 1.0, taijiBonus: 0 },
  { id: 'kan',  name: '坎卦', opposite: 'li',   desc: '習坎重險：場地積水(耗2)、陰招+25%', warcryDesc: '戰吼：澤水困敵，隨機凍結 1 敵（優先未動，已動延至下回合）',     atkMult: 1.0,  defMult: 1.0, moveMod: 0,  critRate: 0.10, waterMap: true,  yangBoost: 1.0,  yinBoost: 1.25, rangeMod: 0, healMult: 1.0, taijiBonus: 0 },
  { id: 'li',   name: '離卦', opposite: 'kan',  desc: '麗乎明：陽招+25%、普攻附灼燒',     warcryDesc: '戰吼：天火附刃，全軍 2 回合攻擊附灼燒且穿防 20%', atkMult: 1.0,  defMult: 1.0, moveMod: 0,  critRate: 0.15, waterMap: false, yangBoost: 1.25, yinBoost: 1.0,  rangeMod: 0, healMult: 1.0, taijiBonus: 0, burnOnHit: true },
  { id: 'zhen', name: '震卦', opposite: 'xun',  desc: '驚雷百里：移動+1、攻擊+15%',       warcryDesc: '戰吼：全軍移+2暴+20%，隨機震暈 1 敵（優先未動，已動延暈）', atkMult: 1.15, defMult: 1.0, moveMod: 1,  critRate: 0.10, waterMap: false, yangBoost: 1.0,  yinBoost: 1.0,  rangeMod: 0, healMult: 1.0, taijiBonus: 0 },
  { id: 'xun',  name: '巽卦', opposite: 'zhen', desc: '隨風無孔：射程+1、暴擊+10%',       warcryDesc: '戰吼：清風鼓舞，全軍戰意 +1 階且絕招 CD -1',   atkMult: 1.0,  defMult: 1.0, moveMod: 0,  critRate: 0.10, waterMap: false, yangBoost: 1.0,  yinBoost: 1.0,  rangeMod: 1, healMult: 1.0, taijiBonus: 0 },
  { id: 'gen',  name: '艮卦', opposite: 'dui',  desc: '止如山嶽：未移動減傷30%、防禦+20%', warcryDesc: '戰吼：全軍防禦姿態(減傷25%)＋獲得 35 護盾', atkMult: 1.0,  defMult: 1.2, moveMod: 0,  critRate: 0.05, waterMap: false, yangBoost: 1.0,  yinBoost: 1.0,  rangeMod: 0, healMult: 1.0, taijiBonus: 0, stillDmgRed: 0.30 },
  { id: 'dui',  name: '兌卦', opposite: 'gen',  desc: '麗澤相悅：治療+30%、太極合擊+20傷', warcryDesc: '戰吼：甘霖潤澤，全軍回血 25%（豁免禁補）＋戰意 +1 階', atkMult: 1.0, defMult: 1.0, moveMod: 0, critRate: 0.10, waterMap: false, yangBoost: 1.0, yinBoost: 1.0, rangeMod: 0, healMult: 1.3, taijiBonus: 20 }
];

// v3.2 天人合一・六十四重卦完整對照表（上卦=場地天時 × 下卦=武將本命卦）
const DATA_HEXAGRAM_64 = {
  'qian_qian': { num: 1, symbol: '䷀', name: '乾為天', tier: 'pure', tag: '天人合一', desc: '主動行動後額外 +1 階戰意（每大回合限 1 次）' },
  'kun_kun': { num: 2, symbol: '䷁', name: '坤為地', tier: 'pure', tag: '天人合一', desc: '免疫坤卦移動 -1；大回合初與切入坤卦時自動獲得 +45 護盾' },
  'kan_zhen': { num: 3, symbol: '䷂', name: '水雷屯', tier: 'normal', tag: '常卦', desc: '' },
  'gen_kan': { num: 4, symbol: '䷃', name: '山水蒙', tier: 'normal', tag: '常卦', desc: '' },
  'kan_qian': { num: 5, symbol: '䷄', name: '水天需', tier: 'normal', tag: '常卦', desc: '' },
  'qian_kan': { num: 6, symbol: '䷅', name: '天水訟', tier: 'normal', tag: '常卦', desc: '' },
  'kun_kan': { num: 7, symbol: '䷆', name: '地水師', tier: 'normal', tag: '常卦', desc: '' },
  'kan_kun': { num: 8, symbol: '䷇', name: '水地比', tier: 'normal', tag: '常卦', desc: '' },
  'xun_qian': { num: 9, symbol: '䷈', name: '風天小畜', tier: 'normal', tag: '常卦', desc: '' },
  'qian_dui': { num: 10, symbol: '䷉', name: '天澤履', tier: 'normal', tag: '常卦', desc: '' },
  'kun_qian': { num: 11, symbol: '䷊', name: '地天泰', tier: 'counter', tag: '陰陽相濟', desc: '免疫坤卦移動 -1；主動行動後為 2 格內最低血友軍回復 12% 最大生命' },
  'qian_kun': { num: 12, symbol: '䷋', name: '天地否', tier: 'counter', tag: '陰陽相濟', desc: '血量低於 60% 時受擊減傷 20%；主動攻擊後自身獲得 +35 護盾' },
  'qian_li': { num: 13, symbol: '䷌', name: '天火同人', tier: 'normal', tag: '常卦', desc: '' },
  'li_qian': { num: 14, symbol: '䷍', name: '火天大有', tier: 'normal', tag: '常卦', desc: '' },
  'kun_gen': { num: 15, symbol: '䷎', name: '地山謙', tier: 'normal', tag: '常卦', desc: '' },
  'zhen_kun': { num: 16, symbol: '䷏', name: '雷地豫', tier: 'normal', tag: '常卦', desc: '' },
  'dui_zhen': { num: 17, symbol: '䷐', name: '澤雷隨', tier: 'normal', tag: '常卦', desc: '' },
  'gen_xun': { num: 18, symbol: '䷑', name: '山風蠱', tier: 'normal', tag: '常卦', desc: '' },
  'kun_dui': { num: 19, symbol: '䷒', name: '地澤臨', tier: 'normal', tag: '常卦', desc: '' },
  'xun_kun': { num: 20, symbol: '䷓', name: '風地觀', tier: 'normal', tag: '常卦', desc: '' },
  'li_zhen': { num: 21, symbol: '䷔', name: '火雷噬嗑', tier: 'normal', tag: '常卦', desc: '' },
  'gen_li': { num: 22, symbol: '䷕', name: '山火賁', tier: 'normal', tag: '常卦', desc: '' },
  'gen_kun': { num: 23, symbol: '䷖', name: '山地剝', tier: 'normal', tag: '常卦', desc: '' },
  'kun_zhen': { num: 24, symbol: '䷗', name: '地雷復', tier: 'normal', tag: '常卦', desc: '' },
  'qian_zhen': { num: 25, symbol: '䷘', name: '天雷無妄', tier: 'normal', tag: '常卦', desc: '' },
  'gen_qian': { num: 26, symbol: '䷙', name: '山天大畜', tier: 'normal', tag: '常卦', desc: '' },
  'gen_zhen': { num: 27, symbol: '䷚', name: '山雷頤', tier: 'normal', tag: '常卦', desc: '' },
  'dui_xun': { num: 28, symbol: '䷛', name: '澤風大過', tier: 'normal', tag: '常卦', desc: '' },
  'kan_kan': { num: 29, symbol: '䷜', name: '坎為水', tier: 'pure', tag: '天人合一', desc: '涉水不滯（無視積水）；主動行動後淨化自身 1 負面並回血 8%' },
  'li_li': { num: 30, symbol: '䷝', name: '離為火', tier: 'pure', tag: '天人合一', desc: '攻擊帶負面／灼燒目標時無視 25% 防禦且傷害 +15%' },
  'dui_gen': { num: 31, symbol: '䷞', name: '澤山咸', tier: 'counter', tag: '陰陽相濟', desc: '擋刀／分傷或反擊觸發時，自身回血 8% 並賦予 2 格內最低血友軍 +25 盾' },
  'zhen_xun': { num: 32, symbol: '䷟', name: '雷風恆', tier: 'counter', tag: '陰陽相濟', desc: '閃避或反擊成功時，自身絕招 CD -1' },
  'qian_gen': { num: 33, symbol: '䷠', name: '天山遯', tier: 'normal', tag: '常卦', desc: '' },
  'zhen_qian': { num: 34, symbol: '䷡', name: '雷天大壯', tier: 'normal', tag: '常卦', desc: '' },
  'li_kun': { num: 35, symbol: '䷢', name: '火地晉', tier: 'normal', tag: '常卦', desc: '' },
  'kun_li': { num: 36, symbol: '䷣', name: '地火明夷', tier: 'normal', tag: '常卦', desc: '' },
  'xun_li': { num: 37, symbol: '䷤', name: '風火家人', tier: 'normal', tag: '常卦', desc: '' },
  'li_dui': { num: 38, symbol: '䷥', name: '火澤睽', tier: 'normal', tag: '常卦', desc: '' },
  'kan_gen': { num: 39, symbol: '䷦', name: '水山蹇', tier: 'normal', tag: '常卦', desc: '' },
  'zhen_kan': { num: 40, symbol: '䷧', name: '雷水解', tier: 'normal', tag: '常卦', desc: '' },
  'gen_dui': { num: 41, symbol: '䷨', name: '山澤損', tier: 'counter', tag: '陰陽相濟', desc: '主動攻擊命中時，剝離目標最多 40 點護盾並轉化為自身護盾' },
  'xun_zhen': { num: 42, symbol: '䷩', name: '風雷益', tier: 'counter', tag: '陰陽相濟', desc: '遠程攻擊距離每超過 1 格，暴擊率 +10%（上限 +30%）' },
  'dui_qian': { num: 43, symbol: '䷪', name: '澤天夬', tier: 'normal', tag: '常卦', desc: '' },
  'qian_xun': { num: 44, symbol: '䷫', name: '天風姤', tier: 'normal', tag: '常卦', desc: '' },
  'dui_kun': { num: 45, symbol: '䷬', name: '澤地萃', tier: 'normal', tag: '常卦', desc: '' },
  'kun_xun': { num: 46, symbol: '䷭', name: '地風升', tier: 'normal', tag: '常卦', desc: '' },
  'dui_kan': { num: 47, symbol: '䷮', name: '澤水困', tier: 'normal', tag: '常卦', desc: '' },
  'kan_xun': { num: 48, symbol: '䷯', name: '水風井', tier: 'normal', tag: '常卦', desc: '' },
  'dui_li': { num: 49, symbol: '䷰', name: '澤火革', tier: 'normal', tag: '常卦', desc: '' },
  'li_xun': { num: 50, symbol: '䷱', name: '火風鼎', tier: 'normal', tag: '常卦', desc: '' },
  'zhen_zhen': { num: 51, symbol: '䷲', name: '震為雷', tier: 'pure', tag: '天人合一', desc: '本回合每移動 1 格傷害 +8%（上限 +32%）；所建箭塔攻 +20%' },
  'gen_gen': { num: 52, symbol: '䷳', name: '艮為山', tier: 'pure', tag: '天人合一', desc: '未移動時免疫擊退與硬控；反擊與援護傷害 +30%' },
  'xun_gen': { num: 53, symbol: '䷴', name: '風山漸', tier: 'normal', tag: '常卦', desc: '' },
  'zhen_dui': { num: 54, symbol: '䷵', name: '雷澤歸妹', tier: 'normal', tag: '常卦', desc: '' },
  'zhen_li': { num: 55, symbol: '䷶', name: '雷火豐', tier: 'normal', tag: '常卦', desc: '' },
  'li_gen': { num: 56, symbol: '䷷', name: '火山旅', tier: 'normal', tag: '常卦', desc: '' },
  'xun_xun': { num: 57, symbol: '䷸', name: '巽為風', tier: 'pure', tag: '天人合一', desc: '常駐閃避 +15%；主動攻擊命中時額外挫銳目標 -1 階（每大回合限 1 次）' },
  'dui_dui': { num: 58, symbol: '䷹', name: '兌為澤', tier: 'pure', tag: '天人合一', desc: '治療與護盾效果 +25%；觸發太極合擊時雙方額外回血 10% 並獲 +15 盾' },
  'xun_kan': { num: 59, symbol: '䷺', name: '風水渙', tier: 'normal', tag: '常卦', desc: '' },
  'kan_dui': { num: 60, symbol: '䷻', name: '水澤節', tier: 'normal', tag: '常卦', desc: '' },
  'xun_dui': { num: 61, symbol: '䷼', name: '風澤中孚', tier: 'normal', tag: '常卦', desc: '' },
  'zhen_gen': { num: 62, symbol: '䷽', name: '雷山小過', tier: 'normal', tag: '常卦', desc: '' },
  'kan_li': { num: 63, symbol: '䷾', name: '水火既濟', tier: 'counter', tag: '陰陽相濟', desc: '涉水不滯（無視積水）；本回合同時視為【陽/陰雙全】（任意相鄰友軍皆可太極合擊）' },
  'li_kan': { num: 64, symbol: '䷿', name: '火水未濟', tier: 'counter', tag: '陰陽相濟', desc: '承受灼燒傷害減半（-50%）；每大回合首次受擊時額外 +1 階戰意' }
};

function getCompoundHexDef(upperHexId, lowerTrigramId) {
  if (!upperHexId || !lowerTrigramId) return null;
  const key = `${upperHexId}_${lowerTrigramId}`;
  const def = DATA_HEXAGRAM_64[key];
  if (!def) return null;
  return { key, upper: upperHexId, lower: lowerTrigramId, ...def };
}

function getUnitCompoundHex(u, upperHexId = null) {
  if (!u || u.isTower || u.isNeutral || !u.trigram) return null;
  if (!upperHexId && typeof awaitingOpeningDivination !== 'undefined' && awaitingOpeningDivination) return null;
  const up = upperHexId || (typeof getHex === 'function' ? getHex().id : 'qian');
  return getCompoundHexDef(up, u.trigram);
}

function getUnitHexKey(u, upperHexId = null) {
  const ch = getUnitCompoundHex(u, upperHexId);
  return ch ? ch.key : null;
}

function getUnitHexTier(u, upperHexId = null) {
  const ch = getUnitCompoundHex(u, upperHexId);
  return ch ? ch.tier : null;
}

function getDuiPureBoostMult(unit) {
  return (unit && getUnitHexKey(unit) === 'dui_dui') ? 1.25 : 1.0;
}



const DATA_HEX_SEALS = {
  qian: { id: 'qian', char: '乾', name: '乾・龍戰印', color: '#ecd29b', bg: 'rgba(66, 48, 18, 0.92)', short: '本回合攻+25%、暴+35%', desc: '拾取後本回合攻擊 +25%、暴擊率 +35%（持續至本次行動結束）。' },
  kun:  { id: 'kun',  char: '坤', name: '坤・厚德印', color: '#d4a36a', bg: 'rgba(58, 40, 22, 0.92)', short: '+60護盾、淨化1負面', desc: '拾取後立即獲得 60 點護盾，並淨化自身 1 個負面狀態。' },
  kan:  { id: 'kan',  char: '坎', name: '坎・玄水印', color: '#7cc4d4', bg: 'rgba(18, 48, 60, 0.92)', short: '戰意+1階、全技能CD-1', desc: '拾取後立即獲得 +1 階浩然戰意並使全技能 CD -1（若為子貢額外獲得 +150 兩軍資金）。' },
  li:   { id: 'li',   char: '離', name: '離・赤焰印', color: '#f07167', bg: 'rgba(72, 22, 20, 0.92)', short: '本回合穿防30%+灼燒', desc: '拾取後本回合攻擊無視目標 30% 防禦，且命中附加 2 回合【灼燒】。' },
  zhen: { id: 'zhen', char: '震', name: '震・驚雷印', color: '#c792ea', bg: 'rgba(48, 24, 68, 0.92)', short: '攻+15%+出手打帶跑', desc: '拾取後本回合攻擊 +15%，且出手後獲得 1 次「打帶跑」再移動撤退！' },
  xun:  { id: 'xun',  char: '巽', name: '巽・隨風印', color: '#79c997', bg: 'rgba(18, 52, 36, 0.92)', short: '本回合射程+1、戰意+1', desc: '拾取後本回合射程 +1（近戰亦可 2 格出手），並立即獲得 +1 階浩然戰意。' },
  gen:  { id: 'gen',  char: '艮', name: '艮・止嶽印', color: '#cbd5e1', bg: 'rgba(42, 46, 52, 0.92)', short: '浩然護體+減傷30%', desc: '拾取後獲得 1 層【浩然護體】（免控+1戰意）與 1 回合【止嶽減傷 30%】。' },
  dui:  { id: 'dui',  char: '兌', name: '兌・麗澤印', color: '#8ec9c2', bg: 'rgba(16, 54, 50, 0.92)', short: '自回25%血/友回12%', desc: '拾取後自身回復 25% 最大生命，周圍 2 格友軍同回 12% 生命（豁免禁補）。' }
};
const MAX_HEX_SEALS = 6;

const DATA_SKILLS = {
  // 1. 孔子
  kong_basic: { name: '六藝兼通', range: 1, rangeText: '近戰 1 格(挫銳)', qiCost: 0, type: 'kong_adaptive', mult: 1.20, desc: '近戰劍擊（1.2×攻，戰意 +1 階），依目標附加破防或沉默 1 回合（二階專武同時破防＋沉默），並挫銳 -1 階。' },
  kong_skill: { name: '有教無類', range: 3, rangeText: '周圍 3 格友軍', qiCost: 2, cd: 2, type: 'aoe_buff', desc: '【戰意≥2｜CD 2】清除周圍 3 格友軍負面，賦予攻防 +20%、移動 +1（2回合）並回血 15%，指定中心目標額外 +1 戰意。' },
  kong_ult:   { name: '朝聞道，夕死可矣', range: 5, rangeText: '直線 5 格貫穿', qiCost: 4, cd: 3, qiDrop: 2, type: 'line_true', desc: '【戰意≥4｜CD 3｜落2階】燃燒當前 50% HP，對直線 5 格造成（攻擊×1.85＋燒血×1.0）真實傷害；若擊殺敵軍則回滿血並獲 1 回合金身減傷 50%。' },

  // 2. 顏回
  hui_basic:  { name: '聞一知十', range: 2, rangeText: '遠程 2 格(追擊)', qiCost: 0, type: 'hui_echo', mult: 1.15, desc: '遠程文氣攻擊（1.15×攻，戰意 +1 階）；若目標帶有負面狀態，額外追加 1 次 0.8× 連帶領悟打擊。' },
  hui_skill:  { name: '一簞食，一瓢飲', range: 2, rangeText: '2格友軍(主目標再動)', qiCost: 2, cd: 2, type: 'heal_ap_aoe', desc: '【戰意≥2｜CD 2】為目標及周圍 1 格友軍回血並淨化，正中央【主目標】獲得 1 次再動（每大回合限 1 次）且絕招 CD -1。' },
  hui_ult:    { name: '不遷怒，不貳過', range: 0, rangeText: '全軍領域(孤軍真傷)', qiCost: 4, cd: 3, qiDrop: 2, type: 'domain', desc: '【戰意≥4｜CD 3｜落2階】展開 2 回合【心齋領域】，全軍淨化免控，最低血 2 名友軍獲抵死護盾，其餘 +45 盾。★【孤軍變體】僅剩自身時，額外釋放心齋聖光對 3 格敵軍造成 1.45× 攻真傷、挫銳 -1 階並自回 25% 血！' },

  // 3. 子路
  lu_basic:   { name: '長纓突刺', range: 2, rangeText: '突刺 2 格(貫穿)', qiCost: 0, type: 'pierce', mult: 1.30, desc: '射程 2 格長戟突刺（1.3×攻，戰意 +1 階；二階專武必暴），攻擊後若敵人背後為空地則直接貫穿位移 1 格。' },
  lu_skill:   { name: '暴虎馮河', range: 4, rangeText: '衝鋒4格(2段/穿防破甲)', qiCost: 2, cd: 2, type: 'charge_stun', mult: 2.05, desc: '【戰意≥2｜CD 2】無視地形直線衝鋒 4 格發動 2 段連擊（總計 2.05×攻、穿防 45%）並附加 2 回合【破防】；若擊破目標立刻獲得打帶跑撤退。' },
  lu_ult:     { name: '結纓而死', range: 0, rangeText: '自身(不限血量)', qiCost: 4, cd: 3, qiDrop: 2, type: 'self_berserk', desc: '【戰意≥4｜CD 3｜落2階】2 回合內鎖血 1 點、攻擊 +60%、每次受擊必發動 140% 反擊（血量 <50% 時額外回血 30%）。' },

  // 4. 子貢
  gong_basic: { name: '億則屢中', range: 2, rangeText: '遠程 2 格(高暴)', qiCost: 0, type: 'damage_gold', mult: 1.15, extraCrit: 0.25, desc: '算籌遠程精準打擊（1.15×攻、+25% 暴擊率，戰意 +1 階），命中必得 +120 兩軍資金（二階專武 +150 兩）。' },
  gong_skill: { name: '重金買命', range: 3, rangeText: '敵將 3 格(斬殺真傷)', qiCost: 2, cd: 2, goldCost: 250, type: 'bribe', desc: '【戰意≥2｜CD 2｜250兩】對 3 格內敵將造成 1.2× 攻真實傷害（目標血量 ≤50% 時斬殺增傷 1.6×）並挫銳 -1 階。' },
  gong_ult:   { name: '結駟連騎', range: 2, rangeText: '召喚2戰車(破防+護盾)', qiCost: 4, cd: 3, qiDrop: 2, goldCost: 200, type: 'summon_chariots', desc: '【戰意≥4｜CD 3｜落2階｜200兩】召喚最多 2 輛【僱傭戰車】（進場額外 +40 護盾、衝撞附 1 回合破防）助戰，全軍獲 +55 護盾且絕招 CD -1。★【孤軍變體】僅剩自身時免耗軍資金，自身護盾升至 +90 並 +1 戰意，召喚戰車進場立即衝撞破防 2 格內敵軍！' },

  // 5. 閔子騫
  min_basic:  { name: '克己復禮', range: 1, rangeText: '近戰 1 格(防禦+降攻)', qiCost: 0, type: 'min_guard', mult: 1.15, desc: '持盾近戰打擊（1.15×攻，戰意 +1 階），命中附 1 回合【降攻 -20%】，並使自身進入防禦姿態（減傷 25%）。' },
  min_skill:  { name: '孝感動天', range: 2, rangeText: '友軍2格(孤軍自護)', qiCost: 2, cd: 2, type: 'link_guard', desc: '【戰意≥2｜CD 2】與一名友軍建立 2 回合【共患難】連結，替其承受 70% 傷害且每次代傷自身 +1 戰意（每回合限 1 次）。★【孤軍變體】無其他友軍時可對自身施放：立即獲 +75 盾、2 回合防禦姿態並回血 15%！' },
  min_ult:    { name: '蘆衣順母', range: 3, rangeText: '3格降攻釘足/全隊厚盾', qiCost: 4, cd: 3, qiDrop: 2, type: 'frost_domain', desc: '【戰意≥4｜CD 3｜落2階】令周圍 3 格敵軍 2 回合降攻 -20% 並釘足（移 -1），全隊獲 +55 護盾且自身啟用反傷盾。★【孤軍變體】僅剩自身時護盾翻倍至 +110 盾，並對 3 格敵軍追加防禦力 130% 極寒真傷！' },

  // 6. 冉伯牛
  boniu_basic:{ name: '診脈點穴', range: 1, rangeText: '近戰 1 格(內傷)', qiCost: 0, type: 'boniu_bleed', mult: 1.15, desc: '點穴攻擊（1.15×攻，戰意 +1 階），附加 3 回合【內傷】（每回合損失 5% 最大生命）。' },
  boniu_skill:{ name: '斯人也而有斯疾也', range: 3, rangeText: '周圍 3 格吸狀態', qiCost: 2, cd: 2, type: 'absorb_debuffs', desc: '【戰意≥2｜CD 2】吸收周圍 3 格友軍全負面並回血且立即 +1 戰意；若無負面則自回 20% 血並獲 +45 護盾。' },
  boniu_ult:  { name: '天喪予', range: 4, rangeText: '4格反彈(保底真傷)', qiCost: 4, cd: 3, qiDrop: 2, type: 'detonate_debuffs', desc: '【戰意≥4｜CD 3｜落2階】引爆自身負面反彈給 4 格敵軍造成真傷、內傷、破防與挫銳 -1 階並自回 25% 血。★【無疾／孤軍保底】無負面時保底 1.45× 攻真傷（孤軍再增至 1.8× 攻真傷）並額外獲 +55 護盾！' },

  // 7. 仲弓
  zhong_basic:{ name: '南面而立', range: 1, rangeText: '近戰 1 格(未移+45%)', qiCost: 0, type: 'zhong_still', mult: 1.30, desc: '重劍劈砍（1.3×攻，戰意 +1 階）；若本回合尚未移動，傷害 +45% 並將敵軍擊退 1 格。' },
  zhong_skill:{ name: '居敬行簡', range: 0, rangeText: '自身(宗廟之器)', qiCost: 2, cd: 2, type: 'fortress_stance', desc: '【戰意≥2｜CD 2】進入 2 回合【宗廟之器】：防禦 +80%、每回合回血 15%、周圍 2 格無限替隊友擋刀。' },
  zhong_ult:  { name: '犁牛之子', range: 3, rangeText: '3格嘲諷(孤軍震嶽重擊)', qiCost: 4, cd: 3, qiDrop: 2, type: 'taunt_thorns', desc: '【戰意≥4｜CD 3｜落2階】嘲諷周圍 3 格敵軍 2 回合，獲防禦 200%【角力反傷盾】且免挫銳。★【孤軍變體】僅剩自身時，立即震地重擊 3 格內敵軍造成（攻×1.1＋防×1.2）傷害並附 2 回合破防！' },

  // 8. 冉有
  ranyou_basic:{ name: '策馬奔襲', range: 1, rangeText: '近戰 1 格(打帶跑)', qiCost: 0, type: 'hit_and_run', mult: 1.25, desc: '騎乘突擊（1.25×攻，戰意 +1 階），攻擊後觸發打帶跑撤退位移並獲 25 點護盾。' },
  ranyou_skill:{ name: '足民之策', range: 2, rangeText: '空地 2 格建箭塔', qiCost: 2, cd: 2, type: 'build_tower', desc: '【戰意≥2｜CD 2】在 2 格內空地建造【瞭望箭塔】（繼承 70% 血 / 85% 攻、射程 4）並在旁架設木柵。' },
  ranyou_ult:  { name: '季氏伐顓臾', range: 3, rangeText: '指定 3×3 區域轟炸', qiCost: 4, cd: 3, qiDrop: 2, type: 'siege_3x3', desc: '【戰意≥4｜CD 3｜落2階】對指定 3×3 區域齊射轟炸（1.45×攻），摧毀區域障礙並附加破防與釘足 2 回合。' },

  // 9. 宰我
  wo_basic:   { name: '利口辯辭', range: 2, rangeText: '遠程 2 格(60%混亂)', qiCost: 0, type: 'wo_confuse', mult: 1.15, desc: '遠程音波攻擊（1.15×攻，戰意 +1 階），60% 機率令目標【混亂 1 回合】並挫銳 -1 階。' },
  wo_skill:   { name: '朽木不可雕也', range: 3, rangeText: '敵軍 3 格(十字睡眠)', qiCost: 2, cd: 2, type: 'sleep', desc: '【戰意≥2｜CD 2】令目標及周圍 1 格敵軍陷入【睡眠 2 回合】、破防並挫銳 -1 階（受擊驚醒承受 1.5× 暴擊）。' },
  wo_ult:     { name: '三寸不爛之舌', range: 3, rangeText: '1格內訌(單敵自噬)', qiCost: 4, cd: 3, qiDrop: 2, type: 'infight', desc: '【戰意≥4｜CD 3｜落2階】令目標及周圍 1 格敵軍陷入【內訌】互砍並強制挫銳 -2 階。★【單敵變體】若場上僅剩 1 名敵軍，改為觸發【自噬心魔】令其自砍 1.5× 攻擊力並混亂 1 回合！' },

  // 10. 子游
  ziyou_basic:{ name: '弦歌之聲', range: 2, rangeText: '遠程 2 格(群補12%)', qiCost: 0, type: 'ziyou_song', mult: 1.15, desc: '彈奏琴瑟攻擊（1.15×攻，戰意 +1 階），同時替目標周圍 2 格內全體友軍回復 12% 最大生命。' },
  ziyou_skill:{ name: '武城弦歌', range: 3, rangeText: '周圍 3 格清控減傷', qiCost: 2, cd: 2, type: 'wucheng_buff', desc: '【戰意≥2｜CD 2】周圍 3 格友軍移動 +2、暴擊 +20%（2回合）、減傷 20%（1回合），並解除所有控場。' },
  ziyou_ult:  { name: '君子學道則愛人', range: 3, rangeText: '3格雅樂(孤軍破甲強音)', qiCost: 4, cd: 3, qiDrop: 2, type: 'ya_music_all', desc: '【戰意≥4｜CD 3｜落2階】對 3 格敵軍造成 1.25× 音波傷，3 格內友軍攻 +25%（2回合）與其他友軍 +1 戰意。★【孤軍變體】僅剩自身時音波集中，改造成 1.75× 攻（穿防 35%）強音打擊，自身亦獲 +1 戰意並回血 20%！' },

  // 11. 子夏
  zixia_basic:{ name: '百步穿楊', range: 4, rangeText: '2~4格(未移5格/1格盲區)', qiCost: 0, type: 'armor_pierce', mult: 1.30, desc: '精準狙擊（1.3×攻、穿防 45%，戰意 +1 階）。有 1 格近身盲區，二階專武未移動時射程達 5 格。' },
  zixia_skill:{ name: '切問而近思', range: 4, rangeText: '2~4格(2段/易傷)', qiCost: 2, cd: 2, type: 'mark_vuln', mult: 1.30, desc: '【戰意≥2｜CD 2】射出 2 段穿甲連珠箭（總計 1.35×攻、穿防 45%、二階專武必暴）並附加 2 回合【易傷 +35%】且無法閃避。' },
  zixia_ult:  { name: '博學而篤志', range: 6, rangeText: '直線 6 格貫穿神箭', qiCost: 4, cd: 3, qiDrop: 2, type: 'full_line_arrow', desc: '【戰意≥4｜CD 3｜落2階】直線 6 格貫穿神箭（2.0×攻、穿防 60% 必暴＋清盾）；僅命中 1 敵觸發【貫心】傷害再 ×1.3！' },

  // 12. 南子
  nanzi_basic:{ name: '環佩玎璫', range: 2, rangeText: '遠程 2 格(破防挫銳)', qiCost: 0, type: 'nanzi_chime', mult: 1.15, desc: '玉佩聲波攻擊（1.15×攻，戰意 +1 階），破防目標 2 回合并挫銳 -1 階。' },
  nanzi_skill:{ name: '帷幕之眼', range: 3, rangeText: '暗刃+隱身奪戰意', qiCost: 2, cd: 2, type: 'stealth_charm', mult: 1.25, desc: '【戰意≥2｜CD 2】投出環佩暗刃（1.25×攻），奪取目標 1 階戰意轉給自身，令自身隱身 2 回合（隱身出手 +35%）並混亂目標。' },
  nanzi_ult:  { name: '子見南子', range: 3, rangeText: '周圍 3 格暗殺破盾', qiCost: 4, cd: 3, qiDrop: 2, type: 'nanzi_assassinate', desc: '【戰意≥4｜CD 3｜落2階】對自身周圍 3 格所有敵軍發動暗殺連擊（1.25×攻）並附加【心神動搖】（防 -40%，2回合），對戰意 ≥3 敵額外碎盾！' },

  // 13. 泰山婦人
  taishan_basic:{ name: '哀歌泣血', range: 2, rangeText: '遠程 2 格(竊盾增傷)', qiCost: 0, type: 'taishan_wail', mult: 1.15, desc: '怨念打擊（1.15×攻，戰意 +1 階），目標每有 1 個狀態增傷 20%，命中帶盾敵軍竊取最多 25 盾。' },
  taishan_skill:{ name: '苛政猛於虎', range: 3, rangeText: '3格十字(真傷+挫銳)', qiCost: 2, cd: 2, type: 'harsh_tax_curse', desc: '【戰意≥2｜CD 2】射程 3 格、目標及周圍 1 格（十字 5 格）猛虎撲咬：造成 45 真傷（有盾額外 +20 破盾真傷）並挫銳 -1 階；若擊殺敵軍則本招 CD 歸零！' },
  taishan_ult:  { name: '三世之怨', range: 3, rangeText: '3格十字(3段吞噬)', qiCost: 4, cd: 3, qiDrop: 2, type: 'three_tigers', desc: '【戰意≥4｜CD 3｜落2階】召喚三頭幽冥猛虎對目標及周圍 1 格發動 3 段連撲（總計 1.4×攻），吞噬全部護盾與增益轉化為生命，並使主目標挫銳 -2 階！' },

  // 14. 阿谷處女
  agu_basic:  { name: '浣紗拂水', range: 1, rangeText: '近戰 1 格(+30%閃避)', qiCost: 0, type: 'agu_dodge', mult: 1.25, desc: '靈巧近戰打擊（1.25×攻，戰意 +1 階），攻擊後自身獲得 +30% 閃避率，持續 1 回合。' },
  agu_skill:  { name: '贈佩試心', range: 0, rangeText: '自身(80%閃反/卸勁)', qiCost: 2, cd: 2, type: 'counter_stance', desc: '【戰意≥2｜CD 2】進入 1 回合【機鋒反擊】，80% 閃避攻擊並立刻反擊挫銳 -1 階且自身 +1 戰意；期間承受 AOE 或非大絕真傷減傷 25%！' },
  agu_ult:    { name: '阿谷清流', range: 3, rangeText: '敵陣5段清流穿梭', qiCost: 4, cd: 3, qiDrop: 2, type: 'agu_five_hits', desc: '【戰意≥4｜CD 3｜落2階】化作清流在敵陣穿梭 5 段（每段 0.65×攻、穿防 35% 獨立暴擊），洗去強化且每清 1 個增益自身回血 8%！' },

  // 15. 顏徵在
  yan_basic:  { name: '俎豆禮容', range: 2, rangeText: '遠程 2 格(制高戰意)', qiCost: 0, type: 'yan_purify', mult: 1.15, desc: '禮法光波（1.15×攻，戰意 +1 階），對戰意 ≥3 階敵軍（或首領）傷害 +35% 並挫銳 -1 階！' },
  yan_skill:  { name: '慈母教誨', range: 3, rangeText: '3格友軍(十字群盾)', qiCost: 2, cd: 2, type: 'mother_shield', desc: '【戰意≥2｜CD 2】為目標及周圍 1 格友軍賦予 +90 點【禮容護盾】並淨化負面，護盾期間減傷 20% 並免疫控場與暴擊。' },
  yan_ult:    { name: '聖母庇佑', range: 0, rangeText: '復活反殺/群淨護盾', qiCost: 4, cd: 3, qiDrop: 2, type: 'revive_aura', desc: '【戰意≥4｜CD 3｜落2階】復活 1 名本場陣亡友軍（65% 血、2 階戰意、立即 1 AP 可行動、首擊增傷 +20% 與 1 回合減傷 50%）；若無人陣亡則全軍淨化負面、回血 40%、獲 +45 免控護盾並攻防 +20%！' }
};

// 全 15 位可招募武將 + 召喚物 + 敵軍
const DATA_UNITS = {
  // ---- 孔門核心陣容 (11人) ----
  p_kong:      { id: 'p_kong',      char: '孔', name: '孔子',   role: '中軍統帥・主動變卦', team: 'player', color: '#2563eb', yinYang: '陽/陰', trigram: 'qian', maxHp: 145, baseAtk: 34, baseDef: 15, baseMove: 3, basicId: 'kong_basic',   skillId: 'kong_skill',   ultId: 'kong_ult',   spriteSheetKey: 'assets/sprites/kong.png' },
  p_lu:        { id: 'p_lu',        char: '路', name: '子路',   role: '驚雷先鋒・貫穿突襲', team: 'player', color: '#ea580c', yinYang: '陽',   trigram: 'zhen',   maxHp: 135, baseAtk: 42, baseDef: 12, baseMove: 4, basicId: 'lu_basic',     skillId: 'lu_skill',     ultId: 'lu_ult',     spriteSheetKey: 'assets/sprites/lu.png' },
  p_hui:       { id: 'p_hui',       char: '回', name: '顏回',   role: '最強續航・再動領域', team: 'player', color: '#16a34a', yinYang: '陰',   trigram: 'kan',  maxHp: 105, baseAtk: 28, baseDef: 10, baseMove: 3, basicId: 'hui_basic',    skillId: 'hui_skill',    ultId: 'hui_ult',    spriteSheetKey: 'assets/sprites/hui.png' },
  p_gong:      { id: 'p_gong',      char: '貢', name: '子貢',   role: '經濟控場・召喚倒戈', team: 'player', color: '#ca8a04', yinYang: '陰',   trigram: 'kun',  maxHp: 120, baseAtk: 30, baseDef: 14, baseMove: 3, basicId: 'gong_basic',   skillId: 'gong_skill',   ultId: 'gong_ult',   spriteSheetKey: 'assets/sprites/gong.png' },
  p_wo:        { id: 'p_wo',        char: '我', name: '宰我',   role: '嘴砲控場・睡眠內訌', team: 'player', color: '#0891b2', yinYang: '陽',   trigram: 'xun',  maxHp: 108, baseAtk: 31, baseDef: 10, baseMove: 3, basicId: 'wo_basic',     skillId: 'wo_skill',     ultId: 'wo_ult',     spriteSheetKey: 'assets/sprites/wo.png' },
  p_min:       { id: 'p_min',       char: '騫', name: '閔子騫', role: '守護坦輔・分傷極寒', team: 'player', color: '#0284c7', yinYang: '陰',   trigram: 'gen',  maxHp: 155, baseAtk: 29, baseDef: 20, baseMove: 3, basicId: 'min_basic',    skillId: 'min_skill',    ultId: 'min_ult',    spriteSheetKey: 'assets/sprites/min.png' },
  p_boniu:     { id: 'p_boniu',     char: '牛', name: '冉伯牛', role: '狀態轉移・詛咒反彈', team: 'player', color: '#65a30d', yinYang: '陰',   trigram: 'kan',  maxHp: 130, baseAtk: 30, baseDef: 14, baseMove: 3, basicId: 'boniu_basic',  skillId: 'boniu_skill',  ultId: 'boniu_ult',  spriteSheetKey: 'assets/sprites/boniu.png' },
  p_zhonggong: { id: 'p_zhonggong', char: '弓', name: '仲弓',   role: '陣地重裝・嘲諷反傷', team: 'player', color: '#475569', yinYang: '陽',   trigram: 'gen',  maxHp: 219, baseAtk: 35, baseDef: 31, baseMove: 2, basicId: 'zhong_basic',  skillId: 'zhong_skill',  ultId: 'zhong_ult',  spriteSheetKey: 'assets/sprites/zhonggong.png' },
  p_ranyou:    { id: 'p_ranyou',    char: '有', name: '冉有',   role: '戰場工兵・打帶跑箭塔', team: 'player', color: '#b45309', yinYang: '陽',   trigram: 'zhen', maxHp: 125, baseAtk: 36, baseDef: 13, baseMove: 4, basicId: 'ranyou_basic', skillId: 'ranyou_skill', ultId: 'ranyou_ult', spriteSheetKey: 'assets/sprites/ranyou.png' },
  p_ziyou:     { id: 'p_ziyou',     char: '游', name: '子游',   role: '音律法師・群體增益', team: 'player', color: '#0d9488', yinYang: '陰',   trigram: 'dui',  maxHp: 110, baseAtk: 32, baseDef: 11, baseMove: 3, basicId: 'ziyou_basic',  skillId: 'ziyou_skill',  ultId: 'ziyou_ult',  spriteSheetKey: 'assets/sprites/ziyou.png' },
  p_zixia:     { id: 'p_zixia',     char: '夏', name: '子夏',   role: '精準射手・4格破甲',  team: 'player', color: '#4f46e5', yinYang: '陽',   trigram: 'li',   maxHp: 102, baseAtk: 39, baseDef: 9,  baseMove: 3, basicId: 'zixia_basic',  skillId: 'zixia_skill',  ultId: 'zixia_ult',  spriteSheetKey: 'assets/sprites/zixia.png' },

  // ---- 歷史典故女性角色 (4人) ----
  p_nanzi:     { id: 'p_nanzi',     char: '南', name: '南子',     role: '政治控場・隱身魅惑', team: 'player', color: '#be185d', yinYang: '陰', trigram: 'dui',  maxHp: 112, baseAtk: 37, baseDef: 11, baseMove: 4, basicId: 'nanzi_basic',   skillId: 'nanzi_skill',   ultId: 'nanzi_ult',   spriteSheetKey: 'assets/sprites/nanzi.png' },
  p_taishan:   { id: 'p_taishan',   char: '婦', name: '泰山婦人', role: '烈火巫祝・苛政焚滅', team: 'player', color: '#7e22ce', yinYang: '陰', trigram: 'li',  maxHp: 118, baseAtk: 35, baseDef: 12, baseMove: 3, basicId: 'taishan_basic', skillId: 'taishan_skill', ultId: 'taishan_ult', spriteSheetKey: 'assets/sprites/taishan.png' },
  p_agu:       { id: 'p_agu',       char: '谷', name: '阿谷處女', role: '高閃武僧・機鋒反擊', team: 'player', color: '#0ea5e9', yinYang: '陽', trigram: 'xun',  maxHp: 115, baseAtk: 38, baseDef: 11, baseMove: 4, basicId: 'agu_basic',     skillId: 'agu_skill',     ultId: 'agu_ult',     spriteSheetKey: 'assets/sprites/agu.png' },
  p_yanzhengzai:{ id: 'p_yanzhengzai', char: '徵', name: '顏徵在', role: '英靈守護・復活淨化', team: 'player', color: '#d97706', yinYang: '陰', trigram: 'kun',  maxHp: 125, baseAtk: 31, baseDef: 16, baseMove: 3, basicId: 'yan_basic',     skillId: 'yan_skill',     ultId: 'yan_ult',     spriteSheetKey: 'assets/sprites/yanzhengzai.png' },

  // ---- v2.0 第三方中立靈獸（東西翼對稱爭奪） ----
  neutral_turtle: { id: 'neutral_turtle', char: '龜', name: '洛水靈龜', role: '中立靈獸・反傷25%／擊殺全軍回血+50盾+1戰意', team: 'neutral', isNeutral: true, neutralKind: 'turtle', color: '#0f766e', yinYang: '陰', trigram: 'kan', maxHp: 260, baseAtk: 44, baseDef: 48, baseMove: 0, range: 1, basicId: null, skillId: null, ultId: null, spriteSheetKey: 'assets/sprites/turtle.png' },
  neutral_tiger:  { id: 'neutral_tiger',  char: '虎', name: '泰山白虎', role: '中立靈獸・擊殺全軍攻+20%／尾刀+1戰意穿防', team: 'neutral', isNeutral: true, neutralKind: 'tiger',  color: '#b45309', yinYang: '陽', trigram: 'li',  maxHp: 220, baseAtk: 74, baseDef: 24, baseMove: 0, range: 1, basicId: null, skillId: null, ultId: null, spriteSheetKey: 'assets/sprites/tiger.png' },
  neutral_qilin:  { id: 'neutral_qilin',  char: '麟', name: '西狩麒麟', role: '中立聖獸・擊殺+1杏壇分+減傷50%', team: 'neutral', isNeutral: true, neutralKind: 'qilin',  color: '#9333ea', yinYang: '陽/陰', trigram: 'qian', maxHp: 320, baseAtk: 64, baseDef: 40, baseMove: 0, range: 2, basicId: null, skillId: null, ultId: null, spriteSheetKey: 'assets/sprites/qilin.png' },

  // ---- 召喚單位與敵軍 ----
  chariot:     { id: 'chariot', char: '車', name: '僱傭戰車', role: '召喚單位・近戰衝撞', team: 'player', color: '#b45309', yinYang: '陽', trigram: 'zhen', maxHp: 115, baseAtk: 38, baseDef: 16, baseMove: 4, basicId: 'kong_basic', skillId: null, ultId: null, spriteSheetKey: 'assets/sprites/chariot.png' },
  arrow_tower: { id: 'arrow_tower', char: '塔', name: '瞭望箭塔', role: '工兵建築・自動射擊', team: 'player', isTower: true, color: '#92400e', yinYang: '無', trigram: 'gen', maxHp: 90, baseAtk: 30, baseDef: 18, baseMove: 0, range: 3, basicId: null, skillId: null, ultId: null, spriteSheetKey: 'assets/sprites/tower.png' },
  soldier:     { char: '兵', name: '近戰盾兵', role: '敵方前排・近戰1格', team: 'enemy', enemyType: 'soldier',    color: '#9e2a24', yinYang: '無', trigram: 'gen', maxHp: 105, baseAtk: 29, baseDef: 15, baseMove: 3, range: 1, spriteSheetKey: 'assets/sprites/soldier.png' },
  archer:      { char: '弓', name: '遠程弓手', role: '敵方狙擊・遠程3格', team: 'enemy', enemyType: 'archer',     color: '#8f3068', yinYang: '無', trigram: 'xun', maxHp: 74,  baseAtk: 31, baseDef: 7,  baseMove: 3, range: 3, spriteSheetKey: 'assets/sprites/archer.png' },
  strategist:  { char: '策', name: '敵軍策士', role: '敵方輔助・治癒破防', team: 'enemy', enemyType: 'strategist', color: '#3b6e6c', yinYang: '陰', trigram: 'kan', maxHp: 78,  baseAtk: 28, baseDef: 8,  baseMove: 3, range: 3, spriteSheetKey: 'assets/sprites/strategist.png' },
  cavalry:     { char: '騎', name: '敵軍輕騎', role: '敵方突襲・5格切後排', team: 'enemy', enemyType: 'cavalry',    color: '#b85322', yinYang: '陽', trigram: 'zhen',maxHp: 88,  baseAtk: 35, baseDef: 10, baseMove: 5, range: 1, spriteSheetKey: 'assets/sprites/cavalry.png' },
  elite:       { char: '將', name: '敵方校尉', role: '菁英將領・2回合戰技', team: 'enemy', enemyType: 'elite',      color: '#7a1c1c', yinYang: '陽', trigram: 'li',  maxHp: 168, baseAtk: 37, baseDef: 17, baseMove: 3, range: 1, spriteSheetKey: 'assets/sprites/elite.png' },
  boss:        { char: '魔', name: '首領·心魔', role: '首領・範圍噬魂二階段', team: 'enemy', enemyType: 'boss',       color: '#4c1d6b', yinYang: '魔', trigram: 'kan', maxHp: 310, baseAtk: 40, baseDef: 18, baseMove: 3, range: 2, spriteSheetKey: 'assets/sprites/boss.png' }
};

const ALL_PLAYER_IDS = [
  'p_kong','p_lu','p_hui','p_gong','p_wo','p_min','p_boniu','p_zhonggong',
  'p_ranyou','p_ziyou','p_zixia','p_nanzi','p_taishan','p_agu','p_yanzhengzai'
];

// v2.1 春秋 15 關固定劇本殘局（我方固定系列組合 vs 敵方軟克制陣容・全 15 角輪流當主帥）
const DATA_DOJO_CONFIG = {
  lu_kuang:       { size: 3, aiTier: 'novice', startHex: 'qian', playerStyle: '匡城突圍', playerPicks: ['p_lu', 'p_kong', 'p_hui'], style: '化氣鐵桶', enemyPicks: ['p_wo', 'p_zhonggong', 'p_gong'], tip: '子路當主帥近戰穿防 15% 開路！宰我會抽孔子氣卡切卦，搶東翼泰山白虎破仲弓！' },
  wei_nanzi:      { size: 4, aiTier: 'novice', startHex: 'kun',  playerStyle: '政事財經', playerPicks: ['p_gong', 'p_ranyou', 'p_wo', 'p_zhonggong'], style: '突進破盾', enemyPicks: ['p_lu', 'p_agu', 'p_taishan', 'p_nanzi'], tip: '泰山婦人剋護盾、阿谷閃反；善用子貢【以財易卦】切坤／艮卦穩住反打！' },
  song_huan:      { size: 5, aiTier: 'adept',  startHex: 'gen',  playerStyle: '泰山鐵桶', playerPicks: ['p_zhonggong', 'p_min', 'p_yanzhengzai', 'p_hui', 'p_ziyou'], style: '破盾穿甲', enemyPicks: ['p_taishan', 'p_zixia', 'p_wo', 'p_nanzi', 'p_boniu'], tip: '對面專拆護盾＋沉默斷擋刀；用子游清控加速，搶西翼靈龜硬站杏壇 3 分！' },
  lu_wucheng:     { size: 5, aiTier: 'adept',  startHex: 'xun',  playerStyle: '禮樂文士', playerPicks: ['p_ziyou', 'p_zixia', 'p_hui', 'p_kong', 'p_gong'], style: '高速切後', enemyPicks: ['p_agu', 'p_lu', 'p_ranyou', 'p_nanzi', 'p_taishan'], tip: '敵方近戰直衝子夏 1 格盲區；靠子游加速拉扯＋孔子切坎卦延凍斷衝鋒！' },
  wei_xihe:       { size: 5, aiTier: 'adept',  startHex: 'li',   playerStyle: '遠程狙擊', playerPicks: ['p_zixia', 'p_ziyou', 'p_ranyou', 'p_gong', 'p_nanzi'], style: '雙坦反打', enemyPicks: ['p_min', 'p_zhonggong', 'p_yanzhengzai', 'p_boniu', 'p_hui'], tip: '雙坦擋刀＋殘血反盾；靠子夏易傷破甲＋冉有箭塔壓血，搶東翼白虎集火！' },
  chencai:        { size: 5, aiTier: 'master', startHex: 'kan',  playerStyle: '德行續航', playerPicks: ['p_hui', 'p_min', 'p_boniu', 'p_yanzhengzai', 'p_zhonggong'], style: '化氣爆發', enemyPicks: ['p_nanzi', 'p_wo', 'p_taishan', 'p_lu', 'p_zixia'], tip: '對面狂化氣＋竊盾阻止開領域；靠冉伯牛【斯疾我承】吸控反賺 35 氣翻盤！' },
  chu_boss:       { size: 5, aiTier: 'master', startHex: 'kan',  playerStyle: '厄運巫祝', playerPicks: ['p_boniu', 'p_taishan', 'p_wo', 'p_nanzi', 'p_gong'], style: '清控聖光', enemyPicks: ['p_yanzhengzai', 'p_hui', 'p_ziyou', 'p_kong', 'p_min'], tip: '對面全員淨化＋護盾免控；善用子貢×宰我合體奧義【端木賜問】清氣禁技直接廢掉顏徵在，並搶東翼白虎破陣！' },
  qi_jiagu:       { size: 5, aiTier: 'master', startHex: 'zhen', playerStyle: '舌戰會盟', playerPicks: ['p_wo', 'p_lu', 'p_ranyou', 'p_agu', 'p_zhonggong'], style: '控場防反', enemyPicks: ['p_kong', 'p_zhonggong', 'p_min', 'p_wo', 'p_yanzhengzai'], tip: '宰我主帥全隊普攻化氣 8 點壓制孔子切卦！避開仲弓 1 格擋刀，分兵搶中立靈獸！' },
  lu_sandu:       { size: 5, aiTier: 'master', startHex: 'dui',  playerStyle: '工兵巧計', playerPicks: ['p_ranyou', 'p_gong', 'p_wo', 'p_taishan', 'p_agu'], style: '宗師全能', enemyPicks: ['p_kong', 'p_hui', 'p_lu', 'p_zixia', 'p_zhonggong'], tip: '用冉有高屬性箭塔＋子貢戰車封鎖中路，配合子貢×宰我【端木賜問】廢掉孔子或顏回！' },
  taishan_huolin: { size: 5, aiTier: 'master', startHex: 'qian', playerStyle: '孔門五聖', playerPicks: ['p_kong', 'p_hui', 'p_lu', 'p_gong', 'p_zixia'], style: '無聖鐵壁', enemyPicks: ['p_zhonggong', 'p_min', 'p_boniu', 'p_taishan', 'p_yanzhengzai'], tip: '敵方全坦輔鐵桶防反陣；終極考驗走位、合體奧義與第 4 回合搶西狩麒麟！' },
  ex_xingtan:     { size: 5, aiTier: 'adept',  startHex: 'gen',  playerStyle: '孝悌守護', playerPicks: ['p_min', 'p_zhonggong', 'p_lu', 'p_hui', 'p_ziyou'], style: '穿甲咒殺', enemyPicks: ['p_zixia', 'p_taishan', 'p_nanzi', 'p_wo', 'p_ranyou'], tip: '敵方專破高防；善用閔子騫援護盾擊降攻 20%，壓制子夏與泰山婦人！' },
  ex_weimu:       { size: 5, aiTier: 'adept',  startHex: 'dui',  playerStyle: '春秋女傑', playerPicks: ['p_nanzi', 'p_agu', 'p_taishan', 'p_yanzhengzai', 'p_ziyou'], style: '必中轟炸', enemyPicks: ['p_zixia', 'p_ranyou', 'p_kong', 'p_zhonggong', 'p_boniu'], tip: '對面 AOE 與易傷無視閃避；靠顏徵在群盾免暴＋南子隱身切子夏盲區！' },
  ex_taishan:     { size: 5, aiTier: 'master', startHex: 'li',   playerStyle: '苛政反擊', playerPicks: ['p_taishan', 'p_agu', 'p_lu', 'p_boniu', 'p_wo'], style: '純盾復活', enemyPicks: ['p_yanzhengzai', 'p_zhonggong', 'p_min', 'p_gong', 'p_hui'], tip: '我方高攻低防；靠泰山婦人竊盾＋阿谷閃反拉扯，切勿硬吃仲弓震退反傷！' },
  ex_feiyi:       { size: 5, aiTier: 'master', startHex: 'zhen', playerStyle: '靈巧游擊', playerPicks: ['p_agu', 'p_ranyou', 'p_nanzi', 'p_zixia', 'p_gong'], style: '鐵壁強控', enemyPicks: ['p_zhonggong', 'p_kong', 'p_wo', 'p_min', 'p_lu'], tip: '敵方重控＋擋刀；利用打帶跑風箏仲弓，先控東翼白虎再回頭圍剿！' },
  ex_agu:         { size: 5, aiTier: 'master', startHex: 'xun',  playerStyle: '母儀天下', playerPicks: ['p_yanzhengzai', 'p_kong', 'p_hui', 'p_ziyou', 'p_min'], style: '極速斬首', enemyPicks: ['p_lu', 'p_nanzi', 'p_taishan', 'p_zixia', 'p_ranyou'], tip: '敵方火力極猛專殺後排；靠顏徵在群盾免暴＋復活減傷 50% 拖進殘局反勝！' }
};
const AI_TIER_LABELS = { novice: '門徒級 AI', adept: '大夫級 AI', master: '宗師級 AI' };

const TALENTS_INNER = [
  { id: 'li',  name: '禮・護體', maxLv: 3, desc: '最大HP +18/級' },
  { id: 'yue', name: '樂・和氣', maxLv: 3, desc: '開局氣 +15/級' },
  { id: 'she', name: '射・破軍', maxLv: 3, desc: '攻擊 +5/級' },
  { id: 'yu',  name: '御・疾行', maxLv: 2, desc: '移動 +1/級' },
  { id: 'shu', name: '書・固守', maxLv: 3, desc: '防禦 +3/級' },
  { id: 'num', name: '數・神算', maxLv: 2, desc: '暴擊 +8%/級' }
];
const JADE_SLOT_UNLOCK_LVS = [1, 6, 12];
const TRIGRAM_LABELS = { qian: '乾', kun: '坤', kan: '坎', li: '離', zhen: '震', xun: '巽', gen: '艮', dui: '兌' };
const DATA_JADE_SLIPS = {
  // ---- v3.0 八大融合本命天賦（每位名將 1 種單一本命天賦） ----
  jade_buqi: {
    id: 'jade_buqi', name: '君子不器', trigram: 'qian', stageId: 'lu_kuang', sourceLabel: '乾卦本命天賦（孔子）',
    shortBase: '滿血必暴穿30%・負面+20%・殺+1戰意',
    baseDesc: '對滿血敵軍（HP ≥ 95%）必暴且穿防 30%；攻擊帶負面敵軍傷害 +20%，擊殺敵軍額外 +1 階戰意。',
    awakenDesc: '【䷀ 乾為天・合一】主動行動後額外 +1 戰意（每回合限1次）｜【䷊ 地天泰・相濟】遇坤免移-1且行動後替2格最低血友回12%血。'
  },
  jade_houde: {
    id: 'jade_houde', name: '厚德載物', trigram: 'kun', stageId: 'wei_nanzi', sourceLabel: '坤卦本命天賦（子貢、顏徵在）',
    shortBase: '防+15%・每回合15%盾・免破防擊退',
    baseDesc: '防禦 +15%、每大回合自動獲 15% 最大生命護盾；有盾時免疫破防與擊退，回合末為 2 格友軍賦予 +25 盾。',
    awakenDesc: '【䷁ 坤為地・合一】免坤移-1、大回合初與切坤獲 +45 盾｜【䷋ 天地否・相濟】遇乾血<60%受擊-20%、主動攻擊後+35盾。'
  },
  jade_shizhe: {
    id: 'jade_shizhe', name: '逝者如斯', trigram: 'kan', stageId: 'chencai', sourceLabel: '坎卦本命天賦（顏回、冉伯牛、泰山婦人）',
    shortBase: '20%吸血轉盾・每回合自淨回血8%',
    baseDesc: '無視積水減速、造成傷害的 20% 轉為生命（溢出轉護盾上限 35% 血）；每大回合自動淨化 1 負面並回血 8%。',
    awakenDesc: '【䷜ 坎為水・合一】涉水不滯、主動行動後自淨1負面並回8%血｜【䷿ 火水未濟・相濟】遇離灼燒傷減半、每回合首傷+1戰意。'
  },
  jade_shashen: {
    id: 'jade_shashen', name: '殺身成仁', trigram: 'li', stageId: 'qi_jiagu', sourceLabel: '離卦本命天賦（子路、子夏）',
    shortBase: '殘血加攻穿防・附灼燒・開大減CD',
    baseDesc: '每損失 10% 血攻 +5%（血 <40% 穿防 30%）；普攻與絕招附 2 回合灼燒，施放大絕後全技能 CD -1。',
    awakenDesc: '【䷝ 離為火・合一】打負面／灼燒穿防 25% 且傷 +15%｜【䷾ 水火既濟・相濟】遇坎涉水不滯且本回合視為陽/陰雙全。'
  },
  jade_leili: {
    id: 'jade_leili', name: '雷厲風行', trigram: 'zhen', stageId: 'song_huan', sourceLabel: '震卦本命天賦（冉有）',
    shortBase: '移動增傷破盾・擊殺打帶跑',
    baseDesc: '本回合每移動 1 格下次傷害 +8%（移 ≥3 格無視護盾）；擊殺敵軍立刻獲得 1 次打帶跑撤退位移。',
    awakenDesc: '【䷲ 震為雷・合一】本回合每移1格傷+8%（上限+32%）、箭塔攻+20%｜【䷩ 風雷益・相濟】遇巽遠程每超1格暴擊+10%（上限+30%）。'
  },
  jade_minxing: {
    id: 'jade_minxing', name: '敏於行', trigram: 'xun', stageId: 'wei_xihe', sourceLabel: '巽卦本命天賦（宰我、阿谷處女）',
    shortBase: '移/程+1・反傷-35%・殘血暴+20%',
    baseDesc: '移動與普攻射程 +1、無視積水；主動攻擊令對手反擊傷 -35%，攻擊殘血或負面目標暴擊 +20%。',
    awakenDesc: '【䷸ 巽為風・合一】常駐閃避+15%、主動命中挫銳-1階（每回合1次）｜【䷟ 雷風恆・相濟】遇震閃避或反擊成功絕招CD-1。'
  },
  jade_budong: {
    id: 'jade_budong', name: '不動如山', trigram: 'gen', stageId: 'ex_xingtan', sourceLabel: '艮卦本命天賦（閔子騫、仲弓）',
    shortBase: '未移減傷增傷20%・反擊+35%・杏壇+40盾',
    baseDesc: '本回合未移動時減傷 20%、增傷 20%；反擊傷害 +35% 並進防禦姿態，站杏壇結算額外 +40 護盾。',
    awakenDesc: '【䷳ 艮為山・合一】未移免擊退與硬控、反擊／援護傷+30%｜【䷞ 澤山咸・相濟】遇兌擋刀／分傷／反擊自回8%血並予友+25盾。'
  },
  jade_heer: {
    id: 'jade_heer', name: '和而不同', trigram: 'dui', stageId: 'lu_wucheng', sourceLabel: '兌卦本命天賦（子游、南子）',
    shortBase: '太極濺射全隊+1戰意・補+35盾/攻50%易傷',
    baseDesc: '太極合擊真傷擴散周圍 1 格且全隊 +1 階戰意；補血／增益技附 +35 盾，攻技 50% 附易傷。',
    awakenDesc: '【䷹ 兌為澤・合一】治療與護盾+25%、太極合擊雙方額外回10%血+15盾｜【䷨ 山澤損・相濟】遇艮主動命中竊取目標最多40盾。'
  }
};
const TRIGRAM_NATAL_JADE_ID = {
  qian: 'jade_buqi', kun: 'jade_houde', kan: 'jade_shizhe', li: 'jade_shashen',
  zhen: 'jade_leili', xun: 'jade_minxing', gen: 'jade_budong', dui: 'jade_heer'
};

// v4.0 八大單卦主體卦陣（7×2 + 1 結構：乾 1 人即啟，其餘七卦同卦 2 人常駐啟動；天時同卦增幅 1.5×）
const DATA_TRIGRAM_FORMATIONS = {
  qian: { id: 'qian', req: 1, icon: '☀️', name: '乾陣・天行高爆', short: '全隊暴+15%/暴傷+25%/首暴穿防30%', color: '#ecd29b' },
  li:   { id: 'li',   req: 2, icon: '🔥', name: '離陣・烈火燃燒', short: '離將攻必灼燒・每層灼燒增傷+8%',   color: '#f07167' },
  zhen: { id: 'zhen', req: 2, icon: '⚡', name: '震陣・驚雷突襲', short: '震將移+1・每移1格+10%傷・殺/暴撤退', color: '#f59e0b' },
  gen:  { id: 'gen',  req: 2, icon: '⛰️', name: '艮陣・鐵壁反傷', short: '艮將未移-25%傷・受擊/擋刀反彈40%防真傷', color: '#a8a29e' },
  xun:  { id: 'xun',  req: 2, icon: '🌬️', name: '巽陣・高閃封招', short: '巽將閃+20%・閃避/封招額外挫銳-1',   color: '#7dd3fc' },
  kan:  { id: 'kan',  req: 2, icon: '💧', name: '坎陣・玄水轉厄', short: '坎將受療+20%・首淨/轉厄反彈3格2層內傷', color: '#38bdf8' },
  kun:  { id: 'kun',  req: 2, icon: '🌍', name: '坤陣・厚盾召喚', short: '坤將/召喚每回+35盾・有盾免暴・召傷+25%', color: '#d4af6a' },
  dui:  { id: 'dui',  req: 2, icon: '🌊', name: '兌陣・魅惑太極', short: '太極+35%傷附易傷・兌將打負面+20%傷', color: '#6ea8a1' }
};

// v4.0 角色專屬【逆命易卦】被動（每場限觸發 1 次，強行將天時改為自身本命卦）
const DATA_NATAL_HEX_SHIFTS = {
  p_lu:        { tri: 'zhen', trigger: 'low_hp',   title: '驚雷破陣', desc: '擔任主帥或與主帥同卦時，首次殘血(<50%)或開【結纓而死】強行改天時為【震卦】！' },
  p_taishan:   { tri: 'li',   trigger: 'full_qi',  title: '怒火焚天', desc: '擔任主帥或與主帥同卦時，戰意首次達 5 階強行改天時為【離卦】！' },
  p_zhonggong: { tri: 'gen',  trigger: 'low_hp',   title: '泰山鎮嶽', desc: '擔任主帥或與主帥同卦時，首次殘血(<50%)強行改天時為【艮卦】並獲 +45 護盾！' },
  p_agu:       { tri: 'xun',  trigger: 'full_qi',  title: '清風破局', desc: '擔任主帥或與主帥同卦時，戰意首次達 5 階強行改天時為【巽卦】！' },
  p_boniu:     { tri: 'kan',  trigger: 'low_hp',   title: '天喪玄水', desc: '擔任主帥或與主帥同卦時，首次殘血(<50%)強行改天時為【坎卦】！' },
  p_nanzi:     { tri: 'dui',  trigger: 'full_qi',  title: '魅影傾澤', desc: '擔任主帥或與主帥同卦時，戰意首次達 5 階強行改天時為【兌卦】！' }
};

function getTeamActiveFormations(team) {
  if (!team || typeof units === 'undefined' || !isHumanControlledTeam(team)) return [];
  const counts = {};
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.team === team && u.hp > 0 && !u.isTower && !u.isSummon && !u.isNeutral && u.trigram) {
      counts[u.trigram] = (counts[u.trigram] || 0) + 1;
    }
  }
  const curHexId = (typeof getHex === 'function' && !awaitingOpeningDivination) ? getHex().id : '';
  const active = [];
  for (const k in DATA_TRIGRAM_FORMATIONS) {
    const def = DATA_TRIGRAM_FORMATIONS[k];
    if ((counts[k] || 0) >= def.req) {
      active.push({ ...def, count: counts[k], boosted: curHexId === k });
    }
  }
  return active;
}

function getFormationVal(team, triId, baseVal, skyVal) {
  const list = getTeamActiveFormations(team);
  const f = list.find(x => x.id === triId);
  if (!f) return 0;
  return f.boosted ? skyVal : baseVal;
}
const TALENTS_OUTER = [];
const DATA_ENEMY_TRAITS = {
  cicada:         { id: 'cicada',         badge: '蟬', name: '金蟬護體', desc: '每回合免疫首次單體傷害（強制降至1點）' },
  counter_master: { id: 'counter_master', badge: '反', name: '以逸待勞', desc: '反擊傷害+45%且反擊附帶2回合破防' },
  vengeful:       { id: 'vengeful',       badge: '仇', name: '同仇敵愾', desc: '2格內友軍陣亡時攻+15%並得20%護盾' }
};
let bossTelegraphs = []; // [{ bossId, tiles: [{r, c}] }]

// ---- v2.5 八純卦戰場卦印系統 ----
let hexSeals = [];
let sealCounter = 0;

function getHexSealAt(r, c) {
  return hexSeals.find(s => s.r === r && s.c === c) || null;
}

function isHexSealTileValid(r, c) {
  if (r < 0 || r >= GRID_SIZE || c < 0 || c >= GRID_SIZE) return false;
  if (!grid[r] || grid[r][c] === 1 || grid[r][c] === 3) return false;
  if (isPvpBattle() && PVP_ALTAR_SET.has(keyOf(r, c))) return false;
  if (getUnitAt(r, c)) return false;
  if (getHexSealAt(r, c)) return false;
  if (units.some(u => u.isNeutral && u.hp > 0 && manhattan(u.r, u.c, r, c) <= 1)) return false;
  return true;
}

function spawnHexSealsForHex(hexId, rngFn = null) {
  const def = DATA_HEX_SEALS[hexId];
  if (!def) return [];
  const slotsLeft = MAX_HEX_SEALS - hexSeals.length;
  if (slotsLeft <= 0) return [];
  const rng = rngFn || combatRandom;
  const spawned = [];

  // 優先在中立交火區 (rows 2..6) 尋找 180° 中心對稱空位成對生成 2 顆
  if (slotsLeft >= 2) {
    const symPairs = [];
    for (let r = 2; r <= 6; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const sr = GRID_SIZE - 1 - r, sc = GRID_SIZE - 1 - c;
        if (r > sr || (r === sr && c >= sc)) continue;
        if (isHexSealTileValid(r, c) && isHexSealTileValid(sr, sc)) {
          symPairs.push([[r, c], [sr, sc]]);
        }
      }
    }
    if (symPairs.length > 0) {
      const pick = symPairs[Math.floor(rng() * symPairs.length)];
      pick.forEach(([pr, pc]) => {
        const obj = { id: `seal_${++sealCounter}`, r: pr, c: pc, hexId };
        hexSeals.push(obj);
        spawned.push(obj);
      });
    }
  }

  // 若僅剩 1 名額或無對稱空位，則於 rows 1..7 補滿至多 2 顆（不超過上限）
  if (spawned.length === 0) {
    const need = Math.min(2, slotsLeft);
    const cands = [];
    for (let r = 1; r <= 7; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (isHexSealTileValid(r, c)) cands.push([r, c]);
      }
    }
    for (let k = 0; k < need && cands.length > 0; k++) {
      const idx = Math.floor(rng() * cands.length);
      const [pr, pc] = cands.splice(idx, 1)[0];
      const obj = { id: `seal_${++sealCounter}`, r: pr, c: pc, hexId };
      hexSeals.push(obj);
      spawned.push(obj);
    }
  }

  if (spawned.length > 0) {
    spawned.forEach(s => {
      VfxEngine.spawnRipple(s.r, s.c, def.color, 2, false);
      spawnFloatText(s.r, s.c, `☯ ${def.name}`, 'info');
    });
    addLog(`☯ 天時感應：戰場浮現 ${spawned.length} 枚【${def.name}】（${def.short}）！`, 'hex');
    renderHexSeals();
  }
  return spawned;
}

function renderHexSeals() {
  const layer = document.getElementById('sealLayer');
  if (!layer) return;
  layer.innerHTML = '';
  hexSeals.forEach(s => {
    const def = DATA_HEX_SEALS[s.hexId];
    if (!def) return;
    const vp = toViewPos(s.r, s.c);
    const el = document.createElement('div');
    el.className = 'hex-seal-marker';
    el.style.left = `${vp.c * TILE_PX}px`;
    el.style.top = `${vp.r * TILE_PX}px`;
    el.innerHTML = `<div class="hex-seal-orb" style="--seal-color:${def.color}; --seal-bg:${def.bg};">${def.char}</div>`;
    layer.appendChild(el);
  });
}

function clearUnitTempSealBuffs(u) {
  if (!u) return;
  u.sealAtkPct = 0;
  u.sealCritBonus = 0;
  u.sealPen30 = false;
  u.sealBurnOnHit = false;
  u.sealPostMove = false;
  u.sealRangeBonus = 0;
}

function captureUnitSealSnap(u) {
  return {
    hp: u.hp, qi: u.qi, skillCd: u.skillCd || 0, ultCd: u.ultCd || 0, shield: u.shield || 0, haoranGuard: u.haoranGuard || 0, fatalShield: Boolean(u.fatalShield), huiExShieldGranted: Boolean(u.huiExShieldGranted),
    sealAtkPct: u.sealAtkPct || 0, sealCritBonus: u.sealCritBonus || 0,
    sealPen30: Boolean(u.sealPen30), sealBurnOnHit: Boolean(u.sealBurnOnHit),
    sealPostMove: Boolean(u.sealPostMove), sealRangeBonus: u.sealRangeBonus || 0,
    sealDmgRedTurns: u.sealDmgRedTurns || 0,
    stunned: Boolean(u.stunned), delayedStun: Boolean(u.delayedStun),
    sleepTurns: u.sleepTurns || 0, defBreakTurns: u.defBreakTurns || 0,
    burnTurns: u.burnTurns || 0, burnStacks: u.burnStacks || 0, internalBleedTurns: u.internalBleedTurns || 0, bleedStacks: u.bleedStacks || 0,
    vulnerableTurns: u.vulnerableTurns || 0, confusedTurns: u.confusedTurns || 0,
    frozenTurns: u.frozenTurns || 0, silenceTurns: u.silenceTurns || 0,
    shakenTurns: u.shakenTurns || 0, doubtTurns: u.doubtTurns || 0,
    grievousTurns: u.grievousTurns || 0, atkDownTurns: u.atkDownTurns || 0
  };
}

function tryPickupHexSealAt(unit, r, c, recordForUndo = false) {
  if (!unit || unit.hp <= 0 || unit.isTower || unit.isSummon || unit.isNeutral) return false;
  const idx = hexSeals.findIndex(s => s.r === r && s.c === c);
  if (idx < 0) return false;
  const seal = hexSeals[idx];
  const def = DATA_HEX_SEALS[seal.hexId];
  if (!def) return false;

  if (recordForUndo && pendingMove && pendingMove.unitId === unit.id) {
    if (!pendingMove.pickedSeals) pendingMove.pickedSeals = [];
    if (!pendingMove.preSealUnitSnap) {
      pendingMove.preSealUnitSnap = captureUnitSealSnap(unit);
      pendingMove.preSealAllyHps = units.filter(a => a.team === unit.team).map(a => ({ id: a.id, hp: a.hp }));
      pendingMove.preSealGold = getTeamGold(unit.team);
    }
    pendingMove.pickedSeals.push({ ...seal });
  }

  hexSeals.splice(idx, 1);
  AudioManager.play('taiji');
  VfxEngine.spawnRipple(r, c, def.color, 3, false);

  if (seal.hexId === 'qian') {
    unit.sealAtkPct = (unit.sealAtkPct || 0) + 0.25;
    unit.sealCritBonus = (unit.sealCritBonus || 0) + 0.35;
    spawnFloatText(r, c, '乾印：攻+25% 暴+35%', 'taiji');
  } else if (seal.hexId === 'kun') {
    unit.shield = (unit.shield || 0) + 60;
    const debKeys = ['defBreakTurns','burnTurns','internalBleedTurns','vulnerableTurns','confusedTurns','frozenTurns','silenceTurns','shakenTurns','doubtTurns','grievousTurns','atkDownTurns'];
    let cleansed = false;
    for (const dk of debKeys) {
      if ((unit[dk] || 0) > 0) { clearSingleDebuffKey(unit, dk, true); cleansed = true; break; }
    }
    spawnFloatText(r, c, cleansed ? '坤印：+60盾 淨化！' : '坤印：+60護盾', 'heal');
  } else if (seal.hexId === 'kan') {
    gainMorale(unit, 1);
    unit.skillCd = Math.max(0, (unit.skillCd || 0) - 1);
    unit.ultCd = Math.max(0, (unit.ultCd || 0) - 1);
    if (getHeroKey(unit) === 'p_gong') {
      addTeamGold(unit.team, 150);
      spawnFloatText(r, c, '坎印：+1戰意 CD-1 +150兩', 'taiji');
    } else {
      spawnFloatText(r, c, '坎印：+1戰意 全CD-1', 'taiji');
    }
  } else if (seal.hexId === 'li') {
    unit.sealPen30 = true;
    unit.sealBurnOnHit = true;
    spawnFloatText(r, c, '離印：穿防30%＋灼燒', 'taiji');
  } else if (seal.hexId === 'zhen') {
    unit.sealAtkPct = (unit.sealAtkPct || 0) + 0.15;
    unit.sealPostMove = true;
    spawnFloatText(r, c, '震印：攻+15%＋打帶跑', 'taiji');
  } else if (seal.hexId === 'xun') {
    unit.sealRangeBonus = (unit.sealRangeBonus || 0) + 1;
    gainMorale(unit, 1);
    spawnFloatText(r, c, '巽印：射程+1 +1戰意', 'taiji');
  } else if (seal.hexId === 'gen') {
    unit.haoranGuard = (unit.haoranGuard || 0) + 1;
    unit.sealDmgRedTurns = Math.max(unit.sealDmgRedTurns || 0, 1);
    spawnFloatText(r, c, '艮印：免控＋減傷30%', 'taiji');
  } else if (seal.hexId === 'dui') {
    const selfHeal = Math.min(unit.maxHp - unit.hp, Math.max(1, Math.round(unit.maxHp * 0.25)));
    if (selfHeal > 0) unit.hp += selfHeal;
    units.filter(a => a.team === unit.team && a.hp > 0 && !a.isTower && a.id !== unit.id && manhattan(r, c, a.r, a.c) <= 2).forEach(a => {
      const ah = Math.min(a.maxHp - a.hp, Math.max(1, Math.round(a.maxHp * 0.12)));
      if (ah > 0) { a.hp += ah; spawnFloatText(a.r, a.c, `麗澤+${ah}`, 'heal'); }
    });
    spawnFloatText(r, c, `兌印：自回+${selfHeal}HP`, 'heal');
  }

  addLog(`✦ ${unit.name} 拾取戰場【${def.name}】（${def.short}）！`, unit.team);
  renderHexSeals();
  return true;
}

function openHexSealDetail(seal) {
  const def = DATA_HEX_SEALS[seal.hexId];
  if (!def) return;
  showInkDialog({
    seal: def.char,
    sealTone: 'info',
    title: `戰場卦印・【${def.name}】`,
    bodyHtml: `
      <div style="font-size:0.84rem; color:#ecd29b; font-weight:900; margin-bottom:6px;">${def.short}</div>
      <div>${def.desc}</div>
      <div style="margin-top:6px; font-size:0.73rem; color:#8ec9c2;">• 武將移動至該格即刻生效（召喚物與箭塔不可拾取）。<br>• 變卦時舊卦印會保留在場上，全場上限 ${MAX_HEX_SEALS} 枚。</div>`,
    actions: [{ label: '明白了', cls: 'primary' }]
  });
}

const DATA_ENEMY_SKILLS = {
  soldier: {
    passive: '【ZOC 阻滯】周圍 1 格阻擋我軍穿行；【鐵壁援護】自動替相鄰友軍分攤 35% 傷害。',
    basic: { name: '重盾撞擊', qiGain: 12, desc: '近戰 1 格（1.0×攻，+12 煞氣）。' },
    skill: { name: '盾牆震退', qiCost: 50, desc: '消耗 50 煞氣：近戰 1.15×攻並擊退目標 1 格，自身獲得 25% 最大生命護盾。' },
    ult:   { name: '不動鐵壁陣', qiCost: 100, desc: '消耗 100 煞氣：周圍 2 格敵軍獲 30% 護盾與防禦姿態 1 回合，自身獲 1 回合 30% 反傷。' }
  },
  archer: {
    passive: '【張弓警戒】回合未攻擊時進入警戒（戒），攔截射程內移動的我軍並破防。',
    basic: { name: '毒矢射擊', qiGain: 12, desc: '遠程 3 格（1.0×攻，+12 煞氣），附 2 回合【重傷】（受治療 -50%）。' },
    skill: { name: '穿雲釘足箭', qiCost: 50, desc: '消耗 50 煞氣：遠程 1.25×攻、穿防 30%，附 2 回合【釘足】（移動 -1）與重傷。' },
    ult:   { name: '百步封鎖雨', qiCost: 100, desc: '消耗 100 煞氣：對目標及周圍 1 格十字造成 1.35×攻箭雨，附 2 回合重傷與破防。' }
  },
  strategist: {
    passive: '【軍師策應】優先治癒殘血友軍或針對我方高氣／厚盾單位施法。',
    basic: { name: '詭辯咒言', qiGain: 12, desc: '遠程 3 格（0.95×攻，+12 煞氣），50% 機率附加 1 回合破防。' },
    skill: { name: '回春／奪意', qiCost: 45, desc: '消耗 45 煞氣：有友軍 <65% 血時回 35% 血並淨化；否則鎖定高戰意/厚盾我軍挫銳 -1 階並驅散增益。' },
    ult:   { name: '禮崩樂壞咒', qiCost: 100, desc: '消耗 100 煞氣：3 格內敵軍回血 20% 並 +12 煞氣；3 格內我軍沉默 1 回合並挫銳 -1 階。' }
  },
  cavalry: {
    passive: '【破盾突襲】移動 ≥3 格攻擊時傷害 +30%，且對護盾造成 2 倍破盾傷。',
    basic: { name: '馬刀斜斬', qiGain: 12, desc: '近戰 1 格（1.0×攻，+12 煞氣），搭配高速突襲專切後排。' },
    skill: { name: '鑿穿奔襲', qiCost: 50, desc: '消耗 50 煞氣：近戰 1.30×攻並附 2 回合【內傷】，敵後為空時直接貫穿位移 1 格。' },
    ult:   { name: '鐵騎踏陣', qiCost: 100, desc: '消耗 100 煞氣：無視 ZOC 直線 4 格衝鋒貫穿路徑全體（1.45×攻），碎盾並暈眩主目標 1 回合。' }
  },
  elite: {
    passive: '【敵將特質】具備 1～2 項進階反制特質（金蟬護體／以逸待勞／同仇敵愾）。',
    basic: { name: '校尉重斬', qiGain: 12, desc: '近戰 1 格（1.05×攻，+12 煞氣）。' },
    skill: { name: '裂甲重擊／三軍號令', qiCost: 50, desc: '消耗 50 煞氣：猛將型【裂甲重擊】1.45×攻穿防35%+破防；督戰型【三軍號令】3格友軍攻防+20%、20%盾與+10煞氣。' },
    ult:   { name: '破陣無雙斬', qiCost: 100, desc: '消耗 100 煞氣：橫掃周圍 1 格全體我軍（1.6×攻＋擊退）；若僅命中 1 人傷害再 ×1.25 並暈眩 1 回合。' }
  },
  boss: {
    passive: '【半血震懾】首次跌至 50% 血鎖血震退並 +25 煞氣；天道塔 15F+ 二階段每回合雙動。',
    basic: { name: '噬魂爪擊', qiGain: 12, desc: '中程 2 格（1.10×攻，+12 煞氣），附帶 20% 傷害吸血。' },
    skill: { name: '逆天改命', qiCost: 50, desc: '消耗 50 煞氣：強行搶卦改寫天時，並對 2 格內我軍造成 1.15×攻傷害並挫銳 -1 階。' },
    ult:   { name: '赤紅死域・天崩', qiCost: 100, desc: '消耗 100 煞氣：自獲 30% 護盾並標記 3×3 死域蓄力，下回合引爆 1.85×攻＋暈眩＋摧毀建築（控場可打斷並反噬破防）。' }
  }
};

function gainEnemyShaQi(u, amt) {
  if (!u || u.team !== 'enemy' || u.hp <= 0 || amt <= 0) return 0;
  const before = u.qi || 0;
  u.qi = Math.min(100, before + amt);
  return u.qi - before;
}
function hasExclusiveActive(u, eqId) {
  if (!u || !u.equip || u.equip.weapon !== eqId) return false;
  if (isHumanControlledTeam(u.team)) return (u.qi || 0) >= 2;
  return true;
}
function gainMorale(u, amt = 1, label = '') {
  if (!u || u.hp <= 0 || u.isTower || u.isNeutral || amt <= 0) return 0;
  if (!isHumanControlledTeam(u.team)) return 0;
  const before = u.qi || 0;
  u.qi = Math.min(MAX_MORALE, before + amt);
  const real = u.qi - before;
  if (real > 0 && label) spawnFloatText(u.r, u.c, `${label}+${real}戰意`, 'taiji');
  if (before < 2 && u.qi >= 2 && u.equip && u.equip.weapon && u.equip.weapon.startsWith('ex_')) {
    spawnFloatText(u.r, u.c, '⚔ 專武開鋒！', 'taiji');
    if (u.equip.weapon === 'ex_hui' && !u.huiExShieldGranted) {
      u.huiExShieldGranted = true;
      u.fatalShield = true;
      spawnFloatText(u.r, u.c, '簞瓢抵死盾！', 'heal');
    }
  }
  if (u.qi >= MAX_MORALE && !u.natalHexShiftUsed && typeof triggerHeroNatalHexShift === 'function') {
    const shiftDef = DATA_NATAL_HEX_SHIFTS[getHeroKey(u)];
    if (shiftDef && shiftDef.trigger === 'full_qi') {
      triggerHeroNatalHexShift(u, `戰意滿階・${shiftDef.title}`);
    }
  }
  return real;
}
function loseMorale(u, amt = 1, label = '挫銳') {
  if (!u || u.hp <= 0 || u.isTower || u.isNeutral || amt <= 0) return 0;
  if (!isHumanControlledTeam(u.team)) return 0;
  if (u.tauntTurns > 0 && getHeroKey(u) === 'p_zhonggong') {
    spawnFloatText(u.r, u.c, '嘲諷免挫銳！', 'info');
    return 0;
  }
  const lw = (typeof getLoneWolfTier === 'function') ? getLoneWolfTier(u.team) : null;
  if (lw && lw.immuneMoraleDrop) {
    spawnFloatText(u.r, u.c, '孤軍免挫銳！', 'taiji');
    return 0;
  }
  const before = u.qi || 0;
  if (before <= 0) return 0;
  const real = amt >= 99 ? before : Math.min(before, amt);
  u.qi = Math.max(0, before - real);
  if (real > 0) {
    spawnFloatText(u.r, u.c, `${label}-${real}階`, 'info');
  }
  return real;
}
function drainEnemyShaQi(u, amt, label = '') {
  if (!u || u.hp <= 0 || amt <= 0) return 0;
  if (isHumanControlledTeam(u.team)) {
    const drop = amt >= 999 ? 99 : (amt >= 45 ? 2 : 1);
    return loseMorale(u, drop, label ? label.replace(/化煞|化氣/g, '挫銳') : '挫銳');
  }
  if (!isPvpBattle() && u.team !== 'enemy') return 0;
  const before = u.qi || 0;
  if (before <= 0) return 0;
  const real = amt >= 999 ? before : Math.min(before, amt);
  u.qi = Math.max(0, before - real);
  if (real > 0) {
    spawnFloatText(u.r, u.c, label ? `${label}-${real}煞` : (amt >= 999 ? '煞氣歸零！' : `煞氣-${real}`), 'info');
  }
  return real;
}
function isYanPurifyBoost(target) {
  if (!target) return false;
  if (isHumanControlledTeam(target.team)) {
    return Boolean((target.qi || 0) >= 3);
  }
  return target.enemyType === 'boss';
}
function getYanPurifyMult(target) {
  if (!isYanPurifyBoost(target)) return 1.0;
  return isPvpBattle() ? 1.35 : 2.0;
}
function openEnemyDetail(unitId) {
  const u = getUnitById(unitId);
  if (!u || u.team !== 'enemy') return;
  const s = getEffectiveStats(u);
  const spec = DATA_ENEMY_SKILLS[u.enemyType] || DATA_ENEMY_SKILLS.soldier;
  const traitsHtml = (Array.isArray(u.enemyTraits) && u.enemyTraits.length)
    ? u.enemyTraits.map(tid => {
        const t = DATA_ENEMY_TRAITS[tid];
        return t ? `<div style="background:#261412; border:1px solid #8f352e; border-radius:5px; padding:5px 8px; font-size:0.73rem; margin-bottom:4px;"><strong style="color:#f0a45d;">【${t.badge}・${t.name}】</strong>${t.desc}</div>` : '';
      }).join('')
    : '<div style="font-size:0.72rem; color:#9a9284;">無特殊敵將特質</div>';
  let skillName = spec.skill.name, skillDesc = spec.skill.desc;
  if (u.enemyType === 'elite') {
    if (u.eliteSkill === 'rally') {
      skillName = '三軍號令';
      skillDesc = '消耗 50 煞氣：周圍 3 格敵軍攻防 +20%（2回合）、獲 20% 護盾並 +10 煞氣。';
    } else {
      skillName = '裂甲重擊';
      skillDesc = '消耗 50 煞氣：近戰 1.45×攻、穿防 35% 並附加 2 回合破防。';
    }
  }
  showInkDialog({
    seal: '敵',
    sealTone: 'warn',
    title: `${u.name}（煞氣 ${u.qi}/100）`,
    bodyHtml: `
      <div class="detail-hero-row">
        ${buildAvatarHtml(u.tplKey || u.id, 'md', false)}
        <div style="flex:1; min-width:0;">
          <div style="font-weight:900; color:#ffb3c4;">HP ${u.hp}/${u.maxHp}${u.shield > 0 ? ` ＋ 盾${u.shield}` : ''}</div>
          <div style="font-size:0.73rem; color:#cfc7b8; margin-top:2px;">攻 ${s.atk}｜防 ${s.def}｜移 ${s.move}｜射程 ${s.range}</div>
          <div style="font-size:0.72rem; color:#f0a45d; margin-top:2px;">${u.qi >= 100 ? '⚠ 煞氣已滿！下回合將施放大絕（沉默/暈眩可封鎖）' : `煞氣累積中：${u.qi} / 100`}</div>
        </div>
      </div>
      <div style="font-size:0.74rem; color:#d6cebf; margin-bottom:6px;"><strong>兵種常駐：</strong>${spec.passive}</div>
      ${traitsHtml}
      <div style="display:flex; flex-direction:column; gap:5px; margin-top:6px; font-size:0.74rem;">
        <div style="background:#141517; border:1px solid #3f3a31; border-radius:5px; padding:6px 8px;">
          <strong style="color:#8ec9c2;">【普攻】${spec.basic.name}（+${spec.basic.qiGain}煞氣）</strong><br>${spec.basic.desc}
        </div>
        <div style="background:#1c1711; border:1px solid #8c6d3b; border-radius:5px; padding:6px 8px;">
          <strong style="color:#ecd29b;">【招式】${skillName}（${spec.skill.qiCost}煞氣）</strong><br>${skillDesc}
        </div>
        <div style="background:#261015; border:1px solid #c83e5b; border-radius:5px; padding:6px 8px;">
          <strong style="color:#ff9bb3;">【大絕】${spec.ult.name}（100煞氣）</strong><br>${spec.ult.desc}
        </div>
      </div>`,
    actions: [{ label: '明白了', cls: 'primary' }]
  });
}

function getJadePvpCopy(j) {
  if (!j) return { baseDesc: '', awakenDesc: '' };
  return { baseDesc: j.baseDesc, awakenDesc: j.awakenDesc };
}

function getPvpHeroStatSummary(heroId) {
  const tpl = DATA_UNITS[heroId];
  const prog = getFairPvpProgForHero(heroId);
  const inner = prog.inner;
  const lvB = prog.lv - 1;
  const eqB = getEquipStatBonus(prog.equip);
  const jb = getUnitJadeSlotBonuses(prog);
  const slotStatM = 1 + jb.statPct;
  const jades = (prog.jadeSlots || []).filter(jid => jid && jid !== 'none');
  const houdeDefM = jades.includes('jade_houde') ? 1.15 : 1.0;
  const minxingBonus = jades.includes('jade_minxing') ? 1 : 0;
  const hp = tpl.maxHp + lvB * 10 + (inner.li || 0) * 18 + jb.hpBonus;
  const atk = Math.round((tpl.baseAtk + lvB * 3 + (inner.she || 0) * 5 + eqB.atk) * slotStatM);
  const def = Math.round((tpl.baseDef + lvB * 2 + (inner.shu || 0) * 3) * slotStatM * houdeDefM);
  const move = tpl.baseMove + (inner.yu || 0) + minxingBonus;
  const baseRange = tpl.range || (tpl.basicId ? DATA_SKILLS[tpl.basicId].range : 1);
  const range = baseRange + minxingBonus;
  const critPct = Math.round(((inner.num || 0) * 0.08 + eqB.crit) * 100);
  const startQi = 0;
  return { hp, atk, def, move, range, critPct, startQi, prog, jades };
}

function openPvpHeroPreview(heroId) {
  const tpl = DATA_UNITS[heroId];
  if (!tpl) return;
  const st = getPvpHeroStatSummary(heroId);
  const wEq = DATA_EQUIPS[st.prog.equip.weapon];
  const aura = (typeof DATA_COMMANDER_AURAS !== 'undefined') ? DATA_COMMANDER_AURAS[heroId] : null;
  const passiveTxt = (typeof DATA_HERO_PASSIVES !== 'undefined') ? DATA_HERO_PASSIVES[heroId] : '';
  const jList = st.jades.map(jid => DATA_JADE_SLIPS[jid]).filter(Boolean);
  const jHtml = jList.map(j => {
    const c = getJadePvpCopy(j);
    return `<div style="background:#1c1711; border:1px solid #8c6d3b; border-radius:5px; padding:5px 8px; font-size:0.72rem; margin-bottom:4px;"><strong style="color:#ecd29b;">【${TRIGRAM_LABELS[j.trigram]}・${j.name}】</strong>${c.baseDesc} <span style="color:#79c997;">${c.awakenDesc}</span></div>`;
  }).join('');
  const isPicked = pvpState.p1Picks.includes(heroId);
  const isCmd = (typeof getSelectedP1Commander === 'function' ? getSelectedP1Commander() : pvpState.p1Picks[0]) === heroId;
  const skillsHtml = buildSkillIconGridHtml(heroId);
  const skillCnt = (skillsHtml.match(/skill-orb-node/g) || []).length;
  const actions = [{ label: '關閉', cls: '' }];
  if (!isCmd && (pvpModalContext !== 'campaign' || saveData.roster[heroId])) {
    actions.push({ label: '👑 設為主帥', cls: 'gold', onClick: () => setPvpCommanderById(heroId) });
  }
  actions.push({ label: isPicked ? '移出出戰名單' : '加入出戰名單', cls: isPicked ? 'danger' : 'primary', onClick: () => togglePvpHeroPick(heroId) });

  showInkDialog({
    seal: tpl.char,
    sealTone: 'info',
    title: `${tpl.name}（演武 Lv.15 滿配履歷）`,
    bodyHtml: `
      <div class="detail-hero-row">
        ${buildAvatarHtml(heroId, 'md', false)}
        <div style="flex:1; min-width:0;">
          <div style="font-weight:900; color:#ecd29b;">${tpl.role}｜${tpl.yinYang}・本命${TRIGRAM_LABELS[tpl.trigram]}卦</div>
          <div style="font-size:0.73rem; color:#cfc7b8; margin-top:3px;">血 <strong>${st.hp}</strong>｜攻 <strong>${st.atk}</strong>｜防 <strong>${st.def}</strong></div>
          <div style="font-size:0.72rem; color:#8ec9c2; margin-top:2px;">移 ${st.move}格｜程 ${st.range}格｜暴 +${st.critPct}%｜戰意 0/5</div>
        </div>
      </div>
      ${aura ? `<div style="background:linear-gradient(180deg,#2a2010,#17120a); border:1px solid #d4af6a; border-radius:6px; padding:6px 8px; font-size:0.74rem; color:#fff0cc; margin-bottom:5px; line-height:1.45;">👑 <strong style="color:#ffd98a;">#1 主帥光環【${aura.name}】</strong>：${aura.desc}</div>` : ''}
      ${passiveTxt ? `<div style="background:#101e1d; border:1px solid #3f756e; border-radius:6px; padding:5px 8px; font-size:0.71rem; color:#cdeae6; margin-bottom:5px; line-height:1.45;">✦ <strong style="color:#8ec9c2;">專屬特性</strong>：${passiveTxt}</div>` : ''}
      ${(() => {
        const oppId = (DATA_HEXAGRAMS.find(h => h.id === tpl.trigram) || {}).opposite;
        const pureDef = getCompoundHexDef(tpl.trigram, tpl.trigram);
        const ctrDef = oppId ? getCompoundHexDef(oppId, tpl.trigram) : null;
        if (!pureDef) return '';
        return `<div style="background:#1a1610; border:1px solid #8c6d3b; border-radius:6px; padding:5px 8px; font-size:0.70rem; color:#e5dcc8; margin-bottom:5px; line-height:1.45;">
          <div><strong style="color:#ffd98a;">${pureDef.symbol} ${pureDef.name}（天人合一・遇${TRIGRAM_LABELS[tpl.trigram]}）</strong>：${pureDef.desc}</div>
          ${ctrDef ? `<div style="margin-top:2px;"><strong style="color:#8ec9c2;">${ctrDef.symbol} ${ctrDef.name}（陰陽相濟・遇${TRIGRAM_LABELS[oppId]}）</strong>：${ctrDef.desc}</div>` : ''}
        </div>`;
      })()}
      ${wEq ? `<div style="font-size:0.72rem; color:#d6cebf; margin-bottom:6px;"><strong>專武【${wEq.name}】（戰意≥2開鋒）：</strong>${wEq.shortDesc}</div>` : ''}
      ${jHtml}
      <div class="skill-orb-bar${skillCnt >= 5 ? ' count-5' : ''}" style="margin-top:6px;">${skillsHtml}</div>`,
    actions
  });
}

function buildUnitStatusDetailsHtml(u) {
  if (!u) return '';
  const buffs = [];
  const debuffs = [];
  const hex = getHex();

  // 1. 主帥光環 & 奇兵紅利 & 天時/陣型常駐
  if (isPvpBattle() && !u.isNeutral && !u.isTower) {
    const cmdId = getTeamCommander(u.team);
    const cmdAura = cmdId ? DATA_COMMANDER_AURAS[cmdId] : null;
    if (cmdAura) {
      const isSelfCmd = (getHeroKey(u) === cmdId);
      buffs.push(`👑 <strong>${isSelfCmd ? '本隊主帥' : '主帥光環'}【${DATA_UNITS[cmdId]?.name}・${cmdAura.name}】</strong>：${cmdAura.desc}`);
    }

  }
  const pureAsp = (typeof getTeamPureAspect === 'function') ? getTeamPureAspect(u.team) : null;
  if (pureAsp === 'dual') {
    buffs.push(`☯ <strong>太極歸一</strong>：孤軍陰陽雙全；主動暴擊／重創 ≥25% 目標最大生命，或施展治療／護盾／淨化／對敵上負面時額外 +1 戰意（每大回合限 1 次），且擊殺敵方正式武將回血 20%`);
  } else if (pureAsp === 'yang') {
    buffs.push(`🔥 <strong>純陽無極</strong>：場上全陽；主動攻擊暴擊或單次造成 ≥25% 目標最大生命傷害時額外 +1 戰意（每大回合限 1 次）；擊殺敵方正式武將時，擊殺者與全隊最低血友軍各回 20% 最大生命`);
  } else if (pureAsp === 'yin') {
    buffs.push(`🌊 <strong>純陰歸元</strong>：場上全陰；主動治療／護盾／淨化或對敵附加負面時額外 +1 戰意（每大回合限 1 次）`);
  }
  const compHex = getUnitCompoundHex(u);
  if (compHex) {
    const upLbl = TRIGRAM_LABELS[compHex.upper] || '';
    const loLbl = TRIGRAM_LABELS[compHex.lower] || '';
    if (compHex.tier === 'pure') {
      buffs.push(`<span style="color:#ffd98a;"><strong>${compHex.symbol} 【${compHex.name}・天人合一】</strong></span>（上${upLbl}下${loLbl}）：${compHex.desc}`);
    } else if (compHex.tier === 'counter') {
      buffs.push(`<span style="color:#8ec9c2;"><strong>${compHex.symbol} 【${compHex.name}・陰陽相濟】</strong></span>（上${upLbl}下${loLbl}）：${compHex.desc}`);
    } else {
      buffs.push(`<span style="color:#bdb5a6;"><strong>${compHex.symbol} 【${compHex.name}】</strong></span>（上${upLbl}下${loLbl}）：依天時【${hex.name}】常規生效`);
    }
  }
  if (isPvpBattle() && getHeroKey(u) === 'p_zhonggong' && PVP_ALTAR_SET.has(keyOf(u.r, u.c))) {
    buffs.push(`⛰ <strong>杏壇坐鎮</strong>：防禦 +25%、免疫擊退`);
  }
  if (u.hasTurtleShell) {
    buffs.push(`🐢 <strong>洛水龜甲（永久）</strong>：每大回合開始自動獲得 +35 護盾`);
  }
  if (u.hasTigerPen) {
    buffs.push(`🐯 <strong>泰山虎威（永久）</strong>：所有攻擊永久無視目標 25% 防禦`);
  }
  if ((u.sealAtkPct || 0) > 0 || (u.sealCritBonus || 0) > 0 || u.sealPen30 || u.sealPostMove || (u.sealRangeBonus || 0) > 0) {
    const sp = [];
    if (u.sealAtkPct > 0) sp.push(`攻+${Math.round(u.sealAtkPct * 100)}%`);
    if (u.sealCritBonus > 0) sp.push(`暴+${Math.round(u.sealCritBonus * 100)}%`);
    if (u.sealPen30) sp.push('穿防30%+灼燒');
    if (u.sealPostMove) sp.push('出手打帶跑');
    if (u.sealRangeBonus > 0) sp.push(`射程+${u.sealRangeBonus}`);
    buffs.push(`☯ <strong>卦印加護（本回合）</strong>：${sp.join('、')}`);
  }
  if (u.sealDmgRedTurns > 0) {
    buffs.push(`⛰ <strong>艮印止嶽</strong>：承受傷害 -30%（剩 ${u.sealDmgRedTurns} 回合）`);
  }

  // 2. 動態增益 Buff
  if (u.buffTurns > 0) buffs.push(`⬆ <strong>振奮／受教</strong>：攻防 +20%、移動 +1（剩 ${u.buffTurns} 回合）`);
  if (u.hasteBuffTurns > 0) buffs.push(`🎵 <strong>武城弦歌</strong>：移動 +2、暴擊 +20%（剩 ${u.hasteBuffTurns} 回合）`);
  if (u.guardTurns > 0) buffs.push(`🛡 <strong>防禦姿態</strong>：承受傷害 -25%（剩 ${u.guardTurns} 回合）`);
  if (u.fortressTurns > 0) buffs.push(`🏯 <strong>宗廟之器</strong>：防禦 +80%、移動降為 0（剩 ${u.fortressTurns} 回合）`);
  if (u.invincibleTurns > 0) buffs.push(`✨ <strong>金身減傷</strong>：承受所有傷害 -50%（剩 ${u.invincibleTurns} 回合）`);
  if (u.lockHpTurns > 0) buffs.push(`🔥 <strong>結纓鎖血</strong>：鎖血 1 點、攻擊 ×2、受擊必 150% 反擊（剩 ${u.lockHpTurns} 回合）`);
  if (u.reviveGuardTurns > 0) buffs.push(`🌟 <strong>英靈庇佑</strong>：復活後承受傷害 -50%（剩 ${u.reviveGuardTurns} 回合）`);
  if (u.stealthTurns > 0) buffs.push(`🌫 <strong>帷幕隱身</strong>：無法被單體鎖定，出手傷 +40%（剩 ${u.stealthTurns} 回合）`);
  if (u.dodgeCounterTurns > 0) buffs.push(`💫 <strong>機鋒反擊</strong>：80% 閃避並反擊挫銳 -1 階（剩 ${u.dodgeCounterTurns} 回合）`);
  if (u.dodgeBonusTurns > 0) buffs.push(`🌊 <strong>浣紗身法</strong>：閃避率 +30%（剩 ${u.dodgeBonusTurns} 回合）`);
  if (u.motherShieldActive && u.shield > 0) buffs.push(`🏮 <strong>禮容護盾</strong>：當前護盾 ${u.shield} 點，護盾期間減傷 20% 且免疫控場與暴擊`);
  if (u.thornsShield > 0) buffs.push(`🦔 <strong>角力反傷</strong>：受近戰攻擊時反彈傷害（餘量 ${u.thornsShield}）`);
  if (u.fatalShield) buffs.push(`🪷 <strong>心齋抵死</strong>：可抵擋 1 次致命傷並轉為回血`);
  if (u.linkGuardianId && u.linkTurns > 0) {
    const g = getUnitById(u.linkGuardianId);
    buffs.push(`🤝 <strong>共患難守護</strong>：由【${g ? g.name : '隊友'}】代承 70% 傷害（剩 ${u.linkTurns} 回合）`);
  }
  if ((u.yaAtkBonus || 0) > 0) buffs.push(`🎼 <strong>雅樂共鳴</strong>：攻擊力 +${Math.round(u.yaAtkBonus * 100)}%`);
  if (u.haoranGuard > 0 && !(isPvpBattle() && (pvpState.qibingLevel?.[u.team] || 0) === 2)) {
    buffs.push(`☯ <strong>浩然護體</strong>：免疫下次硬控並 +1 階戰意（剩 ${u.haoranGuard} 次）`);
  }

  // 3. 動態負面 Debuff
  if (u.defBreakTurns > 0) debuffs.push(`💔 <strong>破防</strong>：防禦 -30%（剩 ${u.defBreakTurns} 回合）`);
  if (u.shakenTurns > 0) debuffs.push(`🌀 <strong>心神動搖</strong>：防禦 -40%（剩 ${u.shakenTurns} 回合）`);
  if (u.armorBrokenTurns > 0) debuffs.push(`💥 <strong>護甲歸零</strong>：防禦暫時降為 0（剩 ${u.armorBrokenTurns} 回合）`);
  if (u.vulnerableTurns > 0) debuffs.push(`🎯 <strong>易傷</strong>：承受傷害 +35%、無法閃避（剩 ${u.vulnerableTurns} 回合）`);
  if (u.atkDownTurns > 0) debuffs.push(`⬇ <strong>降攻</strong>：攻擊 -20%（剩 ${u.atkDownTurns} 回合）`);
  if (u.burnTurns > 0) { const _bs = Math.max(1, u.burnStacks || 1); debuffs.push(`🔥 <strong>灼燒 ×${_bs}層</strong>：每回合結算受 ${_bs * 8}% 最大生命<strong>穿盾純真傷</strong>；滿 5 層溢出即爆 10%、強行淨化跳每層 4% 餘燼（剩 ${u.burnTurns} 回合）`); }
  if (u.internalBleedTurns > 0) { const _bls = Math.max(1, u.bleedStacks || 1); debuffs.push(`🩸 <strong>內傷 ×${_bls}層</strong>：每回合結算受 ${_bls * 5}% 最大生命<strong>穿盾純真傷</strong>；滿 5 層溢出即爆 8%、強行淨化跳每層 3% 餘痛（剩 ${u.internalBleedTurns} 回合）`); }
  if (u.harshTaxTurns > 0) debuffs.push(`🐅 <strong>苛政詛咒</strong>：結算遭猛虎撕咬真傷＋挫銳（剩 ${u.harshTaxTurns} 回合）`);
  if (u.grievousTurns > 0) debuffs.push(`☠ <strong>重傷</strong>：受治療量 -50%（剩 ${u.grievousTurns} 回合）`);
  if (u.stunned) debuffs.push(`⚡ <strong>暈眩</strong>：本回合無法行動與反擊`);
  if (u.delayedStun) debuffs.push(`⏳ <strong>延遲震暈</strong>：下回合行動前陷入暈眩`);
  if (u.sleepTurns > 0) debuffs.push(`💤 <strong>睡眠</strong>：無法行動，受擊驚醒承受 1.5× 暴擊（剩 ${u.sleepTurns} 回合）`);
  if (u.frozenTurns > 0) debuffs.push(`❄ <strong>極寒凍結</strong>：移動降為 0、攻擊 -30%（剩 ${u.frozenTurns} 回合）`);
  if (u.silenceTurns > 0) debuffs.push(`🔇 <strong>沉默</strong>：無法施放絕招／大絕／合體（剩 ${u.silenceTurns} 回合）`);
  if (u.confusedTurns > 0) debuffs.push(`😵 <strong>混亂</strong>：封鎖絕招大絕、普攻傷 -35%（剩 ${u.confusedTurns} 回合）`);
  if (u.doubtTurns > 0) debuffs.push(`❓ <strong>懷疑人生</strong>：全屬性 -50% 且禁技（剩 ${u.doubtTurns} 回合）`);
  if (u.slowMoveTurns > 0) debuffs.push(`⛓ <strong>釘足</strong>：移動力 -1（剩 ${u.slowMoveTurns} 回合）`);
  if (u.tauntTurns > 0) debuffs.push(`💢 <strong>嘲諷</strong>：攻擊強制鎖定仲弓（剩 ${u.tauntTurns} 回合）`);

  let html = '';
  if (buffs.length > 0) {
    html += `<div style="background:#10211c; border:1px solid #3f756e; border-radius:6px; padding:6px 8px; margin-bottom:5px; font-size:0.71rem; line-height:1.48; color:#cdeae6;">` +
      `<div style="font-weight:900; color:#79c997; margin-bottom:2px;">🟢 當前生效增益 / 光環 (${buffs.length})</div>` +
      buffs.map(b => `<div>• ${b}</div>`).join('') + `</div>`;
  }
  if (debuffs.length > 0) {
    html += `<div style="background:#261113; border:1px solid #a8352e; border-radius:6px; padding:6px 8px; margin-bottom:5px; font-size:0.71rem; line-height:1.48; color:#ffd6d2;">` +
      `<div style="font-weight:900; color:#ff9bb3; margin-bottom:2px;">🔴 當前負面狀態 (${debuffs.length})</div>` +
      debuffs.map(d => `<div>• ${d}</div>`).join('') + `</div>`;
  }
  if (!html) {
    html = `<div style="background:#141517; border:1px solid #36322a; border-radius:6px; padding:5px 8px; margin-bottom:5px; font-size:0.71rem; color:#9a9284;">目前無額外臨時增益或負面狀態。</div>`;
  }
  return html;
}

function openNeutralBeastDetail(unitId) {
  const u = getUnitById(unitId);
  if (!u || !u.isNeutral) return;
  const s = getEffectiveStats(u);
  const infoMap = {
    turtle: {
      seal: '龜', tag: '西翼守土靈獸・高防反傷 25%',
      teamReward: '全軍立即回復 <strong>25% 最大生命</strong> ＋ 獲得 <strong>50 點護盾</strong> ＋ <strong>+1 階浩然戰意</strong>',
      killerReward: '尾刀武將永久獲得<strong>【🐢 洛水龜甲】</strong>：每大回合開始自動獲得 <strong>+35 點護盾</strong>！',
      tip: '防禦高達 48 且受擊反傷 25%（真傷不觸發反傷），建議用真傷或高穿防收頭！'
    },
    tiger: {
      seal: '虎', tag: '東翼守土靈獸・高攻破甲',
      teamReward: '全軍獲得 <strong>2 回合【虎威振奮】</strong>（攻擊 +20%、防禦 +20%、移動 +1）',
      killerReward: '尾刀武將獲得 <strong>+1 階戰意</strong>，並永久獲得<strong>【🐯 泰山虎威】</strong>：所有攻擊無視 <strong>25% 防禦</strong>！',
      tip: '攻擊高達 74，近身硬打會吃痛反擊！善用遠程消耗穩步壓血再搶尾刀。'
    },
    qilin: {
      seal: '麟', tag: '第 4 回合兩翼清空降臨・中立聖獸',
      teamReward: '所屬陣營直接獲得 <strong>+1 杏壇積分</strong>，且全軍立即淨化並獲 <strong>1 回合金身減傷 50%</strong>！',
      killerReward: '尾刀瞬間可改寫戰局勝負（達 3 分直接獲勝）！',
      tip: '射程 2 格且雙防紮實，務必提防對手在殘血時用遠程或突進偷走尾刀！'
    }
  };
  const meta = infoMap[u.neutralKind] || infoMap.turtle;
  showInkDialog({
    seal: meta.seal,
    sealTone: 'warn',
    title: `${u.name}（中立靈獸情報）`,
    bodyHtml: `
      <div class="detail-hero-row">
        ${buildAvatarHtml(u.tplKey || u.id, 'md', false)}
        <div style="flex:1; min-width:0;">
          <div style="font-weight:900; color:#ecd29b;">HP ${u.hp}/${u.maxHp}｜${meta.tag}</div>
          <div style="font-size:0.73rem; color:#cfc7b8; margin-top:2px;">攻 ${s.atk}｜防 ${s.def}｜移 0（守土不移）｜反擊程 ${s.range}</div>
          <div style="font-size:0.71rem; color:#8ec9c2; margin-top:2px;">中立陣營：敵我皆可攻擊，僅反擊射程內主動攻擊者</div>
        </div>
      </div>
      <div style="background:#10211c; border:1px solid #3f756e; border-radius:6px; padding:7px 9px; margin-bottom:5px; font-size:0.74rem; line-height:1.5;">
        <div style="color:#79c997; font-weight:900;">🎁 擊殺全軍獎勵</div>
        <div>${meta.teamReward}</div>
      </div>
      <div style="background:#231b10; border:1px solid #d4af6a; border-radius:6px; padding:7px 9px; margin-bottom:5px; font-size:0.74rem; line-height:1.5;">
        <div style="color:#ffe7b3; font-weight:900;">👑 尾刀武將專屬加護</div>
        <div>${meta.killerReward}</div>
      </div>
      <div style="font-size:0.72rem; color:#bdb5a6;">💡 攻略提示：${meta.tip}</div>`,
    actions: [{ label: '明白了', cls: 'primary' }]
  });
}

function openPvpUnitDetail(unitId) {
  const u = getUnitById(unitId);
  if (!u) return;
  if (u.isNeutral) { openNeutralBeastDetail(unitId); return; }
  const hk = getHeroKey(u), tpl = DATA_UNITS[hk], s = getEffectiveStats(u);
  if (!tpl) return;
  const wEq = DATA_EQUIPS[u.equip?.weapon];
  const isCmd = (getTeamCommander(u.team) === hk);
  const atkDelta = s.atk - u.baseAtk;
  const defDelta = s.def - u.baseDef;
  const atkStr = atkDelta !== 0 ? `${s.atk}<span style="color:${atkDelta > 0 ? '#79c997' : '#ff9bb3'};">(${atkDelta > 0 ? '+' : ''}${atkDelta})</span>` : `${s.atk}`;
  const defStr = defDelta !== 0 ? `${s.def}<span style="color:${defDelta > 0 ? '#79c997' : '#ff9bb3'};">(${defDelta > 0 ? '+' : ''}${defDelta})</span>` : `${s.def}`;
  const jList = (u.jadeSlips || []).map(jid => DATA_JADE_SLIPS[jid]).filter(Boolean);
  const jHtml = jList.map(j => {
    const c = getJadePvpCopy(j);
    return `<div style="background:#1c1711; border:1px solid #8c6d3b; border-radius:5px; padding:5px 8px; font-size:0.72rem; margin-bottom:4px;"><strong style="color:#ecd29b;">【${TRIGRAM_LABELS[j.trigram]}・${j.name}】</strong>${c.baseDesc} <span style="color:#79c997;">${c.awakenDesc}</span></div>`;
  }).join('');
  showInkDialog({
    seal: isCmd ? '帥' : (u.team === 'player' ? '甲' : '乙'),
    sealTone: u.team === 'player' ? 'info' : 'warn',
    title: `${isCmd ? '👑 ' : ''}${u.name}（${u.team === 'player' ? '我方' : '敵方'}${isCmd ? '・主帥' : ''}）`,
    bodyHtml: `
      <div class="detail-hero-row">
        ${buildAvatarHtml(hk, 'md', false)}
        <div style="flex:1; min-width:0;">
          <div style="font-weight:900; color:#ecd29b;">HP ${u.hp}/${u.maxHp}${u.shield > 0 ? ` ＋ 盾${u.shield}` : ''}｜戰意 ${u.qi}/${MAX_MORALE}${u.qi >= 2 ? '（專武開鋒）' : '（蓄勢）'}</div>
          <div style="font-size:0.73rem; color:#cfc7b8; margin-top:2px;">攻 ${atkStr}｜防 ${defStr}｜移 ${s.move}｜射程 ${s.range}</div>
          <div style="font-size:0.71rem; color:#8ec9c2; margin-top:2px;">專武：${wEq ? `${wEq.name}${u.qi >= 2 ? '(開鋒)' : '(2階開鋒)'}` : '無'}｜CD：技${u.skillCd || 0} / 絕${u.ultCd || 0}</div>
        </div>
      </div>
      ${buildUnitStatusDetailsHtml(u)}
      ${DATA_HERO_PASSIVES[hk] ? `<div style="background:#141b1e; border:1px solid #4c827b; border-radius:5px; padding:5px 8px; font-size:0.71rem; color:#cdeae6; margin-bottom:5px;"><strong>✨ 專屬特性：</strong>${DATA_HERO_PASSIVES[hk]}</div>` : ''}
      ${wEq ? `<div style="font-size:0.72rem; color:#d6cebf; margin-bottom:6px;"><strong>專武詞條：</strong>${wEq.shortDesc}</div>` : ''}
      ${jHtml}
      <div class="ink-icon-grid cols-4" style="margin-top:6px;">${buildSkillIconGridHtml(hk)}</div>`,
    actions: [{ label: '關閉', cls: 'primary' }]
  });
}
function hasEnemyTrait(u, tid) {
  return Boolean(u && u.team === 'enemy' && Array.isArray(u.enemyTraits) && u.enemyTraits.includes(tid));
}
function applyHealAmount(u, rawAmt, caster = null) {
  if (!u || u.hp <= 0 || rawAmt <= 0) return 0;
  const yanCmdM = (isPvpBattle() && getTeamCommander(u.team) === 'p_yanzhengzai') ? 1.20 : 1.0;
  const duiM = (getUnitHexKey(caster || u) === 'dui_dui' || getUnitHexKey(u) === 'dui_dui') ? 1.25 : 1.0;
  const kanHealB = (u.trigram === 'kan') ? getFormationVal(u.team, 'kan', 0.20, 0.30) : 0;
  const eff = Math.max(1, Math.round(rawAmt * yanCmdM * duiM * (1 + kanHealB) * (u.grievousTurns > 0 ? 0.5 : 1.0)));
  const real = Math.min(u.maxHp - u.hp, eff);
  if (real > 0) {
    u.hp += real;
    if (isPvpBattle() && getTeamCommander(u.team) === 'p_hui' && !u.huiCmdCdUsed && (u.skillCd || 0) > 0) {
      u.huiCmdCdUsed = true;
      u.skillCd = Math.max(0, u.skillCd - 1);
      spawnFloatText(u.r, u.c, '簞瓢絕招CD-1', 'taiji');
    }
  }
  return real;
}

// 全部 10 組跨角色羈絆合體奧義（全 15 名將皆有專屬合體技）
const BOND_PAIRS = [
  { id: 'kong_hui',         name: '孔子 × 顏回',         comboName: '吾與點也', unlockLv: 2, desc: '相鄰戰意≥4：全軍滿血淨化、其餘友軍+2戰意＋全場聖光審判真傷' },
  { id: 'kong_lu',          name: '孔子 × 子路',         comboName: '死生有命', unlockLv: 2, desc: '相鄰戰意≥4：雙人合攻 2.2× 穿防 50% 必暴斬首＋暈眩＋孔子瞬移！' },
  { id: 'gong_wo',          name: '子貢 × 宰我',         comboName: '端木賜問', unlockLv: 2, desc: '夾擊或相鄰戰意≥4：強制扣目標50%現血、清空煞氣歸零＋懷疑人生3回合' },
  { id: 'ziyou_zixia',      name: '子游 × 子夏',         comboName: '文學雙璧', unlockLv: 2, desc: '距離≤3戰意≥4：天籟聚攏全敵＋萬箭齊發毀滅清場' },
  { id: 'trio',             name: '孔門三傑(孔/路/回)',   comboName: '君子固窮', unlockLv: 2, desc: '全軍均血<25%：全軍血量百分比反轉＋金身減傷50%(2回合)＋鎖血2回合＋攻+60%' },
  { id: 'kong_nanzi',       name: '孔子 × 南子',         comboName: '天厭之！', unlockLv: 2, desc: '相鄰戰意≥4：全場敵軍混亂自相殘殺＋九天神雷雙倍暴擊' },
  { id: 'lu_taishan',       name: '子路 × 泰山婦人',      comboName: '以直報怨', unlockLv: 2, desc: '相鄰戰意≥4：白額猛虎衝陣造成範圍真傷並附大範圍暈眩' },
  { id: 'min_boniu',        name: '閔子騫 × 冉伯牛',      comboName: '冰心同命', unlockLv: 2, desc: '相鄰戰意≥4：將全軍所有負面狀態轉嫁給3格內敵軍並附極寒緩速、破防與真傷，同時全隊獲厚護盾＋減傷' },
  { id: 'zhonggong_ranyou', name: '仲弓 × 冉有',         comboName: '南面治賦', unlockLv: 2, desc: '距離≤2戰意≥4：仲弓震地範圍嘲諷＋破防，冉有側翼瞬召2座滿血箭塔並立即齊射壓制全敵' },
  { id: 'agu_yanzhengzai',  name: '阿谷處女 × 顏徵在',    comboName: '清流聖庇', unlockLv: 2, desc: '距離≤2戰意≥4：全軍大幅回血淨化，並賦予全隊1回合80%高閃避反擊與反傷護盾' }
];

// 12 關春秋列國輿圖（7 主線 + 5 隱藏支線，完整覆蓋 12 位新武將首通收徒）
const DATA_STAGES = [
  // ---- 主線 7 站 (9×9 硬核戰棋：階級縮放 + 多樣開局卦 + 菁英將領 + 功能兵種) ----
  {
    id: 'lu_kuang', dropMaterial: 'mat_kuang', cityLabel: '魯・匡城', x: 515, y: 705, req: null,
    region: '主線第1站・魯衛之交', name: '匡地突圍',
    enemyScale: 1.0, startHex: 'qian',
    victoryType: 'annihilate',
    primaryGoal: { type: 'reach_tile', r: 0, c: 4, tileName: '北城門', title: '登堂入室', desc: '我方任一武將抵達北城門 (0,4)' }, rewardGold: 450, rewardExp: 120, firstClearEquip: null, firstClearRecruit: 'p_gong',
    obstacles: [[2,2],[2,6],[6,2],[6,6]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[4,4],[4,3],[4,5],[3,4],[5,4],[3,3]],
    enemySpawns: [
      { tpl: 'elite',   name: '匡地校尉',   r: 1, c: 4, eliteSkill: 'crush' },
      { tpl: 'soldier', name: '匡地盾兵甲', r: 1, c: 2 },
      { tpl: 'soldier', name: '匡地盾兵乙', r: 1, c: 6 },
      { tpl: 'archer',  name: '匡地弓手甲', r: 0, c: 3 },
      { tpl: 'soldier', name: '匡地盾兵丙', r: 7, c: 3 },
      { tpl: 'archer',  name: '匡地弓手乙', r: 8, c: 5 }
    ]
  },
  {
    id: 'wei_nanzi', dropMaterial: 'mat_wei', cityLabel: '衛・帝丘', x: 455, y: 600, req: 'lu_kuang',
    region: '主線第2站・衛國', name: '子見南子・宮門截擊',
    enemyScale: 1.22, startHex: 'kun',
    victoryType: 'annihilate',
    primaryGoal: { type: 'no_death', title: '全師而返', desc: '己方無人陣亡（不含召喚物）' }, rewardGold: 550, rewardExp: 140, firstClearEquip: 'qian_zaodu', firstClearRecruit: 'p_wo',
    obstacles: [[2,2],[2,6],[4,3],[4,5]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[6,4],[6,3],[6,5],[7,4],[7,3],[7,5]],
    enemySpawns: [
      { tpl: 'elite',      name: '衛宮侍衛長', r: 2, c: 4, eliteSkill: 'rally' },
      { tpl: 'soldier',    name: '衛國禁軍甲', r: 2, c: 3 },
      { tpl: 'soldier',    name: '衛國禁軍乙', r: 2, c: 5 },
      { tpl: 'strategist', name: '衛宮祝史',   r: 1, c: 4 },
      { tpl: 'archer',     name: '衛國箭手甲', r: 0, c: 2 },
      { tpl: 'archer',     name: '衛國箭手乙', r: 0, c: 6 }
    ]
  },
  {
    id: 'song_huan', dropMaterial: 'mat_song', cityLabel: '宋・商丘', x: 545, y: 800, req: 'wei_nanzi',
    region: '主線第3站・宋國', name: '桓魋伐樹・微服突襲',
    enemyScale: 1.42, startHex: 'li',
    victoryType: 'annihilate',
    primaryGoal: { type: 'turn_limit', maxTurns: 6, title: '兵貴神速', desc: '6 回合內全滅敵軍' }, rewardGold: 650, rewardExp: 160, firstClearEquip: 'lianshan', firstClearRecruit: 'p_zhonggong',
    obstacles: [[2,1],[2,7],[4,2],[4,6],[6,1],[6,7]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[4,4],[4,3],[4,5],[3,4],[5,4],[3,5]],
    enemySpawns: [
      { tpl: 'elite',      name: '宋司馬・桓魋', r: 1, c: 4, eliteSkill: 'crush' },
      { tpl: 'cavalry',    name: '桓魋輕騎甲',   r: 0, c: 1 },
      { tpl: 'cavalry',    name: '桓魋輕騎乙',   r: 0, c: 7 },
      { tpl: 'soldier',    name: '桓魋私兵甲',   r: 8, c: 2 },
      { tpl: 'soldier',    name: '桓魋私兵乙',   r: 8, c: 6 },
      { tpl: 'strategist', name: '宋軍巫祝',     r: 0, c: 4 },
      { tpl: 'archer',     name: '伏林弓手',     r: 8, c: 4 }
    ],
    reinforcements: [
      { tpl: 'cavalry',    name: '桓魋伏騎', r: 4, c: 0 },
      { tpl: 'strategist', name: '宋軍秘祝', r: 4, c: 8 }
    ]
  },
  {
    id: 'lu_wucheng', dropMaterial: 'mat_wucheng', cityLabel: '魯・武城', x: 720, y: 750, req: 'song_huan',
    region: '主線第4站・武城', name: '武城弦歌・禮樂教化',
    enemyScale: 1.60, startHex: 'xun',
    victoryType: 'annihilate',
    primaryGoal: { type: 'taiji_count', targetCount: 2, title: '陰陽相濟', desc: '單場觸發 ≥ 2 次【太極合擊】' }, rewardGold: 700, rewardExp: 175, firstClearEquip: null, firstClearRecruit: 'p_ziyou',
    obstacles: [[2,4],[3,4],[5,4],[6,4]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[4,1],[4,2],[3,1],[3,2],[5,1],[5,2]],
    enemySpawns: [
      { tpl: 'elite',      name: '齊軍都尉',   r: 4, c: 6, eliteSkill: 'rally' },
      { tpl: 'soldier',    name: '齊國重甲甲', r: 2, c: 6 },
      { tpl: 'soldier',    name: '齊國重甲乙', r: 6, c: 6 },
      { tpl: 'cavalry',    name: '齊軍游騎',   r: 1, c: 7 },
      { tpl: 'strategist', name: '齊軍隨軍策士', r: 4, c: 8 },
      { tpl: 'archer',     name: '齊國弩手甲', r: 2, c: 8 },
      { tpl: 'archer',     name: '齊國弩手乙', r: 7, c: 8 }
    ],
    reinforcements: [
      { tpl: 'cavalry',    name: '齊軍援騎', r: 0, c: 7 },
      { tpl: 'strategist', name: '齊軍秘策', r: 8, c: 7 }
    ]
  },
  {
    id: 'wei_xihe', dropMaterial: 'mat_xihe', cityLabel: '衛西・西河', x: 275, y: 620, req: 'lu_wucheng',
    region: '主線第5站・西河', name: '設教西河・考據破甲',
    enemyScale: 1.78, startHex: 'gen',
    victoryType: 'annihilate',
    primaryGoal: { type: 'first_kill', targetName: '西河統領', title: '擒賊擒王', desc: '首殺目標必須為【西河統領】' }, rewardGold: 750, rewardExp: 190, firstClearEquip: null, firstClearRecruit: 'p_zixia',
    obstacles: [[2,3],[3,5],[4,4],[5,3],[6,5]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[6,6],[6,7],[7,6],[7,7],[5,7],[7,8]],
    enemySpawns: [
      { tpl: 'elite',      name: '西河統領',   r: 2, c: 2, eliteSkill: 'crush' },
      { tpl: 'soldier',    name: '晉軍鐵衛甲', r: 3, c: 4 },
      { tpl: 'cavalry',    name: '晉軍突騎',   r: 4, c: 1 },
      { tpl: 'strategist', name: '晉軍軍師',   r: 1, c: 3 },
      { tpl: 'archer',     name: '西河神射甲', r: 0, c: 2 },
      { tpl: 'archer',     name: '西河神射乙', r: 0, c: 5 },
      { tpl: 'archer',     name: '西河神射丙', r: 1, c: 7 }
    ],
    reinforcements: [
      { tpl: 'cavalry',    name: '西河伏騎', r: 0, c: 0 },
      { tpl: 'archer',     name: '西河伏弩', r: 4, c: 0 }
    ]
  },
  {
    id: 'chencai', dropMaterial: 'mat_chencai', cityLabel: '陳蔡荒野', x: 430, y: 865, req: 'wei_xihe',
    region: '主線第6站・陳蔡之間', name: '陳蔡絕糧・破圍而出',
    enemyScale: 1.95, startHex: 'kan',
    victoryType: 'annihilate',
    primaryGoal: { type: 'kong_hp_min', minPct: 50, title: '護師周全', desc: '孔子全程血量維持 ≥ 50%' }, rewardGold: 850, rewardExp: 210, firstClearEquip: null, firstClearRecruit: 'p_yanzhengzai',
    obstacles: [[2,2],[2,6],[6,2],[6,6]],
    modifiers: { lockHexagram: 'kan', starvationPct: 0.15, banNormalHeal: true },
    playerSlots: [[4,4],[4,3],[4,5],[3,4],[5,4],[5,3]],
    enemySpawns: [
      { tpl: 'elite',      name: '陳蔡督軍',   r: 0, c: 4, eliteSkill: 'rally' },
      { tpl: 'soldier',    name: '陳蔡圍兵甲', r: 0, c: 2 },
      { tpl: 'soldier',    name: '陳蔡圍兵乙', r: 0, c: 6 },
      { tpl: 'cavalry',    name: '陳蔡游騎甲', r: 4, c: 0 },
      { tpl: 'cavalry',    name: '陳蔡游騎乙', r: 4, c: 8 },
      { tpl: 'strategist', name: '陳蔡巫祝',   r: 8, c: 3 },
      { tpl: 'archer',     name: '陳蔡弓手',   r: 8, c: 5 }
    ],
    reinforcements: [
      { tpl: 'cavalry',    name: '陳蔡斷糧騎', r: 1, c: 0 },
      { tpl: 'strategist', name: '陳蔡妖祝',   r: 1, c: 8 }
    ]
  },
  {
    id: 'chu_boss', dropMaterial: 'mat_chu', cityLabel: '楚・葉邑', x: 330, y: 965, req: 'chencai',
    region: '主線第7站・楚國', name: '問津心魔（首領戰）',
    enemyScale: 2.15, startHex: 'li',
    victoryType: 'annihilate',
    primaryGoal: { type: 'finish_hex', hexIds: ['li', 'qian'], hexNames: '離卦／乾卦', title: '順天應人', desc: '於【離卦】或【乾卦】生效時擊破最後一敵' }, rewardGold: 1200, rewardExp: 280, firstClearEquip: null, firstClearRecruit: 'p_boniu',
    obstacles: [[2,2],[2,6],[5,2],[5,6]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[6,4],[6,3],[6,5],[7,4],[7,3],[7,5]],
    enemySpawns: [
      { tpl: 'boss',       name: '首領·心魔', r: 0, c: 4 },
      { tpl: 'soldier',    name: '心魔護衛甲', r: 1, c: 3 },
      { tpl: 'soldier',    name: '心魔護衛乙', r: 1, c: 5 },
      { tpl: 'cavalry',    name: '妄念魔騎',   r: 2, c: 4 },
      { tpl: 'strategist', name: '心魔蠱師',   r: 0, c: 2 },
      { tpl: 'archer',     name: '妄念弓手甲', r: 1, c: 1 },
      { tpl: 'archer',     name: '妄念弓手乙', r: 1, c: 7 }
    ],
    reinforcements: [
      { tpl: 'cavalry',    name: '妄念伏騎甲', r: 3, c: 0 },
      { tpl: 'cavalry',    name: '妄念伏騎乙', r: 3, c: 8 },
      { tpl: 'strategist', name: '楚地心蠱師', r: 0, c: 4 }
    ]
  },
  {
    id: 'qi_jiagu', dropMaterial: 'mat_jiagu', cityLabel: '齊魯・夾谷', x: 820, y: 580, req: 'chu_boss',
    region: '主線第8站・歸魯終章', name: '夾谷會盟・萊夷伏兵',
    enemyScale: 2.35, startHex: 'zhen',
    victoryType: 'annihilate',
    primaryGoal: { type: 'turn_limit', maxTurns: 6, title: '兵貴神速', desc: '6 回合內全滅敵軍' }, rewardGold: 1300, rewardExp: 310, firstClearEquip: null, firstClearRecruit: null,
    firstClearBonusItems: { suxiu: 2 },
    obstacles: [[2,3],[2,5],[5,2],[5,6],[6,4]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[4,4],[4,3],[4,5],[3,4],[5,4],[5,3]],
    enemySpawns: [
      { tpl: 'elite',      name: '齊國司馬・犁彌', r: 0, c: 4, eliteSkill: 'rally' },
      { tpl: 'cavalry',    name: '萊夷伏騎甲',     r: 2, c: 0 },
      { tpl: 'cavalry',    name: '萊夷伏騎乙',     r: 2, c: 8 },
      { tpl: 'cavalry',    name: '萊夷伏騎丙',     r: 7, c: 1 },
      { tpl: 'soldier',    name: '齊國重甲甲',     r: 1, c: 3 },
      { tpl: 'soldier',    name: '齊國重甲乙',     r: 1, c: 5 },
      { tpl: 'strategist', name: '齊宮優施',       r: 0, c: 2 },
      { tpl: 'archer',     name: '齊國伏弩甲',     r: 8, c: 4 },
      { tpl: 'archer',     name: '齊國伏弩乙',     r: 7, c: 7 }
    ],
    reinforcements: [
      { tpl: 'cavalry',    name: '萊夷奇兵甲', r: 0, c: 0 },
      { tpl: 'cavalry',    name: '萊夷奇兵乙', r: 0, c: 8 },
      { tpl: 'strategist', name: '齊軍暗策',   r: 8, c: 8 }
    ]
  },
  {
    id: 'lu_sandu', dropMaterial: 'mat_sandu', cityLabel: '魯・墮三都', x: 600, y: 635, req: 'qi_jiagu',
    region: '主線第9站・歸魯終章', name: '墮三都・三桓圍城',
    enemyScale: 2.55, startHex: 'gen',
    victoryType: 'annihilate',
    primaryGoal: { type: 'no_death', title: '全師而返', desc: '己方無人陣亡（不含召喚物）' }, rewardGold: 1500, rewardExp: 350, firstClearEquip: null, firstClearRecruit: null,
    firstClearBonusItems: { suxiu: 2, bento: 2 },
    obstacles: [[2,2],[2,6],[4,1],[4,7],[6,2],[6,6]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemySpawns: [
      { tpl: 'elite',      name: '季孫家宰・公山', r: 1, c: 4, eliteSkill: 'rally' },
      { tpl: 'elite',      name: '孟孫家將・公斂', r: 2, c: 1, eliteSkill: 'crush' },
      { tpl: 'elite',      name: '叔孫家臣・侯犯', r: 2, c: 7, eliteSkill: 'crush' },
      { tpl: 'soldier',    name: '三桓鐵衛甲',     r: 3, c: 3 },
      { tpl: 'soldier',    name: '三桓鐵衛乙',     r: 3, c: 5 },
      { tpl: 'strategist', name: '季氏謀士甲',     r: 0, c: 3 },
      { tpl: 'strategist', name: '孟氏謀士乙',     r: 0, c: 5 },
      { tpl: 'archer',     name: '郈邑長弓甲',     r: 1, c: 0 },
      { tpl: 'archer',     name: '費邑長弓乙',     r: 1, c: 8 }
    ],
    reinforcements: [
      { tpl: 'elite',      name: '三桓援將', r: 0, c: 4, eliteSkill: 'crush' },
      { tpl: 'cavalry',    name: '三桓突騎', r: 4, c: 0 },
      { tpl: 'strategist', name: '季氏暗謀', r: 4, c: 8 }
    ]
  },
  {
    id: 'taishan_huolin', dropMaterial: 'mat_huolin', cityLabel: '泰山・獲麟', x: 695, y: 535, req: 'lu_sandu',
    region: '最終章・泰山之巔', name: '獲麟絕筆（真正最終戰）',
    enemyScale: 2.80, startHex: 'li',
    victoryType: 'annihilate',
    primaryGoal: { type: 'max_combo', maxUses: 2, title: '克己復禮', desc: '合體奧義使用次數 ≤ 2 次' }, rewardGold: 2200, rewardExp: 450, firstClearEquip: null, firstClearRecruit: null,
    firstClearBonusItems: { suxiu: 3, bento: 3 },
    obstacles: [[2,2],[2,6],[5,2],[5,6]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemySpawns: [
      { tpl: 'boss',       name: '首領·亂世心魔', r: 0, c: 3 },
      { tpl: 'boss',       name: '首領·時代巨輪', r: 0, c: 5 },
      { tpl: 'elite',      name: '禮崩樂壞之影',   r: 2, c: 4, eliteSkill: 'rally' },
      { tpl: 'cavalry',    name: '霸道玄騎甲',     r: 1, c: 1 },
      { tpl: 'cavalry',    name: '霸道玄騎乙',     r: 1, c: 7 },
      { tpl: 'strategist', name: '縱橫詭辯師',     r: 1, c: 4 },
      { tpl: 'archer',     name: '亂世流矢甲',     r: 3, c: 0 },
      { tpl: 'archer',     name: '亂世流矢乙',     r: 3, c: 8 }
    ],
    reinforcements: [
      { tpl: 'elite',      name: '亂世伏將', r: 0, c: 4, eliteSkill: 'rally' },
      { tpl: 'cavalry',    name: '霸道伏騎', r: 4, c: 0 },
      { tpl: 'strategist', name: '縱橫暗策', r: 4, c: 8 }
    ]
  },

  // ---- 隱藏外傳 / 歷史支線 5 站 (9×9 硬核特化試煉) ----
  {
    id: 'ex_xingtan', dropMaterial: 'mat_xingtan', cityLabel: '曲阜・杏壇', x: 695, y: 655, req: 'lu_kuang', isSecret: true,
    region: '隱藏外傳・杏壇', name: '杏壇論道（無雙試煉）',
    enemyScale: 1.50, startHex: 'zhen',
    victoryType: 'annihilate',
    primaryGoal: { type: 'max_combo', maxUses: 2, title: '克己復禮', desc: '合體奧義使用次數 ≤ 2 次' }, rewardGold: 900, rewardExp: 220, firstClearEquip: null, firstClearRecruit: 'p_min',
    obstacles: [[3,2],[3,6],[5,2],[5,6]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemySpawns: [
      { tpl: 'boss',       name: '幻影·心魔', r: 1, c: 4 },
      { tpl: 'soldier',    name: '幻影盾衛甲', r: 2, c: 3 },
      { tpl: 'soldier',    name: '幻影盾衛乙', r: 2, c: 5 },
      { tpl: 'strategist', name: '幻影儒師',   r: 0, c: 4 },
      { tpl: 'archer',     name: '幻影弓手甲', r: 0, c: 1 },
      { tpl: 'archer',     name: '幻影弓手乙', r: 0, c: 7 }
    ],
    reinforcements: [
      { tpl: 'cavalry',    name: '幻影伏騎', r: 4, c: 0 },
      { tpl: 'strategist', name: '幻影秘師', r: 4, c: 8 }
    ]
  },
  {
    id: 'ex_weimu', dropMaterial: 'mat_weimu', cityLabel: '衛宮・帷幕', x: 370, y: 515, req: 'wei_nanzi', isSecret: true,
    region: '隱藏支線・衛宮', name: '垂簾試探・環佩迷局',
    enemyScale: 1.48, startHex: 'dui',
    victoryType: 'annihilate',
    primaryGoal: { type: 'first_kill', targetName: '帷幕統領', title: '擒賊擒王', desc: '首殺目標必須為【帷幕統領】' }, rewardGold: 750, rewardExp: 180, firstClearEquip: null, firstClearRecruit: 'p_nanzi',
    obstacles: [[2,2],[2,6],[4,3],[4,5],[6,4]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[7,3],[7,4],[7,5],[8,2],[8,4],[8,6]],
    enemySpawns: [
      { tpl: 'elite',      name: '帷幕統領',   r: 2, c: 4, eliteSkill: 'crush' },
      { tpl: 'cavalry',    name: '衛宮影衛甲', r: 1, c: 2 },
      { tpl: 'cavalry',    name: '衛宮影衛乙', r: 1, c: 6 },
      { tpl: 'strategist', name: '宮廷樂師甲', r: 0, c: 3 },
      { tpl: 'archer',     name: '宮廷弩手乙', r: 0, c: 5 }
    ],
    reinforcements: [
      { tpl: 'cavalry',    name: '帷幕暗衛', r: 3, c: 0 },
      { tpl: 'strategist', name: '衛宮密祝', r: 3, c: 8 }
    ]
  },
  {
    id: 'ex_taishan', dropMaterial: 'mat_taishan', cityLabel: '泰山之側', x: 805, y: 675, req: 'song_huan', isSecret: true,
    region: '隱藏支線・泰山', name: '苛政猛於虎',
    enemyScale: 1.65, startHex: 'zhen',
    victoryType: 'annihilate',
    primaryGoal: { type: 'finish_hex', hexIds: ['zhen'], hexNames: '震卦', title: '順天應人', desc: '於【震卦】生效時擊破最後一敵' }, rewardGold: 800, rewardExp: 195, firstClearEquip: null, firstClearRecruit: 'p_taishan',
    obstacles: [[1,3],[3,2],[4,4],[5,6],[7,5]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[6,1],[6,2],[7,1],[7,2],[6,3],[7,3]],
    enemySpawns: [
      { tpl: 'elite',      name: '苛政稅官長', r: 1, c: 6, eliteSkill: 'rally' },
      { tpl: 'soldier',    name: '苛稅官兵甲', r: 1, c: 5 },
      { tpl: 'cavalry',    name: '猛虎精銳甲', r: 2, c: 6 },
      { tpl: 'cavalry',    name: '猛虎精銳乙', r: 3, c: 7 },
      { tpl: 'strategist', name: '山林巫醫',   r: 0, c: 7 },
      { tpl: 'archer',     name: '山林獵手',   r: 4, c: 8 }
    ],
    reinforcements: [
      { tpl: 'cavalry',    name: '猛虎伏騎', r: 0, c: 4 },
      { tpl: 'strategist', name: '苛政術官', r: 6, c: 8 }
    ]
  },
  {
    id: 'ex_feiyi', dropMaterial: 'mat_feiyi', cityLabel: '魯・費邑', x: 785, y: 835, req: 'lu_wucheng', isSecret: true,
    region: '隱藏支線・費邑', name: '季氏伐顓臾',
    enemyScale: 1.85, startHex: 'gen',
    victoryType: 'annihilate',
    primaryGoal: { type: 'reach_tile', r: 2, c: 4, tileName: '費邑城心', title: '登堂入室', desc: '我方任一武將抵達費邑城心 (2,4)' }, rewardGold: 850, rewardExp: 205, firstClearEquip: null, firstClearRecruit: 'p_ranyou',
    obstacles: [[3,1],[3,2],[3,4],[3,6],[3,7],[6,3],[6,5]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[7,3],[7,4],[7,5],[8,2],[8,4],[8,6]],
    enemySpawns: [
      { tpl: 'elite',      name: '季氏大總管', r: 2, c: 4, eliteSkill: 'rally' },
      { tpl: 'soldier',    name: '攻城重盾甲', r: 4, c: 3 },
      { tpl: 'soldier',    name: '攻城重盾乙', r: 4, c: 5 },
      { tpl: 'strategist', name: '季氏謀士',   r: 1, c: 4 },
      { tpl: 'archer',     name: '費邑弩兵甲', r: 0, c: 2 },
      { tpl: 'archer',     name: '費邑弩兵乙', r: 0, c: 6 }
    ],
    reinforcements: [
      { tpl: 'cavalry',    name: '費邑援騎', r: 4, c: 0 },
      { tpl: 'strategist', name: '季氏暗策', r: 4, c: 8 }
    ]
  },
  {
    id: 'ex_agu', dropMaterial: 'mat_agu', cityLabel: '魯南・阿谷', x: 605, y: 900, req: 'lu_wucheng', isSecret: true,
    region: '隱藏支線・阿谷', name: '贈佩試心・清流問道',
    enemyScale: 1.90, startHex: 'kan',
    victoryType: 'annihilate',
    primaryGoal: { type: 'taiji_count', targetCount: 3, title: '陰陽相濟', desc: '單場觸發 ≥ 3 次【太極合擊】' }, rewardGold: 850, rewardExp: 210, firstClearEquip: null, firstClearRecruit: 'p_agu',
    obstacles: [[1,4],[4,1],[4,7],[7,4]],
    modifiers: { lockHexagram: 'kan', starvationPct: 0, banNormalHeal: false },
    playerSlots: [[7,2],[7,3],[7,5],[7,6],[8,3],[8,5]],
    enemySpawns: [
      { tpl: 'elite',      name: '阿谷水師將', r: 2, c: 4, eliteSkill: 'crush' },
      { tpl: 'cavalry',    name: '水澤武者甲', r: 1, c: 2 },
      { tpl: 'cavalry',    name: '水澤武者乙', r: 1, c: 6 },
      { tpl: 'strategist', name: '清流術士',   r: 0, c: 4 },
      { tpl: 'archer',     name: '清流弓手甲', r: 0, c: 2 },
      { tpl: 'archer',     name: '清流弓手乙', r: 0, c: 6 }
    ],
    reinforcements: [
      { tpl: 'cavalry',    name: '阿谷伏騎', r: 3, c: 0 },
      { tpl: 'strategist', name: '清流秘巫', r: 3, c: 8 }
    ]
  }
];

