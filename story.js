// =========================================================================
//  story.js —— 《我的地下城》叙事模块（docs/世界观-1~4 四卷设定的代码侧）
//
//  架构（用户确认的「零侵入」方案，2026-11-28）：
//   · 不修改 game.js 任何一行。story.js 在 game.js 之前加载，
//     通过三个「游戏自身暴露」的通道工作：
//       1) 包装 localStorage.setItem —— 每次游戏存档时拿到最新状态快照
//          （金币/天数/城镇等级/好感/背包/地牢进度……全在快照里）；
//       2) 监听 #messageLog（冒险日志）的 DOM 变化 —— 识别游戏事件
//          （进入地牢 / 击败魔像 / 建造完成 / 交谈 / 送礼 / 求婚……）；
//       3) 监听 #dayText（HUD 天数）—— 识别新的一天。
//     剧情台词由 story.js 自己渲染进 #messageLog 顶部，游戏每次重绘日志后
//     由 MutationObserver 自动补回，双方互不干扰。
//   · game.js 被并发会话重写也不受影响；story.js 缺席时游戏按原样运行。
//   · 剧情进度存在独立 localStorage("my-dungeon-story-v1")，兼容一切旧档。
//
//  调试：控制台 Story.state 查看章节进度；Story.reset() 重置全部剧情。
// =========================================================================

