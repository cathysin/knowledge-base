// 文章路径、排序、空态开关。分类数据和 SLOT_LABEL 仍以 categories.ts 为准。
import { getCollection, type CollectionEntry } from 'astro:content';
import { SLOT_LABEL } from '../data/categories';
import { withBase } from './base';

export const SLOT_ORDER = ['post', 'mid-2', 'mid-1', 'mid', 'pre', 'daily'];

export type Post = CollectionEntry<'posts'>;

/** 自检用：KB_EMPTY=all 或 KB_EMPTY=cm-knowledge,hk-ipo 可触发分类空态。正式构建不设。 */
export function isEmptySlug(slug: string): boolean {
  const emptyEnv = (process.env.KB_EMPTY ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return emptyEnv.includes('all') || emptyEnv.includes(slug);
}

export function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function yearOf(d: Date): number {
  return d.getUTCFullYear();
}

export function postHref(category: string, date: Date, slot: string): string {
  return withBase(`/${category}/${ymd(date)}-${slot}/`);
}

export function slotLabel(slot: string): string {
  const time = slot.match(/^([01]\d|2[0-3])([0-5]\d)$/);
  return SLOT_LABEL[slot] ?? (time ? `${time[1]}:${time[2]}` : slot);
}

export function comparePosts(a: Post, b: Post): number {
  return b.data.date.getTime() - a.data.date.getTime()
    || SLOT_ORDER.indexOf(a.data.slot) - SLOT_ORDER.indexOf(b.data.slot)
    || (/^\d{4}$/.test(a.data.slot) && /^\d{4}$/.test(b.data.slot)
      ? b.data.slot.localeCompare(a.data.slot) : 0);
}

export async function postsInCategory(slug: string): Promise<Post[]> {
  if (isEmptySlug(slug)) return [];
  const all = await getCollection('posts');
  return all.filter((p) => p.data.category === slug).sort(comparePosts);
}

/** 正文为空则不允许上线（方案 7.3）。 */
export function assertBody(post: Post): void {
  const body = (post.body ?? '').trim();
  if (!body) {
    throw new Error(`文章正文为空，构建失败：${post.id}`);
  }
}

/**
 * 课程位置有两种写法，互不匹配：
 * - cm-knowledge：「主题 1/14 货币市场基金 · 利率与流动性基础 · 1.1.1」
 * - ETF专题：「类型 1/7 · 股票宽基」（没有小节和 1.1.1 编号，顺序就是类型序号）
 */
export interface Lesson {
  /** 主题或类型序号与总数，如 1 / 14、1 / 7 */
  topicIndex: number;
  topicTotal: number;
  /** 主题名或类型名，如「货币市场基金」「股票宽基」 */
  topic: string;
  /** 小节名。类型课没有小节，为空字符串。 */
  section: string;
  /** 排序号。主题课是 1.1.1 这类编号；类型课是类型序号「1」。 */
  serial: string;
  /** 页头用语。cm-knowledge 用「主题」，ETF专题用「类型」。 */
  kind: '主题' | '类型';
}

const TOPIC_LESSON = /课程位置[:：]\s*主题\s*(\d+)\s*\/\s*(\d+)\s*([^·\n]+?)\s*·\s*([^·\n]+?)\s*·\s*(\d+(?:\.\d+)+)/;
const TYPE_LESSON = /课程位置[:：]\s*类型\s*(\d+)\s*\/\s*(\d+)\s*·\s*([^\n]+)/;

export function parseLesson(body?: string): Lesson | null {
  if (!body) return null;
  const topic = body.match(TOPIC_LESSON);
  if (topic) {
    return {
      topicIndex: Number(topic[1]),
      topicTotal: Number(topic[2]),
      topic: topic[3].trim(),
      section: topic[4].trim(),
      serial: topic[5],
      kind: '主题',
    };
  }
  const type = body.match(TYPE_LESSON);
  if (!type) return null;
  const topicIndex = Number(type[1]);
  const topicTotal = Number(type[2]);
  const name = type[3].trim().replace(/[。.\s]+$/g, '');
  if (!name || !Number.isInteger(topicIndex) || !Number.isInteger(topicTotal) || topicIndex < 1 || topicTotal < 1) return null;
  return {
    topicIndex,
    topicTotal,
    topic: name,
    section: '',
    serial: String(topicIndex),
    kind: '类型',
  };
}

/** 页头课程位置。主题课保留「主题 1/14 · 名称 · 小节」；类型课是「类型 1/7 · 类型名」。 */
export function lessonPosition(lesson: Lesson): string {
  const head = `${lesson.kind} ${lesson.topicIndex}/${lesson.topicTotal} · ${lesson.topic}`;
  return lesson.section ? `${head} · ${lesson.section}` : head;
}

/**
 * 一整类文章都是「类型 x/n」课时才返回按序号排好的目录。
 * 混有主题课、或有的文章没有课程位置时返回 null，分类页继续用日期归档。
 * 这样 cm-knowledge 的列表不变。
 */
export function typeLessonsInOrder(posts: Post[]): { post: Post; lesson: Lesson }[] | null {
  if (!posts.length) return null;
  const parsed = posts.map((post) => ({ post, lesson: parseLesson(post.body) }));
  if (parsed.some((item) => item.lesson?.kind !== '类型')) return null;
  return (parsed as { post: Post; lesson: Lesson }[])
    .sort((a, b) => compareSerial(a.lesson.serial, b.lesson.serial));
}

/** 课程编号比较：1.1.2 排在 1.1.10 前面。 */
export function compareSerial(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}
