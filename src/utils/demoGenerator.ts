import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { RehearsalPiece } from '../types/studio';

interface DemoMeasure {
  num: number;
  rehearsal?: string;
  dynamic?: string;
  breathAfter?: boolean;
  sopranoNotes: number[]; // staff step offset from middle line (-4..+4)
  altoNotes: number[];
  lyrics: string[];
}

interface DemoPageSpec {
  subtitle: string;
  tempoHint: string;
  measures: DemoMeasure[];
}

interface ChordEvent {
  start: number;
  dur: number;
  notes: number[];
  gain: number;
}

interface DemoPieceSpec {
  id: string;
  title: string;
  composer: string;
  pdfName: string;
  audioName: string;
  scoreHeaderTitle: string;
  scoreSubtitle: string;
  scoreComposer: string;
  keyAccidental: '#' | 'b' | '';
  keyCount: number;
  timeNum: string;
  timeDen: string;
  autoScrollSpeed: number;
  durationSec: number;
  pages: DemoPageSpec[];
  chords: ChordEvent[];
}

const DEMO_SPECS: DemoPieceSpec[] = [
  {
    id: 'demo_ave_verum_corpus',
    title: 'Ave Verum Corpus（莫扎特圣体颂）',
    composer: 'W. A. Mozart · SATB 四声部 · D 大调 4/4',
    pdfName: 'Ave_Verum_Corpus_SATB.pdf',
    audioName: 'Ave_Verum_Piano_Accompaniment.wav',
    scoreHeaderTitle: 'AVE VERUM CORPUS',
    scoreSubtitle: 'Choral Rehearsal Score (SATB · D Major)',
    scoreComposer: 'W. A. Mozart (Practice Edition)',
    keyAccidental: '#',
    keyCount: 2,
    timeNum: '4',
    timeDen: '4',
    autoScrollSpeed: 18,
    durationSec: 44,
    pages: [
      {
        subtitle: 'Page 1 · Opening Phrase & Rehearsal [A]',
        tempoHint: 'Adagio espressivo (Quarter = 72)',
        measures: [
          { num: 1, dynamic: 'p', sopranoNotes: [1, 2, 1, 0], altoNotes: [-1, -1, -2, -2], lyrics: ['A -', 've', 've -', 'rum'] },
          { num: 2, sopranoNotes: [0, 1, 2, 2], altoNotes: [-2, -1, -1, -1], lyrics: ['cor -', 'pus,', 'na -', 'tum'] },
          { num: 3, dynamic: 'cresc.', sopranoNotes: [3, 2, 1, 1], altoNotes: [0, 0, -1, -1], lyrics: ['de', 'Ma -', 'ri -', 'a'] },
          { num: 4, dynamic: 'mp', breathAfter: true, sopranoNotes: [0, -1, 0, 0], altoNotes: [-2, -3, -2, -2], lyrics: ['Vir -', 'gi -', 'ne.', ''] },
          { num: 5, rehearsal: 'A', dynamic: 'mf', sopranoNotes: [2, 2, 3, 2], altoNotes: [0, 0, 1, 0], lyrics: ['Ve -', 're', 'pas -', 'sum,'] },
          { num: 6, sopranoNotes: [1, 2, 1, 0], altoNotes: [-1, 0, -1, -2], lyrics: ['im -', 'mo -', 'la -', 'tum'] },
          { num: 7, dynamic: 'dim.', sopranoNotes: [1, 0, -1, 0], altoNotes: [-1, -2, -3, -2], lyrics: ['in', 'cru -', 'ce', 'pro'] },
          { num: 8, dynamic: 'p', breathAfter: true, sopranoNotes: [1, 1, 0, -1], altoNotes: [-1, -2, -2, -3], lyrics: ['ho -', 'mi -', 'ne.', ''] },
        ],
      },
      {
        subtitle: 'Page 2 · Development & Rehearsal [B]',
        tempoHint: 'Poco piu mosso · Legato cantabile',
        measures: [
          { num: 9, rehearsal: 'B', dynamic: 'mp', sopranoNotes: [0, 1, 2, 3], altoNotes: [-2, -1, 0, 0], lyrics: ['Cu -', 'jus', 'la -', 'tus'] },
          { num: 10, sopranoNotes: [3, 2, 2, 1], altoNotes: [1, 0, 0, -1], lyrics: ['per -', 'fo -', 'ra -', 'tum'] },
          { num: 11, dynamic: 'cresc.', sopranoNotes: [2, 3, 4, 3], altoNotes: [0, 1, 1, 1], lyrics: ['un -', 'da', 'flu -', 'xit'] },
          { num: 12, dynamic: 'f', breathAfter: true, sopranoNotes: [2, 1, 2, 2], altoNotes: [0, -1, 0, 0], lyrics: ['san -', 'gui -', 'ne:', ''] },
          { num: 13, dynamic: 'mf', sopranoNotes: [3, 3, 2, 1], altoNotes: [1, 0, 0, -1], lyrics: ['Es -', 'to', 'no -', 'bis'] },
          { num: 14, sopranoNotes: [2, 1, 0, 1], altoNotes: [0, -1, -2, -1], lyrics: ['prae -', 'gus -', 'ta -', 'tum'] },
          { num: 15, dynamic: 'dim.', sopranoNotes: [0, 1, 0, -1], altoNotes: [-2, -1, -2, -3], lyrics: ['in', 'mor -', 'tis', 'ex -'] },
          { num: 16, dynamic: 'p', breathAfter: true, sopranoNotes: [-1, 0, 0, 0], altoNotes: [-3, -2, -2, -2], lyrics: ['a -', 'mi -', 'ne.', ''] },
        ],
      },
      {
        subtitle: 'Page 3 · Climax & Coda [C]',
        tempoHint: 'Molto espressivo · Ritardando al fine',
        measures: [
          { num: 17, rehearsal: 'C', dynamic: 'mf', sopranoNotes: [2, 3, 4, 3], altoNotes: [0, 1, 2, 1], lyrics: ['O', 'Je -', 'su', 'dul -'] },
          { num: 18, dynamic: 'cresc.', sopranoNotes: [2, 3, 2, 1], altoNotes: [0, 1, 0, -1], lyrics: ['cis,', 'O', 'Je -', 'su'] },
          { num: 19, dynamic: 'f', sopranoNotes: [4, 3, 2, 2], altoNotes: [1, 1, 0, 0], lyrics: ['pi -', 'e,', 'O', 'Je -'] },
          { num: 20, dynamic: 'dim.', breathAfter: true, sopranoNotes: [1, 0, 1, 1], altoNotes: [-1, -2, -1, -1], lyrics: ['su', 'fi -', 'li', ''] },
          { num: 21, dynamic: 'mp', sopranoNotes: [2, 1, 0, 0], altoNotes: [0, -1, -2, -2], lyrics: ['Ma -', 'ri -', 'ae,', ''] },
          { num: 22, dynamic: 'p', sopranoNotes: [1, 0, -1, 0], altoNotes: [-1, -2, -3, -2], lyrics: ['mi -', 'se -', 're -', 're'] },
          { num: 23, dynamic: 'pp', sopranoNotes: [0, -1, -1, 0], altoNotes: [-2, -3, -3, -2], lyrics: ['me -', 'i.', 'A -', ''] },
          { num: 24, dynamic: 'pp', sopranoNotes: [1, 1, 1, 1], altoNotes: [-1, -1, -1, -1], lyrics: ['men.', '', '', ''] },
        ],
      },
    ],
    chords: [
      { start: 0.1, dur: 0.75, notes: [293.66, 440.0], gain: 0.16 },
      { start: 0.9, dur: 0.75, notes: [369.99, 440.0], gain: 0.14 },
      { start: 1.7, dur: 0.75, notes: [293.66, 369.99, 440.0], gain: 0.15 },
      { start: 2.5, dur: 0.75, notes: [293.66, 369.99, 587.33], gain: 0.18 },
      { start: 3.3, dur: 2.6, notes: [146.83, 293.66, 369.99, 440.0, 587.33], gain: 0.24 },
      { start: 5.9, dur: 2.6, notes: [138.59, 277.18, 329.63, 440.0, 554.37], gain: 0.22 },
      { start: 8.5, dur: 2.6, notes: [123.47, 246.94, 293.66, 369.99, 493.88], gain: 0.24 },
      { start: 11.1, dur: 2.6, notes: [110.0, 220.0, 277.18, 369.99, 440.0], gain: 0.22 },
      { start: 13.7, dur: 2.6, notes: [98.0, 246.94, 293.66, 392.0, 493.88], gain: 0.25 },
      { start: 16.3, dur: 2.6, notes: [92.5, 220.0, 293.66, 369.99, 587.33], gain: 0.23 },
      { start: 18.9, dur: 2.6, notes: [82.41, 246.94, 293.66, 329.63, 493.88], gain: 0.23 },
      { start: 21.5, dur: 2.6, notes: [110.0, 220.0, 277.18, 329.63, 440.0], gain: 0.24 },
      { start: 24.1, dur: 2.6, notes: [146.83, 293.66, 369.99, 440.0, 587.33], gain: 0.26 },
      { start: 26.7, dur: 2.6, notes: [123.47, 246.94, 369.99, 493.88, 587.33], gain: 0.27 },
      { start: 29.3, dur: 2.6, notes: [98.0, 246.94, 392.0, 493.88, 659.25], gain: 0.29 },
      { start: 31.9, dur: 2.6, notes: [110.0, 277.18, 329.63, 440.0, 554.37], gain: 0.27 },
      { start: 34.5, dur: 2.6, notes: [146.83, 293.66, 369.99, 493.88, 587.33], gain: 0.24 },
      { start: 37.1, dur: 2.6, notes: [98.0, 246.94, 293.66, 392.0, 440.0], gain: 0.21 },
      { start: 39.7, dur: 4.1, notes: [146.83, 220.0, 293.66, 369.99, 440.0, 587.33], gain: 0.25 },
    ],
  },
  {
    id: 'demo_jasmine_flower',
    title: '茉莉花（混声合唱版）',
    composer: '江苏民歌 / 钢琴伴奏 · F 大调 4/4',
    pdfName: 'Mo_Li_Hua_Choral_F_Major.pdf',
    audioName: 'Mo_Li_Hua_Piano_Track.wav',
    scoreHeaderTitle: 'MO LI HUA (JASMINE FLOWER)',
    scoreSubtitle: 'Chinese Folk Song · Mixed Choir & Piano (F Major)',
    scoreComposer: 'Jiangsu Folk Song (Arr. Rehearsal Ed.)',
    keyAccidental: 'b',
    keyCount: 1,
    timeNum: '4',
    timeDen: '4',
    autoScrollSpeed: 20,
    durationSec: 34,
    pages: [
      {
        subtitle: 'Page 1 · Verse I & Lyrical Theme [A]',
        tempoHint: 'Andante grazioso (Quarter = 80)',
        measures: [
          { num: 1, dynamic: 'mp', sopranoNotes: [0, 0, 1, 2], altoNotes: [-2, -2, -1, 0], lyrics: ['Hao', 'yi', 'duo', 'mei'] },
          { num: 2, sopranoNotes: [3, 3, 2, 1], altoNotes: [0, 0, -1, -1], lyrics: ['li', 'de', 'mo -', 'li'] },
          { num: 3, dynamic: 'cresc.', sopranoNotes: [1, 2, 1, 0], altoNotes: [-1, 0, -1, -2], lyrics: ['hua,', 'hao', 'yi', 'duo'] },
          { num: 4, dynamic: 'mf', breathAfter: true, sopranoNotes: [2, 1, 0, -1], altoNotes: [-1, -1, -2, -3], lyrics: ['mo -', 'li', 'hua.', ''] },
          { num: 5, rehearsal: 'A', dynamic: 'mp', sopranoNotes: [1, 1, 2, 3], altoNotes: [-1, -1, 0, 0], lyrics: ['Fen', 'fang', 'mei -', 'li'] },
          { num: 6, sopranoNotes: [3, 2, 1, 0], altoNotes: [1, 0, -1, -2], lyrics: ['man', 'zhi', 'ya,', ''] },
          { num: 7, dynamic: 'p', sopranoNotes: [0, 1, 2, 1], altoNotes: [-2, -1, 0, -1], lyrics: ['you', 'xiang', 'you', 'bai'] },
          { num: 8, dynamic: 'mp', breathAfter: true, sopranoNotes: [0, -1, 0, 0], altoNotes: [-2, -3, -2, -2], lyrics: ['ren', 'ren', 'kua.', ''] },
        ],
      },
      {
        subtitle: 'Page 2 · Chorus & Gentle Ending [B]',
        tempoHint: 'Dolce e legato · Poco rit.',
        measures: [
          { num: 9, rehearsal: 'B', dynamic: 'mf', sopranoNotes: [2, 3, 4, 3], altoNotes: [0, 1, 1, 1], lyrics: ['Rang', 'wo', 'lai', 'jiang'] },
          { num: 10, sopranoNotes: [2, 2, 1, 0], altoNotes: [0, 0, -1, -2], lyrics: ['ni', 'zhai', 'xia,', ''] },
          { num: 11, dynamic: 'cresc.', sopranoNotes: [1, 2, 3, 2], altoNotes: [-1, 0, 1, 0], lyrics: ['song', 'gei', 'bie', 'ren'] },
          { num: 12, dynamic: 'f', breathAfter: true, sopranoNotes: [2, 1, 1, 0], altoNotes: [0, -1, -1, -2], lyrics: ['jia.', '', '', ''] },
          { num: 13, dynamic: 'mp', sopranoNotes: [1, 2, 1, 0], altoNotes: [-1, 0, -1, -2], lyrics: ['Mo -', 'li', 'hua', 'ya'] },
          { num: 14, dynamic: 'dim.', sopranoNotes: [0, -1, 0, 1], altoNotes: [-2, -3, -2, -1], lyrics: ['mo -', 'li', 'hua,', ''] },
          { num: 15, dynamic: 'p', sopranoNotes: [1, 0, -1, -1], altoNotes: [-1, -2, -3, -3], lyrics: ['fen', 'fang', 'man', 'zhi'] },
          { num: 16, dynamic: 'pp', sopranoNotes: [0, 0, 0, 0], altoNotes: [-2, -2, -2, -2], lyrics: ['ya.', '', '', ''] },
        ],
      },
    ],
    chords: [
      // F major pentatonic intro (0..3s)
      { start: 0.1, dur: 0.7, notes: [174.61, 349.23, 440.0], gain: 0.17 },
      { start: 0.85, dur: 0.7, notes: [196.0, 392.0, 523.25], gain: 0.16 },
      { start: 1.6, dur: 0.7, notes: [220.0, 440.0, 587.33], gain: 0.17 },
      { start: 2.35, dur: 0.8, notes: [174.61, 261.63, 349.23, 523.25], gain: 0.2 },
      // Verse F -> Dm -> Bb -> C -> F -> Gm7 -> C7 -> F
      { start: 3.2, dur: 2.8, notes: [174.61, 261.63, 349.23, 440.0, 523.25], gain: 0.24 },
      { start: 6.0, dur: 2.8, notes: [146.83, 220.0, 293.66, 349.23, 523.25], gain: 0.23 },
      { start: 8.8, dur: 2.8, notes: [116.54, 233.08, 293.66, 349.23, 440.0], gain: 0.24 },
      { start: 11.6, dur: 2.8, notes: [130.81, 261.63, 329.63, 392.0, 523.25], gain: 0.23 },
      { start: 14.4, dur: 2.8, notes: [174.61, 261.63, 349.23, 440.0, 587.33], gain: 0.25 },
      { start: 17.2, dur: 2.8, notes: [196.0, 293.66, 349.23, 466.16, 587.33], gain: 0.24 },
      { start: 20.0, dur: 2.8, notes: [130.81, 261.63, 349.23, 392.0, 523.25], gain: 0.25 },
      { start: 22.8, dur: 2.8, notes: [174.61, 220.0, 349.23, 440.0, 523.25], gain: 0.24 },
      { start: 25.6, dur: 2.8, notes: [116.54, 261.63, 349.23, 440.0, 523.25], gain: 0.22 },
      { start: 28.4, dur: 2.2, notes: [130.81, 261.63, 329.63, 392.0, 440.0], gain: 0.2 },
      { start: 30.6, dur: 3.2, notes: [174.61, 261.63, 349.23, 440.0, 523.25, 698.46], gain: 0.24 },
    ],
  },
  {
    id: 'demo_ode_to_joy',
    title: '欢乐颂（合唱排练谱）',
    composer: 'L. v. Beethoven · 混声合唱 · G 大调 4/4',
    pdfName: 'Ode_To_Joy_Choral_G_Major.pdf',
    audioName: 'Ode_To_Joy_Piano_108BPM.wav',
    scoreHeaderTitle: 'ODE TO JOY (AN DIE FREUDE)',
    scoreSubtitle: 'Symphony No. 9 Choral Excerpt (G Major)',
    scoreComposer: 'L. v. Beethoven',
    keyAccidental: '#',
    keyCount: 1,
    timeNum: '4',
    timeDen: '4',
    autoScrollSpeed: 24,
    durationSec: 32,
    pages: [
      {
        subtitle: 'Page 1 · Main Theme [A]',
        tempoHint: 'Allegro assai (Quarter = 108)',
        measures: [
          { num: 1, dynamic: 'mf', sopranoNotes: [1, 1, 2, 3], altoNotes: [-1, -1, 0, 1], lyrics: ['Freu -', 'de,', 'scho -', 'ner'] },
          { num: 2, sopranoNotes: [3, 2, 1, 0], altoNotes: [1, 0, -1, -2], lyrics: ['Got -', 'ter -', 'fun -', 'ken,'] },
          { num: 3, sopranoNotes: [-1, -1, 0, 1], altoNotes: [-3, -3, -2, -1], lyrics: ['Toch -', 'ter', 'aus', 'E -'] },
          { num: 4, breathAfter: true, sopranoNotes: [1, 0, 0, 0], altoNotes: [-1, -2, -2, -2], lyrics: ['ly -', 'si -', 'um,', ''] },
          { num: 5, rehearsal: 'A', dynamic: 'f', sopranoNotes: [1, 1, 2, 3], altoNotes: [-1, -1, 0, 1], lyrics: ['Wir', 'be -', 'tre -', 'ten'] },
          { num: 6, sopranoNotes: [3, 2, 1, 0], altoNotes: [1, 0, -1, -2], lyrics: ['feu -', 'er -', 'trun -', 'ken,'] },
          { num: 7, sopranoNotes: [-1, -1, 0, 1], altoNotes: [-3, -3, -2, -1], lyrics: ['Himm -', 'li -', 'sche,', 'dein'] },
          { num: 8, breathAfter: true, sopranoNotes: [0, -1, -1, -1], altoNotes: [-2, -3, -3, -3], lyrics: ['Hei -', 'lig -', 'tum!', ''] },
        ],
      },
      {
        subtitle: 'Page 2 · Bridge & Final Refrain [B]',
        tempoHint: 'Maestoso · Full Choral Tone',
        measures: [
          { num: 9, rehearsal: 'B', dynamic: 'mf', sopranoNotes: [0, 0, 1, -1], altoNotes: [-2, -2, -1, -3], lyrics: ['Dei -', 'ne', 'Zau -', 'ber'] },
          { num: 10, sopranoNotes: [0, 1, 2, 1], altoNotes: [-2, -1, 0, -1], lyrics: ['bin -', 'den', 'wie -', 'der,'] },
          { num: 11, dynamic: 'cresc.', sopranoNotes: [0, 1, 2, 1], altoNotes: [-2, -1, 0, -1], lyrics: ['was', 'die', 'Mo -', 'de'] },
          { num: 12, dynamic: 'f', breathAfter: true, sopranoNotes: [0, -1, 0, -2], altoNotes: [-2, -3, -2, -4], lyrics: ['streng', 'ge -', 'teilt;', ''] },
          { num: 13, dynamic: 'ff', sopranoNotes: [1, 1, 2, 3], altoNotes: [-1, -1, 0, 1], lyrics: ['Al -', 'le', 'Men -', 'schen'] },
          { num: 14, sopranoNotes: [3, 2, 1, 0], altoNotes: [1, 0, -1, -2], lyrics: ['wer -', 'den', 'Bru -', 'der,'] },
          { num: 15, sopranoNotes: [-1, -1, 0, 1], altoNotes: [-3, -3, -2, -1], lyrics: ['wo', 'dein', 'sanf -', 'ter'] },
          { num: 16, dynamic: 'ff', sopranoNotes: [0, -1, -1, -1], altoNotes: [-2, -3, -3, -3], lyrics: ['Flu -', 'gel', 'weilt!', ''] },
        ],
      },
    ],
    chords: [
      // Energetic 4-beat G major intro
      { start: 0.1, dur: 0.52, notes: [196.0, 293.66, 392.0], gain: 0.18 },
      { start: 0.65, dur: 0.52, notes: [196.0, 246.94, 392.0], gain: 0.16 },
      { start: 1.2, dur: 0.52, notes: [146.83, 293.66, 440.0], gain: 0.18 },
      { start: 1.75, dur: 0.55, notes: [146.83, 293.66, 369.99, 440.0], gain: 0.2 },
      // Ode to Joy G -> D -> Em -> D -> G -> D -> G -> D7
      { start: 2.35, dur: 2.2, notes: [196.0, 246.94, 293.66, 392.0, 493.88], gain: 0.26 },
      { start: 4.55, dur: 2.2, notes: [146.83, 293.66, 369.99, 440.0, 587.33], gain: 0.25 },
      { start: 6.75, dur: 2.2, notes: [164.81, 246.94, 329.63, 392.0, 493.88], gain: 0.25 },
      { start: 8.95, dur: 2.2, notes: [146.83, 220.0, 293.66, 369.99, 440.0], gain: 0.24 },
      { start: 11.15, dur: 2.2, notes: [196.0, 246.94, 293.66, 392.0, 493.88], gain: 0.27 },
      { start: 13.35, dur: 2.2, notes: [130.81, 261.63, 329.63, 392.0, 523.25], gain: 0.26 },
      { start: 15.55, dur: 2.2, notes: [146.83, 293.66, 369.99, 440.0, 587.33], gain: 0.27 },
      { start: 17.75, dur: 2.2, notes: [196.0, 246.94, 293.66, 392.0, 493.88], gain: 0.26 },
      { start: 19.95, dur: 2.2, notes: [146.83, 293.66, 369.99, 440.0, 587.33], gain: 0.25 },
      { start: 22.15, dur: 2.2, notes: [196.0, 246.94, 293.66, 392.0, 587.33], gain: 0.28 },
      { start: 24.35, dur: 2.2, notes: [130.81, 261.63, 329.63, 493.88, 523.25], gain: 0.28 },
      { start: 26.55, dur: 2.0, notes: [146.83, 293.66, 369.99, 440.0, 587.33], gain: 0.27 },
      { start: 28.55, dur: 3.2, notes: [98.0, 196.0, 246.94, 293.66, 392.0, 493.88], gain: 0.29 },
    ],
  },
  {
    id: 'demo_scarborough_fair',
    title: '斯卡布罗集市（二声部抒情版）',
    composer: '英格兰民谣 · 二声部重唱 · D 小调 3/4',
    pdfName: 'Scarborough_Fair_Duet_Dm.pdf',
    audioName: 'Scarborough_Fair_Waltz_Piano.wav',
    scoreHeaderTitle: 'SCARBOROUGH FAIR',
    scoreSubtitle: 'Traditional English Ballad · Two-Part Vocal & Piano (D Minor)',
    scoreComposer: 'Traditional (3/4 Lyrical Arr.)',
    keyAccidental: 'b',
    keyCount: 1,
    timeNum: '3',
    timeDen: '4',
    autoScrollSpeed: 17,
    durationSec: 36,
    pages: [
      {
        subtitle: 'Page 1 · Verse I [A]',
        tempoHint: 'Andante con moto · 3/4 (Quarter = 96)',
        measures: [
          { num: 1, dynamic: 'mp', sopranoNotes: [-1, -1, 2, 2], altoNotes: [-3, -3, 0, 0], lyrics: ['Are', 'you', 'go -', 'ing'] },
          { num: 2, sopranoNotes: [0, 1, 0, -1], altoNotes: [-2, -1, -2, -3], lyrics: ['to', 'Scar -', 'bo -', 'rough'] },
          { num: 3, breathAfter: true, sopranoNotes: [-1, -1, -1, 0], altoNotes: [-3, -3, -3, -2], lyrics: ['Fair?', '', '', ''] },
          { num: 4, dynamic: 'p', sopranoNotes: [2, 3, 4, 3], altoNotes: [0, 1, 2, 1], lyrics: ['Pars -', 'ley,', 'sage,', 'rose -'] },
          { num: 5, rehearsal: 'A', sopranoNotes: [2, 1, 0, 2], altoNotes: [0, -1, -2, 0], lyrics: ['ma -', 'ry', 'and', 'thyme.'] },
          { num: 6, dynamic: 'mf', sopranoNotes: [3, 3, 2, 1], altoNotes: [1, 1, 0, -1], lyrics: ['Re -', 'mem -', 'ber', 'me'] },
          { num: 7, sopranoNotes: [0, -1, 0, 1], altoNotes: [-2, -3, -2, -1], lyrics: ['to', 'one', 'who', 'lives'] },
          { num: 8, dynamic: 'dim.', breathAfter: true, sopranoNotes: [-1, -1, -1, -1], altoNotes: [-3, -3, -3, -3], lyrics: ['there,', '', '', ''] },
        ],
      },
      {
        subtitle: 'Page 2 · Refrain & Outro [B]',
        tempoHint: 'Espressivo · Flowing 3/4 Pulse',
        measures: [
          { num: 9, rehearsal: 'B', dynamic: 'mp', sopranoNotes: [2, 1, 0, -1], altoNotes: [0, -1, -2, -3], lyrics: ['She', 'once', 'was', 'a'] },
          { num: 10, sopranoNotes: [0, 1, 0, -1], altoNotes: [-2, -1, -2, -3], lyrics: ['true', 'love', 'of', 'mine.'] },
          { num: 11, dynamic: 'p', sopranoNotes: [-1, 0, 1, 2], altoNotes: [-3, -2, -1, 0], lyrics: ['Tell', 'her', 'to', 'make'] },
          { num: 12, breathAfter: true, sopranoNotes: [2, 1, 0, 0], altoNotes: [0, -1, -2, -2], lyrics: ['me', 'a', 'cam -', 'bric'] },
          { num: 13, dynamic: 'mp', sopranoNotes: [2, 3, 4, 3], altoNotes: [0, 1, 1, 1], lyrics: ['shirt,', 'pars -', 'ley,', 'sage,'] },
          { num: 14, dynamic: 'dim.', sopranoNotes: [2, 1, 0, -1], altoNotes: [0, -1, -2, -3], lyrics: ['rose -', 'ma -', 'ry', 'and'] },
          { num: 15, dynamic: 'pp', sopranoNotes: [0, -1, -1, -1], altoNotes: [-2, -3, -3, -3], lyrics: ['thyme.', '', '', ''] },
          { num: 16, dynamic: 'pp', sopranoNotes: [-1, -1, -1, -1], altoNotes: [-3, -3, -3, -3], lyrics: ['', '', '', ''] },
        ],
      },
    ],
    chords: [
      // Gentle 3/4 Dm waltz intro
      { start: 0.1, dur: 0.6, notes: [146.83, 293.66], gain: 0.16 },
      { start: 0.72, dur: 0.6, notes: [220.0, 349.23], gain: 0.13 },
      { start: 1.35, dur: 0.6, notes: [293.66, 440.0], gain: 0.14 },
      // Progression Dm -> C -> Dm -> F -> G -> Dm -> C -> Dm
      { start: 2.0, dur: 2.8, notes: [146.83, 220.0, 293.66, 349.23, 440.0], gain: 0.23 },
      { start: 4.8, dur: 2.8, notes: [130.81, 261.63, 329.63, 392.0, 523.25], gain: 0.22 },
      { start: 7.6, dur: 2.8, notes: [146.83, 220.0, 293.66, 349.23, 587.33], gain: 0.24 },
      { start: 10.4, dur: 2.8, notes: [174.61, 261.63, 349.23, 440.0, 523.25], gain: 0.25 },
      { start: 13.2, dur: 2.8, notes: [196.0, 246.94, 293.66, 392.0, 493.88], gain: 0.25 },
      { start: 16.0, dur: 2.8, notes: [146.83, 220.0, 293.66, 349.23, 440.0], gain: 0.24 },
      { start: 18.8, dur: 2.8, notes: [130.81, 196.0, 261.63, 329.63, 392.0], gain: 0.22 },
      { start: 21.6, dur: 2.8, notes: [146.83, 220.0, 293.66, 349.23, 523.25], gain: 0.23 },
      { start: 24.4, dur: 2.8, notes: [174.61, 261.63, 349.23, 440.0, 587.33], gain: 0.24 },
      { start: 27.2, dur: 2.8, notes: [130.81, 261.63, 329.63, 392.0, 440.0], gain: 0.21 },
      { start: 30.0, dur: 2.2, notes: [110.0, 220.0, 293.66, 329.63, 440.0], gain: 0.2 },
      { start: 32.2, dur: 3.6, notes: [146.83, 220.0, 293.66, 349.23, 440.0], gain: 0.23 },
    ],
  },
  {
    id: 'demo_lullaby_brahms',
    title: '摇篮曲（女声 / 独唱练习版）',
    composer: 'J. Brahms · Op. 49 No. 4 · Eb 大调 3/4',
    pdfName: 'Brahms_Lullaby_Eb_Major.pdf',
    audioName: 'Brahms_Lullaby_Piano_68BPM.wav',
    scoreHeaderTitle: 'WIEGENLIED (LULLABY)',
    scoreSubtitle: 'Op. 49, No. 4 · Solo / Women Choir & Piano (Eb Major)',
    scoreComposer: 'Johannes Brahms',
    keyAccidental: 'b',
    keyCount: 3,
    timeNum: '3',
    timeDen: '4',
    autoScrollSpeed: 15,
    durationSec: 30,
    pages: [
      {
        subtitle: 'Page 1 · Gentle Rocking Opening [A]',
        tempoHint: 'Zart bewegt · 3/4 (Quarter = 68)',
        measures: [
          { num: 1, dynamic: 'p', sopranoNotes: [0, 0, 2, 0], altoNotes: [-2, -2, 0, -2], lyrics: ['Gu -', 'ten', 'A -', 'bend,'] },
          { num: 2, sopranoNotes: [0, 2, 0, 2], altoNotes: [-2, 0, -2, 0], lyrics: ['gut', 'Nacht,', 'mit', 'Ro -'] },
          { num: 3, sopranoNotes: [4, 3, 2, 2], altoNotes: [1, 1, 0, 0], lyrics: ['sen', 'be -', 'dacht,', ''] },
          { num: 4, breathAfter: true, sopranoNotes: [1, 0, 1, 2], altoNotes: [-1, -2, -1, 0], lyrics: ['mit', 'Na -', 'glein', 'be -'] },
          { num: 5, rehearsal: 'A', dynamic: 'mp', sopranoNotes: [0, 0, 2, 1], altoNotes: [-2, -2, 0, -1], lyrics: ['steckt,', 'schlupf', 'un -', 'ter'] },
          { num: 6, sopranoNotes: [0, -1, 0, 1], altoNotes: [-2, -3, -2, -1], lyrics: ['die', 'Deck!', '', ''] },
          { num: 7, dynamic: 'p', sopranoNotes: [3, 3, 2, 1], altoNotes: [1, 1, 0, -1], lyrics: ['Mor -', 'gen', 'fruh,', 'wenn'] },
          { num: 8, dynamic: 'pp', breathAfter: true, sopranoNotes: [0, 1, 0, -1], altoNotes: [-2, -1, -2, -3], lyrics: ['Gott', 'will,', '', ''] },
        ],
      },
      {
        subtitle: 'Page 2 · Closing Lullaby [B]',
        tempoHint: 'Dolcissimo · Calando al fine',
        measures: [
          { num: 9, rehearsal: 'B', dynamic: 'p', sopranoNotes: [2, 2, 1, 0], altoNotes: [0, 0, -1, -2], lyrics: ['wirst', 'du', 'wie -', 'der'] },
          { num: 10, sopranoNotes: [1, 2, 1, 0], altoNotes: [-1, 0, -1, -2], lyrics: ['ge -', 'weckt,', '', ''] },
          { num: 11, dynamic: 'pp', sopranoNotes: [3, 2, 1, 0], altoNotes: [1, 0, -1, -2], lyrics: ['mor -', 'gen', 'fruh,', 'wenn'] },
          { num: 12, breathAfter: true, sopranoNotes: [1, 0, -1, -1], altoNotes: [-1, -2, -3, -3], lyrics: ['Gott', 'will,', '', ''] },
          { num: 13, dynamic: 'pp', sopranoNotes: [0, 1, 2, 1], altoNotes: [-2, -1, 0, -1], lyrics: ['wirst', 'du', 'wie -', 'der'] },
          { num: 14, sopranoNotes: [0, -1, 0, 0], altoNotes: [-2, -3, -2, -2], lyrics: ['ge -', 'weckt.', '', ''] },
          { num: 15, dynamic: 'ppp', sopranoNotes: [0, 0, -1, -1], altoNotes: [-2, -2, -3, -3], lyrics: ['Schlaf', 'wohl...', '', ''] },
          { num: 16, dynamic: 'ppp', sopranoNotes: [-1, -1, -1, -1], altoNotes: [-3, -3, -3, -3], lyrics: ['', '', '', ''] },
        ],
      },
    ],
    chords: [
      // Eb major gentle lullaby intro
      { start: 0.1, dur: 0.85, notes: [155.56, 311.13, 392.0], gain: 0.15 },
      { start: 0.98, dur: 0.85, notes: [155.56, 233.08, 392.0], gain: 0.14 },
      { start: 1.86, dur: 0.85, notes: [155.56, 311.13, 466.16], gain: 0.16 },
      // Eb -> Bb7 -> Eb -> Ab -> Eb -> Bb7 -> Eb
      { start: 2.75, dur: 2.7, notes: [155.56, 233.08, 311.13, 392.0, 466.16], gain: 0.22 },
      { start: 5.45, dur: 2.7, notes: [155.56, 233.08, 311.13, 392.0, 622.25], gain: 0.22 },
      { start: 8.15, dur: 2.7, notes: [116.54, 233.08, 293.66, 349.23, 466.16], gain: 0.21 },
      { start: 10.85, dur: 2.7, notes: [116.54, 233.08, 293.66, 415.3, 466.16], gain: 0.22 },
      { start: 13.55, dur: 2.7, notes: [155.56, 233.08, 311.13, 392.0, 466.16], gain: 0.23 },
      { start: 16.25, dur: 2.7, notes: [207.65, 261.63, 311.13, 415.3, 523.25], gain: 0.24 },
      { start: 18.95, dur: 2.7, notes: [155.56, 233.08, 311.13, 392.0, 466.16], gain: 0.22 },
      { start: 21.65, dur: 2.5, notes: [116.54, 233.08, 293.66, 349.23, 415.3], gain: 0.2 },
      { start: 24.15, dur: 2.2, notes: [155.56, 233.08, 311.13, 392.0, 466.16], gain: 0.19 },
      { start: 26.35, dur: 3.4, notes: [155.56, 233.08, 311.13, 392.0, 466.16, 622.25], gain: 0.2 },
    ],
  },
];

