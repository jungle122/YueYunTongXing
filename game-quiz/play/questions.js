const SONG_QUESTIONS = [
  {
    id: 'song18',
    answer: '月光光',
    options: ['月光光', '落雨大', '氹氹转', '洗白白']
  },
  {
    id: 'song19',
    answer: '落雨大',
    options: ['何家公鸡何家猜', '落雨大', '齐齐望过去', '氹氹转']
  },
  {
    id: 'song20',
    answer: '氹氹转',
    options: ['洗白白', '月光光', '氹氹转', '何家公鸡何家猜']
  },
  {
    id: 'song21',
    answer: '何家公鸡何家猜',
    options: ['齐齐望过去', '落雨大', '月光光', '何家公鸡何家猜']
  },
  {
    id: 'song22',
    answer: '洗白白',
    options: ['氹氹转', '齐齐望过去', '洗白白', '落雨大']
  },
  {
    id: 'song23',
    answer: '齐齐望过去',
    options: ['何家公鸡何家猜', '洗白白', '月光光', '齐齐望过去']
  }
];

const ITEM_QUESTIONS = [
  {
    song: '月光光',
    word: '插秧',
    answer: 'chayang',
    options: [
      { slug: 'chayang', label: '插秧' },
      { slug: 'fangniu', label: '放牛' },
      { slug: 'buyu', label: '捕鱼' },
      { slug: 'shouyumi', label: '收玉米' }
    ]
  },
  {
    song: '落雨大',
    word: '蝴蝶',
    answer: 'hudie',
    options: [
      { slug: 'hudie', label: '蝴蝶' },
      { slug: 'qingting', label: '蜻蜓' },
      { slug: 'mifeng', label: '蜜蜂' },
      { slug: 'quezai', label: '雀仔' }
    ]
  },
  {
    song: '氹氹转',
    word: '风车',
    answer: 'fengche',
    options: [
      { slug: 'huadeng', label: '花灯' },
      { slug: 'yusan', label: '雨伞' },
      { slug: 'fengche', label: '风车' },
      { slug: 'denglong', label: '灯笼' }
    ]
  },
  {
    song: '何家公鸡何家猜',
    word: '鸡仔',
    answer: 'jizai',
    options: [
      { slug: 'jizai', label: '鸡仔' },
      { slug: 'xiaoe', label: '小鹅' },
      { slug: 'baige', label: '白鸽' },
      { slug: 'xiaoya', label: '小鸭' }
    ]
  },
  {
    song: '洗白白',
    word: '肥皂',
    answer: 'feizao',
    options: [
      { slug: 'shuitong', label: '水桶' },
      { slug: 'maojin', label: '毛巾' },
      { slug: 'feizao', label: '肥皂' },
      { slug: 'yashua', label: '牙刷' }
    ]
  },
  {
    song: '齐齐望过去',
    word: '青蛙',
    answer: 'qingwa',
    options: [
      { slug: 'wugui', label: '乌龟' },
      { slug: 'qingwa', label: '青蛙' },
      { slug: 'xiaoyu', label: '小鱼' },
      { slug: 'pangxie', label: '螃蟹' }
    ]
  }
];

const CANTONESE_QUESTIONS = [
  { word: '睇书', hint: '我今晚喺房睇书，唔好吵住我。', options: ['看书', '写字', '画画', '扫地'], answer: 0 },
  { word: '食饭', hint: '阿妈叫你落楼食饭啦。', options: ['喝水', '吃饭', '吃面', '吃水果'], answer: 1 },
  { word: '冲凉', hint: '跑完步一身汗，快去冲凉。', options: ['冲水', '乘凉', '洗澡', '洗衣服'], answer: 2 },
  { word: '行街', hint: '周末我同朋友去行街买衫。', options: ['逛街', '走路', '跑步', '回家'], answer: 0 },
  { word: '着衫', hint: '今日天气冻，记得着衫先出门。', options: ['叠衣服', '洗衣服', '买衣服', '穿衣服'], answer: 3 },
  { word: '瞓觉', hint: '好夜啦，早啲瞓觉听日先有精神。', options: ['睡觉', '休息', '发呆', '躺下'], answer: 0 },
  { word: '攰', hint: '今日行咗成日路，真系好攰。', options: ['累', '开心', '生气', '害怕'], answer: 0 },
  { word: '嬲', hint: '佢唔见咗我本书，我好嬲。', options: ['害羞', '难过', '生气', '惊讶'], answer: 2 },
  { word: '晏昼', hint: '我晏昼三点先返到公司。', options: ['早上', '下午', '黄昏', '半夜'], answer: 1 },
  { word: '氹', hint: '妹妹不开心，你快啲氹下佢啦。', options: ['哄（人）', '推', '拉', '追'], answer: 0 },
  { word: '饮嘢', hint: '天热，我哋去便利店饮嘢啦。', options: ['喝东西', '吃东西', '玩水', '泡茶'], answer: 0 },
  { word: '带遮', hint: '出边落雨，记得带遮出门。', options: ['带帽子', '带书包', '带雨衣', '带伞'], answer: 3 },
  { word: '细路', hint: '呢个细路好钟意食糖。', options: ['细小', '小孩', '兔子', '小路'], answer: 1 },
  { word: '屋企', hint: '我收工就返屋企煮饭。', options: ['屋子', '店铺', '家里', '学校'], answer: 2 },
  { word: '几时', hint: '你几时放假返来聚会呀？', options: ['几点', '什么时候', '多少个', '去哪里'], answer: 1 },
  { word: '边度', hint: '你讲嘅间书店喺边度呀？', options: ['哪里', '旁边', '里面', '外面'], answer: 0 },
  { word: '静鸡鸡', hint: '佢静鸡鸡行入房，唔出声。', options: ['小鸡', '安静', '轻轻', '悄悄地'], answer: 3 },
  { word: '落楼', hint: '快递到咗，你落楼拿一下。', options: ['下楼', '盖楼', '上楼', '修楼'], answer: 0 },
  { word: '细佬', hint: '呢个系我细佬，今年读小学。', options: ['小孩', '哥哥', '弟弟', '孙子'], answer: 2 },
  { word: '吹水', hint: '得闲一齐坐低吹水。', options: ['吹泡泡', '聊天吹牛', '洒水', '吹风'], answer: 1 }
];

module.exports = { SONG_QUESTIONS, ITEM_QUESTIONS, CANTONESE_QUESTIONS };
