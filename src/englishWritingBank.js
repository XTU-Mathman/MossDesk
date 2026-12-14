// Built-in writing resources: IELTS Task 1 charts, collocation bank, CET translation hot topics.
// Chart data are exam-style simulations (modelled on typical Task 1 formats), not copies of copyrighted papers.

export const TASK1_CHARTS = [
  {
    id: 'c-line-internet',
    type: 'line',
    title: 'Internet users by age group',
    unit: '% of age group',
    caption: 'The line graph shows the percentage of people using the Internet daily in four age groups in one country between 2000 and 2020.',
    labels: ['2000', '2005', '2010', '2015', '2020'],
    series: [
      { name: '16-24', data: [48, 71, 88, 95, 98] },
      { name: '25-44', data: [30, 52, 75, 90, 96] },
      { name: '45-64', data: [12, 28, 49, 70, 85] },
      { name: '65+', data: [2, 6, 15, 32, 55] },
    ],
  },
  {
    id: 'c-bar-transport',
    type: 'bar',
    title: 'Commuting methods in two cities',
    unit: '% of commuters',
    caption: 'The bar chart compares how commuters in City A and City B travelled to work in 2022.',
    labels: ['Car', 'Bus', 'Train', 'Bicycle', 'Walking'],
    series: [
      { name: 'City A', data: [52, 18, 14, 6, 10] },
      { name: 'City B', data: [24, 30, 12, 22, 12] },
    ],
  },
  {
    id: 'c-pie-energy',
    type: 'pie',
    title: 'Household energy use',
    unit: '%',
    caption: 'The pie charts show how household energy was used in 1990 and 2020 (shown as two sets of values).',
    labels: ['Heating', 'Water heating', 'Lighting', 'Appliances', 'Cooking'],
    series: [
      { name: '1990', data: [52, 18, 8, 12, 10] },
      { name: '2020', data: [38, 16, 6, 32, 8] },
    ],
  },
  {
    id: 'c-table-uni',
    type: 'table',
    title: 'International students by field',
    unit: 'thousands',
    caption: 'The table shows the number of international students (in thousands) enrolled in four fields at one university in three years.',
    labels: ['2010', '2015', '2020'],
    series: [
      { name: 'Engineering', data: [4.2, 6.8, 9.5] },
      { name: 'Business', data: [5.1, 7.4, 6.9] },
      { name: 'Medicine', data: [1.8, 2.3, 3.4] },
      { name: 'Arts', data: [3.0, 2.6, 2.1] },
    ],
  },
  {
    id: 'c-line-unemp',
    type: 'line',
    title: 'Unemployment rate in three countries',
    unit: '% of workforce',
    caption: 'The line graph shows the unemployment rate in three countries from 2008 to 2020.',
    labels: ['2008', '2010', '2012', '2014', '2016', '2018', '2020'],
    series: [
      { name: 'Country X', data: [5.2, 9.6, 8.1, 6.2, 4.9, 3.9, 6.8] },
      { name: 'Country Y', data: [7.0, 8.2, 10.4, 11.5, 9.8, 7.6, 8.4] },
      { name: 'Country Z', data: [3.4, 4.1, 4.4, 4.0, 3.6, 3.3, 3.8] },
    ],
  },
  {
    id: 'c-bar-water',
    type: 'bar',
    title: 'Daily water consumption per person',
    unit: 'litres',
    caption: 'The bar chart shows average daily water use per person for four purposes in two years.',
    labels: ['Drinking & cooking', 'Bathing', 'Laundry', 'Garden'],
    series: [
      { name: '2000', data: [14, 62, 40, 55] },
      { name: '2020', data: [18, 48, 28, 30] },
    ],
  },
];

