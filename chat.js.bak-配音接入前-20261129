/* chat.js — 右侧「对话小剧场」台词库
 * 每条台词带 mood / action / emote，game.js 据此绘制立绘表情和动作。
 * 不改存档结构，纯表现层；好感与剧情仍由 game.js / story.js 管理。
 */
(function () {
  "use strict";

  const CAST = {
    liya: {
      name: "莉娅",
      greet: [
        { t: "你来了。……我不是在等你，我只是刚好站在门口，站了很久。", mood: "shy", action: "wave", emote: "…" },
        { t: "店门没锁。下次记得锁，或者至少留盏灯。", mood: "neutral", action: "point", emote: "!" }
      ],
      talk: [
        { t: "我今天挥剑三百次。第三百零一次是去关灯，手腕还扭了。", mood: "laugh", action: "fist", emote: "哈" },
        { t: "你店里那把「镇店之宝」标价 1800。我算了算，得砍 1799 只史莱姆。", mood: "think", action: "chin", emote: "？" },
        { t: "公会的人说我太严肃。我当场把他们训了一顿，他们更确定了。", mood: "proud", action: "fist", emote: "！" },
        { t: "地下城里迷路，就跟着最吵的哥布林走。它一定在往出口跑。", mood: "think", action: "point", emote: "→" },
        { t: "我剑上的缺口是勋章。……好吧，是上次切面包切的。", mood: "shy", action: "none", emote: "…" },
        { t: "你今天的发型很适合战斗，不容易被抓住。", mood: "flirty", action: "heart", emote: "❤" },
        { t: "米娜说恋爱像魔法。我觉得更像附魔：失败一次，装备还在，面子没了。", mood: "laugh", action: "shrug", emote: "✨" },
        { t: "别误会，我不是来买药的。我是来确认你有没有偷偷受伤。", mood: "shy", action: "none", emote: "❤" },
        { t: "如果有一天我不当剑士了，我想开一家店。只卖一样东西：不许赊账。", mood: "proud", action: "point", emote: "!" },
        { t: "你笑起来的时候，镇上的灯好像都亮了一点。……我是说电路，别多想。", mood: "flirty", action: "heart", emote: "❤" }
      ],
      giftFav: { t: "这个……我很喜欢。会好好收着。别盯着我看，我只是在检查成色。", mood: "shy", action: "heart", emote: "❤" },
      giftMeh: { t: "礼物我收下了。下次别乱花钱，店里的账还要不要平了？", mood: "neutral", action: "none", emote: "…" },
      propose: { t: "你确定？我这个人很麻烦，早起练剑，睡前擦剑，中间还要管你。……我愿意。", mood: "shy", action: "heart", emote: "❤" }
    },
    mina: {
      name: "米娜",
      greet: [
        { t: "来得正好。我刚刚算到你会来，所以先把茶泡好了。……茶凉了三次。", mood: "shy", action: "wave", emote: "✨" },
        { t: "别踩那块地砖。它上周被我施了咒，现在会记仇。", mood: "think", action: "point", emote: "！" }
      ],
      talk: [
        { t: "我算过了，你的财运在东北方。东北方是仓库，所以先把仓库锁好。", mood: "think", action: "chin", emote: "✨" },
        { t: "水晶说今天不宜冒险。它昨天也这么说，结果我捡到三块秘银。", mood: "laugh", action: "shrug", emote: "哈" },
        { t: "我试图用魔法让面包自己烤。现在面包房归消防队管。", mood: "laugh", action: "point", emote: "火" },
        { t: "你身上有股很特别的魔力……哦，是刚出炉的面包。", mood: "flirty", action: "heart", emote: "❤" },
        { t: "别动，我在读你的心。……你心里在想「她怎么还不开始读」。", mood: "shy", action: "none", emote: "…" },
        { t: "如果把史莱姆做成床垫，应该很软。问题是它会自己逃走。", mood: "think", action: "chin", emote: "？" },
        { t: "我发明了一个新咒语，叫「延迟火球」。敌人笑完就被炸。", mood: "proud", action: "cast", emote: "✨" },
        { t: "爱情和炼金术一样：先加热，再搅拌，最后炸一脸。", mood: "flirty", action: "heart", emote: "❤" },
        { t: "我今天把咖啡变成了药水。喝下去的人现在能看见声音。", mood: "surprise", action: "wave", emote: "？" },
        { t: "你相信命中注定吗？我算过，我们的星座……算了，收费。", mood: "shy", action: "point", emote: "★" }
      ],
      giftFav: { t: "纯度不错。我能用它稳定三个法阵，或者……给你变一朵不会凋谢的花。", mood: "flirty", action: "cast", emote: "✨" },
      giftMeh: { t: "谢谢。虽然它和我的法阵不太兼容，但心意可以当催化剂。", mood: "neutral", action: "none", emote: "…" },
      propose: { t: "我推演过一百种未来，每一种里都有你。……这次不是法术，是真心。", mood: "shy", action: "heart", emote: "❤" }
    },
    luoyi: {
      name: "罗伊",
      greet: [
        { t: "哟，老板！我正想找你。……借钱的事先放一边，先借个火。", mood: "laugh", action: "wave", emote: "💰" },
        { t: "别紧张，我今天不是来赊账的。我只是来确认你还记得我欠多少。", mood: "shy", action: "shrug", emote: "…" }
      ],
      talk: [
        { t: "我有个稳赚不赔的生意：你把钱给我，我帮你保管到你不记得为止。", mood: "laugh", action: "shrug", emote: "💰" },
        { t: "别看我这样，我可是全镇跑得最快的人。尤其是有人来收账的时候。", mood: "proud", action: "point", emote: "！" },
        { t: "我刚从地下城回来，带了三个宝箱。两个是空的，第三个是别人的。", mood: "laugh", action: "none", emote: "📦" },
        { t: "你知道哥布林为什么讨厌镜子吗？因为它们总觉得镜子里那个更帅。", mood: "laugh", action: "shrug", emote: "哈" },
        { t: "我昨晚梦见自己发财了。醒来枕头底下多了三枚铜币。……谁放的？", mood: "surprise", action: "wave", emote: "？" },
        { t: "你要不要投资我的新项目？把史莱姆粘在箭上，射出去还能回收。", mood: "think", action: "chin", emote: "💡" },
        { t: "我不是懒。我是在等一个更有性价比的时机。", mood: "proud", action: "none", emote: "…" },
        { t: "你对我这么好，我都不好意思偷你东西了。……只不好意思一点点。", mood: "shy", action: "heart", emote: "❤" },
        { t: "公会把我拉黑了。没事，我换了个发型，他们没认出来。", mood: "laugh", action: "none", emote: "🕶" },
        { t: "如果有一天我发财了，第一件事就是请你吃饭。第二件事是借钱买单。", mood: "laugh", action: "point", emote: "💰" }
      ],
      giftFav: { t: "识货！这玩意儿在黑市能换……咳，我是说，我会珍藏的。真的。", mood: "proud", action: "fist", emote: "💰" },
      giftMeh: { t: "礼物？给我的？那我得先确认一下有没有追踪魔法。……开玩笑的，谢了。", mood: "laugh", action: "shrug", emote: "哈" },
      propose: { t: "我这辈子偷过很多东西，最想偷的是你的下半辈子。……这话我练了三天。", mood: "shy", action: "heart", emote: "❤" }
    },
    daila: {
      name: "黛拉",
      greet: [
        { t: "来了？坐。锅里还有汤，先说好，今天的比昨天咸。", mood: "proud", action: "wave", emote: "🍲" },
        { t: "你来得正好。罗伊又欠账了，帮我按住他，我去拿擀面杖。", mood: "angry", action: "fist", emote: "！" }
      ],
      talk: [
        { t: "欢迎光临。菜单上有两种选择：今天的炖肉，或者昨天的炖肉。", mood: "proud", action: "point", emote: "🍲" },
        { t: "罗伊又欠账了？没关系，我把他的房间改成了储物间。", mood: "laugh", action: "shrug", emote: "🔑" },
        { t: "开旅店最累的不是做饭，是听冒险者吹牛。昨天有人用木剑屠了龙。", mood: "think", action: "chin", emote: "🍺" },
        { t: "我这锅汤炖了三天。别问为什么还没干，问就是魔法。", mood: "proud", action: "none", emote: "🍲" },
        { t: "年轻人，爱情和炖肉一样，火太大会糊，火太小会生。", mood: "flirty", action: "heart", emote: "❤" },
        { t: "你要住店吗？单人间没了，双人间也没了。柴房还有位置。", mood: "laugh", action: "point", emote: "🛏" },
        { t: "古斯今天又来蹭饭。我把他的锤子藏起来，他居然用拳头砸钉子。", mood: "laugh", action: "fist", emote: "🔨" },
        { t: "别担心，我的秘密配方绝对合法。至少在这个镇上合法。", mood: "shy", action: "none", emote: "…" },
        { t: "我年轻时也想过当冒险者。后来发现，冒险者也要吃饭。", mood: "think", action: "chin", emote: "🍞" },
        { t: "你每次来都点最便宜的。今天给你加块肉，别声张。", mood: "shy", action: "heart", emote: "❤" }
      ],
      giftFav: { t: "好东西。今晚加菜，你坐主位。别推，推了我就当你客气，照样收钱。", mood: "proud", action: "fist", emote: "🍲" },
      giftMeh: { t: "收下了。下次来吃饭给你多盛半勺汤，就半勺，别贪。", mood: "neutral", action: "none", emote: "…" },
      propose: { t: "我这辈子给不少人盛过汤，还没给谁留过位置。以后你坐这儿，行不行？", mood: "shy", action: "heart", emote: "❤" }
    },
    gus: {
      name: "古斯",
      greet: [
        { t: "要修剑？放那儿。要聊天？加钱。", mood: "angry", action: "point", emote: "🔨" },
        { t: "又来了。炉子还没热，你倒是来得挺准时。", mood: "neutral", action: "none", emote: "…" }
      ],
      talk: [
        { t: "我这辈子打过最硬的东西，是黛拉的面包。", mood: "laugh", action: "fist", emote: "🍞" },
        { t: "剑不是越贵越好。你看我这把，贵是因为我手艺好。", mood: "proud", action: "fist", emote: "⚒" },
        { t: "昨天有个小子拿木剑让我开刃。我开了，现在他是全镇唯一有刃的木剑。", mood: "laugh", action: "shrug", emote: "哈" },
        { t: "别碰那个炉子。……算了，碰吧，反正疼的是你。", mood: "angry", action: "none", emote: "火" },
        { t: "我不笑。笑了炉火会灭。", mood: "proud", action: "none", emote: "…" },
        { t: "你问我有没有对象？有，这把锤子跟了我二十年。", mood: "shy", action: "heart", emote: "🔨" },
        { t: "罗伊说给我介绍个姑娘。结果来的是税务官。", mood: "sad", action: "none", emote: "📜" },
        { t: "好钢要烧透，人要熬住。你最近黑眼圈比我的煤还深。", mood: "think", action: "point", emote: "🌑" },
        { t: "拿去。别说我送的，就说你捡的。……捡到一把刚打好的是吧。", mood: "shy", action: "wave", emote: "⚒" },
        { t: "我打铁四十年，最烦两种人：一种不懂装懂，一种懂装不懂。你嘛，还算顺眼。", mood: "proud", action: "point", emote: "！" }
      ],
      giftFav: { t: "矿石？放炉边。……不是没收，是帮你预热。谢了。", mood: "shy", action: "none", emote: "⚒" },
      giftMeh: { t: "这玩意儿不能打铁。心意收下，东西你拿回去，别占地方。", mood: "angry", action: "point", emote: "…" },
      propose: { t: "我这人不会说话，炉子灭了都不会说句软话。但你要是愿意，后半辈子我打铁养你。", mood: "shy", action: "heart", emote: "❤" }
    },
    pop: {
      name: "波普",
      greet: [
        { t: "人类店主！今天特价：买一送一，送的是我的名片！", mood: "laugh", action: "wave", emote: "💰" },
        { t: "啊，老朋友！我正想找你。你欠我的三枚铜币……算了，今天心情好。", mood: "proud", action: "shrug", emote: "💰" }
      ],
      talk: [
        { t: "我们哥布林做生意讲究诚信。……这个词是我刚学的。", mood: "proud", action: "fist", emote: "📜" },
        { t: "你这把剑不错。我出三枚铜币，外加一句真诚的赞美。", mood: "think", action: "chin", emote: "💰" },
        { t: "别盯着我的耳朵看。它们只是比较大，能听见钱的声音。", mood: "shy", action: "none", emote: "👂" },
        { t: "我昨天卖了个「隐身药水」。顾客说喝完看不见自己，要求退款。", mood: "laugh", action: "shrug", emote: "哈" },
        { t: "公会说我不许再卖假货。所以我现在卖「真货」，只是长得像假的。", mood: "proud", action: "point", emote: "📦" },
        { t: "你要不要入股我的商队？目前成员：我，和一只很不情愿的驴。", mood: "think", action: "chin", emote: "？" },
        { t: "人类有句话叫「顾客就是上帝」。我查过了，上帝不还价。", mood: "laugh", action: "fist", emote: "💰" },
        { t: "我的耳朵能听出金币真假。你的口袋里有三枚假的。……别问我怎么知道。", mood: "surprise", action: "point", emote: "👂" },
        { t: "等我赚够钱，我要在镇上开一家最大的店。然后卖给你。", mood: "proud", action: "wave", emote: "🏪" },
        { t: "你们人类真奇怪，花钱买不能吃的东西。不过我喜欢，请继续。", mood: "laugh", action: "shrug", emote: "💰" }
      ],
      giftFav: { t: "这个值钱！……我是说，这个有意义！我会把它放在柜台最显眼的地方。", mood: "proud", action: "fist", emote: "💰" },
      giftMeh: { t: "嗯……能卖。我是说，能收藏。谢谢人类朋友！", mood: "think", action: "chin", emote: "…" },
      propose: { t: "我算过了，跟你合伙，比跟驴合伙有前途。要不……一辈子那种合伙？", mood: "shy", action: "heart", emote: "❤" }
    },
    luna: {
      name: "露娜",
      greet: [
        { t: "欢迎来到冒险者公会。请排队。……只有你一个？那也请排队。", mood: "proud", action: "point", emote: "📋" },
        { t: "你来得比预定时间早了三分钟。我会记录在案。别紧张，是好事。", mood: "neutral", action: "none", emote: "📋" }
      ],
      talk: [
        { t: "你的委托完成率是 100%。这很可疑。我是说，很优秀。", mood: "think", action: "chin", emote: "📊" },
        { t: "公会的规矩：不许在接待台吃面包。……你嘴里那口，咽了再说话。", mood: "angry", action: "point", emote: "🍞" },
        { t: "罗伊的欠款记录已经单独装订成册。我们叫它《罗伊全集》。", mood: "laugh", action: "none", emote: "📚" },
        { t: "你今天的气色不错。根据记录，上次这么说的人后来请我喝了茶。", mood: "flirty", action: "heart", emote: "🍵" },
        { t: "我不是没有感情。我只是把感情归档了，需要审批才能调阅。", mood: "proud", action: "none", emote: "🗂" },
        { t: "下班后？我的爱好是整理档案。别笑，档案不会背叛你。", mood: "sad", action: "none", emote: "…" },
        { t: "如果你在找人生方向，出门左转。如果你在找厕所，出门右转。", mood: "laugh", action: "point", emote: "→" },
        { t: "我给你的店铺打了五星。别误会，是因为没有六星。", mood: "proud", action: "none", emote: "★" },
        { t: "今天可以准时下班吗？……我问的是你。我从来不准时。", mood: "shy", action: "none", emote: "🕰" },
        { t: "审批通过了。你的申请是「和接待员多聊五分钟」。……我给自己批的。", mood: "shy", action: "heart", emote: "❤" }
      ],
      giftFav: { t: "登记入库。备注：私人收藏。……这两栏不冲突，别问。", mood: "shy", action: "heart", emote: "📋" },
      giftMeh: { t: "已登记。价值待评估，心意暂定为「良好」。", mood: "neutral", action: "none", emote: "…" },
      propose: { t: "我审过很多申请，这是唯一一份让我不知道该盖哪个章的。……通过。", mood: "shy", action: "heart", emote: "❤" }
    }
  };

  const FALLBACK = {
    name: "镇民",
    greet: [{ t: "今天天气不错。适合看店，也适合发呆。", mood: "neutral", action: "wave", emote: "…" }],
    talk: [{ t: "星落镇不大，但故事不少。你慢慢听。", mood: "neutral", action: "none", emote: "…" }],
    giftFav: { t: "谢谢你，我会好好收着。", mood: "shy", action: "heart", emote: "❤" },
    giftMeh: { t: "谢谢你的心意。", mood: "neutral", action: "none", emote: "…" },
    propose: { t: "……我愿意。", mood: "shy", action: "heart", emote: "❤" }
  };

  const lastPick = Object.create(null);

  function bankOf(id) {
    return CAST[id] || FALLBACK;
  }

  function pick(list, id, beat, salt) {
    if (!list || !list.length) return null;
    let index = (Number(beat) || 0) + (Number(salt) || 0) + (Number(lastPick[id]) || 0) * 3;
    index = Math.abs(index) % list.length;
    if (list.length > 1 && index === lastPick[id]) index = (index + 1) % list.length;
    lastPick[id] = index;
    return list[index];
  }

  window.NpcChat = {
    has(id) { return !!CAST[id]; },
    line(id, affinity = 0, day = 1, beat = 0, kind = "talk") {
      const bank = bankOf(id);
      const salt = (Number(day) || 1) + Math.floor((Number(affinity) || 0) / 7);
      const pool = kind === "greet" ? bank.greet : bank.talk;
      return pick(pool, id, beat, salt);
    },
    gift(id, favorite, itemName) {
      const bank = bankOf(id);
      const base = favorite ? bank.giftFav : bank.giftMeh;
      if (!base) return null;
      const text = itemName && favorite ? `${itemName}？${base.t}` : base.t;
      return { ...base, t: text };
    },
    propose(id) {
      return bankOf(id).propose || FALLBACK.propose;
    }
  };
})();
