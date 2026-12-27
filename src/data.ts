import sarvamLanguages from '../shared/languages.json';

export type ReadingArticle = {
  id: string;
  title: string;
  author: string;
  category: string;
  minutes: number;
  language: string;
  paragraphs: string[];
};

export const samples: ReadingArticle[] = [
  {
    id: 'attention',
    title: 'The quiet science of attention',
    author: 'Clariv Journal',
    category: 'Mind & learning',
    minutes: 5,
    language: 'en-IN',
    paragraphs: [
      'Attention is often described as a spotlight: wherever it points, the rest of the world fades into darkness. But attention is less like a beam we control and more like a garden we tend. It grows toward what we return to, and it needs room to breathe.',
      'When we switch between tasks, the mind does not switch instantly. A small part of our attention stays behind, still thinking about the previous thing. Researchers call this attention residue. Even a quick glance at a notification can make it harder to settle into the next page.',
      'This is why a calmer reading space can help. Put one text in front of you. Let the next paragraph be the only thing asking for your attention. If your mind wanders, that is not a failure; noticing and gently returning is part of the practice.',
      'Understanding also takes time. We make meaning by connecting a new idea to something we already know. A pause, a reread, or a question in the margin gives those connections time to form. Reading slowly is not reading badly. It is one way of reading deeply.',
      'A sustainable reading habit is built from small, repeatable moments. Five attentive minutes can be more nourishing than an hour spent fighting distractions. The goal is not to read more at any cost. It is to make room for the kind of reading that leaves you a little clearer than before.',
    ],
  },
  {
    id: 'small-things',
    title: 'A note on tending to small things',
    author: 'Clariv Journal',
    category: 'Everyday ideas',
    minutes: 3,
    language: 'en-IN',
    paragraphs: [
      'Most of a life is made of ordinary days. We remember the journeys and celebrations, but our days are also shaped by cups of tea, familiar walks, and the people who ask how we are doing.',
      'Paying attention to these small things does not mean pretending every day is easy. It means allowing a day to be more than its hardest moment. A patch of sun on the floor can be true at the same time as a difficult conversation.',
      'A gentle routine gives those moments somewhere to land. It might be opening a book after breakfast or reading one page before bed. When a routine is small enough to return to, it can become a quiet kind of care.',
      'The ordinary is not a waiting room for a more important life. It is where a life is happening, one moment at a time.',
    ],
  },
];

export const translationLanguages = sarvamLanguages
  .filter((language) => language.translationModel === 'mayura:v1' && language.speechModel === 'bulbul:v3')
  .map(({ code, label }) => ({ code, label }));