export function chartToPromptText(chart) {
  const header = ['Category', ...chart.series.map((s) => s.name)];
  const rows = chart.labels.map((lb, i) => [lb, ...chart.series.map((s) => s.data[i])]);
  const table = [header, ...rows].map((r) => r.join(' | ')).join('\n');
  return `${chart.caption}\nSummarise the information by selecting and reporting the main features, and make comparisons where relevant. Write at least 150 words.\n\n[Chart data — ${chart.title}, unit: ${chart.unit}]\n${table}`;
}

export const COLLOCATION_GROUPS = [
  {
    id: 'cause',
    label: '因果',
    items: [
      'give rise to', 'result in', 'be attributable to', 'stem from', 'contribute to', 'lead to a surge in',
      'as a consequence', 'hence / thereby', 'be responsible for', 'a direct result of',
    ],
  },
  {
    id: 'contrast',
    label: '转折让步',
    items: [
      'in stark contrast to', 'whereas / while', 'nevertheless', 'notwithstanding', 'albeit', 'on the flip side',
      'despite the fact that', 'granted that', 'that said', 'conversely',
    ],
  },
  {
    id: 'trend',
    label: '趋势描述',
    items: [
      'rose sharply to', 'witnessed a steady decline', 'fluctuated around', 'peaked at', 'bottomed out at',
      'levelled off at', 'plummeted from … to …', 'a marked upward trend', 'remained stable at', 'overtook … as the most popular',
    ],
  },
  {
    id: 'opinion',
    label: '观点表达',
    items: [
      'It is widely acknowledged that', 'I am firmly convinced that', 'there is no denying that', 'a growing body of evidence suggests',
      'from my perspective', 'arguably', 'it goes without saying that', 'proponents argue that', 'it is undeniable that', 'to a large extent',
    ],
  },
  {
    id: 'example',
    label: '举例论证',
    items: [
      'a case in point is', 'to illustrate', 'take … for instance', 'by way of example', 'this is exemplified by',
      'as evidenced by', 'a telling example is', 'research has shown that', 'statistics reveal that', 'for one thing … for another',
    ],
  },
  {
    id: 'conclusion',
    label: '总结收尾',
    items: [
      'all things considered', 'in light of the above', 'to sum up', 'taking everything into account', 'on balance',
      'the pros outweigh the cons', 'it is high time that', 'governments should take measures to', 'only by … can we', 'in the long run',
    ],
  },
  {
    id: 'task1',
    label: '小作文句型',
    items: [
      'The graph illustrates …', 'It is clear that …', 'Overall, … was the most …', 'accounted for … of the total',
      'a fifth / a quarter / two-thirds of', 'was roughly double that of', 'the figure for … stood at', 'with the exception of',
      'by contrast / in comparison', 'ranked second at',
    ],
  },
];

