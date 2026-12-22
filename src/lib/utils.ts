import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** 인쇄 목록에 추가한 결과 문구. 이미 목록에 있던 조합은 빼고 알린다 */
export function printListMessage(total: number, added: number): string {
  if (added === 0) return `고른 ${total}개 조합이 모두 이미 인쇄 목록에 있습니다.`;
  return `${added}개 조합을 인쇄 목록에 추가했습니다.` + (added < total ? ` 이미 있던 ${total - added}개는 뺐습니다.` : '');
}