(() => {
  "use strict";

  const GAME_SAVE_KEY = "my-dungeon-save-v1";       // game.js 的存档键（只读）
  const STORY_KEY = "my-dungeon-story-v1";          // 剧情进度（story.js 专用）

  // ------------------------------------------------------------------
  //  工具
  // ------------------------------------------------------------------
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const chance = p => Math.random() < p;

  let state = { ch: 0, seen: {} };                  // ch: 0→5 章节进度
  const seenCues = new Set();                       // 已处理过的日志事件（去重）
  let lastSnapshot = null;                          // 最近一次游戏存档快照
  let lastDay = null;                               // HUD 上的天数
  const recent = [];                                // 最近剧情台词（显示在日志顶部）

  function loadState() {
    try {
      const raw = localStorage.getItem(STORY_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && Number.isInteger(saved.ch)) state = { ch: Math.min(5, Math.max(0, saved.ch)), seen: saved.seen || {} };
      }
    } catch (error) { /* 无存档则从序章开始 */ }
  }
  function saveState() {
    try { localStorage.setItem(STORY_KEY, JSON.stringify(state)); } catch (error) { /* 忽略 */ }
  }
  function once(key) {
    if (state.seen[key]) return false;
    state.seen[key] = true;
    saveState();
    return true;
  }
  function snapshot() {
    if (!lastSnapshot) {
      try { lastSnapshot = JSON.parse(localStorage.getItem(GAME_SAVE_KEY) || "null"); } catch (error) { lastSnapshot = null; }
    }
    return lastSnapshot;
  }

  // ------------------------------------------------------------------
  //  剧情台词渲染：写进 #messageLog 顶部，游戏重绘后由 Observer 补回
  // ------------------------------------------------------------------
  let selfRender = false;
  function renderStoryLines() {
    const log = document.getElementById("messageLog");
    if (!log) return;
    log.querySelectorAll("[data-story]").forEach(node => node.remove());
    for (let i = recent.length - 1; i >= 0; i--) {
      const div = document.createElement("div");
      div.dataset.story = "1";
      div.className = `log-${recent[i].type || "info"}`;
      div.textContent = recent[i].text;
      log.prepend(div);
    }
  }
  function saySilent(text, type = "info") {
    recent.push({ text, type });
    if (recent.length > 3) recent.shift();
    renderStoryLines();
  }
  function say(text, type = "info") {
    saySilent(text, type);
    try { window.StoryVoice?.onSay?.(text); } catch (error) { /* 配音失败不影响文本 */ }
  }
  function scene(lines, gap = 1800) {
    // 配音接管：由 voice.js 声画同步链式播放（显示一句→播完一句→下一句），衔接顺滑无卡顿；
    // 未开启配音 / 引擎缺席时回退到原有定时器节奏。
    const voice = window.StoryVoice;
    if (voice?.playScene) {
      try { voice.playScene(lines, gap, saySilent); return; } catch (error) { /* 降级 */ }
    }
    lines.forEach((line, index) => {
      const text = typeof line === "string" ? line : line.text;
      const type = typeof line === "string" ? "info" : line.type || "info";
      setTimeout(() => say(text, type), index * gap);
    });
  }

  // ------------------------------------------------------------------
  //  一、每日问候与彩蛋（世界观-4 第一、九节）
  // ------------------------------------------------------------------
  const GREETINGS = [
    "清晨的星落镇，空气里有麦子和铁锈的味道。",
    "今天也要好好开店——地底那位还睡着。",
    "黛拉在三楼喊人起床。三楼没有客房，但嗓门能到。",
    "罗伊蹲在大门口。他每天都蹲在那。别问。",
    "莉娅练完剑了。剑刃上的露水还没干。"
  ];
  const EVENT_GREETINGS = {
    "赶集日": "赶集日！街上全是人。其中一半是来蹭试吃的。",
    "阴雨天": "下雨了。古斯的胳膊该疼了，铁匠铺今天最好别去。",
    "丰收祭": "丰收祭。农田里的星落小麦亮得像星星。本来也是星星。",
    "商队来访": "商队来了！领队是个独眼女人，她看你的眼神像在看一台会走路的金币。"
  };
  const EASTER_EGGS = [
    "波普今天戴了一顶新帽子。上面插着 10 只哥布林耳朵。你决定不问。",
    "古斯昨晚又在二楼唱歌。黛拉把他扔出去了。他今天说：我什么都不记得。",
    "罗伊在酒馆赌骰子。十把输了九把。他冲你笑：「明天准赢。」",
    "米娜的书堆塌了。她从里面爬出来，说：「知识压得我喘不过气。」",
    "露娜盯着表看了很久。她说：「今天又慢了 0.1 秒。」",
    "一只猫坐在你店门口。它看着地牢的方向，尾巴一下一下地摇。"
  ];

  // ------------------------------------------------------------------
  //  二、地牢台词（世界观-4 第三节）
  // ------------------------------------------------------------------
  const ROOM_LINES = {
    0: ["洞口的风是暖的。像什么东西在呼气。", "墙壁微微起伏——那不是风。是呼吸。"],
    1: ["地上的凝胶在冒泡。别踩——踩了鞋会没。", "这里是胃囊。草丛里的回春草长得格外好。"],
    2: ["墙上的古代硬币在发亮。那是死者的过路费。", "骸骨回廊。守军死了还在巡逻，因为没人下过解散令。"],
    3: ["晶簇在搏动。这里的心脏，病了。"]
  };
  const NIGHT_LINE = "夜深了。地底在翻身，口袋里的东西会变好。";
  const BOSS_FLAVOR = [
    "古代魔像倒下了。它的核心裂开，露出一个字：守。",
    "魔像碎了。碎块里的古碑写着：守门至王归，王未归，门不开。"
  ];
  const KILL_QUIPS = {
    slime: ["咕啾。（它看起来还很 Q 弹）", "（它在试图消化你的剑——现在轮到它了）", "又一个清洁工下班了。"],
    bat: ["吱——！（它撞到了墙，又撞到了你的剑）", "白细胞下线。"],
    skeleton: ["……换岗……（它倒下前还在等口令）", "解散命令……终于……收到了……"],
    goblin: ["耳朵！别碰我耳朵！（他捂着耳朵跑了）", "「我上有老下有小！」——整条牙缝都听得见。"],
    boss: []
  };

  // ------------------------------------------------------------------
  //  三、城镇建设台词（世界观-4 第四节）
  // ------------------------------------------------------------------
  const BUILD_LINES = {
    potion: "药水铺开张！小红药暖胃，小蓝药醒脑，大红的别问。",
    bakery: "面包房飘出蜜香。黛拉说：多一勺蜜。她没说为什么。",
    farm: "农田建好了。星落小麦晚上会发光，别怕，能吃。",
    garden: "花园开满了「星尘花」。据说是星落那天落下来的。",
    stall: "摊位支起来了。波普第一个来问能不能租。",
    warehouse: "仓库建好。古斯说：东西放这，丢了我赔。赔多少另说。",
    fountain: "喷泉修好了。往里扔硬币会发光。真的，试试。",
    guild: "冒险者公会挂牌！露娜带着一摞表格走进来。",
    library: "图书馆开馆。米娜第一个进去，到现在没出来。",
    training: "训练场开了。莉娅说：挥一百次，第一万次就不累了。",
    spring: "温泉冒热气了。地底的暖气，养人。",
    starTower: "星之塔亮了。塔顶晶石在搏动。和地底那块，是同一块。",
    goldenHall: "黄金商馆开张。全星落镇最贵的货架，也是最不容易被偷的。",
    studio: "游戏公司成立了。他们说要做一个「地牢里那点事」的游戏。"
  };
  const BUILD_NAME_TO_TYPE = {
    "药水铺": "potion", "面包房": "bakery", "农田": "farm", "街边花园": "garden",
    "市集摊位": "stall", "仓库": "warehouse", "喷泉广场": "fountain", "冒险者公会": "guild",
    "图书馆": "library", "训练场": "training", "温泉": "spring", "星之塔": "starTower",
    "黄金商馆": "goldenHall", "游戏公司": "studio"
  };
  const COMBO_LINES = {
    "武装公会": "铁匠铺挨着公会。剑修完就去接委托，方便。",
    "守门公会": "公会挨着大门。冒险者出门就是地牢，省鞋。",
    "临行药水": "药水铺挨着大门。出门前灌一瓶，回来少哭一场。",
    "整装待发": "药水铺挨着公会。冒险者说这是「打包服务」。",
    "战术研究": "图书馆挨着公会。露娜在写论文，题目是《论冒险者为什么不听劝》。",
    "联合训练": "训练场挨着公会。新人被操练到哭。莉娅说这叫成长。",
    "本地食材": "农田挨着面包房。面包师说：新鲜麦子，多放一勺蜜。",
    "喷泉茶座": "面包房挨着喷泉。有人一边吃面包一边往喷泉扔面包屑。鱼很高兴。",
    "水景疗养": "温泉挨着喷泉。一冷一热，古斯说这叫「养生」。",
    "香草园": "花园挨着药水铺。药水铺老板开始卖「花香小红药」了。",
    "蜜蜂花园": "花园挨着面包房。蜜蜂很忙。面包师更忙。",
    "早市": "摊位挨着面包房。早上排队的人比面包还多。",
    "粮仓": "仓库挨着农田。麦子有地方放了。古斯说：早该如此。",
    "养精蓄锐": "公会挨着温泉。冒险者泡完澡再去送死——呸，探险。",
    "玩法研究院": "游戏公司挨着图书馆。米娜被聘为顾问，报酬是书。"
  };
  const RANK_LINES = { 1: "街上多了几张新面孔。露娜说：不合逻辑。", 2: "黛拉说：我梦见的那条回廊，昨晚短了一截。", 3: "古斯说：这镇子终于不像个牙齿缝了。" };
  const RANK_NAMES = { 1: "热闹小镇", 2: "繁荣城市", 3: "传奇之都" };
  const MILESTONE_LINES = {
    "开张大吉": "第一笔生意！顾客是个小孩，买了一个黑面包。他笑了。",
    "口碑渐起": "街上有人开始说「那家店不错」。古斯说：他们眼光还行。",
    "破土动工": "第一座设施动工。罗伊蹲在旁边看了很久，说：东边那块地我也盯上了。",
    "街区成型": "街区成型了。黛拉说：这条路，我擦了十年。",
    "百业兴旺": "百业兴旺！波普说：你们人类的镇子，终于有点样子了。",
    "人才济济": "公会满员。莉娅说：人多了，要守的也多了。",
    "学问之都": "图书馆研究接连完成。米娜哭了。她说：知识终于有地方放了。",
    "深渊征服者": "深渊被征服到第三层。它翻了个身，又睡过去了。",
    "人丁兴旺": "居民满员。黛拉说：一楼不够坐了。要不开三楼？",
    "繁荣城市": "城镇升到繁荣城市。露娜的表终于准了一天。",
    "传奇之都": "城镇升到传奇之都。星落镇，再也不差一步了。",
    "金币如山": "金币如山。罗伊说：店主，你缺会计吗？我便宜。",
    "处女作": "处女作发售！波普排队买了一盘，说要研究「人类为什么喜欢被史莱姆打死」。",
    "星光工作室": "工作室粉丝破百。露娜给了五星，评语：不合逻辑的好玩。",
    "永结同心": "永结同心。全镇都能听见黛拉在欢呼——比新人还大声。"
  };
  const CAPTURE_LINES = [
    "它眨了眨眼，好像在说：以后跟你了。",
    "它看起来有点紧张，蹭了蹭你的腿。",
    "它对着地牢的方向吼了一声。像是在告别什么。"
  ];
  const RELEASE_LINES = [
    "镇上的孩子排队买。黛拉边看边抹眼泪。",
    "古斯嘴上说无聊，把说明书拿走了。",
    "米娜连夜写了一篇万字评测。没人读完，但都点了赞。"
  ];

  // ------------------------------------------------------------------
  //  四、NPC 分档台词（世界观-2；好感 0-19 / 20-39 / 40-59 / 60-79 / 80-99）
  //      交谈/送礼/求婚由游戏先说原句，story.js 紧跟一条「分档台词」。
  // ------------------------------------------------------------------
  const NPC_BY_NAME = {
    "莉娅": "liya", "米娜": "mina", "罗伊": "luoyi",
    "黛拉": "daila", "古斯": "gus", "波普": "pop", "露娜": "luna"
  };
  const NPC_NAME = { liya: "莉娅", mina: "米娜", luoyi: "罗伊", daila: "黛拉", gus: "古斯", pop: "波普", luna: "露娜" };
  const NPC_STAGED = {
    liya: [
      ["新来的店主？剑拿稳了再下地牢，别给公会添麻烦。", "……嗯。要说重点吗？重点就是：别死。"],
      ["你的伙伴很有精神。下次一起去探险吧——我走前面。", "别说废话，说重点。……好吧，这次算你重点。"],
      ["地下城里最珍贵的宝物，是愿意回来的人。……我是说，你要回来。", "等你忙完店里的生意，陪我练一场？"],
      ["最近和你说话，心里会踏实很多。这不太像我。", "镇上的灯火，一盏盏都亮起来了。有你点的那些。"],
      ["有你在的城镇，我才敢把背后交出去。", "要是有一天能一直留在星落镇就好了。……我说真的。"]
    ],
    mina: [
      ["水晶会回应耐心。你打碎它的样子，可一点也不耐心。", "根据《星坠残卷》第一章：别乱碰地牢里的东西。"],
      ["火克草、草克水、水克火。出招前多观察——别光顾着砍。", "等等，这个现象很有趣——啊，你要忙？那晚上讲给你听。"],
      ["我听见地底传来伙伴的呼唤。不是怪物，是……更深的东西。", "知识在书页里，也在人与人的交谈里。你比我那堆书有意思多了。"],
      ["星之塔的光，和你眼里的很像。这话你可别外传。", "我昨晚算了星之塔晶石的搏动周期。结论：它在等什么。"],
      ["和你聊天，比读懂一整卷古书还开心。", "如果心动能被测量，那一定是满分——我算过了，三次。"]
    ],
    luoyi: [
      ["蘑菇也是寻宝的暗号。这你都不懂？", "别告诉公会，我把捕捉球藏在了旧靴子里。"],
      ["先把野生伙伴打虚弱，捕捉会更容易。别谢我，谢我请喝酒。", "嘿，最近手气不错？我看你眼神就知道了。"],
      ["东边那块空地，可是我盯着的好位置。你要建，我不收你信息费。", "跟你合伙做生意，肯定赚翻——大概。"],
      ["全镇就你最懂我的梗。认识你之后，我连偷懒都变少了。", "我跟你说个秘密：门楣那行字，其实……算了，改天。"],
      ["说真的——遇见你，是我最大的收获。这话我只说一次，你要是笑我就收回去。", "我今晚不赌骰子了。赢了够本了。"]
    ],
    daila: [
      ["新来的？店在东边，铺面早给你留好了。", "二楼不许喝酒！——说的就是你，罗伊。"],
      ["今天的炖肉多放了蘑菇，别问哪来的。", "钱赚够了也得吃饭。坐下，一碗。"],
      ["你瘦了。不是我说你，冒险和开店一样，都得顾着火候。", "古斯又喝多了在二楼唱歌。我把他扔出去了。第三次了。"],
      ["你那箱子我不问。但要是哪天半夜想喝酒，一楼给你留着。", "镇子越来越热闹了。吵点好。吵，就睡不着。"],
      ["我十年前梦见过一条白色回廊，走不到头。后来我把旅店开得够吵，就不做了。", "今晚的炖肉多放了一勺蜜。别问为什么，问就是想家。"]
    ],
    gus: [
      ["生锈短剑？拿来。", "这种破烂也拿来？……行了，放着。"],
      ["给你磨了。二十铜板。没钱先欠着。", "别谢我，给钱。"],
      ["这把剑现在能劈开哥布林的借口——我是说脑袋。", "你常来，我手稳。别的店主半年不来一趟，我看见他们就烦。"],
      ["今天胳膊疼得厉害。地底那位，怕是要翻身了。", "这截秘银义肢？二十年前从三层捡的。捡的时候还热着。后来它就跟我长一块了。"],
      ["这镇子终于不像个牙齿缝了。有你的功劳，也有我的锤子。", "你那把剑我磨得比谁都亮。……这话别告诉别人。"]
    ],
    pop: [
      ["哇，人类店主！要卖东西吗？公会的价格乘一点一！", "买卖公平！哥布林不骗哥布林——你不是哥布林，但我也不骗你。"],
      ["成交！愿你的敌人永远比你慢一步。", "耳朵？别提了。公会收耳朵数人头，我们族里收耳朵是……算了我换个话题。"],
      ["你们镇子的货越来越好了。我族长的帽子都装不下了。", "今天不收旧银币。今天收交情。……旧银币也收。"],
      ["那位大爷啊。它守门守了一千年，门后面早就没有门了。可怜。", "我有时候给它送点石头。它不吃。但我会再送。"],
      ["你见过牙齿里的东西能长大吗？嗯？你牙齿里有东西吗？", "耳朵的行情涨了。别问为什么，问就是族长又缺装饰了。"]
    ],
    luna: [
      ["今日委托已发布。请按时交付，逾期不计入业绩。", "请签字。……用这里通用的签字方式就行。"],
      ["你的店铺数据很异常。增长曲线不符合本镇的历史模型。请继续保持。", "根据记录——算了，今天的记录先不谈。"],
      ["我来这里三年了。按档案，星落镇应该有四百人。但我数来数去，只有不到一百。这不合逻辑。", "我曾连续七天记录日出。第七天，太阳比第一天晚了零点三秒。我重新校了表。表没问题。"],
      ["店主，你的店增长曲线不符合历史模型。你是唯一的变量。", "我不该说这个。但你是第一个让我觉得「不合逻辑」也可以接受的人。"],
      ["我最新的报告标题是《星落镇时间异常的第七种假说》。前六种都被我证伪了。", "今天的数据没有异常。这本身……就是最大的异常。"]
    ]
  };
  const NPC_CONFESSIONS = {
    liya: "我梦见过那条回廊很多次。昨晚梦里，门后的人转过身——是你的脸。我不信梦，但我信你。",
    mina: "我读过所有传说，最美的是此刻。如果心动能被测量，那一定是满分——我算过了，三次。",
    luoyi: "说真的——遇见你，是我最大的收获。这话我只说一次。",
    daila: "开旅店十年，我第一次想把自己的房间让出来——和你住一间。这算我这辈子最大方的表白。",
    gus: "我这双手打了五十年铁，就打不动一句软话。……别嫌我老。秘银都陪我二十年，你行不行？",
    pop: "哥布林的规矩：把最亮的宝石给谁，就是跟谁过日子。我没有宝石，我有整个牙缝的存货。要不要？",
    luna: "这不合逻辑。我的心率、体温、日记里你出现的次数——全部超标。结论：我需要你。请签字。"
  };
  const GIFT_LINES = {
    favorite: {
      liya: "骑士徽章……这是我外祖母的团徽。你怎么知道？",
      mina: "秘蓝水晶！它的切面和我的法杖是同一矿脉的！",
      luoyi: "月光蘑菇！今晚的汤有着落了。分你一碗，锅底归我。",
      daila: "星落小麦！今晚烤面包。多放一勺蜜。这勺是给你的。",
      gus: "精炼矿石！成色好。……别误会，我是夸矿石。",
      pop: "旧银币！族长的帽子又能多一枚了。你真是人类里的哥布林之友。",
      luna: "古代卷轴……这字迹和门楣上的一样。谢谢。现在我更睡不着了。"
    },
    normal: {
      liya: "……心意收到。放在剑能看见的地方。",
      mina: "谢谢！我记进《星坠见闻录》第七卷了——就是写你那卷。",
      luoyi: "哟，上道啊。下次赌骰子我帮你喊加油。",
      daila: "哎哟，这孩子。晚饭加个菜。",
      gus: "嗯。……放台上了。别催我说谢字，打出汗了。",
      pop: "收了收了！愿你的敌人永远比你慢一步。",
      luna: "已登记入册。备注：来自店主。备注二：开心。"
    }
  };

  // ------------------------------------------------------------------
  //  五、主线章节（世界观-3）
  // ------------------------------------------------------------------
  const PROLOGUE = [
    "一年前，我来到这个镇子。我不记得自己从哪来。",
    "但货箱里有十二件旧物，每一件都在发光，每一件都对应地牢里的一层。",
    "我决定在这里开一家店。反正——总得有人给冒险者卖药。",
    "【序章 · 货箱与小镇】白天开店，晚上冒险。星落镇的故事开始了。"
  ];
  const CH1 = [
    { text: "魔像倒下的地方，古碑裂开。碑后刻着一行小字：守门至王归，王未归，门不开。", type: "rare" },
    "莉娅冲进来：「它倒下的时候，我听见有人在哭。不是魔像……是更深的地方。」",
    "米娜：「『守门至王归』……它在等一个王回来。可这个王国，一千年前就没有王了。」",
    "罗伊盯着你的货箱看了很久：「店主。你那些旧物……算了。当我没说。」",
    { text: "【第一章 · 门后有人】魔像守了一千年的门，后面什么都没有。它不知道。或者，它不愿相信。", type: "rare" }
  ];
  const CH2 = [
    "莉娅把你拉到晶簇洞窟的入口：「就是这里。梦里我总是走到这就停下。」",
    "「我梦见过一条白色回廊很多次。尽头有扇门，门后有人喊一个我不认识的名字。」",
    "「但昨晚……门后的人转过身了。是你的脸。」",
    "「我不信梦。但我信你。所以我要问——你到底是谁？」",
    { text: "米娜译出了回廊的誓词：「吾等守王之眠，直至星再落。」——莉娅的外祖母，是白廊骑士团的人。", type: "rare" },
    { text: "【第二章 · 白色回廊】骑士团守了千年的，究竟是王的眠，还是王的梦？", type: "rare" }
  ];
  const CH3 = [
    "露娜把三年的记录摊在公会桌上：「按档案，星落镇应该有四百人。现在，不到一百。」",
    "「我连续七天记录日出。第七天，太阳比第一天晚了零点三秒。我重新校了表。表没问题。」",
    "「店主。你的店是唯一的变量。所以请你继续——不管你在做什么，别停。」",
    "黛拉擦着杯子，没抬头：「我十年前梦见过那条回廊，走不到头。后来我把旅店开得够吵，就不做了。」",
    "「……你那箱子。我擦地的时候看见过——里面的东西，会跟着地底的心跳一起亮。」",
    { text: "【第三章 · 不合逻辑的镇】镇子在循环。但循环正在松动——因为有人往里面塞了新的东西。", type: "rare" }
  ];
  const CH4 = [
    "罗伊把店主拉到旅店角落，压低声音：「门楣上的字，我看得懂。我妈教我的。她是守门人后裔。」",
    "「上面写的是：不要喂它。它醒着的时候，不要让它看见光。」",
    "「你货箱里的十二件旧物，是古城十二守卫的信物——是光。深渊吃了古城，没吃完这十二件。」",
    "「你把它们带到镇上，它就闻到了。它现在不醒，是因为还在消化古城的时间。」",
    "「但如果你把它们带到最深处……告诉它王回来了，还是让它把你一起吃掉？你选。」",
    { text: "【第四章 · 不要喂它】旧王冠在背包里发烫。它想回去。", type: "rare" }
  ];
  const FINALE = [
    { text: "晶簇洞窟的墙在震动。深渊的心跳，一声比一声近。", type: "rare" },
    "魔像再次苏醒——但这次，它没有摆出攻击的架势。「……王……归……」「……门……开……」",
    "米娜在身后喊：「它的核心是古碑！古碑是钥匙！把旧物放进碑里——不是喂它，是告诉它王回来了！」",
    "你把十二件旧物逐一嵌入古碑。碑上的「守」字亮起，缓缓化作一个「归」字。",
    { text: "整座地牢深处传来一声悠长的叹息：「……时间……归……」——被吞掉的一千年，开始流回地面。", type: "rare" },
    "晶簇崩落，像一场向上的雪。古碑上最后一行小字浮现：此门永开，此镇永新。",
    { text: "【终章 · 把镇子拉出来】深渊睡着了。这次是真的睡着。循环，结束了。", type: "gold" }
  ];
  const EPILOGUES = {
    liya: "莉娅说：「门开了。梦里再也没人喊那个名字了。现在……只剩你喊我的。」",
    mina: "米娜说：「时间回来了。我有了满满一辈子可以研究你。」",
    luoyi: "罗伊说：「镇子终于长大了。我妈要是看见……算了，她肯定说我吹牛。」",
    daila: "黛拉说：「我昨晚睡了十年来第一个整觉。没做梦。因为想做的梦，醒着就能看见。」",
    gus: "古斯说：「胳膊不疼了。……你回来那天就不疼了。这破义肢，比我先认出你。」",
    pop: "波普说：「牙缝里的日子到头了！族长问我人类镇子长什么样——我说，像家。」",
    luna: "露娜在最终报告里写：日出时间恢复，人口模型成立。备注：星落镇——终于不再是「差一点」。"
  };
  const EPILOGUE_SOLO = "你不记得自己从哪来。但没关系——现在，这里有你的店，和一整条为你亮着灯的街。";

  // ------------------------------------------------------------------
  //  六、事件处理（全部由「日志 DOM + 存档快照 + HUD 天数」驱动）
  // ------------------------------------------------------------------
  const hasCrown = () => (snapshot()?.inventory || []).some(item => item && item.name === "王者宝冠");
  const partnerId = () => snapshot()?.town?.social?.partnerId || "";

  function onNewDay(day, eventName) {
    if (lastDay === null) { lastDay = day; return; }
    if (day <= lastDay) { lastDay = day; return; }
    lastDay = day;
    if (eventName && EVENT_GREETINGS[eventName]) { say(EVENT_GREETINGS[eventName]); }
    else if (chance(0.5)) say(pick(GREETINGS));
    if (chance(0.12)) setTimeout(() => say(pick(EASTER_EGGS)), 2500);
  }

  function onRoomCue(roomIndex, night) {
    if (roomIndex === 3) {
      say(ROOM_LINES[3][0], "bad");
      tryFinale();
      return;
    }
    const pool = ROOM_LINES[roomIndex];
    if (pool && chance(0.7)) say(pick(pool));
    if (night) say(NIGHT_LINE, "good");
  }

  function onBossKill() {
    if (state.ch === 0 && once("ch1")) { state.ch = 1; saveState(); scene(CH1, 2000); }
    else if (chance(0.6)) say(pick(BOSS_FLAVOR), "rare");
  }

  function onReturnTown(completed) {
    if (state.ch === 5 && once("epilogue")) {
      scene([EPILOGUES[partnerId()] || EPILOGUE_SOLO, "——星落镇的每一天，从今天起都是新的。", "（主线剧情完结；镇子与地牢仍会继续运转，祝你经营愉快）"], 2200);
    } else if (completed && chance(0.3)) {
      say("凯旋的路上，波普朝你挥手：「今天的战利品成色不错！收吗？老价格！」");
    }
  }

  function onRankUp(rank) {
    if (rank && RANK_LINES[rank]) say(`星落镇成为了「${RANK_NAMES[rank]}」。${RANK_LINES[rank]}`, "good");
    if (state.ch === 2 && rank >= 2 && once("ch3")) { state.ch = 3; saveState(); setTimeout(() => scene(CH3, 1800), 1200); }
  }

  function tryFinale() {
    if (state.ch !== 4) return;
    const save = snapshot();
    if (!save || !hasCrown() || (save.town?.rank || 0) < 3) return;
    if (!once("finale")) return;
    state.ch = 5;
    saveState();
    scene(FINALE, 2600);
  }

  function triggerCh2(id, affinity) {
    if (id !== "liya" || state.ch !== 1 || affinity < 60) return;
    if (!once("ch2")) return;
    state.ch = 2;
    saveState();
    scene(CH2, 1600);
  }
  function triggerCh4(id, affinity) {
    if (id !== "luoyi" || state.ch !== 3) return;
    if (affinity < 100 && !hasCrown()) return;
    if (!once("ch4")) return;
    state.ch = 4;
    saveState();
    scene(CH4, 1700);
  }

  function onNpcTalk(name, affinity) {
    const id = NPC_BY_NAME[name];
    if (!id) return;
    triggerCh2(id, affinity);
    triggerCh4(id, affinity);
    const tiers = NPC_STAGED[id];
    if (!tiers) return;
    const tier = Math.min(4, Math.floor((affinity || 0) / 20));
    const pool = tiers[tier];
    if (Array.isArray(pool)) say(`${NPC_NAME[id]}：「${pick(pool)}」`);
  }
  function onNpcGift(name, favorite) {
    const id = NPC_BY_NAME[name];
    if (!id) return;
    const table = favorite ? GIFT_LINES.favorite : GIFT_LINES.normal;
    if (table[id]) setTimeout(() => say(`${NPC_NAME[id]}：「${table[id]}」`, favorite ? "rare" : "info"), 900);
  }
  function onPropose(name) {
    const id = NPC_BY_NAME[name];
    if (id && NPC_CONFESSIONS[id]) setTimeout(() => say(`${NPC_NAME[id]} 低声说：「${NPC_CONFESSIONS[id]}」`, "rare"), 1100);
  }

  // 击杀趣评：对比前后两次存档里当前房间敌人的存活位（存档间可能合并多次击杀，尽力而为）
  let lastKillCount = null;
  let lastEnemyAlive = "";
  function checkKillQuips(save) {
    const kills = save?.stats?.kills;
    if (!Number.isFinite(kills)) return;
    if (lastKillCount !== null && kills > lastKillCount) {
      const room = save.dungeon;
      const marks = [];
      if (room && Array.isArray(room.rooms)) {
        for (const r of room.rooms) for (const e of r.enemies || []) marks.push(`${e.type}:${e.active ? 1 : 0}`);
      }
      const joined = marks.join("|");
      if (joined && lastEnemyAlive && joined !== lastEnemyAlive) {
        const before = lastEnemyAlive.split("|");
        const after = joined.split("|");
        for (let i = 0; i < Math.min(before.length, after.length); i++) {
          if (before[i] !== after[i] && before[i].endsWith(":1") && after[i].endsWith(":0")) {
            const quips = KILL_QUIPS[after[i].split(":")[0]];
            if (quips?.length && chance(0.35)) say(pick(quips));
            break;
          }
        }
      }
      lastEnemyAlive = joined;
    } else if (lastKillCount === null) {
      const marks = [];
      if (save.dungeon && Array.isArray(save.dungeon.rooms)) {
        for (const r of save.dungeon.rooms) for (const e of r.enemies || []) marks.push(`${e.type}:${e.active ? 1 : 0}`);
      }
      lastEnemyAlive = marks.join("|");
    }
    lastKillCount = kills;
  }

  // ------------------------------------------------------------------
  //  七、日志文本 → 事件分发（关键词与 game.js 文案对应；文案变了就静默跳过）
  // ------------------------------------------------------------------
  function handleLogText(text) {
    if (!text) return;
    let m;
    if ((m = text.match(/进入地下城 (\d+) 号区域/))) {
      const save = snapshot();
      const night = save ? save.dayClock / 120 > 0.72 : false;
      onRoomCue(Number(m[1]) - 1, night);
    } else if (text.includes("Boss 房：古代魔像苏醒了")) {
      const save = snapshot();
      const night = save ? save.dayClock / 120 > 0.72 : false;
      onRoomCue(3, night);
    } else if (text.includes("古代魔像已被击败")) {
      onBossKill();
    } else if (text.includes("凯旋！")) {
      onReturnTown(true);
    } else if (text.includes("返回星落镇。已探索的房间会保留")) {
      onReturnTown(false);
    } else if ((m = text.match(/城镇升级！星落镇成为了「(.+?)」/))) {
      const rank = Object.entries(RANK_NAMES).find(([, name]) => name === m[1])?.[0];
      onRankUp(Number(rank) || 0);
    } else if ((m = text.match(/达成里程碑「(.+?)」/))) {
      const line = MILESTONE_LINES[m[1]];
      if (line) setTimeout(() => say(line, "rare"), 900);
    } else if ((m = text.match(/组合发动：「(.+?)」/))) {
      const line = COMBO_LINES[m[1]];
      if (line) say(line, "rare");
    } else if ((m = text.match(/建造完成：(.+?)！/))) {
      const type = BUILD_NAME_TO_TYPE[m[1]];
      if (type && !hookRecently("build", { type }) && chance(0.85)) say(BUILD_LINES[type], "good");
    } else if ((m = text.match(/成功收服 (.+?)！/))) {
      if (!hookRecently("capture", {}) && chance(0.6)) setTimeout(() => say(`「${m[1]}」${pick(CAPTURE_LINES)}`, "good"), 800);
    } else if ((m = text.match(/★ (.+?) 进化成了 (.+?)！/))) {
      if (!hookRecently("evolve", { from: m[1] })) say(`进化之光散去。${m[1]} 变成了 ${m[2]}——它看起来很得意。`, "rare");
    } else if ((m = text.match(/新作发售：(.+?)（/))) {
      if (!hookRecently("release", {}) && chance(0.8)) setTimeout(() => say(pick(RELEASE_LINES), "rare"), 1200);
    } else if (text.includes("欢迎来到星落镇")) {
      const save = snapshot();
      if ((!save || save.day === 1) && state.ch === 0 && once("prologue")) {
        scene(PROLOGUE, 1700);
        lastDay = 1;
      }
    } else if ((m = text.match(/^(.+?)：.+（今日交谈，好感 \+2）/))) {
      const save = snapshot();
      const affinity = save?.relations?.[NPC_BY_NAME[m[1]]]?.affinity;
      onNpcTalk(m[1], Number(affinity) || 0);
    } else if ((m = text.match(/送给 (.+?) .+，好感 \+(\d+)/))) {
      onNpcGift(m[1], Number(m[2]) >= 12);
    } else if ((m = text.match(/^(.+?) 接受了求婚！/))) {
      onPropose(m[1]);
    } else if (text.includes("礼成！")) {
      const save = snapshot();
      const partner = NPC_NAME[save?.town?.social?.partnerId] || "";
      const styleName = { star: "星空婚礼", garden: "花园婚礼", classic: "传统喜宴", spring: "温泉婚礼" }[save?.town?.social?.style] || "婚礼";
      scene([`${styleName}礼成。黛拉抹着眼泪宣布：今晚一楼酒水全部半价——「都给新人喝！」`, `${partner ? partner + "在你耳边小声说" : "有人在你耳边小声说"}：「无论地底多深，我都愿与你并肩。」`], 2000);
    } else if ((m = text.match(/今日事件：「(.+?)」/))) {
      // 事件问候由 onNewDay 统一处理；这里只兜底（错过天数信号时）
      if (EVENT_GREETINGS[m[1]]) say(EVENT_GREETINGS[m[1]]);
    }
  }

  // ------------------------------------------------------------------
  //  八、通道接线
  // ------------------------------------------------------------------
  function watchMessageLog() {
    const log = document.getElementById("messageLog");
    if (!log) { setTimeout(watchMessageLog, 500); return; }
    new MutationObserver(() => {
      // 游戏重绘了日志：解析新内容并把剧情行补回顶部（已补齐则直接返回，避免自触发循环）
      const existing = log.querySelectorAll("[data-story]").length;
      const lines = Array.from(log.querySelectorAll(":scope > div:not([data-story])")).map(node => node.textContent || "");
      for (const line of lines) {
        if (!line || seenCues.has(line)) continue;
        seenCues.add(line);
        if (seenCues.size > 400) { const first = seenCues.values().next().value; seenCues.delete(first); }
        handleLogText(line);
      }
      if (existing !== recent.length) renderStoryLines();
    }).observe(log, { childList: true });
  }

  function watchDay() {
    const dayNode = document.getElementById("dayText");
    const read = () => {
      const m = dayNode?.textContent?.match(/第 (\d+) 天/);
      if (m) onNewDay(Number(m[1]), null);
    };
    read();
    setInterval(read, 1500);
  }

  // 每隔几秒刷新一次存档快照（击杀趣评等依赖它的字段）
  function watchSnapshot() {
    setInterval(() => {
      try {
        const raw = localStorage.getItem(GAME_SAVE_KEY);
        if (raw) lastSnapshot = JSON.parse(raw);
      } catch (error) { /* 忽略 */ }
      if (lastSnapshot) checkKillQuips(lastSnapshot);
    }, 4000);
  }

  // ------------------------------------------------------------------
  //  八、剧情钩子（game.js 通过 window.Story?.on("事件", 参数) 调用）
  //  —— 与日志解析并行工作：钩子信号更准，日志解析兜底（两者由 once/去重防重）
  // ------------------------------------------------------------------
  const DEATH_LINES = [
    "你被抬回了镇上。古斯嘟囔：「我的义肢都比这孩子结实。」",
    "黛拉把你扶上三楼。……三楼没有客房。她还是把你扶了上去。",
    "莉娅把你背回来的。她一句话没说，只是把剑擦得特别响。",
    "罗伊蹲在门口等你回来。他冲你笑：「明天再来？」——好，明天再来。"
  ];
  const WEDDING_LINES = {
    star: "漫天的星都落在这场婚礼上。露娜校准了表——只为记住这一刻的准确。",
    garden: "花园里全是星落小麦编的花环。丰收祭的麦子，今天开了别的花。",
    classic: "红灯笼从街头挂到街尾。黛拉说：十年了，这条街第一次这么亮。",
    spring: "温泉腾起的热气把整个夜晚都泡软了。"
  };
  const DEAL_LINES = [
    "又是一单。金币落进钱箱的声音，比地牢里的任何一击都好听。",
    "波普扒着窗口记账，嘴里念念有词：「耳朵的行情，耳朵的行情……」",
    "客人走后，黛拉帮你把柜台擦了一遍。她什么都没说。"
  ];

  const HOOK_HANDLERS = {
    newDay: p => onNewDay(Number(p?.day) || 0, p?.event || null),
    room: p => onRoomCue(Number(p?.index) || 0, !!p?.night),
    returnTown: p => onReturnTown(!!p?.completed),
    death: () => say(pick(DEATH_LINES), "bad"),
    rankUp: p => onRankUp(Number(p?.rank) || 0),
    milestone: p => { if (MILESTONE_LINES[p?.name] && chance(0.8)) say(MILESTONE_LINES[p.name], "rare"); },
    build: p => { if (BUILD_LINES[p?.type] && chance(0.85)) say(BUILD_LINES[p.type], "good"); },
    combo: p => { if (COMBO_LINES[p?.name] && chance(0.85)) say(COMBO_LINES[p.name], "good"); },
    release: () => { if (chance(0.8)) setTimeout(() => say(pick(RELEASE_LINES), "rare"), 1200); },
    capture: p => { if (p?.species && chance(0.6)) setTimeout(() => say(`「${p.species}」${pick(CAPTURE_LINES)}`, "good"), 800); },
    evolve: p => { if (p?.from && p?.to) say(`进化之光散去。${p.from} 变成了 ${p.to}——它看起来很得意。`, "rare"); },
    wedding: p => {
      if (!once("wedding-hint")) return;
      say(WEDDING_LINES[p?.style] || "礼堂的灯亮了一整晚。", "rare");
    },
    deal: () => { if (chance(0.08)) setTimeout(() => say(pick(DEAL_LINES)), 1000); }
  };

  function onHook(name, payload) {
    const handler = HOOK_HANDLERS[name];
    if (handler) { hookFired(name, payload); handler(payload || {}); }
  }

  // 钩子触发记录：3 秒内同事件的日志解析路径不再重复说（防双响）
  const hookFiredAt = new Map();
  function hookFired(name, payload) {
    const key = name + ":" + (payload?.type || payload?.name || payload?.species || payload?.from || "");
    hookFiredAt.set(key, Date.now());
  }
  function hookRecently(name, payload) {
    const key = name + ":" + (payload?.type || payload?.name || payload?.species || payload?.from || "");
    const t = hookFiredAt.get(key);
    return t !== undefined && Date.now() - t < 3000;
  }

  // game.js 调用 window.Story.install({ say, get })：预留的游戏注入接口。
  // 剧情台词仍由 story.js 自行渲染进日志顶部（自愈式补回）；hookApi 备用。
  let hookApi = null;
  function install(api) {
    hookApi = api || null;
  }

  // ------------------------------------------------------------------
  //  九、对外调试接口
  // ------------------------------------------------------------------
  window.Story = {
    get state() { return state; },
    reset() {
      state = { ch: 0, seen: {} };
      saveState();
      recent.length = 0;
      say("【剧情进度已重置】", "rare");
    },
    on: onHook,          // 剧情钩子入口：Story.on("room", { index, night })
    install,             // 游戏注入接口：Story.install({ say, get })
    say                  // 手动说一句（调试用）
  };

  // ------------------------------------------------------------------
  //  十、启动（本文件在 game.js 之前加载，等 DOM 就绪后接线）
  // ------------------------------------------------------------------
  loadState();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { watchMessageLog(); watchDay(); watchSnapshot(); });
  } else {
    watchMessageLog();
    watchDay();
    watchSnapshot();
  }
})();