export const CET_TRANSLATION_BANK = [
  {
    id: 'tr-village',
    topic: '乡村振兴',
    zh: '近年来，中国政府大力推进乡村振兴战略，致力于改善农村的基础设施和公共服务。许多年轻人选择返乡创业，利用互联网把当地的特色农产品销往全国各地。乡村的面貌发生了显著变化，农民的收入稳步增长，生活质量也不断提高。',
    ref: 'In recent years, the Chinese government has vigorously promoted the rural revitalization strategy, committed to improving rural infrastructure and public services. Many young people have chosen to return to their hometowns to start businesses, using the Internet to sell local specialty agricultural products across the country. The appearance of the countryside has changed remarkably, farmers\' incomes have grown steadily, and their quality of life has kept improving.',
  },
  {
    id: 'tr-carbon',
    topic: '碳达峰与碳中和',
    zh: '中国已经提出力争在2030年前实现碳达峰、2060年前实现碳中和的目标。为此，政府大力发展风能、太阳能等清洁能源，并鼓励市民绿色出行。这不仅有助于缓解气候变化，也将推动经济向高质量发展转型。',
    ref: 'China has set the goals of peaking carbon emissions before 2030 and achieving carbon neutrality before 2060. To this end, the government has been vigorously developing clean energy such as wind and solar power and encouraging citizens to travel in a green way. This will not only help alleviate climate change but also drive the economy\'s transition toward high-quality development.',
  },
  {
    id: 'tr-heritage',
    topic: '非物质文化遗产',
    zh: '中国拥有丰富的非物质文化遗产，如京剧、剪纸和端午节习俗。这些传统文化是中华民族智慧的结晶。近年来，政府采取多种措施保护和传承这些遗产，许多学校还开设了相关课程，让年轻一代了解并热爱传统文化。',
    ref: 'China boasts a rich intangible cultural heritage, such as Peking Opera, paper cutting and Dragon Boat Festival customs. These traditions are the crystallization of the wisdom of the Chinese nation. In recent years, the government has taken various measures to protect and pass on this heritage, and many schools have offered related courses so that the younger generation can learn about and love traditional culture.',
  },
  {
    id: 'tr-highspeed',
    topic: '高铁与交通',
    zh: '中国的高速铁路网络是世界上最大的。高铁以其速度快、安全舒适而深受乘客欢迎，大大缩短了城市之间的距离，也促进了沿线地区的经济发展。如今，乘高铁出行已成为许多人旅行和商务出差的首选。',
    ref: 'China\'s high-speed railway network is the largest in the world. Popular among passengers for its speed, safety and comfort, high-speed rail has greatly shortened the distance between cities and promoted economic development along its routes. Today, traveling by high-speed train has become the first choice for many people on both leisure trips and business travel.',
  },
  {
    id: 'tr-digital',
    topic: '移动支付与数字生活',
    zh: '移动支付在中国已经十分普及。人们出门只需带一部手机，就可以购物、吃饭、打车甚至缴纳水电费。这种便捷的支付方式改变了人们的生活习惯，也推动了电子商务和数字经济的快速发展。',
    ref: 'Mobile payment has become extremely popular in China. People only need to carry a mobile phone when going out to shop, eat, take a taxi or even pay utility bills. This convenient way of paying has changed people\'s living habits and promoted the rapid development of e-commerce and the digital economy.',
  },
  {
    id: 'tr-education',
    topic: '教育与终身学习',
    zh: '随着科技的飞速发展，终身学习已成为现代人适应社会变化的必要条件。越来越多的成年人利用业余时间通过在线课程提升自己的技能。政府也鼓励企业和学校为社会成员提供灵活多样的学习机会。',
    ref: 'With the rapid development of science and technology, lifelong learning has become a necessary condition for modern people to adapt to social changes. More and more adults are using their spare time to improve their skills through online courses. The government also encourages enterprises and schools to provide members of society with flexible and diverse learning opportunities.',
  },
  {
    id: 'tr-tea',
    topic: '中国茶文化',
    zh: '茶在中国已有几千年的历史，是中国文化的重要组成部分。中国人喜欢在休闲时品茶，也常用茶招待客人。茶不仅是一种饮品，更体现了中国人谦和、宁静的生活态度。如今，中国茶也越来越受到世界各地人们的喜爱。',
    ref: 'Tea has a history of several thousand years in China and is an important part of Chinese culture. Chinese people like to savor tea in their leisure time and often serve it to guests. Tea is not merely a drink; it also embodies the Chinese people\'s modest and tranquil attitude toward life. Nowadays, Chinese tea is increasingly loved by people around the world.',
  },
  {
    id: 'tr-ecotourism',
    topic: '生态保护与旅游',
    zh: '近年来，生态旅游在中国迅速兴起。游客们在欣赏自然风光的同时，也更加重视对环境的保护。许多景区限制每日游客数量，并鼓励游客带走垃圾。这些做法有效地保护了珍贵的自然资源，实现了旅游业的可持续发展。',
    ref: 'In recent years, eco-tourism has risen rapidly in China. While enjoying natural scenery, tourists pay more attention to protecting the environment. Many scenic areas limit the daily number of visitors and encourage tourists to take their rubbish away. These practices have effectively protected precious natural resources and achieved the sustainable development of tourism.',
  },
];
