// 《論語戰棋・墨韻》v2.5 — 暗黑水墨劇情腳本與演出引擎
// ============================================================================
// 六、 v1.5 暗黑水墨劇情引擎（《論語》黑色幽默腳本）
// ============================================================================
const DATA_STORIES = {
  lu_kuang: {
    preBattle: [
      { side: 'right', tpl: 'elite', name: '匡地校尉', seal: '兵', fx: 'lunge', text: '站住！那個高個子就是之前來匡城收保護費的陽虎！兄弟們抄傢伙，今天別讓他跑了！' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '……壯士冷靜。吾乃魯國孔丘，不是陽虎。雖然我倆長得確實有點像，但臉盲不該成為行兇的理由。' },
      { side: 'left', tpl: 'p_lu', name: '子路', seal: '路', fx: 'shake', text: '老師別跟文盲講道理了！他們連長相都分不清，肯定也聽不懂《詩經》，我直接拿長戟幫他們物理矯正！' },
      { side: 'left', tpl: 'p_hui', name: '顏回', seal: '回', text: '師兄冷靜，記得別把人打死，回頭又要寫檢討……總之先突圍再說！' }
    ],
    postBattle: [
      { side: 'right', tpl: 'p_gong', name: '子貢', seal: '貢', fx: 'fadeIn', text: '老師！聽說您在匡城被人當成黑道大哥圍毆，我立刻帶著三百兩銀子來撈人了。' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '賜啊，這趟周遊列國看來路費很燒，以後隊伍的財務與「物理公關」就交給你了。' },
      { side: 'right', tpl: 'p_gong', name: '子貢', seal: '貢', text: '放心，能用錢解決的敵人，我絕對不讓老師動手；解決不了的，就加錢買他倒戈！' }
    ]
  },
  wei_nanzi: {
    preBattle: [
      { side: 'left', tpl: 'p_lu', name: '子路', seal: '路', fx: 'shake', text: '老師，您真的要去見衛靈公那個名聲很野的夫人南子？傳出去我們孔門的清譽怎麼辦！' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '予所否者，天厭之！……話說回來，衛國宮門這群禁軍拔刀幹嘛？只是來喝杯茶而已啊。' },
      { side: 'right', tpl: 'elite', name: '衛宮侍衛長', seal: '衛', fx: 'lunge', text: '夫人有令：想進宮談政事，先證明你們這群讀書人不是只會嘴砲！' }
    ],
    postBattle: [
      { side: 'right', tpl: 'p_wo', name: '宰我', seal: '我', fx: 'fadeIn', text: '哈欠……外面吵得要命，害我午覺都睡不好。老師，你們打完了嗎？' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', fx: 'shake', text: '朽木不可雕也！大白天的還在睡！給我起來入隊，以後敵人太吵就交給你用嘴砲催眠他們！' },
      { side: 'right', tpl: 'p_wo', name: '宰我', seal: '我', text: '遵命遵命，只要能讓我用說的不用跑太遠，我保證把對面講到懷疑人生。' }
    ]
  },
  song_huan: {
    preBattle: [
      { side: 'right', tpl: 'elite', name: '宋司馬・桓魋', seal: '宋', fx: 'lunge', text: '孔丘！你在我宋國的大樹下講什麼禮樂？來人，把樹給我砍了，順便連這個老夫子一起打包帶走！' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '天生德於予，桓魋其如予何……好吧，嘴上這麼說，大家還是先換便服，準備迎戰騎兵！' },
      { side: 'left', tpl: 'p_lu', name: '子路', seal: '路', text: '老師你剛才那句明明超帥，怎麼下一秒就開始找逃生路線了？' }
    ],
    postBattle: [
      { side: 'right', tpl: 'p_zhonggong', name: '仲弓', seal: '弓', fx: 'fadeIn', text: '老師受驚了。桓魋的輕騎雖然快，但在絕對的防禦面前只是撞牆。' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '雍也可使南面！仲弓你來得正好，前排老是靠子路衝太快容易暴斃，需要你這座重裝移動長城坐鎮。' }
    ]
  },
  lu_wucheng: {
    preBattle: [
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '奇怪，武城明明快被齊國重甲兵包圍了，城裡怎麼還傳來叮叮咚咚的彈琴聲？' },
      { side: 'right', tpl: 'p_ziyou', name: '子游', seal: '游', text: '老師別誤會！這不是擺爛，這是用禮樂給隊友上加速與暴擊 Buff！' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '割雞焉用牛刀……不過看對面這個陣仗，今天確實得用牛刀了。各位，配合琴聲破陣！' }
    ],
    postBattle: [
      { side: 'right', tpl: 'p_ziyou', name: '子游', seal: '游', fx: 'fadeIn', text: '老師您看，君子學道則愛人，小人學道則易使——敵軍聽完我的琴聲都直接躺平了！' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '前言戲之耳。你這招全場音波共鳴確實管用，帶上琴跟我們一起走吧！' }
    ]
  },
  wei_xihe: {
    preBattle: [
      { side: 'right', tpl: 'elite', name: '西河統領', seal: '晉', fx: 'lunge', text: '前面就是西河防線，滿山遍野都是神射手。孔門那群短手近戰，敢踏進一步就變刺蝟！' },
      { side: 'left', tpl: 'p_lu', name: '子路', seal: '路', fx: 'shake', text: '可惡，對面全部窩在遠處放冷箭，有種下來單挑啊！' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '慌什麼？石碑就是最好的掩體。借天時與走位推進，打斷他們的節奏！' }
    ],
    postBattle: [
      { side: 'right', tpl: 'p_zixia', name: '子夏', seal: '夏', fx: 'fadeIn', text: '敵方弓陣的射程計算破綻百出，連《詩經》的韻腳都比他們整齊。' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '商啊，你這四格超遠狙擊加上破甲考據，正是我們最缺的遠程火力。入隊吧！' }
    ]
  },
  chencai: {
    preBattle: [
      { side: 'left', tpl: 'p_lu', name: '子路', seal: '路', fx: 'shake', text: '老師！已經斷糧七天了，全隊每回合都在掉血，連傷藥都不讓吃！君子也會窮成這樣嗎？！' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '君子固窮，小人窮斯濫矣。……撐住，只要死守六回合，別讓陳蔡大軍把我們包餃子！' },
      { side: 'left', tpl: 'p_hui', name: '顏回', seal: '回', text: '大家靠過來！我的【一簞食，一瓢飲】不受禁補限制，在這關還效果翻倍，我來奶住全場！' }
    ],
    midBattle: {
      turn3: [
        { side: 'left', tpl: 'p_lu', name: '子路', seal: '路', fx: 'shake', text: '撐過一半了！肚子餓到我都出現幻覺，好像看到烤雞腿在棋盤上跑……' },
        { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '那是陳蔡游騎，不是雞腿！再忍三回合，天無絕人之路！' }
      ]
    },
    postBattle: [
      { side: 'right', tpl: 'p_yanzhengzai', name: '顏徵在', seal: '徵', fx: 'fadeIn', text: '丘兒，苦了你與這群孩子了。母親雖已不在人世，但俎豆禮容之正氣，仍能化作護盾為你們擋災。' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', fx: 'shake', text: '母親……！孩兒在絕糧之境，竟能得見母親英靈護持！' },
      { side: 'right', tpl: 'p_yanzhengzai', name: '顏徵在', seal: '徵', text: '前方的路還有心魔與列國權臣。從今日起，誰若倒下，母親便將他從鬼門關拉回來。繼續前行吧。' }
    ]
  },
  chu_boss: {
    preBattle: [
      { side: 'right', tpl: 'boss', name: '首領·心魔', seal: '魔', fx: 'lunge', text: '孔丘，你奔波十四年，列國諸侯哪一個真聽你的仁政？承認吧，你的理想不過是一場笑話！' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '知其不可而為之——這句話可不是說著好玩的。有母親與諸位弟子在側，區區心魔，今日便一劍斬破！' },
      { side: 'left', tpl: 'p_yanzhengzai', name: '顏徵在', seal: '徵', text: '丘兒放心，我的【俎豆禮容】對心魔系敵人有雙倍淨化傷害，讓母親替你開路。' }
    ],
    midBattle: {
      bossPhase2: [
        { side: 'right', tpl: 'boss', name: '首領·心魔', seal: '魔', fx: 'shake', text: '可惡的迂腐老頭！既然說服不了你，就把你們全拖進無盡的妄念裡！' },
        { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '心魔進入二階段了！注意牠的 2 格範圍噬魂與易傷，善用護盾與控場穩住陣腳！' }
      ]
    },
    postBattle: [
      { side: 'right', tpl: 'p_boniu', name: '冉伯牛', seal: '牛', fx: 'fadeIn', text: '咳咳……聽說老師斬破心魔，準備啟程歸魯了。弟子雖身染惡疾，卻不願只躺在窗邊看戲。' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '亡之，命矣夫！斯人也而有斯疾也……伯牛，你的身子扛得住嗎？' },
      { side: 'right', tpl: 'p_boniu', name: '冉伯牛', seal: '牛', text: '老師別小看病人——歸魯路上滿是毒計與減益，我可以把隊友的負面狀態全吸過來，再雙倍反彈給權臣！' }
    ]
  },
  qi_jiagu: {
    preBattle: [
      { side: 'right', tpl: 'elite', name: '齊國司馬・犁彌', seal: '齊', fx: 'lunge', text: '哈哈哈！孔丘說什麼「有文事者必有武備」？夾谷會盟上，我早已埋伏了滿山萊夷輕騎，看你怎麼收場！' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '士兵之爭，非君子之盟……好吧，既然齊國先掀桌子，那我孔門也不必客氣了。' },
      { side: 'left', tpl: 'p_lu', name: '子路', seal: '路', fx: 'shake', text: '等這句很久了！兩側有高速輕騎包抄，後排快靠攏，別被他們切了菜！' }
    ],
    postBattle: [
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '齊景公既已退兵歸還汶陽之田，我們在魯國的聲望也到了頂點。' },
      { side: 'left', tpl: 'p_gong', name: '子貢', seal: '貢', text: '老師，外患剛平，國內那三家把持朝政的權臣「三桓」已經坐不住了，下一仗才是真正的硬骨頭！' }
    ]
  },
  lu_sandu: {
    preBattle: [
      { side: 'right', tpl: 'elite', name: '季孫家宰・公山', seal: '桓', fx: 'lunge', text: '孔丘，你當個大司寇還真想拆了我們季、孟、叔三家的城牆？「墮三都」？先問過我們三位家將的刀！' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '家不藏甲，邑無百雉之城。違法違建本來就該拆，你們三個一起上吧。' },
      { side: 'left', tpl: 'p_boniu', name: '冉伯牛', seal: '牛', text: '敵陣有三名菁英將領加兩名策士群補，拖久了對我們不利，建議先點殺策士或直接開合體奧義清場！' }
    ],
    postBattle: [
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '郈邑與費邑雖破，但成邑終究難下，禮崩樂壞的時代洪流，非一人一朝所能逆轉。' },
      { side: 'left', tpl: 'p_yanzhengzai', name: '顏徵在', seal: '徵', text: '丘兒，泰山之巔傳來異象——那是時代給你的最後考題。集結你所有門生，去寫下最後的絕筆吧。' }
    ]
  },
  taishan_huolin: {
    preBattle: [
      { side: 'right', tpl: 'boss', name: '首領·時代巨輪', seal: '天', fx: 'lunge', text: '西狩獲麟，吾道窮矣！孔丘，春秋已盡、戰國將起，這是兵荒馬亂的弱肉強食時代，你的仁義早該進博物館了！' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '……吾道窮矣？不，只要還有人願意讀這部《春秋》、願意在絕境裡講道理，道就沒有窮盡的一天。' },
      { side: 'left', tpl: 'p_lu', name: '子路', seal: '路', fx: 'shake', text: '對面居然有兩個 Boss 同時上場！不過我們十五位孔門弟子全員就位，今天就把這「時代巨輪」拆成柴火！' },
      { side: 'left', tpl: 'p_hui', name: '顏回', seal: '回', text: '老師，各位師兄弟，傾盡六藝與八卦天時，迎戰最後一役吧！' }
    ],
    midBattle: {
      turn2: [
        { side: 'right', tpl: 'boss', name: '首領·亂世心魔', seal: '魔', fx: 'shake', text: '撐過第一波了嗎？那就嚐嚐雙首領與全軍合圍的絕望吧！' },
        { side: 'left', tpl: 'p_yanzhengzai', name: '顏徵在', seal: '徵', text: '別怕陣亡，留好浩然氣，母親隨時準備發動【聖母庇佑】逆轉戰局！' }
      ],
      bossPhase2: [
        { side: 'right', tpl: 'boss', name: '首領·時代巨輪', seal: '天', fx: 'shake', text: '不可能！一群手無寸鐵的讀書人，怎麼可能撼動歷史的洪流？！' },
        { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '誰跟你說我們手無寸鐵？六藝裡可是包含「射」與「御」的！收網！' }
      ]
    },
    postBattle: [
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '獲麟絕筆，春秋終成。雖然這世道依然喧囂，但我們走過的每一步，都已經刻進青史裡了。' },
      { side: 'left', tpl: 'p_lu', name: '子路', seal: '路', text: '老師，打完這仗終於可以回曲阜吃頓好的了吧？我肚子快餓扁了！' },
      { side: 'left', tpl: 'p_hui', name: '顏回', seal: '回', text: '師兄，其實一簞食一瓢飲也挺香的……恭喜老師，列國征程圓滿通關！' }
    ]
  },
  // ---- 5 隱藏支線 ----
  ex_xingtan: {
    preBattle: [
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '杏壇銀杏樹下怎麼冒出一群心魔幻影？看來連休假講學都不得安寧。' },
      { side: 'right', tpl: 'boss', name: '幻影·心魔', seal: '幻', fx: 'lunge', text: '想在杏壇開班授課？先問過我們這群不及格的怨念！' }
    ],
    postBattle: [
      { side: 'right', tpl: 'p_min', name: '閔子騫', seal: '騫', fx: 'fadeIn', text: '老師，弟子閔損前來報到。剛才看各位前排吃傷太痛了，以後分傷與凍結敵軍的事就交給我扛吧。' }
    ]
  },
  ex_weimu: {
    preBattle: [
      { side: 'right', tpl: 'p_nanzi', name: '南子', seal: '南', fx: 'lunge', text: '孔夫子，衛宮帷幕之後步步殺機。想拉本宮入夥，先破了這局環佩迷陣再說～' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '……子路你先別激動，這場是正規外交切磋，我們打完就走。' }
    ],
    postBattle: [
      { side: 'right', tpl: 'p_nanzi', name: '南子', seal: '南', fx: 'fadeIn', text: '咯咯，孔門弟子果然身手不凡。這深宮待膩了，本宮就隨你們出去見識見識天下吧。' }
    ]
  },
  ex_taishan: {
    preBattle: [
      { side: 'right', tpl: 'p_taishan', name: '泰山婦人', seal: '婦', text: '公公、丈夫、兒子都死在猛虎口下，我卻寧願留在泰山，也不願回山下繳那該死的苛稅……' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', fx: 'shake', text: '小子識之，苛政猛於虎也！那邊那群收稅官兵還敢追上山，給他們一點教訓！' }
    ],
    postBattle: [
      { side: 'right', tpl: 'p_taishan', name: '泰山婦人', seal: '婦', fx: 'fadeIn', text: '多謝夫子替山民出氣。這股怨念與幽冥猛虎之力，就借給夫子去懲戒天下的貪官酷吏吧。' }
    ]
  },
  ex_feiyi: {
    preBattle: [
      { side: 'right', tpl: 'elite', name: '季氏大總管', seal: '季', fx: 'lunge', text: '季氏要出兵伐顓臾，孔老頭你少管閒事！費邑城牆石碑林立，你們攻不進來的！' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '既來之，則安之——既然你們把牆築這麼厚，待會就連牆一起拆了。' }
    ],
    postBattle: [
      { side: 'right', tpl: 'p_ranyou', name: '冉有', seal: '有', fx: 'fadeIn', text: '老師我錯了，以後不再替季氏瞎忙活了！我會蓋箭塔、會騎馬打帶跑，連 3×3 障礙都能一砲轟平，收下我吧！' }
    ]
  },
  ex_agu: {
    preBattle: [
      { side: 'right', tpl: 'p_agu', name: '阿谷處女', seal: '谷', fx: 'lunge', text: '河畔問道可沒那麼簡單。在積水的坎卦地形裡，看你們這群大男人抓不抓得到我的身影！' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '這姑娘身法極快、閃避又高，大家穩紮穩打，別被她的機鋒反擊打亂陣腳。' }
    ],
    postBattle: [
      { side: 'right', tpl: 'p_agu', name: '阿谷處女', seal: '谷', fx: 'fadeIn', text: '果然名不虛傳！這枚玉佩我收回了，從今天起就跟在夫子身邊，替各位試探天下敵人的深淺！' }
    ]  },
  tower_15: {
    preBattle: [
      { side: 'right', tpl: 'p_lu', name: '幻影·子路', seal: '幻', fx: 'lunge', text: '哼！平常打仗都叫我衝最前面吃招當砲灰，今天換你們嚐嚐被「暴虎馮河」撞飛的滋味！' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '……連心魔都會抱怨工時與職災了嗎？諸位小心，這層是我們孔門自己的鏡像！' },
      { side: 'right', tpl: 'p_hui', name: '幻影·顏回', seal: '幻', text: '老師對不起，這層我負責幫對面奶血加攻，請溫柔一點點殺我……' }
    ],
    postBattle: [
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '知命境已破！這把【杏壇古琴】便留給各位，每回合奏響正氣、源源不絕回氣！' }
    ]
  },
  tower_20: {
    preBattle: [
      { side: 'right', tpl: 'boss', name: '天道化身', seal: '天', fx: 'lunge', text: '居然真能一路殺到第二十層！在此【從心境】之巔，每回合天象劇變、萬盾齊開，爾等凡軀如何抗衡？' },
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '七十而從心所欲，不逾矩。既然來到天道之巔，今日便以我孔門十五賢才，向這天道遞交最終答卷！' },
      { side: 'left', tpl: 'p_yanzhengzai', name: '顏徵在', seal: '徵', text: '丘兒與諸位弟子放手一戰吧，最後一戰，母親會守住你們的背影！' }
    ],
    postBattle: [
      { side: 'left', tpl: 'p_kong', name: '孔子', seal: '孔', text: '二十重天道試煉，終至從心所欲之境！感謝諸位一路相伴，此番【萬世師表】金印，與全門共享！' },
      { side: 'left', tpl: 'p_lu', name: '子路', seal: '路', fx: 'shake', text: '太爽啦！連天道都被我們打服了，以後誰還敢說讀書人手無縛雞之力！' }
    ]
  }
};