async function buildSpecPdfBuffer(spec: DemoPieceSpec): Promise<ArrayBuffer> {
  const pdfDoc = await PDFDocument.create();
  const serifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const serifRegular = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const serifItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);
  const sansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const sansRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const pageWidth = 595.28; // A4 portrait
  const pageHeight = 841.89;
  const ink = rgb(0.1, 0.12, 0.16);
  const muted = rgb(0.38, 0.42, 0.48);
  const staffGray = rgb(0.24, 0.27, 0.32);
  const accent = rgb(0.18, 0.32, 0.68);
  const breathRed = rgb(0.78, 0.16, 0.16);

  spec.pages.forEach((pageData, pageIdx) => {
    const page = pdfDoc.addPage([pageWidth, pageHeight]);

    page.drawRectangle({
      x: 0,
      y: 0,
      width: pageWidth,
      height: pageHeight,
      color: rgb(0.99, 0.992, 0.996),
    });

    if (pageIdx === 0) {
      const titleWidth = serifBold.widthOfTextAtSize(spec.scoreHeaderTitle, 20);
      page.drawText(spec.scoreHeaderTitle, {
        x: Math.max(52, (pageWidth - titleWidth) / 2),
        y: pageHeight - 58,
        size: 20,
        font: serifBold,
        color: ink,
      });
      const subWidth = serifItalic.widthOfTextAtSize(spec.scoreSubtitle, 10.5);
      page.drawText(spec.scoreSubtitle, {
        x: Math.max(52, (pageWidth - subWidth) / 2),
        y: pageHeight - 78,
        size: 10.5,
        font: serifItalic,
        color: muted,
      });
      const compWidth = serifRegular.widthOfTextAtSize(spec.scoreComposer, 10);
      page.drawText(spec.scoreComposer, {
        x: pageWidth - 48 - compWidth,
        y: pageHeight - 98,
        size: 10,
        font: serifRegular,
        color: ink,
      });
      page.drawText(pageData.tempoHint, {
        x: 52,
        y: pageHeight - 98,
        size: 10,
        font: serifBold,
        color: ink,
      });
    } else {
      page.drawText(`${spec.scoreHeaderTitle} — ${pageData.subtitle}`, {
        x: 52,
        y: pageHeight - 48,
        size: 10,
        font: serifItalic,
        color: muted,
      });
      page.drawText(`${pageIdx + 1} / ${spec.pages.length}`, {
        x: pageWidth - 76,
        y: pageHeight - 48,
        size: 10,
        font: sansRegular,
        color: muted,
      });
      page.drawText(pageData.tempoHint, {
        x: 52,
        y: pageHeight - 72,
        size: 10,
        font: serifBold,
        color: ink,
      });
    }

    const systems = [pageData.measures.slice(0, 4), pageData.measures.slice(4, 8)];
    const startY = pageIdx === 0 ? pageHeight - 155 : pageHeight - 128;
    const systemGap = 325;

    systems.forEach((sysMeasures, sysIdx) => {
      const topY = startY - sysIdx * systemGap;
      const leftX = 52;
      const rightX = pageWidth - 48;
      const staffSpacing = 7.5;
      const sopranoTopY = topY;
      const bassTopY = topY - 128;

      page.drawLine({
        start: { x: leftX, y: sopranoTopY },
        end: { x: leftX, y: bassTopY - 4 * staffSpacing },
        thickness: 2,
        color: ink,
      });

      [sopranoTopY, bassTopY].forEach((stY, stIdx) => {
        for (let line = 0; line < 5; line++) {
          const ly = stY - line * staffSpacing;
          page.drawLine({
            start: { x: leftX, y: ly },
            end: { x: rightX, y: ly },
            thickness: 0.75,
            color: staffGray,
          });
        }

        page.drawText(stIdx === 0 ? 'G' : 'F:', {
          x: leftX + 7,
          y: stY - 22,
          size: 15,
          font: serifBold,
          color: ink,
        });

        for (let k = 0; k < spec.keyCount; k++) {
          page.drawText(spec.keyAccidental, {
            x: leftX + 23 + k * 6.5,
            y: stY - (k % 2 === 0 ? 6 : 16),
            size: 10,
            font: sansBold,
            color: ink,
          });
        }

        if (pageIdx === 0 && sysIdx === 0) {
          const timeX = leftX + 28 + spec.keyCount * 6.5;
          page.drawText(spec.timeNum, {
            x: timeX,
            y: stY - 13,
            size: 11,
            font: serifBold,
            color: ink,
          });
          page.drawText(spec.timeDen, {
            x: timeX,
            y: stY - 26,
            size: 11,
            font: serifBold,
            color: ink,
          });
        }

        page.drawText(stIdx === 0 ? 'S / A' : 'T / B', {
          x: leftX - 30,
          y: stY - 18,
          size: 8.5,
          font: sansBold,
          color: muted,
        });
      });

      const contentStartX = leftX + (pageIdx === 0 && sysIdx === 0 ? 62 : 48);
      const measureW = (rightX - contentStartX) / sysMeasures.length;

      sysMeasures.forEach((m, mIdx) => {
        const mx = contentStartX + mIdx * measureW;

        page.drawText(String(m.num), {
          x: mx + 2,
          y: sopranoTopY + 14,
          size: 8.5,
          font: sansRegular,
          color: muted,
        });

        if (m.rehearsal) {
          page.drawRectangle({
            x: mx + 18,
            y: sopranoTopY + 10,
            width: 17,
            height: 16,
            borderColor: accent,
            borderWidth: 1.2,
          });
          page.drawText(m.rehearsal, {
            x: mx + 23,
            y: sopranoTopY + 14,
            size: 10,
            font: sansBold,
            color: accent,
          });
        }

        if (m.dynamic) {
          page.drawText(m.dynamic, {
            x: mx + 8,
            y: sopranoTopY - 46,
            size: 10,
            font: serifItalic,
            color: ink,
          });
        }

        const noteStepX = (measureW - 18) / 4;
        for (let beat = 0; beat < 4; beat++) {
          const nx = mx + 14 + beat * noteStepX;
          const sopStep = m.sopranoNotes[beat] ?? 0;
          const altoStep = m.altoNotes[beat] ?? -2;
          const sopY = sopranoTopY - 2 * staffSpacing + sopStep * (staffSpacing / 2);
          const altoY = sopranoTopY - 2 * staffSpacing + altoStep * (staffSpacing / 2);

          page.drawEllipse({
            x: nx,
            y: sopY,
            xScale: 4.3,
            yScale: 3.1,
            color: ink,
          });
          page.drawLine({
            start: { x: nx + 4, y: sopY },
            end: { x: nx + 4, y: sopY + 23 },
            thickness: 1.1,
            color: ink,
          });

          page.drawEllipse({
            x: nx,
            y: altoY,
            xScale: 4.1,
            yScale: 2.9,
            color: rgb(0.28, 0.32, 0.38),
          });
          page.drawLine({
            start: { x: nx - 3.8, y: altoY },
            end: { x: nx - 3.8, y: altoY - 20 },
            thickness: 0.95,
            color: rgb(0.28, 0.32, 0.38),
          });

          const bassY = bassTopY - 2 * staffSpacing + (sopStep - 2) * (staffSpacing / 2);
          const tenorY = bassTopY - 2 * staffSpacing + (altoStep + 2) * (staffSpacing / 2);
          page.drawEllipse({
            x: nx,
            y: tenorY,
            xScale: 4.0,
            yScale: 2.9,
            color: ink,
          });
          page.drawLine({
            start: { x: nx + 3.8, y: tenorY },
            end: { x: nx + 3.8, y: tenorY + 20 },
            thickness: 1.0,
            color: ink,
          });
          page.drawEllipse({
            x: nx,
            y: bassY - 9,
            xScale: 4.0,
            yScale: 2.9,
            color: rgb(0.32, 0.36, 0.42),
          });

          const syllable = m.lyrics[beat];
          if (syllable) {
            page.drawText(syllable, {
              x: nx - 7,
              y: sopranoTopY - 72,
              size: 10.5,
              font: serifRegular,
              color: ink,
            });
          }
        }

        const barX = mx + measureW;
        const isFinalBar =
          pageIdx === spec.pages.length - 1 && sysIdx === 1 && mIdx === sysMeasures.length - 1;
        page.drawLine({
          start: { x: barX, y: sopranoTopY },
          end: { x: barX, y: sopranoTopY - 4 * staffSpacing },
          thickness: isFinalBar ? 2.5 : 0.9,
          color: ink,
        });
        page.drawLine({
          start: { x: barX, y: bassTopY },
          end: { x: barX, y: bassTopY - 4 * staffSpacing },
          thickness: isFinalBar ? 2.5 : 0.9,
          color: ink,
        });
        if (isFinalBar) {
          page.drawLine({
            start: { x: barX - 4.5, y: sopranoTopY },
            end: { x: barX - 4.5, y: sopranoTopY - 4 * staffSpacing },
            thickness: 0.9,
            color: ink,
          });
          page.drawLine({
            start: { x: barX - 4.5, y: bassTopY },
            end: { x: barX - 4.5, y: bassTopY - 4 * staffSpacing },
            thickness: 0.9,
            color: ink,
          });
        }

        if (m.breathAfter) {
          page.drawText('V', {
            x: barX - 6,
            y: sopranoTopY + 12,
            size: 10,
            font: sansBold,
            color: breathRed,
          });
        }
      });

      page.drawLine({
        start: { x: leftX, y: bassTopY - 58 },
        end: { x: rightX, y: bassTopY - 58 },
        thickness: 0.4,
        color: rgb(0.86, 0.88, 0.92),
      });
    });

    page.drawText('ChoralDesk Built-in Rehearsal Score · Annotations & Segmented Recording Ready', {
      x: 52,
      y: 30,
      size: 8.5,
      font: sansRegular,
      color: muted,
    });
    page.drawText(`Page ${pageIdx + 1}`, {
      x: pageWidth - 82,
      y: 30,
      size: 8.5,
      font: sansRegular,
      color: muted,
    });
  });

  const bytes = await pdfDoc.save();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

