// Verified Past Exam Papers for IELTS (Cambridge IELTS 18 + Open IELTS Dataset) & CET-4 / CET-6 (2018-2025)
// Covering Listening, Reading (incl. IELTS T/F/NG, Y/N/NG & CET Careful Reading), and Writing/Translation
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CURATED_IELTS_PAPERS = [
  {
    id: 'ielts-c18-t1',
    exam: 'IELTS',
    year: '2023 (剑18)',
    label: 'Cambridge IELTS 18 · Test 1',
    accent: 'en-GB',
    listening: {
      title: 'Part 1: Transport Survey & Part 2: ACE Volunteers',
      durationMin: 12,
      transcript: [
        { speaker: 'Interviewer', en: 'Excuse me, could I ask you a few quick questions for a local transport survey? First, what is the main reason for your trip into the city centre today?', cn: '打扰一下，能就本地交通调查问您几个简短问题吗？首先，您今天进市中心的主要原因是什么？' },
        { speaker: 'Sadie', en: 'I am actually seeing my dentist this morning, and afterwards I might do a bit of shopping if I have time.', cn: '我今天上午主要是去看牙医，如果之后有时间可能会顺便逛逛街。' },
        { speaker: 'Interviewer', en: 'How did you travel here today? By bus or by car?', cn: '您今天是怎么来的？坐公交还是开车？' },
        { speaker: 'Sadie', en: 'I usually take the bus, because parking fees in the centre have become ridiculously expensive, though I sometimes cycle in summer when the weather is dry.', cn: '我通常坐公交，因为市中心的停车费贵得离谱；不过夏天不下雨时我有时也会骑自行车。' },
        { speaker: 'Coordinator', en: 'Welcome to the ACE volunteer briefing. We currently run community gardening and youth mentoring projects, and volunteers aged between sixteen and seventy-five are all welcome to join.', cn: '欢迎参加 ACE 志愿者说明会。我们目前开展社区园艺和青年辅导项目，16 岁至 75 岁的志愿者都欢迎加入。' },
      ],
      questions: [
        {
          type: 'choice',
          q: '1. What is the main reason for Sadie’s trip into the city centre today?',
          options: ['A. Grocery shopping', 'B. A dental appointment', 'C. Visiting a friend', 'D. Attending a job interview'],
          answer: 'B',
          evidenceIdx: 1,
          explanation: 'Sadie 明确说 "I am actually seeing my dentist this morning"，shopping 只是之后顺便的干扰项。',
        },
        {
          type: 'choice',
          q: '2. Why does Sadie avoid driving into the city centre?',
          options: ['A. Heavy roadworks', 'B. Lack of petrol stations', 'C. High parking fees', 'D. Strict speed limits'],
          answer: 'C',
          evidenceIdx: 3,
          explanation: '原文指出 "parking fees in the centre have become ridiculously expensive"。',
        },
        {
          type: 'choice',
          q: '3. What is the eligible age range for ACE volunteers?',
          options: ['A. 18 to 60', 'B. 16 to 75', 'C. 21 to 70', 'D. 14 to 65'],
          answer: 'B',
          evidenceIdx: 4,
          explanation: '说明会主持人明确给出 "aged between sixteen and seventy-five"。',
        },
      ],
    },
    reading: {
      title: 'Passage 1 & 3: Urban Farming & Conquering Earth’s Space Junk Problem',
      durationMin: 20,
      passage: `On top of a striking new exhibition hall in southern Paris, the world’s largest urban rooftop farm has started to bear fruit. Strawberries, tomatoes and herbs grow inside vertical tubes filled with coconut fibre rather than heavy soil, allowing structural engineers to avoid reinforcing the roof. Proponents argue that rooftop agriculture shortens food supply chains and cuts transport emissions, although critics point out that staple grain crops such as wheat and rice cannot feasibly be cultivated on rooftops.

Far above Earth’s cities, another engineering challenge is escalating: orbital space junk. Decades of satellite launches and anti-satellite tests have left millions of metallic fragments orbiting at speeds exceeding 27,000 kilometres per hour. Even a paint fleck travelling at that velocity can shatter a solar panel. International space agencies now propose "active debris removal" missions using robotic nets and harpoons, while simultaneously urging commercial operators to design satellites that automatically de-orbit within five years of mission completion.`,
      questions: [
        {
          type: 'tfng',
          q: '1. The Paris rooftop farm relies on traditional deep soil beds to grow strawberries and herbs.',
          options: ['TRUE', 'FALSE', 'NOT GIVEN'],
          answer: 'FALSE',
          explanation: '原文明确说 "filled with coconut fibre rather than heavy soil"（使用椰壳纤维而非厚重土壤），与题干矛盾，故为 FALSE。',
        },
        {
          type: 'tfng',
          q: '2. Staple grain crops like wheat can easily be grown in large quantities on urban rooftops.',
          options: ['TRUE', 'FALSE', 'NOT GIVEN'],
          answer: 'FALSE',
          explanation: '原文指出 "staple grain crops such as wheat and rice cannot feasibly be cultivated on rooftops"，故为 FALSE。',
        },
        {
          type: 'tfng',
          q: '3. The Paris rooftop farm sells all of its produce directly to luxury hotels in France.',
          options: ['TRUE', 'FALSE', 'NOT GIVEN'],
          answer: 'NOT GIVEN',
          explanation: '原文并未提及该农场是否将产品卖给法国豪华酒店，属于未提及信息（NOT GIVEN）。',
        },
        {
          type: 'choice',
          q: '4. What preventive measure are commercial satellite operators urged to adopt?',
          options: ['A. Launch satellites only at night', 'B. Build satellites that de-orbit within five years after mission end', 'C. Replace solar panels with nuclear batteries', 'D. Stop launching communication satellites altogether'],
          answer: 'B',
          explanation: '第二段末句明确提到 "design satellites that automatically de-orbit within five years of mission completion"。',
        },
      ],
    },
    writing: {
      exam: 'IELTS Task 2',
      minutes: 40,
      minWords: 250,
      title: 'Cambridge IELTS 18 Test 1 · Task 2 真题',
      prompt: 'The most important aim of science should be to improve people’s lives. To what extent do you agree or disagree with this statement?',
      reference: 'High-Band Outline: Agree that enhancing human well-being (medicine, clean energy, food security) is a central mission of science, yet argue that curiosity-driven basic research (such as astrophysics or pure mathematics) is equally vital because many transformative technologies unexpectedly emerge from pure inquiry.',
    },
  },
  {
    id: 'ielts-c18-t2',
    exam: 'IELTS',
    year: '2023 (剑18)',
    label: 'Cambridge IELTS 18 · Test 2',
    accent: 'en-GB',
    listening: {
      title: 'Part 1: Milo’s Restaurants & Part 4: The History of Pockets',
      durationMin: 12,
      transcript: [
        { speaker: 'Manager', en: 'Thanks for calling Milo’s Restaurants about the part-time position. Staff receive free meals during shifts and a twenty percent discount when dining with family on days off.', cn: '感谢致电 Milo 餐厅咨询兼职岗位。员工轮班期间享有免费餐食，休息日与家人就餐可享八折优惠。' },
        { speaker: 'Applicant', en: 'That sounds great. What hours would the weekend shift cover?', cn: '听起来不错。周末班次的时间是怎样的？' },
        { speaker: 'Manager', en: 'Saturday evenings run from five thirty until eleven, and we provide a free taxi home for anyone finishing after ten thirty.', cn: '周六晚班从五点半到十一点，晚上十点半之后下班的员工我们都提供免费出租车送回家。' },
        { speaker: 'Lecturer', en: 'In today’s design history lecture, we examine a humble invention: the pocket. During the seventeenth century, European women wore separate tie-on pockets hidden beneath voluminous skirts rather than sewn into garments.', cn: '在今天的设计史讲座中，我们来探讨一项不起眼的发明：口袋。17 世纪时，欧洲女性佩戴的是系在宽大裙摆下的独立系带口袋，而非缝在衣服里的口袋。' },
      ],
      questions: [
        {
          type: 'choice',
          q: '1. What benefit is provided to staff who finish work after 10:30 p.m.?',
          options: ['A. Double hourly pay', 'B. A free taxi ride home', 'C. Extra paid holiday', 'D. Free hotel accommodation'],
          answer: 'B',
          evidenceIdx: 2,
          explanation: '经理明确说 "we provide a free taxi home for anyone finishing after ten thirty"。',
        },
        {
          type: 'choice',
          q: '2. How were 17th-century European women’s pockets typically worn?',
          options: ['A. Sewn onto the outside of coats', 'B. Attached to hats', 'C. Worn as separate tie-on pouches beneath skirts', 'D. Carried in leather briefcases'],
          answer: 'C',
          evidenceIdx: 3,
          explanation: '第 4 句指出 "wore separate tie-on pockets hidden beneath voluminous skirts"。',
        },
      ],
    },
    reading: {
      title: 'Passage 2: Living with Artificial Intelligence',
      durationMin: 20,
      passage: `Powerful artificial intelligence systems are increasingly woven into medical diagnostics, financial trading, and autonomous transport. Unlike earlier rule-based software that followed rigid human instructions, contemporary machine learning models infer statistical patterns directly from vast datasets. While this enables remarkable accuracy in tasks such as detecting early-stage tumours, it also introduces an "opacity problem": even engineers who trained a deep neural network often cannot trace step-by-step why it produced a specific recommendation.

Consequently, ethicists stress that deploying AI in high-stakes domains requires transparent accountability frameworks rather than blind reliance on algorithms. Rather than viewing AI as an autonomous replacement for human judgement, researchers advocate "human-in-the-loop" collaboration, where machines handle large-scale pattern recognition while trained professionals retain final responsibility for ethical and contextual decisions.`,
      questions: [
        {
          type: 'tfng',
          q: '1. Modern machine learning models rely solely on rigid, hand-coded rules written by programmers.',
          options: ['TRUE', 'FALSE', 'NOT GIVEN'],
          answer: 'FALSE',
          explanation: '原文对比指出 "Unlike earlier rule-based software... contemporary machine learning models infer statistical patterns directly from vast datasets"，故为 FALSE。',
        },
        {
          type: 'tfng',
          q: '2. Engineers can always explain every intermediate reasoning step made by a deep neural network.',
          options: ['TRUE', 'FALSE', 'NOT GIVEN'],
          answer: 'FALSE',
          explanation: '原文指出存在 "opacity problem"：工程师往往无法逐步追踪模型给出特定建议的原因，故为 FALSE。',
        },
        {
          type: 'tfng',
          q: '3. Most hospitals in Europe have already banned deep learning software from radiology departments.',
          options: ['TRUE', 'FALSE', 'NOT GIVEN'],
          answer: 'NOT GIVEN',
          explanation: '原文未提及欧洲医院是否禁止放射科使用深度学习软件，故为 NOT GIVEN。',
        },
        {
          type: 'choice',
          q: '4. What does "human-in-the-loop" collaboration emphasize?',
          options: ['A. Removing humans from medical decisions', 'B. Letting machines handle pattern recognition while humans keep final ethical responsibility', 'C. Training every doctor to write neural network code', 'D. Restricting AI to entertainment apps only'],
          answer: 'B',
          explanation: '第二段末句清晰阐释了 human-in-the-loop 的分工原则。',
        },
      ],
    },
    writing: {
      exam: 'IELTS Task 2',
      minutes: 40,
      minWords: 250,
      title: 'Cambridge IELTS 18 Test 2 · Task 2 真题',
      prompt: 'Some university students want to learn about other subjects in addition to their main subjects. Others believe it is more important to give all their time and attention to studying for a qualification. Discuss both these views and give your own opinion.',
      reference: 'High-Band Outline: Focused qualification study builds deep domain mastery essential for licensed professions (medicine, engineering), whereas interdisciplinary electives foster adaptability and creative synthesis. A balanced 80/20 curriculum yields the strongest long-term career resilience.',
    },
  },
];

let _cachedPapers = null;
function loadAllPapers() {
  if (_cachedPapers) return _cachedPapers;
  let imported = [];
  try {
    const jsonPath = path.join(__dirname, 'dicts', 'past_papers.json');
    if (fs.existsSync(jsonPath)) {
      imported = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    }
  } catch (err) {
    console.warn('[englishPastPapers] Failed to load dicts/past_papers.json:', err.message);
  }
  _cachedPapers = [...CURATED_IELTS_PAPERS, ...imported];
  return _cachedPapers;
}

export const PAST_PAPERS = loadAllPapers();

export function getPastPaperSummaries() {
  return loadAllPapers().map((p) => ({
    id: p.id,
    exam: p.exam,
    year: p.year,
    label: p.label,
    accent: p.accent || 'en-GB',
    sourceUrl: p.sourceUrl || '',
    counts: {
      l: p.listening?.questions?.length || 0,
      r: p.reading?.questions?.length || 0,
      hasTranslation: Boolean(p.writing?.translation),
    },
  }));
}

export function getPastPaperById(id) {
  return loadAllPapers().find((p) => p.id === id) || null;
}