const StoryEngine = {
  active: false,
  lines: [],
  idx: 0,
  charIdx: 0,
  typingTimer: null,
  resolveFn: null,
  leftTpl: null,
  rightTpl: null,
  lastTapTs: 0,

  hasStory(stageId, phase = 'preBattle') {
    const st = DATA_STORIES[stageId];
    return Boolean(st && st[phase] && st[phase].length);
  },

  play(lines, storyKey = null, force = false) {
    if (!lines || !lines.length) return Promise.resolve();
    if (storyKey && !force && saveData.seenStories && saveData.seenStories.includes(storyKey)) {
      return Promise.resolve();
    }
    if (storyKey) {
      if (!saveData.seenStories) saveData.seenStories = [];
      if (!saveData.seenStories.includes(storyKey)) {
        saveData.seenStories.push(storyKey);
        persistSave();
      }
    }
    return new Promise(resolve => {
      this.active = true;
      this.lines = lines;
      this.idx = 0;
      this.leftTpl = null;
      this.rightTpl = null;
      this.resolveFn = resolve;
      document.getElementById('storyOverlay').classList.add('show');
      this.renderLine();
    });
  },

  setPortrait(side, tplKey) {
    const frame = document.getElementById(side === 'left' ? 'storyFrameLeft' : 'storyFrameRight');
    const tpl = DATA_UNITS[tplKey];
    if (!frame || !tpl) return;
    const sheet = getSpriteSheetFor(tplKey);
    if (sheet) {
      frame.innerHTML = `<canvas class="ui-sprite-cvs" data-tpl="${tplKey}" data-anim="1" width="84" height="84"></canvas>`;
      const cvs = frame.querySelector('canvas');
      drawSpriteFrameToCanvas(cvs, tplKey, uiIdleFrame % 4);
    } else {
      frame.innerHTML = `<span class="story-portrait-fallback" style="color:${tpl.color};">${tpl.char}</span>`;
    }
  },

  renderLine() {
    clearInterval(this.typingTimer);
    const line = this.lines[this.idx];
    if (!line) { this.finish(); return; }

    const leftEl = document.getElementById('storyActorLeft');
    const rightEl = document.getElementById('storyActorRight');

    if (line.side === 'left') {
      if (this.leftTpl !== line.tpl) { this.leftTpl = line.tpl; this.setPortrait('left', line.tpl); }
    } else {
      if (this.rightTpl !== line.tpl) { this.rightTpl = line.tpl; this.setPortrait('right', line.tpl); }
    }

    leftEl.className = 'story-actor left' + (this.leftTpl ? ' visible' : '') + (line.side === 'left' ? ' speaking' : '');
    rightEl.className = 'story-actor right' + (this.rightTpl ? ' visible' : '') + (line.side === 'right' ? ' speaking' : '');

    const activeActor = line.side === 'left' ? leftEl : rightEl;
    if (line.fx === 'shake') activeActor.classList.add('fx-shake');
    else if (line.fx === 'lunge') activeActor.classList.add(line.side === 'left' ? 'fx-lunge-left' : 'fx-lunge-right');
    else if (line.fx === 'fadeIn') activeActor.classList.add('fx-fadein');

    const sealEl = document.getElementById('storySeal');
    const tpl = DATA_UNITS[line.tpl];
    sealEl.textContent = line.seal || (tpl ? tpl.char : '語');
    sealEl.className = 'story-seal' + (tpl && tpl.team === 'enemy' ? ' enemy' : '');
    document.getElementById('storyName').textContent = line.name || (tpl ? tpl.name : '');
    document.getElementById('storyProgress').textContent = `${this.idx + 1} / ${this.lines.length}`;

    const textEl = document.getElementById('storyText');
    const hintEl = document.getElementById('storyNextHint');
    textEl.textContent = '';
    hintEl.textContent = '點擊加速 ▸';
    this.charIdx = 0;

    AudioManager.play('move');
    this.typingTimer = setInterval(() => {
      this.charIdx++;
      textEl.textContent = line.text.slice(0, this.charIdx);
      if (this.charIdx >= line.text.length) {
        clearInterval(this.typingTimer);
        this.typingTimer = null;
        hintEl.textContent = this.idx === this.lines.length - 1 ? '點擊進入戰場 ▾' : '點擊繼續 ▾';
      }
    }, 26);
  },

  onTap() {
    if (!this.active) return;
    const now = performance.now();
    if (now - this.lastTapTs < 90) return;
    this.lastTapTs = now;
    const line = this.lines[this.idx];
    if (!line) { this.finish(); return; }
    const fullText = line.text || '';
    if (this.typingTimer) {
      clearInterval(this.typingTimer);
      this.typingTimer = null;
      document.getElementById('storyText').textContent = fullText;
      document.getElementById('storyNextHint').textContent = this.idx === this.lines.length - 1 ? '點擊進入戰場 ▾' : '點擊繼續 ▾';
      return;
    }
    this.idx++;
    if (this.idx >= this.lines.length) this.finish();
    else this.renderLine();
  },

  skip() {
    clearInterval(this.typingTimer);
    this.typingTimer = null;
    this.finish();
  },

  finish() {
    this.active = false;
    document.getElementById('storyOverlay').classList.remove('show');
    const fn = this.resolveFn;
    this.resolveFn = null;
    if (fn) fn();
  }
};

function replaySelectedStageStory() {
  const sel = DATA_STAGES.find(s => s.id === saveData.selectedStageId) || DATA_STAGES[0];
  const st = DATA_STORIES[sel.id];
  if (!st || !st.preBattle) {
    showInkDialog({ seal: '卷', sealTone: 'info', title: '尚無劇情紀錄', bodyHtml: '本關目前無可重溫的戰前對白。', actions: [{ label: '知道了', cls: 'primary' }] });
    return;
  }
  StoryEngine.play(st.preBattle, null, true);
}