// Synthesize warm upright-piano accompaniment WAV (22.05kHz stereo for fast local generation & crisp playback)
function buildSpecAccompanimentWav(durationSec: number, chords: ChordEvent[]): ArrayBuffer {
  const sampleRate = 22050;
  const totalSamples = sampleRate * durationSec;
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  for (const chord of chords) {
    const startIdx = Math.floor(chord.start * sampleRate);
    const durSamples = Math.floor((chord.dur + 0.65) * sampleRate);
    const endIdx = Math.min(totalSamples, startIdx + durSamples);
    const noteScale = chord.gain / Math.sqrt(chord.notes.length);

    for (let nIdx = 0; nIdx < chord.notes.length; nIdx++) {
      const freq = chord.notes[nIdx];
      const rollOffset = Math.floor(nIdx * 0.018 * sampleRate);
      const pan = -0.25 + (nIdx / Math.max(1, chord.notes.length - 1)) * 0.5;
      const lGain = Math.cos(((pan + 1) * Math.PI) / 4);
      const rGain = Math.sin(((pan + 1) * Math.PI) / 4);

      for (let i = startIdx + rollOffset; i < endIdx; i++) {
        const t = (i - (startIdx + rollOffset)) / sampleRate;
        const attack = Math.min(1, t / 0.022);
        const decay = Math.exp(-t * (1.25 + freq / 1800));
        const release = t > chord.dur ? Math.max(0, 1 - (t - chord.dur) / 0.55) : 1;
        const env = attack * decay * release;
        if (env < 0.0005) continue;

        const w = 2 * Math.PI * freq * t;
        const sig =
          (Math.sin(w) * 0.72 +
            Math.sin(2 * w) * 0.21 * Math.exp(-t * 1.8) +
            Math.sin(3 * w) * 0.07 * Math.exp(-t * 3.0)) *
          env *
          noteScale;

        left[i] += sig * lGain;
        right[i] += sig * rGain;
      }
    }
  }

  const numChannels = 2;
  const bitsPerSample = 16;
  const dataSize = totalSamples * numChannels * (bitsPerSample / 8);
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * (bitsPerSample / 8), true);
  view.setUint16(32, numChannels * (bitsPerSample / 8), true);
  view.setUint16(34, bitsPerSample, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < totalSamples; i++) {
    const l = Math.max(-0.98, Math.min(0.98, left[i]));
    const r = Math.max(-0.98, Math.min(0.98, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    offset += 2;
    view.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

async function createPieceFromSpec(spec: DemoPieceSpec, timestamp: number): Promise<RehearsalPiece> {
  const [pdfData, audioData] = await Promise.all([
    buildSpecPdfBuffer(spec),
    Promise.resolve(buildSpecAccompanimentWav(spec.durationSec, spec.chords)),
  ]);

  return {
    id: spec.id,
    title: spec.title,
    composer: spec.composer,
    isDemo: true,
    pdfName: spec.pdfName,
    pdfData,
    audioName: spec.audioName,
    audioData,
    audioMimeType: 'audio/wav',
    pageCount: spec.pages.length,
    autoScrollSpeed: spec.autoScrollSpeed,
    annotationsByPage: {},
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export async function createDemoLibraryPieces(): Promise<RehearsalPiece[]> {
  const baseTime = Date.now();
  return Promise.all(
    DEMO_SPECS.map((spec, idx) => createPieceFromSpec(spec, baseTime - idx * 60_000))
  );
}

export async function createDemoPiece(): Promise<RehearsalPiece> {
  return createPieceFromSpec(DEMO_SPECS[0], Date.now());
}
